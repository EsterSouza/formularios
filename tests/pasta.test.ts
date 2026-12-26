/**
 * Pasta Personalizada: as rotas públicas e as do painel, contra um SQLite de verdade
 * (prisma/teste.db). Portado de `tests/api/formulario-cliente.test.ts` do PastaVISA: o que lá era
 * a linha de `FormularioCliente` aqui é o par Convite + Resposta. O Storage e o login são simulados.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createHash } from "node:crypto";

const storage = vi.hoisted(() => ({
  existentes: new Set<string>(),
  saveStorageBuffer: vi.fn(async (caminho: string) => `supabase://pasta-visa/storage/formularios/${caminho}`),
}));

const admin = vi.hoisted(() => ({ negar: false }));
vi.mock("@/lib/auth/authorization", () => ({
  requireAdmin: vi.fn(async () => (admin.negar ? new Response(JSON.stringify({ error: "Sem permissão." }), { status: 403 }) : null)),
}));
vi.mock("@/lib/armazenamento", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/armazenamento")>();
  return {
    ...real,
    saveStorageBuffer: vi.fn(async (caminho: string) => {
      const ref = await storage.saveStorageBuffer(caminho);
      storage.existentes.add(ref);
      return ref;
    }),
    storageFileExists: vi.fn(async (ref: string) => storage.existentes.has(ref)),
    storageDriver: vi.fn(() => "supabase"),
    aceitaUploadDireto: vi.fn(() => true),
    createSignedStorageUpload: vi.fn(async (caminho: string) => ({
      ref: `supabase://pasta-visa/storage/formularios/${caminho}`,
      envio: {
        supabaseUrl: "https://projeto.supabase.test",
        supabaseAnonKey: "chave-publica-de-teste",
        bucket: "pasta-visa",
        path: `storage/formularios/${caminho}`,
        token: "assinatura",
      },
    })),
    deleteFormularioFile: vi.fn(async () => {}),
    readStorageBuffer: vi.fn(async (ref: string) => {
      if (!storage.existentes.has(ref)) throw new Error("não existe");
      return Buffer.from([1, 2, 3]);
    }),
    signedStorageDownloads: vi.fn(async (refs: string[]) => refs.map((ref) => (storage.existentes.has(ref) ? `https://supabase.test/assinado/${ref.split("/").pop()}` : null))),
  };
});

import { prisma } from "@/lib/prisma";
import { POST as criar, GET as listar } from "@/app/api/formularios/route";
import { POST as novoLink } from "@/app/api/formularios/[id]/link/route";
import { GET as abrir, PUT as salvar } from "@/app/api/formulario/[token]/route";
import { DELETE as apagarArquivo, POST as subir } from "@/app/api/formulario/[token]/arquivo/route";
import { POST as liberar } from "@/app/api/formulario/[token]/liberar/route";
import { POST as liberarInterno } from "@/app/api/formularios/[id]/liberar/route";
import { GET as lerCpf } from "@/app/api/formularios/[id]/cpf/route";
import { DELETE as apagarFormulario, GET as abrirInterno } from "@/app/api/formularios/[id]/route";
import { lerCodigo } from "@/lib/pasta/linkGuardado";
import { GET as abrirArquivo } from "@/app/api/formularios/[id]/arquivo/route";
import { POST as enviar } from "@/app/api/formulario/[token]/enviar/route";
import { POST as informarCpfRota } from "@/app/api/formulario/[token]/cpf/route";
import { cifrarCpf, cpfConfere, cpfValido, decifrarCpf, hashCpf, mascararCpf } from "@/lib/pasta/cpf";
import { zerarLimites } from "@/lib/pasta/acesso";
import { calcularPendencias } from "@/lib/pasta/pendencias";
import { secoesDaResposta } from "@/lib/pasta/leitura";
import { deleteFormularioFile as apagarDeVerdade, refDaResposta } from "@/lib/armazenamento";
import { entregarFila, sincronizarComPastavisa } from "@/lib/fila";
import { POST as comecarRota } from "@/app/api/pasta/route";
import { payloadDaPasta } from "@/lib/pasta/evento";
import { transporteErp } from "@/lib/pasta/fixo";
import { POST as confirmarVenda } from "@/app/api/formularios/[id]/venda/route";
import { hashToken } from "@/lib/token";
import { GET as pacote } from "@/app/api/formularios/[id]/pacote/route";
import { caminhosNoZip, montarPdf, nomeSeguro, textoParaPdf } from "@/lib/pasta/pacote";
import { PDFDocument } from "pdf-lib";

const BASE = "https://formularios.test";
let ipSeq = 0;
const pedido = (caminho: string, init: { method?: string; body?: BodyInit; headers?: Record<string, string> } = {}) =>
  new NextRequest(`${BASE}${caminho}`, { ...init, headers: { "x-forwarded-for": `10.0.0.${++ipSeq % 250}`, ...init.headers } });
const json = (corpo: unknown) => ({ body: JSON.stringify(corpo), headers: { "content-type": "application/json" } });
const p = (token: string) => ({ params: { token } });

/** A linha como o banco guarda: resposta com o convite. */
const linha = async (id: string) => {
  const r = (await prisma.resposta.findUnique({ where: { id }, include: { convite: true } }))!;
  return { ...r, convite: r.convite! };
};
const mudar = (id: string, data: Record<string, unknown>) => prisma.resposta.update({ where: { id }, data });
const mudarConvite = async (id: string, data: Record<string, unknown>) =>
  prisma.convite.update({ where: { id: (await linha(id)).conviteId! }, data });

async function limparBanco() {
  await prisma.evento.deleteMany();
  await prisma.resposta.deleteMany();
  await prisma.convite.deleteMany();
}

const novoFormularioDoPainel = (nome?: string) => novoFormulario(nome);
async function novoFormulario(nome = "Cliente da compra") {
  const res = await criar(pedido("/api/formularios", { method: "POST", ...json({ nome, email: "c@exemplo.test", versao: "Digital" }) }));
  const corpo = await res.json();
  return { id: corpo.id as string, token: (corpo.link as string).split("/pasta/")[1] };
}

async function mandarArquivo(token: string, chave: string, tipo = "image/jpeg", nome = "foto.jpg") {
  const dados = new FormData();
  dados.set("chave", chave);
  dados.set("arquivo", new File([new Uint8Array([1, 2, 3])], nome, { type: tipo }));
  return subir(pedido(`/api/formulario/${token}/arquivo`, { method: "POST", body: dados }), p(token));
}

const RESPOSTA_COMPLETA = {
  cad: { cnpj: "11222333000181", rf: { razao: "X" }, confere: "sim", ativ: "Clínica/Centro de Estética", func: "sim", horario: "seg a sex, 9h às 18h", versao: "Pasta digital", telefone: "(21) 3333-4444", mesmoEmail: true },
  papel: "sozinha",
  eu: { nome: "Profissional", prof: "Biomédica", num: "123", uf: "RJ" },
  semAparelhos: true,
  servicos: [{ proc: "Limpeza de pele", area: ["Facial"], vias: ["Tópica"] }],
  est: {
    amb: ["Sala de atendimento", "Banheiro"],
    salas: "1",
    dml: "Não tem",
    dmlOnde: "Armário da copa",
    res: "Outro",
    resOutro: "Lixeira com tampa na sala",
    nsColeta: true,
    ester: "Todos os materiais são descartáveis",
    refri: "Não",
  },
  terc: [
    { serv: "Dedetização", ns: true },
    { serv: "Limpeza da caixa d'água", ns: true },
  ],
  termos: true,
  rubNome: "Quem Assina",
  autoriza: "Não autorizo",
};

/** CPF que a cliente digita quando a compra veio sem. */
const CPF_DA_CLIENTE = "111.444.777-35";
const informarCpf = (token: string, cpf: unknown = CPF_DA_CLIENTE) =>
  informarCpfRota(pedido(`/api/formulario/x/cpf`, { method: "POST", ...json({ cpf }) }), p(token));

/** Como a cliente: se a compra veio sem CPF, informa e confirma antes de enviar. */
async function prontoParaEnviar(token: string, resposta: Record<string, unknown> = RESPOSTA_COMPLETA) {
  const vista = await (await abrir(pedido(`/api/formulario/${token}`), p(token))).json();
  if (vista.compra.temCpf === false) {
    expect((await informarCpf(token)).status).toBe(200);
    resposta = { ...resposta, cad: { ...(resposta.cad as Record<string, unknown>), cpfConfere: "sim" } };
  }
  expect((await salvar(pedido(`/api/formulario/${token}`, { method: "PUT", ...json({ resposta }) }), p(token))).status).toBe(200);
  for (const chave of ["espaco", "logo"]) expect((await mandarArquivo(token, chave)).status).toBe(200);
  expect((await mandarArquivo(token, "rubrica", "image/png", "rubrica.png")).status).toBe(200);
}

beforeEach(async () => {
  await limparBanco();
  storage.existentes.clear();
  zerarLimites();
  admin.negar = false;
  vi.unstubAllEnvs();
  vi.stubEnv("FORMULARIOS_SEGREDO", "segredo-so-dos-testes");
});

describe("pasta: link e token", () => {
  it("guarda só o hash do token, e o link abre o formulário", async () => {
    const { token, id } = await novoFormulario();
    expect(token).toMatch(/^[2-9a-hjkmnp-z]{5}-[2-9a-hjkmnp-z]{5}-[2-9a-hjkmnp-z]{5}$/);
    expect(JSON.stringify(await linha(id))).not.toContain(token);
    const res = await abrir(pedido(`/api/formulario/${token}`), p(token));
    expect(res.status).toBe(200);
    const vista = await res.json();
    expect(vista.compra.nome).toBe("Cliente da compra");
    expect(vista.estado).toBe("rascunho");
  });

  it("token errado, mal formado ou vencido não abre nada", async () => {
    const { token, id } = await novoFormulario();
    const antes = await linha(id);
    const errado = token.slice(0, -1) + (token.endsWith("b") ? "c" : "b");
    for (const t of [errado, "curto", "../../etc/passwd", ""]) {
      expect((await abrir(pedido(`/api/formulario/x`), p(t))).status).toBe(404);
      expect((await salvar(pedido(`/api/formulario/x`, { method: "PUT", ...json({ resposta: {} }) }), p(t))).status).toBe(404);
      expect((await mandarArquivo(t, "logo")).status).toBe(404);
      expect((await enviar(pedido(`/api/formulario/x/enviar`, { method: "POST" }), p(t))).status).toBe(404);
    }
    await mudarConvite(id, { expiraEm: new Date(Date.now() - 1000) });
    expect((await abrir(pedido(`/api/formulario/x`), p(token))).status).toBe(404);
    const depois = await linha(id);
    expect(depois.versaoDados).toBe(antes.versaoDados);
    expect(depois.versaoArquivos).toBe(antes.versaoArquivos);
  });

  it("novo link derruba o anterior e mantém o rascunho", async () => {
    const { token, id } = await novoFormulario();
    await salvar(pedido(`/api/formulario/${token}`, { method: "PUT", ...json({ resposta: { futuros: "x" } }) }), p(token));
    const res = await novoLink(pedido(`/api/formularios/${id}/link`, { method: "POST" }), { params: { id } });
    const novo = (await res.json()).link.split("/pasta/")[1];
    expect((await abrir(pedido(`/api/formulario/x`), p(token))).status).toBe(404);
    expect((await (await abrir(pedido(`/api/formulario/x`), p(novo))).json()).resposta).toMatchObject({ futuros: "x" });
  });

  it("a mesma venda não ganha dois formulários", async () => {
    const corpo = { nome: "A", vendaId: "venda-1" };
    expect((await criar(pedido("/api/formularios", { method: "POST", ...json(corpo) }))).status).toBe(201);
    expect((await criar(pedido("/api/formularios", { method: "POST", ...json(corpo) }))).status).toBe(409);
  });

  it("o link da pasta não abre pelo motor genérico", async () => {
    const { abrirConvite } = await import("@/lib/acesso");
    const { token } = await novoFormulario();
    expect(await abrirConvite(token)).toBeNull();
  });
});

describe("pasta: rascunho e arquivos", () => {
  it("rascunho salvo num aparelho abre em outro pelo mesmo link", async () => {
    const { token } = await novoFormulario();
    const resposta = { cad: { ativ: "ILPI" }, futuros: "Bioestimulador em março" };
    const celular = { "user-agent": "celular", "x-forwarded-for": "200.1.1.1" };
    const computador = { "user-agent": "computador", "x-forwarded-for": "177.2.2.2" };
    const r1 = await salvar(pedido(`/api/formulario/${token}`, { method: "PUT", body: JSON.stringify({ resposta }), headers: celular }), p(token));
    expect(r1.status).toBe(200);
    const r2 = await abrir(pedido(`/api/formulario/${token}`, { headers: computador }), p(token));
    expect((await r2.json()).resposta).toMatchObject(resposta);
  });

  it("duas abas: a que leu a versão velha não apaga a outra", async () => {
    const { token } = await novoFormulario();
    const v0 = (await (await abrir(pedido(`/api/formulario/x`), p(token))).json()).resposta._v;
    expect((await salvar(pedido(`/api/formulario/x`, { method: "PUT", ...json({ resposta: { futuros: "aba 1", _v: v0 } }) }), p(token))).status).toBe(200);
    const velha = await salvar(pedido(`/api/formulario/x`, { method: "PUT", ...json({ resposta: { futuros: "aba 2", _v: v0 } }) }), p(token));
    expect(velha.status).toBe(409);
    expect((await velha.json()).conflito).toBe(true);
    expect((await (await abrir(pedido(`/api/formulario/x`), p(token))).json()).resposta.futuros).toBe("aba 1");
  });

  it("resposta e arquivos de um formulário nunca aparecem em outro", async () => {
    const a = await novoFormulario("Cliente A");
    const b = await novoFormulario("Cliente B");
    await prontoParaEnviar(b.token);
    await salvar(pedido(`/api/formulario/x`, { method: "PUT", ...json({ resposta: { futuros: "só da A" } }) }), p(a.token));

    const vistaA = await (await abrir(pedido(`/api/formulario/x`), p(a.token))).json();
    expect(vistaA.compra.nome).toBe("Cliente A");
    expect(vistaA.arquivos).toEqual({});
    const vistaB = await (await abrir(pedido(`/api/formulario/x`), p(b.token))).json();
    expect(vistaB.resposta.futuros).toBeUndefined();
    // Sem referência do Storage para fora.
    expect(JSON.stringify(vistaB)).not.toContain("supabase://");
    const refsB = Object.values((await linha(b.id)).arquivos as Record<string, { ref: string }[]>).flat();
    refsB.forEach(({ ref }) => expect(ref).toContain(`/storage/formularios/${b.id}/`));
    // A A não envia com as fotos da B.
    expect((await enviar(pedido(`/api/formulario/x/enviar`, { method: "POST" }), p(a.token))).status).toBe(422);
  });

  it("recusa campo inventado, tipo errado e resposta que não é objeto", async () => {
    const { token } = await novoFormulario();
    expect((await mandarArquivo(token, "../../output")).status).toBe(400);
    expect((await mandarArquivo(token, "logo", "application/x-msdownload", "virus.exe")).status).toBe(400);
    expect((await mandarArquivo(token, "rubrica", "image/jpeg")).status).toBe(400);
    expect((await salvar(pedido(`/api/formulario/x`, { method: "PUT", ...json({ resposta: [1] }) }), p(token))).status).toBe(400);
    expect((await salvar(pedido(`/api/formulario/x`, { method: "PUT", body: "{" }), p(token))).status).toBe(400);
  });

  it("arquivo grande recebe upload assinado dentro da área da resposta", async () => {
    const { token, id } = await novoFormulario();
    const res = await subir(
      pedido(`/api/formulario/x/arquivo`, { method: "POST", ...json({ chave: "projeto", nome: "projeto.pdf", tipo: "application/pdf", tamanho: 12_000_000 }) }),
      p(token)
    );
    const corpo = await res.json();
    expect(corpo.mode).toBe("direct");
    expect(corpo.path).toMatch(new RegExp(`^storage/formularios/${id}/projeto/`));
    // O navegador recebe os mesmos campos de sempre do Supabase.
    expect(Object.keys(corpo).sort()).toEqual(["bucket", "mode", "path", "supabaseAnonKey", "supabaseUrl", "token"]);
  });

  it("apaga o arquivo pela chave, posição e nome", async () => {
    const { token, id } = await novoFormulario();
    await mandarArquivo(token, "espaco");
    const apagar = (corpo: unknown) => apagarArquivo(pedido(`/api/formulario/x/arquivo`, { method: "DELETE", ...json(corpo) }), p(token));
    expect((await apagar({ chave: "espaco", indice: 0, nome: "outro.jpg" })).status).toBe(404);
    expect((await apagar({ chave: "espaco", indice: 0, nome: "foto.jpg" })).status).toBe(200);
    expect((await linha(id)).arquivos).toEqual({});
  });

  it("limita pedidos seguidos do mesmo IP", async () => {
    const { token } = await novoFormulario();
    const mesmoIp = { "x-forwarded-for": "9.9.9.9" };
    for (let i = 0; i < 30; i++) expect((await abrir(pedido(`/api/formulario/x`, { headers: mesmoIp }), p(token))).status).toBe(200);
    expect((await abrir(pedido(`/api/formulario/x`, { headers: mesmoIp }), p(token))).status).toBe(429);
  });

  it("depois que a produção começa, a cliente só lê", async () => {
    const { token, id } = await novoFormulario();
    await mudar(id, { travadaEm: new Date() });
    expect((await abrir(pedido(`/api/formulario/x`), p(token))).status).toBe(200);
    expect((await salvar(pedido(`/api/formulario/x`, { method: "PUT", ...json({ resposta: {} }) }), p(token))).status).toBe(409);
    expect((await mandarArquivo(token, "logo")).status).toBe(409);
  });
});

describe("pasta: envio conferido no servidor", () => {
  const mandar = (token: string) => enviar(pedido(`/api/formulario/x/enviar`, { method: "POST" }), p(token));

  it("envia completo, grava o aceite e põe o envio na fila do PastaVISA, sem CPF", async () => {
    const res0 = await criar(pedido("/api/formularios", { method: "POST", ...json({ nome: "Cliente", email: "c@exemplo.test", versao: "Pasta digital", cpf: "529.982.247-25", vendaId: "v-9" }) }));
    const { id, link } = await res0.json();
    const token = link.split("/pasta/")[1];
    await prontoParaEnviar(token, { ...RESPOSTA_COMPLETA, cad: { ...RESPOSTA_COMPLETA.cad, cpfConfere: "sim" } });
    const res = await mandar(token);
    expect(res.status).toBe(200);
    expect((await res.json()).estado).toBe("enviada");
    const l = await linha(id);
    expect(l.estado).toBe("enviada");
    expect(l.aceiteNome).toBe("Quem Assina");
    expect(l.aceiteEm).toBeInstanceOf(Date);
    expect((l.pendencias as { bloqueia: boolean }[]).some((x) => x.bloqueia)).toBe(false);

    const eventos = await prisma.evento.findMany({ where: { respostaId: id, destino: "pastavisa" } });
    expect(eventos).toHaveLength(1);
    expect(eventos[0]).toMatchObject({ destino: "pastavisa", tipo: "resposta.enviada", situacao: "pendente" });
    // O mesmo envio vai ao fluxo de formulários do n8n (ERP), sem esperar a venda e só com o contato.
    const n8n = await prisma.evento.findMany({ where: { respostaId: id, destino: "n8n-formularios" } });
    expect(n8n).toHaveLength(1);
    expect(n8n[0]).toMatchObject({ tipo: "resposta.enviada", situacao: "pendente" });
    expect(n8n[0].payload).toMatchObject({
      formulario: "fichavisa-pasta-personalizada",
      site: "formularios.treinavisa.com.br",
      nome: "Cliente",
      email: "c@exemplo.test",
      campos: { produto: "Pasta digital", venda: "v-9", painel: `https://formularios.treinavisa.com.br/formularios/${id}` },
    });
    // Telefone comercial (17/12/2026): o fluxo já lia cad.telefone para o contato no ERP.
    expect(n8n[0].payload).toMatchObject({ telefone: "(21) 3333-4444" });
    expect(Object.keys(n8n[0].payload as object).sort()).toEqual(["campos", "email", "enviado_em", "formulario", "nome", "site", "telefone"]);
    const payload = eventos[0].payload as Record<string, unknown>;
    expect(payload).toMatchObject({
      origemId: id,
      formulario: "pasta-personalizada",
      compra: { nome: "Cliente", email: "c@exemplo.test", versao: "Pasta digital", vendaId: "v-9" },
      aceiteNome: "Quem Assina",
    });
    expect((payload.dados as Record<string, unknown>).papel).toBe("sozinha");
    expect(payload.dados).not.toHaveProperty("_v");
    const refs = Object.values(payload.arquivos as Record<string, { ref: string }[]>).flat().map((a) => a.ref);
    expect(refs.length).toBe(3);
    refs.forEach((ref) => expect(ref).toMatch(/^supabase:\/\/pasta-visa\/storage\/formularios\//));
    const texto = JSON.stringify(payload);
    for (const segredo of ["52998224725", "529.982.247-25", "*47-", l.convite.cpfHash!, l.convite.cpfCifrado!, token]) expect(texto).not.toContain(segredo);
  });

  it("aceite da versão 2 põe a cópia do termo na fila uma vez; o da versão 1 não", async () => {
    const copias = (id: string) => prisma.evento.findMany({ where: { respostaId: id, destino: "copia-termo" } });
    const novo = await novoFormulario();
    await prontoParaEnviar(novo.token, { ...RESPOSTA_COMPLETA, termosVersao: 2 });
    expect((await mandar(novo.token)).status).toBe(200);
    const [copia, ...outras] = await copias(novo.id);
    expect(outras).toHaveLength(0);
    expect(copia).toMatchObject({ tipo: "termo.aceito", situacao: "pendente" });
    expect(copia.payload).toEqual({ para: "c@exemplo.test", nome: "Quem Assina", versao: 2, aceiteEm: (await linha(novo.id)).aceiteEm!.toISOString() });
    // Liberou para corrigir e enviou de novo: não é outro aceite.
    await mudar(novo.id, { estado: "parcial" });
    expect((await mandar(novo.token)).status).toBe(200);
    expect(await copias(novo.id)).toHaveLength(1);
  });

  it("aceite de antes das versões continua na 1 e não gera cópia", async () => {
    const { token, id } = await novoFormulario();
    await prontoParaEnviar(token);
    expect((await mandar(token)).status).toBe(200);
    expect(await prisma.evento.count({ where: { respostaId: id, destino: "copia-termo" } })).toBe(0);
  });

  it.each([
    ["sem fotos do espaço", "espaco", null],
    ["sem logo", "logo", null],
    ["sem rubrica", "rubrica", null],
    ["sem aceite", null, { termos: false }],
  ])("recusa o envio %s", async (_caso, semArquivo, mudanca) => {
    const { token, id } = await novoFormulario();
    await prontoParaEnviar(token, { ...RESPOSTA_COMPLETA, ...(mudanca ?? {}) });
    if (semArquivo) {
      const arquivos = { ...((await linha(id)).arquivos as Record<string, unknown>) };
      delete arquivos[semArquivo];
      await mudar(id, { arquivos });
    }
    const res = await mandar(token);
    expect(res.status).toBe(422);
    expect((await res.json()).bloqueios.length).toBeGreaterThan(0);
    expect((await linha(id)).estado).toBe("parcial");
    expect(await prisma.evento.count()).toBe(0);
  });

  it("não aceita foto anotada que não chegou ao Storage", async () => {
    const { token, id } = await novoFormulario();
    await prontoParaEnviar(token);
    const logo = ((await linha(id)).arquivos as Record<string, { ref: string }[]>).logo[0].ref;
    storage.existentes.delete(logo);
    expect((await mandar(token)).status).toBe(422);
  });

  it("documento grande que não terminou de subir trava o envio e diz qual é, em qualquer campo", async () => {
    const { token } = await novoFormulario();
    await prontoParaEnviar(token);
    const res = await subir(
      pedido(`/api/formulario/x/arquivo`, { method: "POST", ...json({ chave: "termos", nome: "protocolo.pdf", tipo: "application/pdf", tamanho: 12_000_000 }) }),
      p(token)
    );
    const { path } = await res.json();
    const recusado = await mandar(token);
    expect(recusado.status).toBe(422);
    expect((await recusado.json()).bloqueios).toEqual(['O arquivo "protocolo.pdf" não terminou de subir. Apague e envie de novo.']);
    storage.existentes.add(`supabase://pasta-visa/${path}`);
    expect((await mandar(token)).status).toBe(200);
  });

  it("não aceita referência apontando para fora da área da resposta", async () => {
    const { token, id } = await novoFormulario();
    await prontoParaEnviar(token);
    const arquivos = (await linha(id)).arquivos as Record<string, { ref: string }[]>;
    for (const alheio of ["supabase://pasta-visa/storage/logos/outra-cliente.png", `supabase://pasta-visa/storage/formularios/${id}/../outra/logo.png`]) {
      storage.existentes.add(alheio);
      await mudar(id, { arquivos: { ...arquivos, logo: [{ ...arquivos.logo[0], ref: alheio }] } });
      expect((await mandar(token)).status).toBe(422);
    }
  });

  it("em obra, o projeto substitui as fotos", async () => {
    const { token } = await novoFormulario();
    expect((await informarCpf(token)).status).toBe(200);
    const resposta = { ...RESPOSTA_COMPLETA, cad: { ...RESPOSTA_COMPLETA.cad, func: "obra", cpfConfere: "sim" } };
    await salvar(pedido(`/api/formulario/x`, { method: "PUT", ...json({ resposta }) }), p(token));
    await mandarArquivo(token, "logo");
    await mandarArquivo(token, "rubrica", "image/png", "r.png");
    const semProjeto = await mandar(token);
    expect((await semProjeto.json()).bloqueios).toEqual(["Falta o projeto arquitetônico ou 3D."]);
    await mandarArquivo(token, "projeto", "application/pdf", "projeto.pdf");
    expect((await mandar(token)).status).toBe(200);
  });
});

describe("pasta: CPF da compra e trava depois do envio (LGPD)", () => {
  // CPF de exemplo, válido pelos dígitos verificadores; não é de ninguém.
  const CPF = "529.982.247-25";
  const CPF_DIGITOS = "52998224725";
  const RESPOSTA_COM_CPF = { ...RESPOSTA_COMPLETA, cad: { ...RESPOSTA_COMPLETA.cad, cpfConfere: "sim" } };

  async function comCpf(cpf: string | null = CPF) {
    const res = await criar(pedido("/api/formularios", { method: "POST", ...json({ nome: "Cliente", email: "c@exemplo.test", versao: "Digital", cpf }) }));
    const corpo = await res.json();
    return { res, corpo, id: corpo.id as string, token: corpo.link ? (corpo.link as string).split("/pasta/")[1] : "" };
  }
  const mandar = (token: string) => enviar(pedido(`/api/formulario/x/enviar`, { method: "POST" }), p(token));
  const pedirLiberacao = (token: string, cpf: unknown) => liberar(pedido(`/api/formulario/x/liberar`, { method: "POST", ...json({ cpf }) }), p(token));
  const salvarAlgo = (token: string) =>
    salvar(pedido(`/api/formulario/x`, { method: "PUT", ...json({ resposta: { ...RESPOSTA_COM_CPF, adicionais: "corrigido" } }) }), p(token));
  /** Simula que o envio foi há mais de 24 h: aí editar pede o CPF. */
  const passar24h = (id: string) => mudar(id, { enviadaEm: new Date(Date.now() - 25 * 60 * 60 * 1000) });

  async function enviado({ recente = false } = {}) {
    const f = await comCpf();
    await prontoParaEnviar(f.token, RESPOSTA_COM_CPF);
    expect((await mandar(f.token)).status).toBe(200);
    if (!recente) await passar24h(f.id);
    return f;
  }

  it("nas 24 h depois do envio, editar não pede CPF; depois, pede", async () => {
    const { token, id } = await enviado({ recente: true });
    const vista = await (await abrir(pedido(`/api/formulario/x`), p(token))).json();
    expect(new Date(vista.liberacao.livreAte).getTime() - Date.now()).toBeGreaterThan(23 * 60 * 60 * 1000);
    expect((await salvarAlgo(token)).status).toBe(409);
    const res = await pedirLiberacao(token, undefined);
    expect(res.status).toBe(200);
    expect((await res.json()).estado).toBe("rascunho");
    expect((await linha(id)).convite.liberarErros).toBe(0);
    expect((await salvarAlgo(token)).status).toBe(200);
    expect((await mandar(token)).status).toBe(200);
    // O envio novo substitui o que não foi entregue: o PastaVISA nunca recebe o velho depois.
    for (const destino of ["pastavisa", "n8n-formularios"]) {
      const eventos = await prisma.evento.findMany({ where: { respostaId: id, destino }, orderBy: { criadoEm: "asc" } });
      expect(eventos.map((e) => e.situacao)).toEqual(["substituido", "pendente"]);
    }

    await passar24h(id);
    const depois = await (await abrir(pedido(`/api/formulario/x`), p(token))).json();
    expect(depois.liberacao.livreAte).toBeNull();
    expect((await pedirLiberacao(token, undefined)).status).toBe(403);
    expect((await linha(id)).estado).toBe("enviada");
  });

  it("o CPF vira máscara, HMAC e cifrado: o número não fica no banco nem sai na resposta", async () => {
    const { res, corpo, id, token } = await comCpf();
    expect(res.status).toBe(201);
    const l = await linha(id);
    expect(l.convite.cpfMascara).toBe("***.***.*47-**");
    expect(l.convite.cpfHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(l)).not.toContain(CPF_DIGITOS);
    expect(JSON.stringify(l)).not.toContain(CPF);
    expect(JSON.stringify(corpo)).not.toMatch(/982|cpf/i);

    const vista = await (await abrir(pedido(`/api/formulario/x`), p(token))).json();
    expect(vista.compra.cpf).toBe("***.***.*47-**");
    expect(vista.compra).not.toHaveProperty("email");
    const texto = JSON.stringify(vista);
    expect(texto).not.toContain(l.convite.cpfHash);
    expect(texto).not.toContain(l.convite.cpfCifrado);
    expect(texto).not.toContain(CPF_DIGITOS);
    expect(texto).not.toContain("c@exemplo.test");
  });

  it("recusa CPF inválido na criação do link e não cria nada", async () => {
    for (const ruim of ["123.456.789-00", "111.111.111-11", "5299822472"]) {
      const { res } = await comCpf(ruim);
      expect(res.status).toBe(400);
    }
    expect(await prisma.convite.count()).toBe(0);
  });

  it("com CPF na compra, a cliente precisa conferir; dizer que está errado avisa a Ester", () => {
    const pend = (cpfConfere: string) => calcularPendencias({ ...RESPOSTA_COMPLETA, cad: { ...RESPOSTA_COMPLETA.cad, cpfConfere } }, {}, { temCpf: true });
    expect(pend("").filter((x) => x.bloqueia).map((x) => x.texto)).toContain("Falta conferir o CPF da compra.");
    expect(pend("nao").some((x) => x.interno && /CPF da compra não é dela/.test(x.texto))).toBe(true);
    expect(pend("nao").some((x) => x.bloqueia && /CPF/.test(x.texto))).toBe(false);
    expect(calcularPendencias(RESPOSTA_COMPLETA, {}, {}).some((x) => /CPF/.test(x.texto))).toBe(false);
  });

  it("depois de enviado, só o link não muda nada: salvar, subir e apagar arquivo ficam trancados", async () => {
    const { token, id } = await enviado();
    const antes = await linha(id);
    for (const res of [
      await salvarAlgo(token),
      await mandarArquivo(token, "espaco"),
      await apagarArquivo(pedido(`/api/formulario/x/arquivo`, { method: "DELETE", ...json({ chave: "espaco", indice: 0, nome: "foto.jpg" }) }), p(token)),
    ]) {
      expect(res.status).toBe(409);
      expect((await res.json()).enviado).toBe(true);
    }
    const depois = await linha(id);
    expect(depois.estado).toBe("enviada");
    expect(depois.dados).toEqual(antes.dados);
    expect(depois.arquivos).toEqual(antes.arquivos);
  });

  it("o CPF certo, com ou sem pontuação, libera para corrigir e enviar de novo", async () => {
    const { token, id } = await enviado();
    const res = await pedirLiberacao(token, CPF_DIGITOS);
    expect(res.status).toBe(200);
    expect((await res.json()).estado).toBe("rascunho");
    expect((await salvarAlgo(token)).status).toBe(200);
    expect((await linha(id)).aceiteNome).toBe("Quem Assina");
    expect((await mandar(token)).status).toBe(200);
    expect((await linha(id)).estado).toBe("enviada");
    await passar24h(id);
    expect((await pedirLiberacao(token, CPF)).status).toBe(200);
  });

  it("5 erros travam por 24 h, até com o CPF certo; só um link novo da Ester zera", async () => {
    const { token, id } = await enviado();
    for (let i = 1; i <= 4; i++) {
      const res = await pedirLiberacao(token, i % 2 ? "111.444.777-35" : "não é cpf");
      expect(res.status).toBe(403);
      expect((await res.json()).restantes).toBe(5 - i);
    }
    expect((await pedirLiberacao(token, "111.444.777-35")).status).toBe(429);
    expect((await pedirLiberacao(token, CPF)).status).toBe(429);
    const l = await linha(id);
    expect(l.estado).toBe("enviada");
    expect(l.convite.liberarBloqueadoAte!.getTime() - Date.now()).toBeGreaterThan(23 * 60 * 60 * 1000);

    const novo = (await (await novoLink(pedido(`/api/formularios/${id}/link`, { method: "POST" }), { params: { id } })).json()).link.split("/pasta/")[1];
    expect((await pedirLiberacao(novo, CPF)).status).toBe(200);
  });

  it("convite antigo, enviado sem CPF: só a Ester libera", async () => {
    const { token, id } = await comCpf(null);
    await prontoParaEnviar(token);
    expect((await mandar(token)).status).toBe(200);
    await mudarConvite(id, { cpfHash: null, cpfMascara: null, cpfCifrado: null });
    await passar24h(id);
    const res = await pedirLiberacao(token, CPF);
    expect(res.status).toBe(409);
    expect((await res.json()).semCpf).toBe(true);
  });

  it("formulário em produção não libera, nem com o CPF certo", async () => {
    const { token, id } = await enviado();
    await mudar(id, { travadaEm: new Date() });
    expect((await pedirLiberacao(token, CPF)).status).toBe(409);
    expect((await linha(id)).estado).toBe("enviada");
  });

  it("20 CPFs errados em paralelo não furam o limite: no máximo 5 são conferidos", async () => {
    const { token, id } = await enviado();
    const respostas = await Promise.all([...Array.from({ length: 20 }, () => pedirLiberacao(token, "111.444.777-35")), pedirLiberacao(token, CPF)]);
    const conferidos = respostas.filter((r) => r.status === 403 || r.status === 200).length;
    expect(conferidos).toBeLessThanOrEqual(5);
    const l = await linha(id);
    expect(l.convite.liberarErros).toBeLessThanOrEqual(5);
    if (!respostas.some((r) => r.status === 200)) expect(l.estado).toBe("enviada");
  });

  it("depois de enviado, a tela não mostra mais a máscara do CPF e reenviar sem liberar é recusado", async () => {
    const { token, id } = await enviado();
    const aceite = (await linha(id)).aceiteEm;
    const vista = await (await abrir(pedido(`/api/formulario/x`), p(token))).json();
    expect(vista.compra.cpf).toBeNull();
    const res = await mandar(token);
    expect(res.status).toBe(409);
    expect((await res.json()).enviado).toBe(true);
    expect((await linha(id)).aceiteEm).toEqual(aceite);
  });

  it("a Ester libera pelo painel, com troca de CPF; quem não é administradora não passa", async () => {
    const { token, id } = await enviado();
    const interno = (corpo: unknown) => liberarInterno(pedido(`/api/formularios/${id}/liberar`, { method: "POST", ...json(corpo) }), { params: { id } });
    admin.negar = true;
    expect((await interno({})).status).toBe(403);
    expect((await criar(pedido("/api/formularios", { method: "POST", ...json({ nome: "X", email: "x@exemplo.test" }) }))).status).toBe(403);
    admin.negar = false;
    expect((await linha(id)).estado).toBe("enviada");
    expect((await interno({ cpf: 52998224725 })).status).toBe(400);
    const res = await interno({ cpf: "111.444.777-35" });
    expect(res.status).toBe(200);
    expect(JSON.stringify(await res.json())).not.toMatch(/111|444|777/);
    const l = await linha(id);
    expect(l.estado).toBe("parcial");
    expect(l.convite.cpfMascara).toBe("***.***.*77-**");
    expect(JSON.stringify(l)).not.toContain("11144477735");
    expect((await mandar(token)).status).toBe(200);
    await passar24h(id);
    expect((await pedirLiberacao(token, CPF)).status).toBe(403);
    expect((await pedirLiberacao(token, "11144477735")).status).toBe(200);
    await mudar(id, { travadaEm: new Date() });
    expect((await interno({})).status).toBe(409);
  });

  it("o CPF inteiro, para a etiqueta, só sai pela rota de administradora", async () => {
    const { id } = await comCpf();
    const l = await linha(id);
    expect(l.convite.cpfCifrado).toMatch(/^v1\./);
    expect(l.convite.cpfCifrado).not.toContain(CPF_DIGITOS);
    const ler = () => lerCpf(pedido(`/api/formularios/${id}/cpf`), { params: { id } });
    admin.negar = true;
    expect((await ler()).status).toBe(403);
    admin.negar = false;
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    const res = await ler();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect((await res.json()).cpf).toBe(CPF);
    // A leitura fica no log, sem o número.
    expect(log).toHaveBeenCalledTimes(1);
    expect(String(log.mock.calls[0][0])).not.toMatch(/529|982|247/);
    log.mockRestore();

    await liberarInterno(pedido(`/api/formularios/${id}/liberar`, { method: "POST", ...json({ cpf: "111.444.777-35" }) }), { params: { id } });
    expect((await (await ler()).json()).cpf).toBe("111.444.777-35");

    const { id: semCpf } = await comCpf(null);
    expect((await lerCpf(pedido(`/api/formularios/${semCpf}/cpf`), { params: { id: semCpf } })).status).toBe(404);
  });

  it("link criado no PastaVISA (com PLANNER_SIGNING_SECRET) continua conferindo e decifrando", async () => {
    vi.stubEnv("FORMULARIOS_SEGREDO", "");
    vi.stubEnv("PLANNER_SIGNING_SECRET", "segredo-do-pastavisa");
    const { token, id } = await enviado();
    vi.stubEnv("FORMULARIOS_SEGREDO", "segredo-novo-deste-app");
    expect((await (await lerCpf(pedido(`/api/formularios/${id}/cpf`), { params: { id } })).json()).cpf).toBe(CPF);
    expect((await pedirLiberacao(token, CPF)).status).toBe(200);
  });

  it("painel: lista sem respostas, formulário inteiro sem CPF nem caminho do Storage, arquivo pela posição", async () => {
    const { id, token } = await enviado();
    const l = await linha(id);
    admin.negar = true;
    expect((await listar(pedido("/api/formularios"))).status).toBe(403);
    expect((await abrirInterno(pedido(`/api/formularios/${id}`), { params: { id } })).status).toBe(403);
    expect((await abrirArquivo(pedido(`/api/formularios/${id}/arquivo?chave=logo&i=0`), { params: { id } })).status).toBe(403);
    admin.negar = false;

    const lista = await (await listar(pedido("/api/formularios"))).json();
    expect(lista.formularios).toHaveLength(1);
    expect(lista.formularios[0]).toMatchObject({ id, nome: "Cliente", situacao: "Enviado" });
    expect(JSON.stringify(lista)).not.toMatch(/Limpeza de pele|Profissional/);

    const res = await abrirInterno(pedido(`/api/formularios/${id}`), { params: { id } });
    expect(res.headers.get("cache-control")).toContain("no-store");
    const f = await res.json();
    expect(f.cpfMascara).toBe("***.***.*47-**");
    const cadastro = f.secoes.find((x: { titulo: string }) => x.titulo === "Cadastro");
    expect(cadastro.linhas).toContainEqual(["Versão da pasta", "Pasta digital"]);
    expect(cadastro.linhas).toContainEqual(["CPF da compra confere?", "Sim"]);
    expect(f.secoes.find((x: { titulo: string }) => x.titulo === "Serviços").linhas[0][0]).toBe("Limpeza de pele");
    expect(f.arquivos.map((g: { titulo: string }) => g.titulo)).toEqual(expect.arrayContaining(["Fotos do espaço", "Logo", "Assinatura"]));
    const texto = JSON.stringify(f);
    for (const segredo of [CPF_DIGITOS, CPF, l.convite.cpfHash, l.convite.cpfCifrado, l.convite.tokenCifrado, "supabase://"]) expect(texto).not.toContain(segredo as string);
    // O link vai para a Ester copiar (04/12/2026); só esta rota de administradora devolve.
    expect(f.link).toBe(`/pasta/${token}`);

    const arq = await abrirArquivo(pedido(`/api/formularios/${id}/arquivo?chave=logo&i=0`), { params: { id } });
    expect(arq.status).toBe(200);
    expect(arq.headers.get("content-type")).toBe("image/jpeg");
    expect(arq.headers.get("x-content-type-options")).toBe("nosniff");
    expect(arq.headers.get("content-disposition")).toMatch(/^inline/);
    for (const ruim of ["chave=logo&i=9", "chave=logo&i=-1", "chave=../x&i=0", "chave=logo&i=0.5", "i=0", "chave=__proto__&i=0", "chave=logo"]) {
      expect((await abrirArquivo(pedido(`/api/formularios/${id}/arquivo?${ruim}`), { params: { id } })).status).toBe(404);
    }
  });

  it("arquivo que o navegador poderia rodar (SVG) baixa em vez de abrir", async () => {
    const { id, token } = await comCpf();
    expect((await mandarArquivo(token, "logo", "image/svg+xml", "logo.svg")).status).toBe(200);
    const arq = await abrirArquivo(pedido(`/api/formularios/${id}/arquivo?chave=logo&i=0`), { params: { id } });
    expect(arq.headers.get("content-type")).toBe("application/octet-stream");
    expect(arq.headers.get("content-disposition")).toMatch(/^attachment/);
    expect(arq.headers.get("content-security-policy")).toContain("sandbox");
  });

  it("trocar só o CPF não libera o formulário enviado", async () => {
    const { id } = await enviado();
    const interno = (corpo: unknown) => liberarInterno(pedido(`/api/formularios/${id}/liberar`, { method: "POST", ...json(corpo) }), { params: { id } });
    expect((await interno({ soCpf: true })).status).toBe(400);
    expect((await interno({ cpf: "111.444.777-35", soCpf: true })).status).toBe(200);
    const l = await linha(id);
    expect(l.estado).toBe("enviada");
    expect(l.convite.cpfMascara).toBe("***.***.*77-**");
  });

  it("CPF que não é texto é recusado na criação do link", async () => {
    const { res } = await comCpf(52998224725 as unknown as string);
    expect(res.status).toBe(400);
    expect(await prisma.convite.count()).toBe(0);
  });
});

describe("fila de entrega ao PastaVISA", () => {
  // O envio já tenta entregar sozinho; a integração só é ligada depois dele, para o teste
  // controlar cada rodada da fila.
  const ligar = () => {
    vi.stubEnv("PASTAVISA_URL", "https://pastavisa.test/");
    vi.stubEnv("PASTAVISA_INTEGRACAO_CHAVE", "chave-de-teste");
  };
  const desligar = () => {
    vi.stubEnv("PASTAVISA_URL", "");
    vi.stubEnv("PASTAVISA_INTEGRACAO_CHAVE", "");
  };
  async function umEnvio() {
    desligar();
    const { token, id } = await novoFormulario();
    await prontoParaEnviar(token);
    expect((await enviar(pedido(`/api/formulario/x/enviar`, { method: "POST" }), p(token))).status).toBe(200);
    ligar();
    return id;
  }

  it("sem PASTAVISA_URL e chave, não tenta e não falha", async () => {
    await umEnvio();
    desligar();
    const fetcher = vi.fn();
    expect(await entregarFila(fetcher as unknown as typeof fetch)).toMatchObject({ desligada: true });
    expect(fetcher).not.toHaveBeenCalled();
    expect((await prisma.evento.findFirst())!.situacao).toBe("pendente");
  });

  it("entrega com a chave, tenta de novo quando o PastaVISA cai e desiste no 409", async () => {
    const id = await umEnvio();
    const fora = vi.fn(async () => new Response("", { status: 503 }));
    expect(await entregarFila(fora as unknown as typeof fetch)).toMatchObject({ pendentes: 1 });
    let evento = (await prisma.evento.findFirst({ where: { respostaId: id } }))!;
    expect(evento).toMatchObject({ situacao: "pendente", tentativas: 1, ultimoErro: "HTTP 503" });

    const ok = vi.fn(async (..._args: unknown[]) => new Response("{}", { status: 201 }));
    expect(await entregarFila(ok as unknown as typeof fetch)).toMatchObject({ entregues: 1 });
    const [url, init] = ok.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://pastavisa.test/api/integracao/formularios");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer chave-de-teste");
    expect(JSON.parse(String(init.body)).origemId).toBe(id);
    evento = (await prisma.evento.findFirst({ where: { respostaId: id } }))!;
    expect(evento.situacao).toBe("entregue");
    expect(evento.entregueEm).toBeInstanceOf(Date);

    const outro = await umEnvio();
    const producao = vi.fn(async () => new Response("", { status: 409 }));
    expect(await entregarFila(producao as unknown as typeof fetch)).toMatchObject({ recusados: 1 });
    expect((await prisma.evento.findFirst({ where: { respostaId: outro } }))!.situacao).toBe("recusado");
  });

  it("lista marca o que chegou ao PastaVISA e trava o que virou pasta lá", async () => {
    const id = await umEnvio();
    const respostas = () => prisma.resposta.findMany({ where: { id } });
    // Ainda na fila: sem etiqueta, e nem pergunta ao PastaVISA.
    const nada = vi.fn();
    expect((await sincronizarComPastavisa(await respostas(), nada as unknown as typeof fetch)).noPastavisa.has(id)).toBe(false);
    expect(nada).not.toHaveBeenCalled();

    await entregarFila(vi.fn(async () => new Response("{}", { status: 201 })) as unknown as typeof fetch);
    const semPasta = vi.fn(async (..._a: unknown[]) => Response.json({ emProducao: [] }));
    const antes = await sincronizarComPastavisa(await respostas(), semPasta as unknown as typeof fetch);
    expect(antes.noPastavisa.has(id)).toBe(true);
    expect(antes.respostas[0].travadaEm).toBeNull();
    const [url, init] = semPasta.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`https://pastavisa.test/api/integracao/formularios?ids=${id}`);
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer chave-de-teste");

    const comPasta = vi.fn(async () => Response.json({ emProducao: [id], versoes: { [id]: "Digital + Colorida" } }));
    const depois = await sincronizarComPastavisa(await respostas(), comPasta as unknown as typeof fetch);
    expect(depois.respostas[0].travadaEm).toBeInstanceOf(Date);
    expect(depois.versoes[id]).toBe("Digital + Colorida");
    const travadaEm = (await linha(id)).travadaEm;
    expect(travadaEm).toBeInstanceOf(Date);

    // Travada, segue perguntando só pela versão, sem mexer na trava; fora do ar, a lista abre sem ela.
    await sincronizarComPastavisa(await respostas(), comPasta as unknown as typeof fetch);
    expect((await linha(id)).travadaEm).toEqual(travadaEm);
    const fora = vi.fn(async () => new Response("", { status: 503 }));
    const semResposta = await sincronizarComPastavisa(await respostas(), fora as unknown as typeof fetch);
    expect(semResposta.versoes).toEqual({});
    expect(semResposta.respostas[0].travadaEm).toEqual(travadaEm);
  });

  it("falha de rede fica pendente", async () => {
    await umEnvio();
    const caiu = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await entregarFila(caiu as unknown as typeof fetch)).toMatchObject({ pendentes: 1 });
    expect((await prisma.evento.findFirst())!).toMatchObject({ situacao: "pendente", ultimoErro: "TypeError" });
  });
});

describe("lib/pasta/cpf", () => {
  it("valida, mascara e confere em tempo constante, sem o segredo não funciona", () => {
    expect(cpfValido("529.982.247-25")).toBe(true);
    expect(cpfValido("529.982.247-26")).toBe(false);
    expect(cpfValido("000.000.000-00")).toBe(false);
    expect(cpfValido(52998224725)).toBe(false);
    expect(mascararCpf("52998224725")).toBe("***.***.*47-**");
    const h = hashCpf("529.982.247-25", "a");
    expect(h).toBe(hashCpf("52998224725", "a"));
    expect(h).not.toBe(hashCpf("52998224725", "b"));
    expect(cpfConfere("52998224725", h, "a")).toBe(true);
    expect(cpfConfere("52998224725", h, "b")).toBe(false);
    expect(cpfConfere("5299822472", h, "a")).toBe(false);
    expect(cpfConfere("52998224725", "abc", "a")).toBe(false);
    expect(cpfConfere("52998224725", null, "a")).toBe(false);
    const c1 = cifrarCpf("529.982.247-25", "a");
    expect(c1).not.toBe(cifrarCpf("529.982.247-25", "a"));
    expect(c1).not.toContain("52998224725");
    expect(decifrarCpf(c1, "a")).toBe("52998224725");
    expect(decifrarCpf(c1, "b")).toBeNull();
    const [v, iv, tag, ct] = c1.split(".");
    const trocado = Buffer.from(ct, "base64url");
    trocado[0] ^= 1;
    expect(decifrarCpf([v, iv, tag, trocado.toString("base64url")].join("."), "a")).toBeNull();
    expect(decifrarCpf([v, iv, tag.slice(0, 6), ct].join("."), "a")).toBeNull();
    expect(decifrarCpf("lixo", "a")).toBeNull();
    expect(decifrarCpf(null, "a")).toBeNull();
    vi.stubEnv("FORMULARIOS_SEGREDO", "");
    vi.stubEnv("PLANNER_SIGNING_SECRET", "");
    expect(() => hashCpf("52998224725")).toThrow(/FORMULARIOS_SEGREDO/);
  });

  it("é compatível com o PastaVISA: mesmo HMAC e mesma cifra com o mesmo segredo", () => {
    vi.stubEnv("FORMULARIOS_SEGREDO", "");
    vi.stubEnv("PLANNER_SIGNING_SECRET", "x");
    const h = hashCpf("52998224725");
    expect(h).toBe(hashCpf("52998224725", "x"));
    vi.stubEnv("FORMULARIOS_SEGREDO", "y");
    expect(hashCpf("52998224725")).toBe(hashCpf("52998224725", "y"));
    expect(cpfConfere("52998224725", h)).toBe(true);
  });
});

describe("pendências da pasta", () => {
  it("fotos do espaço num campo só; rascunho antigo com fotos por ambiente também vale", () => {
    const travas = (arquivos: Record<string, unknown[]>) =>
      calcularPendencias(RESPOSTA_COMPLETA, arquivos as never).filter((x) => x.bloqueia).map((x) => x.texto);
    expect(travas({})).toContain("Faltam as fotos do espaço.");
    expect(travas({ espaco: [{}] })).not.toContain("Faltam as fotos do espaço.");
    expect(travas({ salas: [{}] })).not.toContain("Faltam as fotos do espaço.");
  });

  it("furos de 03/12: aparelhos, logo, Receita e equipe", () => {
    const textos = (mudanca: Record<string, unknown>, arquivos: Record<string, unknown[]> = {}) => calcularPendencias({ ...RESPOSTA_COMPLETA, ...mudanca }, arquivos as never);
    const t = (m: Record<string, unknown>, a?: Record<string, unknown[]>) => textos(m, a).map((x) => x.texto);
    expect(t({ semAparelhos: false })).toContain("Falta cadastrar os aparelhos ou marcar que não usa.");
    expect(t({ semAparelhos: true })).not.toContain("Falta cadastrar os aparelhos ou marcar que não usa.");
    expect(textos({}).find((x) => x.texto.startsWith("Falta a logo"))?.bloqueia).toBe(true);
    expect(textos({ semLogo: true }).find((x) => x.texto.includes("ainda não tem logo"))).toMatchObject({ bloqueia: false, interno: true });
    expect(t({ cad: { ...RESPOSTA_COMPLETA.cad, confere: "", rf: { razao: "X", situacao: "BAIXADA" } } })).toEqual(
      expect.arrayContaining(["Aviso interno: CNPJ com situação baixada na Receita Federal.", "Falta confirmar os dados da Receita Federal."])
    );
    expect(t({ papel: "equipe", equipe: [] })).toContain("Falta cadastrar quem atende.");
    expect(t({ papel: "equipe", equipe: [{ nome: "" }] })).toContain("Falta o nome da pessoa 1 da equipe.");
    const interno = textos({ cad: { ...RESPOSTA_COMPLETA.cad, ativ: "Salão/Estúdio de embelezamento" }, servicos: [{ proc: "Toxina botulínica", area: ["Facial"] }] });
    expect(interno.some((x) => x.interno && x.texto.includes("salão de embelezamento"))).toBe(true);
  });

  it("aparelho sempre pede o nome, mesmo com foto ou registro; alugado pede a empresa", () => {
    const textos = (aparelhos: unknown[], arquivos = {}) => calcularPendencias({ ...RESPOSTA_COMPLETA, aparelhos }, arquivos).map((x) => x.texto);
    const semNome = "Falta o nome do aparelho 1.";
    expect(textos([{ id: "a1" }])).toContain(semNome);
    expect(textos([{ id: "a1", nome: "Laser" }])).not.toContain(semNome);
    expect(textos([{ id: "a1" }], { eta1: [{}] })).toContain(semNome);
    expect(textos([{ id: "a1", reg: "80000000001" }])).toContain(semNome);
    expect(textos([{ id: "a1", nome: "Laser", posse: "Alugado" }])).toContain('Falta a empresa que aluga o aparelho "Laser".');
    expect(textos([{ id: "a1", nome: "Laser", posse: "Alugado", nsLoc: true }])).not.toContain('Falta a empresa que aluga o aparelho "Laser".');
    expect(textos([{ id: "a1", nome: "Laser" }])).toContain('Falta escolher em qual serviço você usa o aparelho "Laser".');
  });

  it("sem registro pede a foto da etiqueta, menos quando a cliente ainda não tem o aparelho", () => {
    const pend = (a: object, arquivos = {}) => calcularPendencias({ ...RESPOSTA_COMPLETA, aparelhos: [{ id: "a1", nome: "Laser", ...a }] }, arquivos as never);
    const semFoto = 'Falta a foto da etiqueta do aparelho "Laser".';
    const aviso = 'Aviso interno: a cliente ainda não tem o aparelho "Laser". Pedir marca, modelo e registro quando comprar.';
    expect(pend({}).find((x) => x.texto === semFoto)?.bloqueia).toBe(true);
    expect(pend({}, { eta1: [{}] }).map((x) => x.texto)).not.toContain(semFoto);
    expect(pend({ reg: "80000000001" }).map((x) => x.texto)).not.toContain(semFoto);
    const naoTem = pend({ naoTem: true });
    expect(naoTem.map((x) => x.texto)).not.toContain(semFoto);
    expect(naoTem.find((x) => x.texto === aviso)).toMatchObject({ bloqueia: false, interno: true });
  });

  it("serviço com nome diferente das sugestões não gera aviso", () => {
    const p = calcularPendencias({ ...RESPOSTA_COMPLETA, servicos: [{ proc: "Micropigmentação labial", area: ["Facial"] }] }, {});
    expect(p.some((x) => x.texto.includes("Micropigmentação labial"))).toBe(false);
  });

  it("aviso de competência é só da Ester e não vai para a tela da cliente", async () => {
    const resposta = {
      ...RESPOSTA_COMPLETA,
      papel: "equipe",
      equipe: [{ nome: "Pessoa", prof: "Esteticista", vinc: "PJ" }],
      servicos: [{ proc: "Toxina botulínica", area: ["Facial"], quem: ["e0"] }],
    };
    const todas = calcularPendencias(resposta, {});
    expect(todas.some((x) => x.interno && /competência/.test(x.texto))).toBe(true);
    expect(todas.map((x) => x.texto)).toContain('Falta o CNPJ da parceira "Pessoa".');

    const { token } = await novoFormulario();
    await salvar(pedido(`/api/formulario/x`, { method: "PUT", ...json({ resposta }) }), p(token));
    const vista = await (await abrir(pedido(`/api/formulario/x`), p(token))).json();
    expect(JSON.stringify(vista.pendencias)).not.toMatch(/competência/);
  });

  it("a versão da pasta decide se pede o endereço de entrega", () => {
    const travas = (marcada: string, entrega?: object, daCompra: string | null = null) =>
      calcularPendencias({ ...RESPOSTA_COMPLETA, cad: { ...RESPOSTA_COMPLETA.cad, versao: marcada }, entrega }, {}, { versao: daCompra })
        .filter((x) => x.bloqueia)
        .map((x) => x.texto);
    const falta = "Falta o endereço para receber a pasta.";
    expect(travas("")).toContain("Falta escolher a versão da pasta que você comprou.");
    expect(travas("", undefined, "Impressa colorida + digital")).toContain(falta);
    expect(travas("", undefined, "Digital")).not.toContain(falta);
    expect(travas("", undefined, "teste")).toContain("Falta escolher a versão da pasta que você comprou.");
    expect(travas("Impressa colorida + digital")).toContain(falta);
    expect(travas("Impressa em preto e branco + digital", { mesmo: true })).not.toContain(falta);
    expect(travas("Impressa colorida + digital", { endereco: "Rua A, 10, Centro, Niterói, RJ, 24000-000" })).not.toContain(falta);
    expect(travas("Pasta digital", undefined, "Impressa colorida + digital")).not.toContain(falta);
  });

  it('profissão "Outra" pede qual é', () => {
    const travas = (eu: object) => calcularPendencias({ ...RESPOSTA_COMPLETA, eu: { nome: "Profissional", ...eu } }, {}).filter((x) => x.bloqueia).map((x) => x.texto);
    expect(travas({ prof: "Outra" })).toContain("Falta escrever qual é a sua profissão.");
    expect(travas({ prof: "Outra", profOutra: "Podóloga" }).some((t) => t.includes("profissão"))).toBe(false);
  });

  it("termo vago pede quais procedimentos; laser de luz pulsada e vapor de ozônio passam", () => {
    const travas = (proc: string) => calcularPendencias({ ...RESPOSTA_COMPLETA, servicos: [{ proc, area: ["Facial"] }] }, {}).filter((x) => x.bloqueia).map((x) => x.texto);
    const pede = "é muito geral. Escreva quais procedimentos você faz, um em cada serviço.";
    for (const vago of ["Injetáveis", "Injetáveis faciais", "harmonização facial", "Laser", "peeling facial", "Procedimentos estéticos"]) {
      expect(travas(vago)).toContain(`"${vago}" ${pede}`);
    }
    for (const ok of ["Laser de luz pulsada", "Vapor de ozônio", "Harmonização glútea", "toxina botulínica"]) {
      expect(travas(ok).some((t) => t.includes("muito geral"))).toBe(false);
    }
    expect(travas("Toxina, preenchimento etc")).toContain('"Toxina, preenchimento etc" é muito geral. Cadastre um serviço por vez.');
  });

  it('tudo o que falta trava o envio, e "Não tenho essa informação" libera com aviso para a Ester', () => {
    const travas = (m: Record<string, unknown>) => calcularPendencias({ ...RESPOSTA_COMPLETA, ...m }, {}).filter((x) => x.bloqueia).map((x) => x.texto);
    expect(travas({ terc: [] })).toEqual(expect.arrayContaining(["Falta a empresa de dedetização.", "Falta a empresa de limpeza da caixa d'água."]));
    expect(travas({ terc: [{ serv: "Dedetização", nome: "Mata Bicho" }, { serv: "Limpeza da caixa d'água", ns: true }] })).toContain("Falta o CNPJ da empresa de dedetização.");
    expect(travas({ terc: [{ serv: "Dedetização", nome: "Mata Bicho", cnpj: "11.111.111/1111-12" }, { serv: "Limpeza da caixa d'água", ns: true }] })).toContain(
      "Confira o CNPJ da empresa de dedetização. Esse número não existe."
    );
    expect(travas({ est: { ...RESPOSTA_COMPLETA.est, nsColeta: false } })).toContain("Falta o nome da empresa da coleta de resíduos.");
    expect(travas({ cad: { ...RESPOSTA_COMPLETA.cad, horario: "" } })).toContain("Falta o horário de funcionamento.");
    expect(travas({ autoriza: "" })).toContain("Falta responder à autorização de uso institucional.");
    const equipe = (p: Record<string, unknown>) =>
      travas({ papel: "equipe", equipe: [{ nome: "Ana", vinc: "PJ", prof: "Enfermeira", ...p }], servicos: [{ proc: "Limpeza de pele", quem: ["e0"] }] });
    expect(equipe({})).toEqual(expect.arrayContaining(['Falta o CNPJ da parceira "Ana".', 'Falta o número e a UF do COREN de "Ana".']));
    expect(equipe({ nsCnpj: true, nsNum: true }).filter((t) => t.includes("Ana"))).toEqual([]);
    const todas = calcularPendencias({ ...RESPOSTA_COMPLETA }, {});
    expect(todas.filter((x) => x.interno).map((x) => x.texto)).toEqual(
      expect.arrayContaining(["Aviso interno: a cliente não tem a empresa de dedetização.", "Aviso interno: a cliente não tem a empresa da coleta de resíduos."])
    );
    expect(todas.filter((x) => x.bloqueia).every((x) => typeof x.etapa === "number")).toBe(true);
  });
});

describe("trava de área do Storage", () => {
  it("recusa apagar ou aceitar arquivo fora de storage/formularios", async () => {
    const real = await vi.importActual<typeof import("@/lib/armazenamento")>("@/lib/armazenamento");
    await expect(real.deleteFormularioFile("supabase://pasta-visa/storage/output/doc.docx")).rejects.toThrow(/fora/);
    await expect(real.deleteFormularioFile("storage/logos/logo.png")).rejects.toThrow(/fora/);
    await expect(real.deleteFormularioFile("storage/formularios/../../.env")).rejects.toThrow(/fora/);
    expect(apagarDeVerdade).toBeDefined();
    expect(refDaResposta("storage/formularios/r1/logo/a.png", "r1")).toBe(true);
    expect(refDaResposta("supabase://pasta-visa/storage/formularios/r1/logo/a.png", "r1")).toBe(true);
    expect(refDaResposta("supabase://outro-bucket/storage/formularios/r1/logo/a.png", "r1")).toBe(false);
    expect(refDaResposta("storage/formularios/r2/logo/a.png", "r1")).toBe(false);
    expect(refDaResposta("storage/formularios/r1/../r2/a.png", "r1")).toBe(false);
    expect(refDaResposta("C:/storage/formularios/r1/a.png", "r1")).toBe(false);
  });
});

describe("pasta: compra sem e-mail e sem CPF (link direto do banco)", () => {
  const semNada = async () => {
    const res = await criar(pedido("/api/formularios", { method: "POST", ...json({ nome: "Cliente do banco", versao: "Digital" }) }));
    const corpo = await res.json();
    return { id: corpo.id as string, token: (corpo.link as string).split("/pasta/")[1] };
  };
  const mandar = (token: string) => enviar(pedido(`/api/formulario/x/enviar`, { method: "POST" }), p(token));
  const pendenciasDe = async (token: string) => (await (await abrir(pedido(`/api/formulario/x`), p(token))).json());

  it("a tela sabe que faltam e-mail e CPF, e o envio pede os dois", async () => {
    const { token } = await semNada();
    const vista = await pendenciasDe(token);
    expect(vista.compra).toMatchObject({ temEmail: false, temCpf: false, cpf: null });
    const textos = vista.pendencias.map((x: { texto: string }) => x.texto);
    expect(textos).toContain("Falta o e-mail comercial.");
    expect(textos).toContain("Falta o CPF de quem comprou.");
  });

  it("o CPF informado vira máscara, HMAC e cifrado no convite, uma vez só, e nunca vai para a resposta", async () => {
    const { token, id } = await semNada();
    expect((await informarCpf(token, "123")).status).toBe(400);
    const res = await informarCpf(token);
    expect(res.status).toBe(200);
    const vista = await res.json();
    expect(vista.compra).toMatchObject({ temCpf: true, cpf: mascararCpf(CPF_DA_CLIENTE) });
    const l = await linha(id);
    const convite = await prisma.convite.findUnique({ where: { id: l.conviteId! } });
    expect(convite!.cpfHash).toBe(hashCpf(CPF_DA_CLIENTE));
    expect(decifrarCpf(convite!.cpfCifrado)).toBe("11144477735");
    expect(JSON.stringify(l)).not.toContain("11144477735");
    // Quem tem o link não troca o CPF depois.
    expect((await informarCpf(token, "529.982.247-25")).status).toBe(409);
    expect((await prisma.convite.findUnique({ where: { id: l.conviteId! } }))!.cpfHash).toBe(hashCpf(CPF_DA_CLIENTE));
  });

  it("o e-mail comercial vale como e-mail da compra no painel e no PastaVISA", async () => {
    const { token, id } = await semNada();
    const resposta = { ...RESPOSTA_COMPLETA, cad: { ...RESPOSTA_COMPLETA.cad, email: "contato@negocio.test" } };
    await prontoParaEnviar(token, resposta);
    expect((await pendenciasDe(token)).pendencias.map((x: { texto: string }) => x.texto)).not.toContain("Falta o e-mail comercial.");
    expect((await mandar(token)).status).toBe(200);
    const evento = await prisma.evento.findFirst({ where: { respostaId: id } });
    expect((evento!.payload as { compra: { email: string } }).compra.email).toBe("contato@negocio.test");
    expect(JSON.stringify(evento!.payload)).not.toContain("11144477735");
  });

  it("e-mail comercial sem cara de e-mail não passa", () => {
    const sem = calcularPendencias({ cad: { email: "contato" } }, {}, { temEmail: false }).map((x) => x.texto);
    expect(sem).toContain("Confira o e-mail comercial.");
  });
});

describe("pasta: telefone e e-mail que vão nos documentos (17/12/2026)", () => {
  const travas = (cad: Record<string, unknown>, compra = {}) =>
    calcularPendencias({ ...RESPOSTA_COMPLETA, cad: { ...RESPOSTA_COMPLETA.cad, ...cad } }, {}, compra).filter((x) => x.bloqueia).map((x) => x.texto);

  it("sem telefone ou com telefone sem DDD, trava", () => {
    expect(travas({ telefone: "" })).toContain("Falta o telefone comercial.");
    expect(travas({ telefone: "3333-4444" })).toContain("Confira o telefone comercial. Digite com o DDD.");
    expect(travas({ telefone: "21 3333-4444" }).filter((t) => t.includes("telefone"))).toEqual([]);
  });

  it('"mesmo e-mail da compra" dispensa o outro; sem marcar, pede um e-mail que pareça e-mail', () => {
    expect(travas({ mesmoEmail: true, emailDoc: "" }).filter((t) => t.includes("documentos"))).toEqual([]);
    expect(travas({ mesmoEmail: false, emailDoc: "" })).toContain("Falta o e-mail que vai nos documentos.");
    expect(travas({ mesmoEmail: false, emailDoc: "contato" })).toContain("Confira o e-mail que vai nos documentos.");
    expect(travas({ mesmoEmail: false, emailDoc: "contato@clinica.test" }).filter((t) => t.includes("documentos"))).toEqual([]);
  });

  it("alimentação não pede de novo: o telefone já está nas perguntas dela", () => {
    const alim = calcularPendencias({ cad: { ativ: "Serviço de alimentação" } }, {}).map((x) => x.texto);
    expect(alim.filter((t) => t.includes("telefone comercial") || t.includes("documentos"))).toEqual([]);
  });

  it("o relatório leva Telefone e E-mail, com o e-mail da compra quando ela marca o mesmo", () => {
    const linhas = (cad: Record<string, unknown>, emailDaCompra: string | null) =>
      Object.fromEntries(secoesDaResposta({ cad: { ...RESPOSTA_COMPLETA.cad, ...cad } }, "Pasta digital", emailDaCompra)[0].linhas);
    expect(linhas({ mesmoEmail: true }, "compra@cliente.test")).toMatchObject({ Telefone: "(21) 3333-4444", "E-mail": "compra@cliente.test" });
    expect(linhas({ mesmoEmail: false, emailDoc: "contato@clinica.test" }, "compra@cliente.test")["E-mail"]).toBe("contato@clinica.test");
    expect(linhas({ telefone: "", mesmoEmail: false, emailDoc: "" }, null)).not.toHaveProperty("Telefone");
  });

  it("no envio, o PastaVISA recebe o e-mail da compra quando ela marca o mesmo", async () => {
    const res0 = await criar(pedido("/api/formularios", { method: "POST", ...json({ nome: "Cliente", email: "c@exemplo.test", versao: "Pasta digital", cpf: "529.982.247-25", vendaId: "v-9" }) }));
    const { id, link } = await res0.json();
    const token = link.split("/pasta/")[1];
    await prontoParaEnviar(token, { ...RESPOSTA_COMPLETA, cad: { ...RESPOSTA_COMPLETA.cad, cpfConfere: "sim" } });
    expect((await enviar(pedido(`/api/formulario/x/enviar`, { method: "POST" }), p(token))).status).toBe(200);
    const evento = await prisma.evento.findFirstOrThrow({ where: { respostaId: id } });
    const payload = evento.payload as { compra: { email: string }; leitura: { secoes: Array<{ linhas: [string, string][] }> } };
    const cadastro = Object.fromEntries(payload.leitura.secoes[0].linhas);
    expect(cadastro["E-mail"]).toBe("c@exemplo.test");
    expect(payload.compra.email).toBe("c@exemplo.test");
    expect(cadastro.Telefone).toBe("(21) 3333-4444");
  });
});

describe("pasta: link curto", () => {
  it("o link novo é curto e o antigo, de 43 caracteres, continua abrindo", async () => {
    const { token, id } = await novoFormulario();
    expect(token).toHaveLength(17);
    expect((await abrir(pedido(`/api/formulario/x`), p(token.toUpperCase()))).status).toBe(200);
    const antigo = "A".repeat(43);
    await mudarConvite(id, { tokenHash: createHash("sha256").update(antigo).digest("hex") });
    expect((await abrir(pedido(`/api/formulario/x`), p(antigo))).status).toBe(200);
    expect((await abrir(pedido(`/api/formulario/x`), p(token))).status).toBe(404);
  });
});


describe("pasta: rastreio do link", () => {
  const item = async (id: string) => {
    admin.negar = false;
    const achado = (await (await listar(pedido("/api/formularios"))).json()).formularios.find((f: { id: string }) => f.id === id);
    admin.negar = true;
    return achado;
  };
  // Quem abre o link é a cliente, sem login no painel; o formulário nasce pela Ester, logada.
  beforeEach(() => {
    admin.negar = true;
  });
  const novoFormulario = async () => {
    admin.negar = false;
    const criado = await novoFormularioDoPainel();
    admin.negar = true;
    return criado;
  };

  it("a Ester logada abrindo o link não conta como acesso da cliente", async () => {
    const { token, id } = await novoFormulario();
    admin.negar = false;
    expect((await abrir(pedido(`/api/formulario/x`), p(token))).status).toBe(200);
    expect((await linha(id)).convite).toMatchObject({ abertoEm: null, ultimoAcessoEm: null });
  });

  it("mostra se abriu, o último acesso e onde parou", async () => {
    const { token, id } = await novoFormulario();
    expect(await item(id)).toMatchObject({ situacao: "Não abriu", abertoEm: null, ultimoAcessoEm: null, parouEm: null });

    expect((await abrir(pedido(`/api/formulario/x`), p(token))).status).toBe(200);
    const aberto = await item(id);
    expect(aberto).toMatchObject({ situacao: "Preenchendo", parouEm: "Cadastro" });
    expect(aberto.abertoEm).toBeTruthy();
    expect(aberto.ultimoAcessoEm).toBe(aberto.abertoEm);

    // Salvar o rascunho também conta como acesso.
    expect((await salvar(pedido(`/api/formulario/x`, { method: "PUT", ...json({ resposta: { step: 3 } }) }), p(token))).status).toBe(200);
    const salvo = await item(id);
    expect(salvo.parouEm).toBe("Serviços");
    expect(new Date(salvo.ultimoAcessoEm).getTime()).toBeGreaterThanOrEqual(new Date(aberto.ultimoAcessoEm).getTime());

    // Abrir de novo logo em seguida não regrava; depois de 5 minutos, sim. A primeira abertura fica.
    const gravado = async () => (await linha(id)).convite.ultimoAcessoEm as Date;
    const antes = await gravado();
    await abrir(pedido(`/api/formulario/x`), p(token));
    expect((await gravado()).getTime()).toBe(antes.getTime());
    await mudarConvite(id, { ultimoAcessoEm: new Date(Date.now() - 10 * 60_000) });
    await abrir(pedido(`/api/formulario/x`), p(token));
    expect((await gravado()).getTime()).toBeGreaterThan(Date.now() - 60_000);
    expect((await item(id)).abertoEm).toBe(aberto.abertoEm);
  });

  it("link de antes do rastreio, com rascunho salvo, conta como aberto", async () => {
    const { token, id } = await novoFormulario();
    expect((await salvar(pedido(`/api/formulario/x`, { method: "PUT", ...json({ resposta: { step: 1 } }) }), p(token))).status).toBe(200);
    await mudarConvite(id, { abertoEm: null, ultimoAcessoEm: null });
    expect(await item(id)).toMatchObject({ situacao: "Preenchendo", parouEm: "Quem atende" });
    expect((await item(id)).ultimoAcessoEm).toBeTruthy();
  });
});

describe("pasta: link fixo (/pasta)", () => {
  const CNPJ = "11.222.333/0001-81";
  const comecar = (corpo: Record<string, unknown>, ip?: string) =>
    comecarRota(pedido("/api/pasta", { method: "POST", body: JSON.stringify(corpo), headers: { "content-type": "application/json", ...(ip ? { "x-forwarded-for": ip } : {}) } }));
  const dados = { nome: "Cliente do Link", email: "Cliente@Exemplo.test" };
  const respostaDo = async (codigo: string) => {
    const r = await prisma.resposta.findFirst({ where: { convite: { is: { tokenHash: hashToken(codigo) } } }, include: { convite: true } });
    return { ...r!, convite: r!.convite! };
  };
  const mandar = (token: string) => enviar(pedido(`/api/formulario/x/enviar`, { method: "POST" }), p(token));
  const confirmar = (id: string, venda = "") => confirmarVenda(pedido(`/api/formularios/${id}/venda`, { method: "POST", ...json({ venda }) }), { params: { id } });
  const COM_CPF = { ...RESPOSTA_COMPLETA, cad: { ...RESPOSTA_COMPLETA.cad, cpfConfere: "sim" } };

  it("pelo CPF: cria o formulário com o CPF cifrado; o mesmo CPF não abre outro", async () => {
    const res = await comecar({ ...dados, documento: "529.982.247-25" });
    expect(res.status).toBe(201);
    const { codigo } = await res.json();
    const r = await respostaDo(codigo);
    expect(r.convite).toMatchObject({ origem: "link-fixo", nome: "Cliente do Link", email: "cliente@exemplo.test", refExterna: null, cpfHash: hashCpf("52998224725") });
    expect(JSON.stringify(r)).not.toContain("52998224725");
    const vista = await (await abrir(pedido(`/api/formulario/x`), p(codigo))).json();
    expect(vista.compra).toMatchObject({ fixo: true, temCpf: true, temEmail: true });

    // Fechou e voltou com o mesmo e-mail e CPF: cai no formulário dela.
    const volta = await comecar({ ...dados, email: "cliente@exemplo.test", documento: "52998224725" });
    expect(volta.status).toBe(200);
    expect((await volta.json()).codigo).toBe(codigo);
    // Mesmo CPF com outro e-mail: não abre o dela.
    const repetido = await comecar({ ...dados, email: "outra@exemplo.test", documento: "52998224725" });
    expect(repetido.status).toBe(409);
    expect((await repetido.json()).error).toContain("WhatsApp");
    // Formulário criado pela Ester com o mesmo CPF também conta.
    await prisma.convite.updateMany({ data: { revogadoEm: new Date() } });
    expect((await comecar({ ...dados, documento: "529.982.247-25" })).status).toBe(201);
    expect((await criar(pedido("/api/formularios", { method: "POST", ...json({ nome: "Outra", cpf: "111.444.777-35" }) }))).status).toBe(201);
    expect((await comecar({ ...dados, documento: CPF_DA_CLIENTE })).status).toBe(409);
  });

  it("pelo CNPJ: a resposta já nasce com o CNPJ; o mesmo CNPJ não abre outro e o CPF depois também não repete", async () => {
    const res = await comecar({ ...dados, documento: CNPJ });
    expect(res.status).toBe(201);
    const { codigo } = await res.json();
    const r = await respostaDo(codigo);
    expect((r.dados as { cad: { cnpj: string } }).cad.cnpj).toBe("11222333000181");
    expect(r.convite.cpfHash).toBeNull();
    expect((await (await abrir(pedido(`/api/formulario/x`), p(codigo))).json()).compra).toMatchObject({ temCpf: false, fixo: true });
    const volta = await comecar({ ...dados, documento: "11222333000181" });
    expect(volta.status).toBe(200);
    expect((await volta.json()).codigo).toBe(codigo);
    expect((await comecar({ ...dados, email: "outra@exemplo.test", documento: "11222333000181" })).status).toBe(409);

    // O CPF que ela informa depois não pode ser de outro formulário.
    await criar(pedido("/api/formularios", { method: "POST", ...json({ nome: "Outra", cpf: CPF_DA_CLIENTE }) }));
    expect((await informarCpf(codigo)).status).toBe(409);
    expect((await informarCpf(codigo, "529.982.247-25")).status).toBe(200);
  });

  it("recusa nome, e-mail ou documento inválido, e limita por IP", async () => {
    expect((await comecar({ ...dados, nome: "A", documento: CPF_DA_CLIENTE })).status).toBe(400);
    expect((await comecar({ ...dados, email: "cliente", documento: CPF_DA_CLIENTE })).status).toBe(400);
    expect((await comecar({ ...dados, documento: "111.111.111-11" })).status).toBe(400);
    expect((await comecar({ ...dados, documento: "11.222.333/0001-00" })).status).toBe(400);
    expect((await comecar({ ...dados, documento: "123" })).status).toBe(400);
    expect(await prisma.convite.count()).toBe(0);
    const ip = "10.9.9.9";
    for (let i = 0; i < 5; i++) expect((await comecar({ ...dados, documento: "123" }, ip)).status).toBe(400);
    expect((await comecar({ ...dados, documento: CPF_DA_CLIENTE }, ip)).status).toBe(429);
  });

  it("passou do teto do dia, pede para falar no WhatsApp", async () => {
    const { id: formularioId } = await prisma.formulario.findUniqueOrThrow({ where: { slug: "pasta-personalizada" } }).catch(async () => {
      await criar(pedido("/api/formularios", { method: "POST", ...json({ nome: "Semente" }) }));
      return prisma.formulario.findUniqueOrThrow({ where: { slug: "pasta-personalizada" } });
    });
    await prisma.convite.createMany({ data: Array.from({ length: 30 }, (_, i) => ({ tokenHash: `teto-${i}`, formularioId, origem: "link-fixo" })) });
    const res = await comecar({ ...dados, documento: CPF_DA_CLIENTE });
    expect(res.status).toBe(429);
    expect((await res.json()).error).toContain("WhatsApp");
  });

  it("sem venda, o envio fica parado até a Ester confirmar o pagamento", async () => {
    const { codigo } = await (await comecar({ ...dados, documento: "529.982.247-25" })).json();
    const { id } = await respostaDo(codigo);
    await prontoParaEnviar(codigo, COM_CPF);
    expect((await mandar(codigo)).status).toBe(200);
    expect((await prisma.evento.findFirstOrThrow({ where: { respostaId: id } })).situacao).toBe("aguardando_venda");
    expect((await (await abrirInterno(pedido(`/api/formularios/${id}`), { params: { id } })).json()).semVenda).toBe(true);

    vi.stubEnv("PASTAVISA_URL", "https://pastavisa.test");
    vi.stubEnv("PASTAVISA_INTEGRACAO_CHAVE", "chave-de-teste");
    const fetcher = vi.fn(async () => new Response("{}", { status: 201 }));
    await entregarFila(fetcher as unknown as typeof fetch);
    expect(fetcher).not.toHaveBeenCalled();

    admin.negar = true;
    expect((await confirmar(id)).status).toBe(403);
    admin.negar = false;
    vi.stubEnv("PASTAVISA_URL", "");
    expect((await confirmar(id)).status).toBe(200);
    expect((await respostaDo(codigo)).convite.refExterna).toBe(`confirmado-${id}`);
    expect((await prisma.evento.findFirstOrThrow({ where: { respostaId: id } })).situacao).toBe("pendente");
    expect((await confirmar(id)).status).toBe(409);
  });

  it("liga sozinho à venda paga do ERP quando o e-mail bate com uma venda só, por node:https", async () => {
    vi.stubEnv("ERP_URL", "https://erp.test/");
    vi.stubEnv("ERP_CHAVE", "tv_secret_teste");
    const chamadas: string[] = [];
    let itens = [
      { id: "venda-1", status: "paga", email: "cliente@exemplo.test", versao: "Impressa colorida + digital" },
      { id: "venda-2", status: "reembolsada", email: "cliente@exemplo.test", versao: "Pasta digital" },
      { id: "venda-3", status: "paga", email: "outra@exemplo.test", versao: "Pasta digital" },
    ];
    // O ERP recusa o fetch do Node (Sec-Fetch-Mode); o FichaVISA não pode usar fetch para ele.
    const fetchProibido = vi.fn();
    vi.stubGlobal("fetch", fetchProibido);
    const pedir = vi.spyOn(transporteErp, "pedir").mockImplementation(async (url, metodo, headers) => {
      chamadas.push(`${metodo} ${url}`);
      expect(headers.Authorization).toBe("Bearer tv_secret_teste");
      const email = new URL(url).searchParams.get("email");
      return email !== null ? { status: 200, corpo: JSON.stringify({ itens: itens.filter((v) => v.email === email) }) } : { status: 204, corpo: "" };
    });
    try {
      const { codigo } = await (await comecar({ ...dados, documento: "529.982.247-25" })).json();
      expect((await respostaDo(codigo)).convite).toMatchObject({ refExterna: "venda-1", produto: "Impressa colorida + digital" });
      expect(chamadas).toContain("GET https://erp.test/api/integracao/pastas?email=cliente%40exemplo.test");
      expect(chamadas).toContain("POST https://erp.test/api/integracao/pastas/venda-1/enviado");

      // Duas vendas pagas no mesmo e-mail: não adivinha, fica para a Ester.
      itens = [
        { id: "venda-4", status: "paga", email: "dupla@exemplo.test", versao: "Pasta digital" },
        { id: "venda-5", status: "paga", email: "dupla@exemplo.test", versao: "Pasta digital" },
      ];
      const outro = await (await comecar({ ...dados, email: "dupla@exemplo.test", documento: CNPJ })).json();
      expect((await respostaDo(outro.codigo)).convite.refExterna).toBeNull();

      // A cliente começou antes de a venda chegar ao ERP: abrir a lista do painel liga depois.
      itens = [];
      const cedo = await (await comecar({ ...dados, email: "cedo@exemplo.test", documento: "111.444.777-35" })).json();
      expect((await respostaDo(cedo.codigo)).convite.refExterna).toBeNull();
      itens = [{ id: "venda-6", status: "paga", email: "cedo@exemplo.test", versao: "Pasta digital" }];
      const lista = (await (await listar(pedido("/api/formularios"))).json()).formularios as Array<{ id: string; semVenda: boolean }>;
      const idCedo = (await respostaDo(cedo.codigo)).id;
      const daCedo = lista.find((f) => f.id === idCedo);
      expect(daCedo?.semVenda).toBe(false);
      expect((await respostaDo(cedo.codigo)).convite.refExterna).toBe("venda-6");
      expect(fetchProibido).not.toHaveBeenCalledWith(expect.stringContaining("erp.test"), expect.anything());
    } finally {
      pedir.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("no envio, CNPJ que já está em outro formulário é recusado", async () => {
    const primeiro = await (await comecar({ ...dados, documento: CNPJ })).json();
    const segundo = await (await comecar({ ...dados, email: "b@exemplo.test", documento: "529.982.247-25" })).json();
    // O segundo troca o CNPJ para o do primeiro no meio do formulário.
    await prontoParaEnviar(segundo.codigo, { ...COM_CPF, cad: { ...COM_CPF.cad, cnpj: "11222333000181" } });
    const res = await mandar(segundo.codigo);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("CNPJ");
    expect(primeiro.codigo).toBeTruthy();
  });

  it("alimentação (PV-045): link, lista e envio da Ana, separados da pasta da Ester", async () => {
    const res = await comecar({ ...dados, documento: CNPJ, pasta: "alimentacao" });
    expect(res.status).toBe(201);
    const { codigo } = await res.json();
    const r = await respostaDo(codigo);
    expect((r.dados as { cad: { ativ: string } }).cad.ativ).toBe("Serviço de alimentação");
    const form = await prisma.formulario.findUnique({ where: { id: r.formularioId }, include: { consultora: true } });
    expect(form).toMatchObject({ slug: "pasta-alimentacao", especial: "pasta-personalizada" });
    expect(form!.consultora!.slug).toBe("ana-roberta");

    // A mesma cliente pode comprar as duas pastas; dentro da pasta da Ana o CNPJ não repete.
    expect((await comecar({ ...dados, documento: CNPJ })).status).toBe(201);
    expect((await comecar({ ...dados, email: "outra@exemplo.test", documento: CNPJ, pasta: "alimentacao" })).status).toBe(409);

    const daAna = (await (await listar(pedido("/api/formularios?pasta=alimentacao"))).json()).formularios as { id: string }[];
    const daEster = (await (await listar(pedido("/api/formularios"))).json()).formularios as { id: string }[];
    expect(daAna.map((f) => f.id)).toEqual([r.id]);
    expect(daEster.map((f) => f.id)).not.toContain(r.id);

    // Pelo painel da Ana, o link também nasce na pasta dela.
    const pelaAna = await (await criar(pedido("/api/formularios", { method: "POST", ...json({ nome: "Outra", pasta: "alimentacao" }) }))).json();
    expect((await respostaDo(pelaAna.link.split("/pasta/")[1])).formularioId).toBe(r.formularioId);

    // O PastaVISA recebe o nome do formulário da Ana.
    expect(payloadDaPasta(r, [], new Date()).formulario).toBe("pasta-alimentacao");
  });
});

describe("painel: baixar o envio em PDF e em zip", () => {
  it("só administradora pede a lista; vem com pasta por campo, link de leitura e sem caminho do Storage", async () => {
    const { id, token } = await novoFormulario("Clínica: Bela/Pele");
    await mandarArquivo(token, "espaco", "image/jpeg", "sala.jpg");
    await mandarArquivo(token, "espaco", "image/jpeg", "recepção?.jpeg");
    await mandarArquivo(token, "projeto", "application/pdf", "planta");
    await mandarArquivo(token, "logo", "image/png", "logo.png");

    admin.negar = true;
    expect((await pacote(pedido(`/api/formularios/${id}/pacote`), { params: { id } })).status).toBe(403);
    admin.negar = false;
    expect((await pacote(pedido(`/api/formularios/x/pacote`), { params: { id: "x" } })).status).toBe(404);

    // Referência de outra resposta enfiada no banco não sai na lista.
    const l = await linha(id);
    const arquivos = l.arquivos as Record<string, Array<Record<string, unknown>>>;
    arquivos.logo.push({ ...arquivos.logo[0], ref: "supabase://pasta-visa/storage/formularios/outra/logo/x.png", nome: "intruso.png" });
    await mudar(id, { arquivos });

    const res = await pacote(pedido(`/api/formularios/${id}/pacote`), { params: { id } });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    const p = await res.json();
    expect(p.nome).toBe("Envio - Clínica - Bela_Pele");
    expect(p.arquivos.map((a: { caminho: string }) => a.caminho)).toEqual([
      "01 Fotos do espaço/01 sala.jpg",
      "01 Fotos do espaço/02 recepção_.jpeg",
      "02 Projeto/01 planta.pdf",
      "03 Logo/01 logo.png",
    ]);
    expect(p.arquivos[0]).toMatchObject({ chave: "espaco", titulo: "Fotos do espaço", indice: 0, tipo: "image/jpeg" });
    expect(p.arquivos[0].url).toMatch(/^https:\/\/supabase\.test\/assinado\//);
    const texto = JSON.stringify(p);
    for (const segredo of ["supabase://", "intruso", token]) expect(texto).not.toContain(segredo);
  });

  it("sem link assinado (arquivo no computador), o link é a rota de arquivo por posição", async () => {
    const { id, token } = await novoFormulario();
    await mandarArquivo(token, "logo");
    storage.existentes.clear();
    const p = await (await pacote(pedido(`/api/formularios/${id}/pacote`), { params: { id } })).json();
    expect(p.arquivos[0].url).toBe(`/api/formularios/${id}/arquivo?chave=logo&i=0`);
  });

  it("o PDF junta respostas, fotos e o PDF da cliente; foto quebrada, PDF com defeito e emoji não derrubam", async () => {
    // JPEG de 1 x 1 e um PDF de 2 páginas.
    const jpeg = Buffer.from("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=", "base64");
    const outro = await PDFDocument.create();
    outro.addPage();
    outro.addPage();
    const bytes = await montarPdf({
      titulo: "Formulário: Cliente 😀 → teste",
      geradoEm: "03/12/2026 10:00",
      resumo: [["CPF da compra", "***.***.*47-**"]],
      pendencias: [{ texto: "Falta a foto da fachada.", bloqueia: true }],
      secoes: [{ titulo: "Estrutura", linhas: [["Descrição da cliente", `Sala com maca ✅\n${"palavra".repeat(80)}`]] }],
      arquivos: [
        { grupo: "Fotos do espaço", nome: "sala.jpg", tipo: "imagem", jpeg },
        { grupo: "Fotos do espaço", nome: "quebrada.jpg", tipo: "imagem", jpeg: new Uint8Array([1, 2, 3]) },
        { grupo: "Projeto", nome: "planta.pdf", tipo: "pdf", bytes: await outro.save() },
        { grupo: "Projeto", nome: "ruim.pdf", tipo: "pdf", bytes: new Uint8Array([1, 2, 3]) },
        { grupo: "Termos da própria cliente", nome: "termo.docx", tipo: "outro", motivo: "arquivo do Word, só no zip" },
      ],
    });
    const lido = await PDFDocument.load(bytes);
    // 1 de respostas com as fotos em mosaico + 1 de aviso do projeto + 2 do projeto + 1 do PDF ruim.
    expect(lido.getPageCount()).toBe(5);
    expect(textoParaPdf("Ação → ok 😀 “aspas”")).toBe("Ação  ok  “aspas”");
  });

  it("nome de pasta e arquivo do zip que o Windows aceita", () => {
    expect(nomeSeguro('a<b>c:d"e/f\\g|h?i*j. ')).toBe("a_b_c - d_e_f_g_h_i_j");
    expect(nomeSeguro("...")).toBe("arquivo");
    const [caminhos] = caminhosNoZip([{ chave: "etx", titulo: "Etiqueta: Laser", arquivos: [{ indice: 0, nome: "foto", tipo: "image/heic", tamanho: 1, em: "" }] }]);
    expect(caminhos).toEqual(["01 Etiqueta - Laser/01 foto.heic"]);
  });
});

describe("pasta: link guardado e apagar (painel)", () => {
  const ficha = async (id: string) => (await abrirInterno(pedido(`/api/formularios/${id}`), { params: { id } })).json();

  it("a ficha devolve o mesmo link que a cliente recebeu, sem o código em claro no banco", async () => {
    const { token, id } = await novoFormulario();
    expect((await ficha(id)).link).toBe(`/pasta/${token}`);
    expect(JSON.stringify(await linha(id))).not.toContain(token);
    expect(lerCodigo((await linha(id)).convite.tokenCifrado, "outro-segredo")).toBeNull();
  });

  it("depois de gerar outro, a ficha mostra o novo; vencido ou sem cópia, nenhum", async () => {
    const { id } = await novoFormulario();
    const novo = (await (await novoLink(pedido(`/api/formularios/${id}/link`, { method: "POST" }), { params: { id } })).json()).link.split("/pasta/")[1];
    expect((await ficha(id)).link).toBe(`/pasta/${novo}`);
    await mudarConvite(id, { expiraEm: new Date(Date.now() - 1000) });
    expect((await ficha(id)).link).toBeNull();
    await mudarConvite(id, { expiraEm: new Date(Date.now() + 60_000), tokenCifrado: null });
    expect((await ficha(id)).link).toBeNull();
  });

  it("apaga de vez: arquivos, fila, resposta e link", async () => {
    const { token, id } = await novoFormulario();
    expect((await mandarArquivo(token, "logo")).status).toBe(200);
    const ref = (await linha(id)).arquivos as Record<string, Array<{ ref: string }>>;
    await prisma.evento.create({ data: { tipo: "teste", respostaId: id, destino: "pastavisa", payload: {} } });
    vi.mocked(apagarDeVerdade).mockClear();

    admin.negar = true;
    expect((await apagarFormulario(pedido(`/api/formularios/${id}`, { method: "DELETE" }), { params: { id } })).status).toBe(403);
    admin.negar = false;
    expect((await apagarFormulario(pedido(`/api/formularios/${id}`, { method: "DELETE" }), { params: { id } })).status).toBe(200);

    expect(vi.mocked(apagarDeVerdade).mock.calls.map((c) => c[0])).toEqual([ref.logo[0].ref]);
    expect(await prisma.resposta.count()).toBe(0);
    expect(await prisma.convite.count()).toBe(0);
    expect(await prisma.evento.count()).toBe(0);
    expect((await abrir(pedido(`/api/formulario/x`), p(token))).status).toBe(404);
    expect((await apagarFormulario(pedido(`/api/formularios/${id}`, { method: "DELETE" }), { params: { id } })).status).toBe(404);
  });

  it("se o arquivo não sai do Storage, nada mais é apagado", async () => {
    const { token, id } = await novoFormulario();
    expect((await mandarArquivo(token, "logo")).status).toBe(200);
    vi.mocked(apagarDeVerdade).mockRejectedValueOnce(new Error("falhou"));
    expect((await apagarFormulario(pedido(`/api/formularios/${id}`, { method: "DELETE" }), { params: { id } })).status).toBe(500);
    expect(await prisma.resposta.count()).toBe(1);
  });
});

describe("pasta: aviso ao portal do InspecVISA", () => {
  const rede = vi.fn();
  const avisos = () => rede.mock.calls.filter(([url]) => String(url).endsWith("/rpc/sanitary_folder_notify")).map(([, init]) => JSON.parse(init.body).p_folders);
  const ultimo = async (stage: string) =>
    vi.waitFor(() => {
      expect(avisos().at(-1)?.[0]).toMatchObject({ source: "fichavisa", stage });
      return avisos().at(-1)![0] as Record<string, unknown>;
    });
  beforeEach(() => {
    rede.mockReset().mockImplementation(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", rede);
    vi.stubEnv("INSPECVISA_SUPABASE_URL", "https://inspecvisa.test");
    vi.stubEnv("INSPECVISA_SUPABASE_ANON_KEY", "publica");
    vi.stubEnv("INSPECVISA_CHAVE_CONSULTA", "chave");
    return () => void vi.unstubAllGlobals();
  });

  it("conta quando o link nasce, quando a cliente abre, envia e volta a corrigir", async () => {
    const { token, id } = await novoFormulario();
    expect(await ultimo("espera")).toEqual({ source: "fichavisa", external_id: id, stage: "espera", name: "Cliente da compra", email: "c@exemplo.test", document: null });

    admin.negar = true;
    await abrir(pedido(`/api/formulario/${token}`), p(token));
    await ultimo("preenchendo");
    const antes = avisos().length;
    await abrir(pedido(`/api/formulario/${token}`), p(token));
    expect(avisos().length).toBe(antes);

    await prontoParaEnviar(token);
    expect((await enviar(pedido(`/api/formulario/${token}/enviar`, { method: "POST" }), p(token))).status).toBe(200);
    // Das respostas só vai o CNPJ, que liga o formulário ao cliente.
    expect(Object.keys(await ultimo("enviado")).sort()).toEqual(["document", "email", "external_id", "name", "source", "stage"]);

    await liberar(pedido(`/api/formulario/${token}/liberar`, { method: "POST" }), p(token));
    await ultimo("preenchendo");
  });

  it("abrir a lista do painel manda todas de novo, e o InspecVISA fora do ar não atrapalha", async () => {
    await novoFormulario("Uma");
    await novoFormulario("Outra");
    await vi.waitFor(() => expect(avisos().length).toBe(2));
    rede.mockClear();
    expect((await listar(pedido("/api/formularios"))).status).toBe(200);
    await vi.waitFor(() => expect(avisos().at(-1)).toHaveLength(2));

    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    rede.mockRejectedValue(new Error("fora do ar"));
    expect((await listar(pedido("/api/formularios"))).status).toBe(200);
    await vi.waitFor(() => expect(log.mock.calls.flat().join()).toContain("aviso-portal"));
    log.mockRestore();
  });
});
