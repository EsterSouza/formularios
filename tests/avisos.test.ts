/** 15/12/2026: a equipe é avisada quando a cliente envia (navegador, e-mail e WhatsApp). */
import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canalLigado, chavesVapid, criarAvisos, DESTINO_AVISO, entregarAvisos, lerAvisado } from "@/lib/avisos";
import { prisma } from "@/lib/prisma";

const navegador = () => {
  const ecdh = crypto.createECDH("prime256v1");
  ecdh.generateKeys();
  return { p256dh: ecdh.getPublicKey().toString("base64url"), auth: crypto.randomBytes(16).toString("base64url") };
};
const PUSH = "https://fcm.googleapis.com/fcm/send/teste";

describe("avisos para a equipe", () => {
  let respostaId: string;
  const avisar = (slug = "diagnostico-inicial") => criarAvisos({ respostaId, slug, cliente: "Clínica Teste", detalhe: "Vistoria", caminho: "/formularios/r/abc" });
  const eventos = () => prisma.evento.findMany({ where: { destino: DESTINO_AVISO } });
  const responde = (status: number) => vi.fn(async (_u: string | URL | Request, _i?: RequestInit) => new Response(null, { status }));

  beforeEach(async () => {
    await prisma.evento.deleteMany();
    await prisma.avisado.deleteMany();
    const f = await prisma.formulario.upsert({ where: { slug: "teste-avisos" }, create: { slug: "teste-avisos", nome: "T", tipo: "triagem" }, update: {} });
    respostaId = (await prisma.resposta.create({ data: { formularioId: f.id, dados: {} } })).id;
    vi.stubEnv("FORMULARIOS_SEGREDO", "segredo-de-teste-com-tamanho-bom");
    vi.stubEnv("PASTAVISA_URL", "https://pastavisa.test");
    vi.stubEnv("PASTAVISA_INTEGRACAO_CHAVE", "chave");
    for (const k of ["HERMES_API_URL", "HERMES_API_TOKEN", "HERMES_CANAL_NOTIFICACOES"]) vi.stubEnv(k, "");
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    await prisma.evento.deleteMany();
    await prisma.resposta.deleteMany({ where: { id: respostaId } });
  });

  it("cada pessoa só recebe os formulários que escolheu", async () => {
    await prisma.avisado.createMany({
      data: [
        { canal: "email", destino: "todos@x.test", nome: "A", quais: "todos" },
        { canal: "email", destino: "ali@x.test", nome: "B", quais: "alimentacao" },
        { canal: "email", destino: "demais@x.test", nome: "C", quais: "demais" },
      ],
    });
    await avisar("pasta-alimentacao");
    const f = responde(200);
    await entregarAvisos(f);
    expect(f.mock.calls.map(([, i]) => JSON.parse(String(i!.body)).para).sort()).toEqual(["ali@x.test", "todos@x.test"]);
    expect((await eventos()).every((e) => e.situacao === "entregue")).toBe(true);
    await entregarAvisos(f);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("o push sai cifrado para o navegador, e a inscrição cancelada sai da lista", async () => {
    await prisma.avisado.create({ data: { canal: "push", destino: PUSH, nome: "Chrome", chaves: navegador() } });
    await avisar();
    const f = responde(410);
    await entregarAvisos(f);
    const [url, init] = f.mock.calls[0];
    expect(url).toBe(PUSH);
    expect((init!.headers as Record<string, string>).Authorization).toMatch(/^vapid t=/);
    expect(Buffer.from(init!.body as Uint8Array).toString("latin1")).not.toContain("Teste");
    expect(await prisma.avisado.count()).toBe(0);
  });

  it("WhatsApp espera a ligação do Hermes; conversa com atendente recebe assim mesmo", async () => {
    await prisma.avisado.create({ data: { canal: "whatsapp", destino: "+5521999990000", nome: "Ester" } });
    await avisar();
    const f = vi.fn(async (_u: string | URL | Request, i?: RequestInit) => new Response(null, { status: JSON.parse(String(i!.body)).message.override_controller ? 200 : 409 }));
    await entregarAvisos(f);
    expect(f).not.toHaveBeenCalled();
    expect((await eventos())[0]).toMatchObject({ situacao: "pendente", tentativas: 0 });

    vi.stubEnv("HERMES_API_URL", "https://hermes.test/v1");
    vi.stubEnv("HERMES_API_TOKEN", "t");
    vi.stubEnv("HERMES_CANAL_NOTIFICACOES", "canal");
    await entregarAvisos(f);
    expect(f.mock.calls[0][0]).toBe("https://hermes.test/v1/conversations");
    expect(JSON.parse(String(f.mock.calls[0][1]!.body)).message.text).toContain("https://formularios.treinavisa.com.br/formularios/r/abc");
    expect((await eventos())[0].situacao).toBe("entregue");
  });

  it("falha fica na fila e aviso de mais de dois dias não sai", async () => {
    await prisma.avisado.create({ data: { canal: "email", destino: "a@x.test", nome: "A" } });
    await avisar();
    await entregarAvisos(responde(502));
    expect((await eventos())[0]).toMatchObject({ situacao: "pendente", tentativas: 1 });
    await prisma.evento.updateMany({ data: { criadoEm: new Date(Date.now() - 3 * 86_400_000) } });
    const f = responde(200);
    await entregarAvisos(f);
    expect(f).not.toHaveBeenCalled();
    expect((await eventos())[0].situacao).toBe("recusado");
  });

  it("as chaves do push são sempre as mesmas para o mesmo segredo", () => {
    const a = chavesVapid()!;
    expect(chavesVapid()).toEqual(a);
    expect(Buffer.from(a.publicKey, "base64url")).toHaveLength(65);
    expect(canalLigado("push")).toBe(true);
  });

  it("confere o cadastro de quem recebe", () => {
    expect(lerAvisado({ canal: "whatsapp", nome: "Ester", destino: "(21) 99999-0000" })).toMatchObject({ destino: "+5521999990000", quais: "todos" });
    expect(lerAvisado({ canal: "whatsapp", nome: "Ester", destino: "+55 21 99999-0000" })).toMatchObject({ destino: "+5521999990000" });
    for (const ruim of [
      { canal: "whatsapp", nome: "A", destino: "99999-0000" },
      { canal: "email", nome: "A", destino: "a@b, c@d.e" },
      { canal: "email", nome: "", destino: "a@b.c" },
      { canal: "push", nome: "A", destino: "https://interno.test/x", chaves: navegador() },
      { canal: "fax", nome: "A" },
    ])
      expect(typeof lerAvisado(ruim)).toBe("string");
  });
});
