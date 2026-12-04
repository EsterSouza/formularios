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
import { GET as inicio } from "@/app/api/formularios/inicio/route";
import { GET as lista } from "@/app/api/formularios/f/[slug]/route";
import { GET as ficha } from "@/app/api/formularios/r/[id]/route";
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
  nome: "Dona da Clínica",
  email: "dona@clinica.test",
  telefone: "(21) 99999-9999",
  cargo: "Proprietário(a) ou sócio(a)",
  atividade: "Clínica ou centro de estética",
  funciona: "Sim",
  municipio: "Niterói, RJ",
  _naoSei: ["cnpj", "razao"],
  servicos: "Limpeza de pele",
  profissionais: "Biomedicina",
  invasivos: "Não",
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
  it("abre o formulário com nome e e-mail e devolve o código curto", async () => {
    const { res, codigo } = await novaTriagem();
    expect(res.status).toBe(201);
    expect(codigo).toMatch(/^[2-9a-hjkmnp-z]{5}-[2-9a-hjkmnp-z]{5}-[2-9a-hjkmnp-z]{5}$/);
    const visao = await (await abrir(pedido(`/api/f/${codigo}`), t(codigo!.toUpperCase()))).json();
    expect(visao.dados).toMatchObject({ nome: "Dona da Clínica", email: "dona@clinica.test" });
    expect(visao.definicao.titulo).toBe("Diagnóstico inicial");
  });

  it("recusa link que não existe, nome curto, e-mail errado e o mesmo e-mail de novo", async () => {
    expect((await comecar(pedido("/api/triagem/pasta", { method: "POST", body: "{}" }), { params: { link: "pasta" } })).status).toBe(404);
    const ruim = (corpo: object) => comecar(pedido("/api/triagem/vistoria", { method: "POST", body: JSON.stringify(corpo) }), { params: { link: "vistoria" } });
    expect((await ruim({ nome: "Jo", email: "a@b.com" })).status).toBe(400);
    expect((await ruim({ nome: "Joana Silva", email: "joana" })).status).toBe(400);
    expect((await novaTriagem("vistoria")).res.status).toBe(201);
    expect((await novaTriagem("vistoria", "DONA@clinica.test")).res.status).toBe(409);
    // O mesmo e-mail pode começar a triagem do outro serviço.
    expect((await novaTriagem("consultoria-360")).res.status).toBe(201);
    const servicos = await prisma.convite.findMany({ select: { produto: true }, orderBy: { produto: "asc" } });
    expect(servicos.map((c) => c.produto)).toEqual(["Consultoria 360", "Vistoria"]);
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
    expect(cartoes.map((c: { slug: string }) => c.slug)).toEqual(["pasta-personalizada", "diagnostico-inicial"]);
    expect(cartoes[1]).toMatchObject({ total: 2, enviados: 1, preenchendo: 1 });
    expect(cartoes[1].links.map((l: { caminho: string }) => l.caminho)).toEqual(["/triagem/vistoria", "/triagem/consultoria-360"]);

    const l = await (await lista(new Request(`${BASE}/x`), { params: { slug: "diagnostico-inicial" } })).json();
    const porEmail = Object.fromEntries(l.itens.map((i: { email: string }) => [i.email, i]));
    expect(porEmail["dona@clinica.test"].situacao).toBe("Enviado");
    expect(porEmail["outra@clinica.test"].situacao).toBe("Não abriu");
    await abrir(pedido(`/api/f/x`), t(outro.codigo!));
    const l2 = await (await lista(new Request(`${BASE}/x`), { params: { slug: "diagnostico-inicial" } })).json();
    expect(l2.itens.find((i: { email: string }) => i.email === "outra@clinica.test")).toMatchObject({ situacao: "Preenchendo" });
    expect((await lista(new Request(`${BASE}/x`), { params: { slug: "pasta-personalizada" } })).status).toBe(404);

    const f = await (await ficha(new Request(`${BASE}/x`), { params: { id: porEmail["dona@clinica.test"].id } })).json();
    const titulos = f.secoes.map((s: { titulo: string }) => s.titulo);
    expect(titulos).toContain("Como o seu negócio funciona hoje");
    expect(titulos).not.toContain("Como o seu negócio vai funcionar");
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
