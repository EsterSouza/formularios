import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

vi.mock("@/lib/pasta/acesso", () => ({
  respostaPorToken: vi.fn(async () => ({ id: "f1" })),
  limitar: vi.fn(() => null),
  logFormulario: vi.fn(),
  naoEncontrado: () => NextResponse.json({}, { status: 404 }),
  SEM_CACHE: {},
}));

import { GET } from "@/app/api/formulario/[token]/aparelhos/route";

const buscar = () =>
  GET(new NextRequest("http://localhost/api/formulario/x/aparelhos?q=ultraformer"), { params: { token: "x" } });

beforeEach(() => {
  vi.stubEnv("INSPECVISA_SUPABASE_URL", "https://banco.test/");
  vi.stubEnv("INSPECVISA_SUPABASE_ANON_KEY", "anon-de-teste");
  vi.stubEnv("INSPECVISA_CHAVE_CONSULTA", "chave-de-teste");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("busca o aparelho no schema inspecvisa do servidor compartilhado", async () => {
  const chamada = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () =>
    Response.json({ aparelhos: [{ nome: "ULTRAFORMER", registro: "1", empresa: null, situacao: "Válido", tom: "ok" }] }));
  vi.stubGlobal("fetch", chamada);

  const corpo = await (await buscar()).json();

  expect(chamada.mock.calls[0][0]).toBe("https://banco.test/rest/v1/rpc/anvisa_buscar_aparelho");
  expect(chamada.mock.calls[0][1].headers).toMatchObject({ "Content-Profile": "inspecvisa" });
  expect(corpo.aparelhos).toHaveLength(1);
  expect(corpo.indisponivel).toBeUndefined();
});

it("servidor sem a função vira aviso de busca fora do ar", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  expect(await (await buscar()).json()).toEqual({ aparelhos: [], indisponivel: true });
});
