/**
 * Envio ao fluxo de formulários do n8n, que registra no ERP (11/12/2026): o corpo do contrato, a
 * entrega da fila e o envio de uma triagem de verdade. SQLite de verdade (prisma/teste.db); dados
 * fictícios.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth/authorization", () => ({ requireAdmin: vi.fn(async () => null) }));

import { prisma } from "@/lib/prisma";
import { alvoN8n, envioParaN8n, nomeDoFormulario } from "@/lib/n8n";
import { entregarFila } from "@/lib/fila";
import { POST as comecar } from "@/app/api/triagem/[link]/route";
import { PUT as salvar } from "@/app/api/f/[token]/route";
import { POST as enviar } from "@/app/api/f/[token]/enviar/route";

const QUANDO = new Date("2026-12-11T13:00:00.000Z");
const base = {
  respostaId: "resp1",
  slug: "diagnostico-inicial",
  pasta: false,
  dados: {},
  convite: null,
  enviadaEm: QUANDO,
};

describe("n8n: o corpo do contrato", () => {
  it("leva o contato, o que foi comprado e o link do painel; nunca as respostas, o CPF ou o RG", () => {
    const corpo = envioParaN8n({
      ...base,
      dados: {
        nome: " Pessoa Ficticia ",
        email: "pessoa@exemplo.test",
        telefone: "(21) 90000-0000",
        repCpf: "529.982.247-25",
        repRg: "00.000.000-0 DETRAN",
        alvara: "Sim",
      },
      convite: { nome: "Outra", email: null, produto: "Vistoria", refExterna: "venda-1", origem: "link-fixo" },
      origem: { utm_source: "instagram", utm_campaign: "natal", gclid: "x" },
    });
    expect(corpo).toEqual({
      formulario: "fichavisa-diagnostico-inicial",
      site: "formularios.treinavisa.com.br",
      enviado_em: "2026-12-11T13:00:00.000Z",
      nome: "Pessoa Ficticia",
      email: "pessoa@exemplo.test",
      telefone: "(21) 90000-0000",
      campos: {
        painel: "https://formularios.treinavisa.com.br/formularios/r/resp1",
        produto: "Vistoria",
        venda: "venda-1",
        convite: "link-fixo",
      },
      utm: { source: "instagram", campaign: "natal" },
    });
    const texto = JSON.stringify(corpo);
    for (const proibido of ["529", "DETRAN", "alvara", "gclid"]) expect(texto).not.toContain(proibido);
  });

  it("na pasta, o e-mail da compra vence e o link do painel é o da pasta", () => {
    const corpo = envioParaN8n({
      ...base,
      slug: "pasta-alimentacao",
      pasta: true,
      dados: { cad: { email: "cadastro@exemplo.test", telefone: "21900000000" } },
      convite: { nome: "Quem Comprou", email: "compra@exemplo.test", produto: "Pasta digital" },
    });
    expect(corpo).toMatchObject({
      formulario: "fichavisa-pasta-alimentacao",
      nome: "Quem Comprou",
      email: "compra@exemplo.test",
      telefone: "21900000000",
      campos: { painel: "https://formularios.treinavisa.com.br/formularios/resp1", produto: "Pasta digital" },
    });
    expect(corpo).not.toHaveProperty("utm");
  });

  it("sem nome, e-mail ou telefone, a chave some (o fluxo põe o nome padrão e recusa sem e-mail)", () => {
    const corpo = envioParaN8n({ ...base, dados: { nome: "  ", email: 3 } });
    expect(Object.keys(corpo).sort()).toEqual(["campos", "enviado_em", "formulario", "site"]);
  });

  it("o nome do formulário cabe no contrato (minúsculas, números e hífen, até 60)", () => {
    expect(nomeDoFormulario("Satisfação Pasta")).toBe("fichavisa-satisfacao-pasta");
    expect(nomeDoFormulario("--")).toBe("fichavisa-formulario");
    const longo = nomeDoFormulario("a".repeat(30) + "-" + "b".repeat(40));
    expect(longo.length).toBeLessThanOrEqual(60);
    expect(longo).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("só liga com as duas variáveis e endereço https", () => {
    vi.stubEnv("N8N_FORMULARIOS_URL", "");
    vi.stubEnv("N8N_FORMULARIOS_SEGREDO", "s");
    expect(alvoN8n()).toBeNull();
    vi.stubEnv("N8N_FORMULARIOS_URL", "http://n8n.test/webhook/x");
    expect(alvoN8n()).toBeNull();
    vi.stubEnv("N8N_FORMULARIOS_URL", "https://n8n.test/webhook/x");
    expect(alvoN8n()).toEqual({ url: "https://n8n.test/webhook/x", headers: { "X-Form-Token": "s" } });
  });
});

const BASE = "https://formularios.test";
let ip = 0;
const pedido = (caminho: string, init: { method?: string; body?: string } = {}) =>
  new NextRequest(`${BASE}${caminho}`, { ...init, headers: { "x-forwarded-for": `10.3.0.${++ip % 250}`, "content-type": "application/json" } });
const t = (token: string) => ({ params: { token } });

const RESPOSTA = {
  ondeViu: "Indicação",
  nome: "Pessoa Ficticia",
  email: "pessoa@exemplo.test",
  telefone: "(21) 90000-0000",
  cargo: "Proprietário(a) ou sócio(a)",
  atividade: "Clínica ou centro de estética",
  situacao: "Já funciono",
  _naoSei: ["cnpj", "razao"],
  repNome: "Representante Ficticio",
  repRg: "00.000.000-0 DETRAN RJ",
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

const ligar = () => {
  vi.stubEnv("N8N_FORMULARIOS_URL", "https://n8n.test/webhook/formularios");
  vi.stubEnv("N8N_FORMULARIOS_SEGREDO", "segredo-de-teste");
};
const desligar = () => {
  vi.stubEnv("N8N_FORMULARIOS_URL", "");
  vi.stubEnv("N8N_FORMULARIOS_SEGREDO", "");
  vi.stubEnv("PASTAVISA_URL", "");
  vi.stubEnv("PASTAVISA_INTEGRACAO_CHAVE", "");
};

/** Uma triagem da Consultoria 360 enviada com a integração desligada (o teste controla a fila). */
async function triagemEnviada() {
  desligar();
  const res = await comecar(pedido("/api/triagem/consultoria-360", { method: "POST", body: JSON.stringify({ nome: "Pessoa Ficticia", email: "pessoa@exemplo.test" }) }), {
    params: { link: "consultoria-360" },
  });
  const codigo = ((await res.json()) as { codigo: string }).codigo;
  expect((await salvar(pedido("/api/f/x", { method: "PUT", body: JSON.stringify({ dados: RESPOSTA, etapa: 5, versaoDados: 0 }) }), t(codigo))).status).toBe(200);
  expect((await enviar(pedido("/api/f/x/enviar", { method: "POST" }), t(codigo))).status).toBe(200);
  return (await prisma.resposta.findFirstOrThrow()).id;
}

describe("n8n: envio da triagem e entrega", () => {
  beforeEach(async () => {
    vi.stubEnv("FORMULARIOS_SEGREDO", "segredo-so-dos-testes");
    await prisma.evento.deleteMany();
    await prisma.resposta.deleteMany();
    await prisma.convite.deleteMany();
    await prisma.formularioVersao.deleteMany();
    await prisma.formulario.deleteMany();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("o envio grava o evento do n8n, com o contato e sem o RG", async () => {
    const id = await triagemEnviada();
    // A ficha da triagem abre pelo convite.
    const { conviteId } = await prisma.resposta.findUniqueOrThrow({ where: { id } });
    const ev = await prisma.evento.findFirstOrThrow({ where: { respostaId: id, destino: "n8n-formularios" } });
    expect(ev).toMatchObject({ tipo: "resposta.enviada", situacao: "pendente" });
    expect(ev.payload).toMatchObject({
      formulario: "fichavisa-diagnostico-inicial",
      nome: "Pessoa Ficticia",
      email: "pessoa@exemplo.test",
      telefone: "(21) 90000-0000",
      campos: { produto: "Consultoria 360º", convite: "link-fixo", painel: `https://formularios.treinavisa.com.br/formularios/r/${conviteId}` },
    });
    expect(JSON.stringify(ev.payload)).not.toContain("DETRAN");
  });

  it("entrega com o X-Form-Token e o evento_id do evento; 503 fica para depois, 200 entrega", async () => {
    const id = await triagemEnviada();
    ligar();
    const fora = vi.fn(async () => new Response("", { status: 503 }));
    expect(await entregarFila(fora as unknown as typeof fetch)).toMatchObject({ pendentes: 1 });
    let ev = await prisma.evento.findFirstOrThrow({ where: { respostaId: id, destino: "n8n-formularios" } });
    expect(ev).toMatchObject({ situacao: "pendente", tentativas: 1, ultimoErro: "HTTP 503" });

    const ok = vi.fn(async (..._args: unknown[]) => new Response('{"ok":true}', { status: 200 }));
    expect(await entregarFila(ok as unknown as typeof fetch)).toMatchObject({ entregues: 1 });
    const [url, init] = ok.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://n8n.test/webhook/formularios");
    expect((init.headers as Record<string, string>)["X-Form-Token"]).toBe("segredo-de-teste");
    const corpo = JSON.parse(String(init.body));
    expect(corpo.evento_id).toBe(`fichavisa-${ev.id}`);
    expect(corpo.formulario).toBe("fichavisa-diagnostico-inicial");
    ev = await prisma.evento.findFirstOrThrow({ where: { id: ev.id } });
    expect(ev.situacao).toBe("entregue");

    // Entregue não vai de novo.
    const outra = vi.fn();
    await entregarFila(outra as unknown as typeof fetch);
    expect(outra).not.toHaveBeenCalled();
  });

  it("422 (contrato recusado) desiste; 403 (segredo errado) fica pendente", async () => {
    const id = await triagemEnviada();
    ligar();
    const proibido = vi.fn(async () => new Response("", { status: 403 }));
    expect(await entregarFila(proibido as unknown as typeof fetch)).toMatchObject({ pendentes: 1 });
    const recusa = vi.fn(async () => new Response('{"erro":"dado_invalido"}', { status: 422 }));
    expect(await entregarFila(recusa as unknown as typeof fetch)).toMatchObject({ recusados: 1 });
    const ev = await prisma.evento.findFirstOrThrow({ where: { respostaId: id, destino: "n8n-formularios" } });
    expect(ev).toMatchObject({ situacao: "recusado", tentativas: 2, ultimoErro: "HTTP 422" });
  });

  it("com o n8n ligado e o PastaVISA desligado, só o n8n é tentado", async () => {
    await triagemEnviada();
    ligar();
    const ok = vi.fn(async (..._args: unknown[]) => new Response("{}", { status: 200 }));
    const r = await entregarFila(ok as unknown as typeof fetch);
    expect(r.desligada).toBeUndefined();
    expect(ok).toHaveBeenCalledTimes(1);
    expect((ok.mock.calls[0] as [string])[0]).toBe("https://n8n.test/webhook/formularios");
  });
});
