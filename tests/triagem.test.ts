/**
 * Triagens (04/12/2026): link fixo, motor genérico com código curto, página inicial, lista e ficha
 * do painel. SQLite de verdade (prisma/teste.db); o login é simulado.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const admin = vi.hoisted(() => ({ negar: false }));
vi.mock("@/lib/auth/authorization", () => ({
  requireAdmin: vi.fn(async () => (admin.negar ? new Response(JSON.stringify({ error: "Sem permissão." }), { status: 403 }) : null)),
}));

import { prisma } from "@/lib/prisma";
import { POST as comecar } from "@/app/api/triagem/[link]/route";
import { GET as abrir, PUT as salvar } from "@/app/api/f/[token]/route";
import { POST as enviar } from "@/app/api/f/[token]/enviar/route";
import { DELETE as apagarArquivo, POST as subirArquivo } from "@/app/api/f/[token]/arquivo/route";
import { GET as abrirArquivo } from "@/app/api/formularios/r/[id]/arquivo/route";
import { GET as pacoteDaTriagem } from "@/app/api/formularios/r/[id]/pacote/route";
import { GET as inicio } from "@/app/api/formularios/inicio/route";
import { GET as lista } from "@/app/api/formularios/f/[slug]/route";
import { DELETE as apagarTriagem, GET as ficha } from "@/app/api/formularios/r/[id]/route";
import { POST as outroLink } from "@/app/api/formularios/r/[id]/link/route";
import { POST as liberar } from "@/app/api/formularios/r/[id]/liberar/route";
import { CATALOGO } from "@/lib/catalogo";
import { definicaoSchema } from "@/lib/definicao";

const BASE = "https://formularios.test";
let ip = 0;
const pedido = (caminho: string, init: { method?: string; body?: string } = {}) =>
  new NextRequest(`${BASE}${caminho}`, { ...init, headers: { "x-forwarded-for": `10.1.0.${++ip % 250}`, "content-type": "application/json" } });
const t = (token: string) => ({ params: { token } });

async function limpar() {
  await prisma.evento.deleteMany();
  await prisma.resposta.deleteMany();
  await prisma.convite.deleteMany();
  await prisma.formularioVersao.deleteMany();
  await prisma.formulario.deleteMany();
}

async function novaTriagem(link = "consultoria-360", email = "dona@clinica.test") {
  const res = await comecar(pedido(`/api/triagem/${link}`, { method: "POST", body: JSON.stringify({ nome: "Dona da Clínica", email }) }), { params: { link } });
  return { res, codigo: ((await res.clone().json()) as { codigo?: string }).codigo };
}

const RESPOSTA_360 = {
  ondeViu: "Indicação",
  nome: "Dona da Clínica",
  email: "dona@clinica.test",
  telefone: "(21) 99999-9999",
  cargo: "Proprietário(a) ou sócio(a)",
  atividade: "Clínica ou centro de estética",
  situacao: "Já funciono",
  _naoSei: ["cnpj", "razao"],
  repNome: "Maria da Silva",
  repRg: "12.345.678-9 DETRAN RJ",
  municipio: "Niterói, RJ",
  servicos: "Limpeza de pele",
  profissionais: "Biomedicina",
  invasivosTipo: ["Não tenho procedimento invasivo"],
  aparelhos: ["Nenhum"],
  esterilizacao: "Não, porque não preciso",
  alvara: "Sim",
  rt: "Sim",
  documentos: "Em elaboração",
  fiscalizacao: "Não",
  local: "Uma sala e recepção",
  objetivos: ["Melhorar o serviço"],
};

beforeEach(async () => {
  await limpar();
  admin.negar = false;
});

describe("triagem: modelos", () => {
  it("cada modelo do catálogo é uma definição válida", () => {
    for (const item of CATALOGO.filter((i) => i.modelo)) expect(() => definicaoSchema.parse(item.modelo)).not.toThrow();
  });
});

describe("triagem: link fixo", () => {
  beforeEach(() => {
    vi.stubEnv("FORMULARIOS_SEGREDO", "segredo-so-dos-testes");
  });

  it("abre o formulário com nome e e-mail e devolve o código curto", async () => {
    const { res, codigo } = await novaTriagem();
    expect(res.status).toBe(201);
    expect(codigo).toMatch(/^[2-9a-hjkmnp-z]{5}-[2-9a-hjkmnp-z]{5}-[2-9a-hjkmnp-z]{5}$/);
    const visao = await (await abrir(pedido(`/api/f/${codigo}`), t(codigo!.toUpperCase()))).json();
    expect(visao.dados).toMatchObject({ nome: "Dona da Clínica", email: "dona@clinica.test" });
    expect(visao.definicao.titulo).toBe("Diagnóstico inicial");
  });

  it("recusa link que não existe, nome curto e e-mail errado; o mesmo e-mail reabre o dela", async () => {
    expect((await comecar(pedido("/api/triagem/pasta", { method: "POST", body: "{}" }), { params: { link: "pasta" } })).status).toBe(404);
    const ruim = (corpo: object) => comecar(pedido("/api/triagem/vistoria", { method: "POST", body: JSON.stringify(corpo) }), { params: { link: "vistoria" } });
    expect((await ruim({ nome: "Jo", email: "a@b.com" })).status).toBe(400);
    expect((await ruim({ nome: "Joana Silva", email: "joana" })).status).toBe(400);
    const primeira = await novaTriagem("vistoria");
    expect(primeira.res.status).toBe(201);
    const deNovo = await novaTriagem("vistoria", "DONA@clinica.test");
    expect(deNovo.res.status).toBe(200);
    expect(deNovo.codigo).toBe(primeira.codigo);
    expect(await prisma.convite.count()).toBe(1);
    // O mesmo e-mail pode começar a triagem do outro serviço.
    expect((await novaTriagem("consultoria-360")).res.status).toBe(201);
    const servicos = await prisma.convite.findMany({ select: { produto: true }, orderBy: { produto: "asc" } });
    expect(servicos.map((c) => c.produto)).toEqual(["Consultoria 360º", "Vistoria"]);
  });

  it("depois de enviar, o mesmo e-mail abre o dela só para leitura; link trocado no painel abre o novo", async () => {
    const { codigo } = await novaTriagem();
    const conv = await prisma.convite.findFirstOrThrow();
    await prisma.resposta.create({ data: { formularioId: conv.formularioId, versaoId: (await prisma.formularioVersao.findFirstOrThrow()).id, conviteId: conv.id, dados: { telefone: "(21) 98888-7777" }, estado: "enviada", enviadaEm: new Date() } });
    const volta = await novaTriagem();
    expect(volta.res.status).toBe(200);
    expect(volta.codigo).toBe(codigo);

    // Só leitura: não salva, não manda nem apaga arquivo, e enviar de novo não cria outro evento.
    const salvo = await salvar(pedido(`/api/f/${codigo}`, { method: "PUT", body: JSON.stringify({ dados: { telefone: "trocado" }, versaoDados: 0 }) }), t(codigo!));
    expect(salvo.status).toBe(409);
    expect((await salvo.json()).enviada).toBe(true);
    const arquivo = new FormData();
    arquivo.append("chave", "intimacao");
    arquivo.append("arquivo", new File(["x"], "a.pdf", { type: "application/pdf" }));
    expect((await subirArquivo(new NextRequest(`${BASE}/api/f/${codigo}/arquivo`, { method: "POST", body: arquivo }), t(codigo!))).status).toBe(409);
    expect((await apagarArquivo(new NextRequest(`${BASE}/api/f/${codigo}/arquivo`, { method: "DELETE", body: JSON.stringify({ chave: "intimacao", indice: 0, nome: "a.pdf" }) }), t(codigo!))).status).toBe(409);
    expect((await enviar(pedido(`/api/f/${codigo}/enviar`, { method: "POST" }), t(codigo!))).status).toBe(200);
    expect(await prisma.evento.count()).toBe(0);
    const r = await prisma.resposta.findFirstOrThrow();
    expect(r.estado).toBe("enviada");
    expect(r.dados).toMatchObject({ telefone: "(21) 98888-7777" });

    await prisma.resposta.deleteMany();
    const novo = (await (await outroLink(pedido(`/api/formularios/r/${conv.id}/link`, { method: "POST" }), { params: { id: conv.id } })).json()).link.split("/f/")[1];
    const pelaNova = await novaTriagem();
    expect(pelaNova.codigo).toBe(novo);
    expect(pelaNova.codigo).not.toBe(codigo);
  });

  it("o painel libera o enviado para corrigir; ela salva e envia de novo pelo mesmo link", async () => {
    const { codigo } = await novaTriagem();
    const conv = await prisma.convite.findFirstOrThrow();
    const sim = (id = conv.id) => liberar(new Request(`${BASE}/x`, { method: "POST" }), { params: { id } });
    // Sem resposta enviada não há o que liberar.
    expect((await sim()).status).toBe(409);
    await prisma.resposta.create({ data: { formularioId: conv.formularioId, versaoId: (await prisma.formularioVersao.findFirstOrThrow()).id, conviteId: conv.id, dados: { telefone: "(21) 98888-7777" }, estado: "enviada", enviadaEm: new Date() } });
    const corrigir = () => salvar(pedido(`/api/f/${codigo}`, { method: "PUT", body: JSON.stringify({ dados: { telefone: "(21) 97777-6666" }, versaoDados: 0 }) }), t(codigo!));
    expect((await corrigir()).status).toBe(409);

    admin.negar = true;
    expect((await sim()).status).toBe(403);
    admin.negar = false;
    expect((await sim("nao-existe")).status).toBe(404);
    expect((await sim()).status).toBe(200);
    expect((await sim()).status).toBe(409);

    expect((await corrigir()).status).toBe(200);
    const r = await prisma.resposta.findFirstOrThrow();
    expect(r).toMatchObject({ estado: "parcial", dados: { telefone: "(21) 97777-6666" } });
    expect(r.enviadaEm).not.toBeNull();
  });
});

describe("triagem: painel", () => {
  it("página inicial mostra os formulários com os números; lista e ficha mostram o andamento", async () => {
    const { codigo } = await novaTriagem();
    const outro = await novaTriagem("consultoria-360", "outra@clinica.test");
    expect((await salvar(pedido(`/api/f/x`, { method: "PUT", body: JSON.stringify({ dados: RESPOSTA_360, etapa: 5, versaoDados: 0 }) }), t(codigo!))).status).toBe(200);
    const enviado = await enviar(pedido(`/api/f/x/enviar`, { method: "POST" }), t(codigo!));
    expect(enviado.status).toBe(200);

    const cartoes = (await (await inicio()).json()).formularios;
    expect(cartoes.map((c: { slug: string }) => c.slug)).toEqual(["diagnostico-sanitario", "diagnostico-inicial", "pasta-personalizada", "diagnostico-sanitario-alimentacao", "diagnostico-alimentacao", "pasta-alimentacao", "triagem-farmaceutica"]);
    expect(cartoes.map((c: { area: string }) => c.area)).toEqual(["saude", "saude", "saude", "alimentos", "alimentos", "alimentos", "farmacia"]);
    expect(new Set(cartoes.map((c: { nome: string }) => c.nome)).size).toBe(7);
    expect(cartoes[1]).toMatchObject({ total: 2, enviados: 1, preenchendo: 1 });
    expect(cartoes[1].links.map((l: { caminho: string }) => l.caminho)).toEqual(["/triagem/vistoria", "/triagem/consultoria-360"]);

    const l = await (await lista(new Request(`${BASE}/x`), { params: { slug: "diagnostico-inicial" } })).json();
    const porEmail = Object.fromEntries(l.itens.map((i: { email: string }) => [i.email, i]));
    expect(porEmail["dona@clinica.test"].situacao).toBe("Enviado");
    expect(porEmail["outra@clinica.test"].situacao).toBe("Não abriu");
    admin.negar = true; // a cliente abre sem login
    await abrir(pedido(`/api/f/x`), t(outro.codigo!));
    admin.negar = false;
    const l2 = await (await lista(new Request(`${BASE}/x`), { params: { slug: "diagnostico-inicial" } })).json();
    expect(l2.itens.find((i: { email: string }) => i.email === "outra@clinica.test")).toMatchObject({ situacao: "Preenchendo" });
    expect((await lista(new Request(`${BASE}/x`), { params: { slug: "pasta-personalizada" } })).status).toBe(404);

    const f = await (await ficha(new Request(`${BASE}/x`), { params: { id: porEmail["dona@clinica.test"].id } })).json();
    const titulos = f.secoes.map((s: { titulo: string }) => s.titulo);
    expect(titulos).toContain("Como o seu negócio funciona hoje");
    expect(titulos).not.toContain("Como o novo local vai funcionar");
    expect(titulos).not.toContain("A intimação que você recebeu");
    const empresa = f.secoes.find((s: { titulo: string }) => s.titulo === "Dados da empresa");
    expect(empresa.linhas).toContainEqual(["CNPJ", "Não tem essa informação"]);
    // Pergunta de ILPI não aparece para estética.
    expect(JSON.stringify(f)).not.toContain("Capacidade máxima");
    expect(f.pendencias.filter((p: { bloqueia: boolean }) => p.bloqueia)).toEqual([]);

    admin.negar = true;
    expect((await inicio()).status).toBe(403);
    expect((await lista(new Request(`${BASE}/x`), { params: { slug: "diagnostico-inicial" } })).status).toBe(403);
    expect((await ficha(new Request(`${BASE}/x`), { params: { id: porEmail["dona@clinica.test"].id } })).status).toBe(403);
  });
});

describe("triagem: arquivos", () => {
  const anexo = (chave: string, nome = "intimacao.pdf", tipo = "application/pdf") => {
    const corpo = new FormData();
    corpo.append("chave", chave);
    corpo.append("arquivo", new File([new Uint8Array([37, 80, 68, 70])], nome, { type: tipo }));
    return new NextRequest(`${BASE}/x`, { method: "POST", body: corpo, headers: { "x-forwarded-for": `10.2.0.${++ip % 250}` } });
  };

  it("intimação: o arquivo chega antes do primeiro rascunho, conta na pendência e abre na ficha", async () => {
    const { codigo } = await novaTriagem("vistoria");
    const base = { ...RESPOSTA_360, situacao: "Recebi intimação da Vigilância Sanitária", intimacaoData: "2026-12-01", _naoSei: ["cnpj", "razao", "intimacaoPrazo"] };
    // Campo que não é de arquivo e tipo fora da lista são recusados.
    expect((await subirArquivo(anexo("nome"), t(codigo!))).status).toBe(400);
    expect((await subirArquivo(anexo("intimacaoArquivo", "x.exe", "application/x-msdownload"), t(codigo!))).status).toBe(400);
    expect((await subirArquivo(anexo("intimacaoArquivo"), t(codigo!))).status).toBe(200);
    // A tela que leu versão 0 ainda salva: a resposta criada pelo arquivo não conta como conflito.
    expect((await salvar(pedido(`/api/f/x`, { method: "PUT", body: JSON.stringify({ dados: { ...base, intimacaoArquivo: ["falso.pdf"] }, etapa: 3, versaoDados: 0 }) }), t(codigo!))).status).toBe(200);
    const visao = await (await abrir(pedido(`/api/f/x`), t(codigo!))).json();
    expect(visao.dados.intimacaoArquivo).toEqual(["intimacao.pdf"]);
    expect((await enviar(pedido(`/api/f/x/enviar`, { method: "POST" }), t(codigo!))).status).toBe(200);

    const convite = await prisma.convite.findFirstOrThrow({ where: { email: "dona@clinica.test" } });
    const f = await (await ficha(new Request(`${BASE}/x`), { params: { id: convite.id } })).json();
    const intimacao = f.secoes.find((s: { titulo: string }) => s.titulo === "A intimação que você recebeu");
    const linha = intimacao.linhas.find((l: unknown[]) => l[0] === "Foto ou PDF da intimação");
    expect(linha[2]).toHaveLength(1);
    const url = new URL(linha[2][0].url, BASE);
    const res = await abrirArquivo(new NextRequest(url), { params: { id: convite.id } });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");

    // Baixar tudo (09/12/2026): a lista para o PDF e o zip, com a pasta da pergunta e o link.
    const pacote = await (await pacoteDaTriagem(new Request(`${BASE}/x`), { params: { id: convite.id } })).json();
    expect(pacote.nome).toMatch(/Vistoria e Consultoria 360º/);
    expect(pacote.arquivos).toHaveLength(1);
    expect(pacote.arquivos[0]).toMatchObject({ chave: "intimacaoArquivo", titulo: "Foto ou PDF da intimação", nome: "intimacao.pdf" });
    expect(pacote.arquivos[0].caminho).toMatch(/^01 Foto ou PDF da intimação\/01 intimacao\.pdf$/);
    expect((await abrirArquivo(new NextRequest(new URL(pacote.arquivos[0].url, BASE)), { params: { id: convite.id } })).status).toBe(200);
    expect(JSON.stringify(pacote)).not.toMatch(/storage\/formularios/);

    // Enviado fica só para leitura (07/12/2026): apagar é recusado e o arquivo continua.
    expect((await apagarArquivo(new NextRequest(`${BASE}/x`, { method: "DELETE", body: JSON.stringify({ chave: "intimacaoArquivo", indice: 0, nome: "intimacao.pdf" }) }), t(codigo!))).status).toBe(409);
    const depois = await (await abrir(pedido(`/api/f/x`), t(codigo!))).json();
    expect(depois.estado).toBe("enviada");
    expect(depois.dados.intimacaoArquivo).toEqual(["intimacao.pdf"]);

    admin.negar = true;
    expect((await abrirArquivo(new NextRequest(url), { params: { id: convite.id } })).status).toBe(403);
  });
});

describe("triagem: link guardado e apagar (painel)", () => {
  const conviteDe = async () => (await prisma.convite.findFirst({ orderBy: { criadoEm: "desc" } }))!;
  beforeEach(() => {
    admin.negar = false;
    vi.stubEnv("FORMULARIOS_SEGREDO", "segredo-so-dos-testes");
  });
  const verFicha = async (id: string) => (await ficha(pedido(`/api/formularios/r/${id}`), { params: { id } })).json();

  it("a ficha devolve o link /f/ que a cliente recebeu; outro link derruba o anterior e guarda as respostas", async () => {
    const { codigo } = await novaTriagem();
    const c = await conviteDe();
    expect((await verFicha(c.id)).link).toBe(`/f/${codigo}`);
    expect((await salvar(pedido(`/api/f/${codigo}`, { method: "PUT", body: JSON.stringify({ dados: { telefone: "(21) 98888-7777" }, versaoDados: 0 }) }), t(codigo!))).status).toBe(200);

    const novo = (await (await outroLink(pedido(`/api/formularios/r/${c.id}/link`, { method: "POST" }), { params: { id: c.id } })).json()).link.split("/f/")[1];
    expect((await verFicha(c.id)).link).toBe(`/f/${novo}`);
    expect((await abrir(pedido(`/api/f/${codigo}`), t(codigo!))).status).toBe(404);
    expect((await (await abrir(pedido(`/api/f/${novo}`), t(novo))).json()).dados).toMatchObject({ telefone: "(21) 98888-7777" });
  });

  it("apaga a triagem de vez, mesmo antes da primeira resposta", async () => {
    const { codigo } = await novaTriagem();
    const c = await conviteDe();
    admin.negar = true;
    expect((await apagarTriagem(pedido(`/api/formularios/r/${c.id}`, { method: "DELETE" }), { params: { id: c.id } })).status).toBe(403);
    admin.negar = false;
    expect((await apagarTriagem(pedido(`/api/formularios/r/${c.id}`, { method: "DELETE" }), { params: { id: c.id } })).status).toBe(200);
    expect(await prisma.convite.count()).toBe(0);
    expect((await abrir(pedido(`/api/f/${codigo}`), t(codigo!))).status).toBe(404);
  });
});

const RESPOSTA_ALIMENTACAO = {
  ondeViu: "Instagram da Ana Roberta",
  nome: "Dona da Marmitaria",
  email: "dona@marmita.test",
  telefone: "(21) 99999-9999",
  cargo: "Proprietário(a) ou sócio(a)",
  tipos: ["Marmitaria ou comida congelada"],
  descricao: "Marmitas congeladas",
  consumo: ["Recebe por entrega"],
  emCasa: "Sim",
  tempo: "De 1 a 5 anos",
  _naoSei: ["cnpj", "razao"],
  repNome: "Maria da Silva",
  repRg: "12.345.678-9 DETRAN RJ",
  endereco: "Rua das Flores, 10, Centro",
  municipio: "Niterói, RJ",
  alvaraPrefeitura: "Dispensado como MEI",
  licenca: "Em andamento",
  visita: "Não",
  objetivo: "Tirar a licença sanitária",
  pessoas: 2,
  manipuladores: 2,
  ambientes: ["Cozinha ou área de preparo"],
  casaSeparacao: "Sim, é um cômodo só da produção",
  casaEntrada: "Por entrada independente",
  casaAcesso: "Não",
  casaEquipamentos: "Sim, só da produção",
  aguaOrigem: ["Rede pública"],
  equipamentos: ["Freezer"],
  risco: ["Carnes"],
  pragas: "Empresa especializada",
  entregador: ["Equipe própria"],
};

describe("triagem: alimentação (PV-050)", () => {
  it("abre pelo link próprio, guarda o serviço e mostra casa e entrega só para quem tem", async () => {
    const { res, codigo } = await novaTriagem("vistoria-alimentacao", "dona@marmita.test");
    expect(res.status).toBe(201);
    const visao = await (await abrir(pedido(`/api/f/${codigo}`), t(codigo!))).json();
    expect(visao.definicao.titulo).toBe("Diagnóstico sanitário");
    const convite = await prisma.convite.findFirstOrThrow({ where: { email: "dona@marmita.test" } });
    expect(convite.produto).toBe("Vistoria de alimentação");
    const form = await prisma.formulario.findUniqueOrThrow({ where: { slug: "diagnostico-alimentacao" }, include: { consultora: true } });
    expect(form.consultora?.slug).toBe("ana-roberta");

    // Sem as respostas obrigatórias, o envio trava.
    expect((await enviar(pedido(`/api/f/x/enviar`, { method: "POST" }), t(codigo!))).status).not.toBe(200);

    expect((await salvar(pedido(`/api/f/x`, { method: "PUT", body: JSON.stringify({ dados: RESPOSTA_ALIMENTACAO, etapa: 13, versaoDados: 0 }) }), t(codigo!))).status).toBe(200);
    expect((await enviar(pedido(`/api/f/x/enviar`, { method: "POST" }), t(codigo!))).status).toBe(200);

    const f = await (await ficha(new Request(`${BASE}/x`), { params: { id: convite.id } })).json();
    const titulos = f.secoes.map((s: { titulo: string }) => s.titulo);
    expect(titulos).toContain("Produção dentro de casa");
    expect(titulos).toContain("Entrega");
    expect(f.pendencias.filter((p: { bloqueia: boolean }) => p.bloqueia)).toEqual([]);
    // Decisão 3 do PV-049, tomada em 07/12/2026: o contrato pede CPF ou RG do representante.
    expect(JSON.stringify(visao.definicao)).toContain('"repCpf"');
  });

  it("respostas padronizadas (05/12): o que tem poucos jeitos de responder é de marcar", () => {
    const def = definicaoSchema.parse(CATALOGO.find((i) => i.slug === "diagnostico-alimentacao")!.modelo);
    const campos = def.etapas.flatMap((e) => e.campos);
    const porId = Object.fromEntries(campos.map((c) => [c.id, c]));
    for (const id of ["piso", "paredes", "teto", "ventilacao", "caixaLimpeza", "potabilidade", "gordura", "bancadas", "resfriamento", "hortifruti", "fornecedores",
      "produtosLimpeza", "freqBancadas", "freqPiso", "lixo", "oleo", "embalagens", "bag", "raio", "uniforme", "doente"]) {
      expect(porId[id]?.opcoes?.length, id).toBeGreaterThan(1);
    }
    expect(campos.filter((c) => c.tipo === "texto" || c.tipo === "textoLongo").length).toBeLessThanOrEqual(21); // 21 com o RG do representante (07/12)
  });

  it("quem só atende no local e não produz em casa não vê casa nem entrega", async () => {
    const { codigo } = await novaTriagem("vistoria-alimentacao", "bar@local.test");
    const dados = { ...RESPOSTA_ALIMENTACAO, email: "bar@local.test", consumo: ["Consome no local"], emCasa: "Não" };
    expect((await salvar(pedido(`/api/f/x`, { method: "PUT", body: JSON.stringify({ dados, etapa: 13, versaoDados: 0 }) }), t(codigo!))).status).toBe(200);
    expect((await enviar(pedido(`/api/f/x/enviar`, { method: "POST" }), t(codigo!))).status).toBe(200);
    const convite = await prisma.convite.findFirstOrThrow({ where: { email: "bar@local.test" } });
    const f = await (await ficha(new Request(`${BASE}/x`), { params: { id: convite.id } })).json();
    const titulos = f.secoes.map((s: { titulo: string }) => s.titulo);
    expect(titulos).not.toContain("Produção dentro de casa");
    expect(titulos).not.toContain("Entrega");
  });
});

describe("triagem: regra nova vale para quem está no meio (07/12/2026)", () => {
  beforeEach(limpar);
  const FALTA_DOC = "Falta responder: CPF ou RG do representante legal.";
  /** O modelo de antes: representante sem obrigação. */
  const semObrigacao = (def: unknown) => {
    const d = JSON.parse(JSON.stringify(def));
    for (const e of d.etapas) for (const c of e.campos) if (/^rep/.test(c.id)) { delete c.obrigatorio; delete c.ou; }
    return d;
  };

  it("rascunho aberto passa para a versão nova e trava sem o documento; enviada fica onde está", async () => {
    const { codigo } = await novaTriagem();
    const { codigo: outro } = await novaTriagem("consultoria-360", "outra@clinica.test");
    const v1 = (await prisma.formularioVersao.findFirst())!;
    const atual = v1.definicao;
    await prisma.formularioVersao.update({ where: { id: v1.id }, data: { definicao: semObrigacao(atual) } });

    // Uma cliente envia na versão antiga, sem representante; a outra só salva o rascunho.
    const semRep = { ...RESPOSTA_360, repNome: "", repRg: "" };
    expect((await salvar(pedido(`/api/f/${outro}`, { method: "PUT", body: JSON.stringify({ dados: semRep, versaoDados: 0 }) }), t(outro!))).status).toBe(200);
    expect((await enviar(pedido(`/api/f/${outro}/enviar`, { method: "POST" }), t(outro!))).status).toBe(200);
    expect((await salvar(pedido(`/api/f/${codigo}`, { method: "PUT", body: JSON.stringify({ dados: semRep, versaoDados: 0 }) }), t(codigo!))).status).toBe(200);

    // Sai a versão nova, com o representante obrigatório.
    await prisma.formularioVersao.create({ data: { formularioId: v1.formularioId, numero: 2, definicao: atual as object } });

    const visao = await (await abrir(pedido(`/api/f/${codigo}`), t(codigo!))).json();
    expect(visao.pendencias.map((p: { texto: string }) => p.texto)).toContain(FALTA_DOC);
    expect((await enviar(pedido(`/api/f/${codigo}/enviar`, { method: "POST" }), t(codigo!))).status).toBe(422);
    expect((await salvar(pedido(`/api/f/${codigo}`, { method: "PUT", body: JSON.stringify({ dados: { ...semRep, repNome: "Maria da Silva", repRg: "12.345.678-9 DETRAN RJ" }, versaoDados: 1 }) }), t(codigo!))).status).toBe(200);
    expect((await enviar(pedido(`/api/f/${codigo}/enviar`, { method: "POST" }), t(codigo!))).status).toBe(200);

    const respostas = await prisma.resposta.findMany({ include: { versao: true, convite: true } });
    const numero = (email: string) => respostas.find((r) => r.convite?.email === email)!.versao!.numero;
    expect(numero("dona@clinica.test")).toBe(2);
    expect(numero("outra@clinica.test")).toBe(1);
  });
  it("enviada antes do endereço existir: a ficha mostra o que veio da Receita depois (11/12/2026)", async () => {
    const { codigo } = await novaTriagem();
    const v1 = (await prisma.formularioVersao.findFirst())!;
    const atual = v1.definicao as { etapas: Array<{ campos: Array<{ id: string }> }> };
    const semEndereco = JSON.parse(JSON.stringify(atual));
    for (const e of semEndereco.etapas) e.campos = e.campos.filter((c: { id: string }) => !["endereco", "socios", "cnaes"].includes(c.id));
    // A versão antiga só ligava razão, fantasia e município ao CNPJ.
    for (const e of semEndereco.etapas) for (const c of e.campos) if (c.receita) c.receita = { razao: "razao", fantasia: "fantasia", municipio: "municipio" };
    await prisma.formularioVersao.update({ where: { id: v1.id }, data: { definicao: semEndereco } });
    expect((await salvar(pedido(`/api/f/${codigo}`, { method: "PUT", body: JSON.stringify({ dados: { ...RESPOSTA_360, _naoSei: [], cnpj: "00.000.000/0001-91", razao: "Clínica Teste" }, versaoDados: 0 }) }), t(codigo!))).status).toBe(200);
    expect((await enviar(pedido(`/api/f/${codigo}/enviar`, { method: "POST" }), t(codigo!))).status).toBe(200);
    await prisma.formularioVersao.create({ data: { formularioId: v1.formularioId, numero: 2, definicao: atual as object } });

    // Completado pela Receita direto na resposta enviada, que continua na versão 1.
    const r = (await prisma.resposta.findFirst())!;
    await prisma.resposta.update({ where: { id: r.id }, data: { dados: { ...(r.dados as object), endereco: "Rua A, 10, Centro, NITEROI/RJ", socios: "Fulana, Sócio" } } });
    const convite = await prisma.convite.findFirstOrThrow({ where: { email: "dona@clinica.test" } });
    const f = await (await ficha(new Request(`${BASE}/x`), { params: { id: convite.id } })).json();
    const linhas = f.secoes.flatMap((s: { linhas: unknown[][] }) => s.linhas);
    expect(f.versao).toBe(1);
    expect(linhas).toContainEqual(["Endereço da empresa", "Rua A, 10, Centro, NITEROI/RJ"]);
    expect(linhas).toContainEqual(["Sócios", "Fulana, Sócio"]);
    expect(linhas.find((l: unknown[]) => l[0] === "Atividades da empresa (CNAE)")).toBeUndefined();
  });
});
