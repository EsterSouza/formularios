/**
 * Login por env (`AUTH_PROVIDER`): escolha do provedor, papel vindo do Keycloak, sessão própria e
 * as rotas de login nos dois mundos. O Keycloak não é chamado: o que se confere é o que o app
 * decide com os tokens e com as envs.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), updateSession: vi.fn(), cookies: new Map<string, string>() }));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({ auth: { getUser: mocks.getUser, signOut: vi.fn() } })),
}));
vi.mock("@/lib/supabase/middleware", () => ({ updateSession: mocks.updateSession }));
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ get: (nome: string) => (mocks.cookies.has(nome) ? { name: nome, value: mocks.cookies.get(nome) } : undefined) })),
}));

import { isAuthConfigured, requireAdmin, requireRole } from "@/lib/auth/authorization";
import { authorizationUrl, clientRoles, isOidcConfigured, logoutUrl, pkceChallenge, roleFromRoles } from "@/lib/auth/oidc";
import { authProvider } from "@/lib/auth/provider";
import { OIDC_FLOW_COOKIE, SESSION_COOKIE, readFlow, readSession, signFlow, signSession } from "@/lib/auth/session";
import { GET as callback } from "@/app/api/auth/callback/route";
import { GET as comecarLogin, POST as loginPorSenha } from "@/app/api/auth/login/route";
import { GET as sair } from "@/app/api/auth/logout/route";
import { middleware } from "@/middleware";

const SEGREDO = "segredo-de-sessao-so-para-os-testes-0123456789";

function keycloak() {
  vi.stubEnv("AUTH_PROVIDER", "keycloak");
  vi.stubEnv("OIDC_ISSUER", "https://login.exemplo.test/realms/treinavisa/");
  vi.stubEnv("OIDC_CLIENT_ID", "formularios");
  vi.stubEnv("OIDC_CLIENT_SECRET", "segredo-do-client-de-teste");
  vi.stubEnv("APP_URL", "https://formularios.exemplo.test/");
  vi.stubEnv("SESSION_SECRET", SEGREDO);
}

afterEach(() => {
  vi.unstubAllEnvs();
  mocks.getUser.mockReset();
  mocks.updateSession.mockReset();
  mocks.cookies.clear();
});

describe("escolha do provedor de login", () => {
  it("sem a env, ou com qualquer outro valor, é o Supabase Auth", () => {
    vi.stubEnv("AUTH_PROVIDER", "");
    expect(authProvider()).toBe("supabase");
    for (const valor of ["supabase", "SUPABASE", "oidc", "1"]) {
      vi.stubEnv("AUTH_PROVIDER", valor);
      expect(authProvider()).toBe("supabase");
    }
  });

  it("AUTH_PROVIDER=keycloak liga o Keycloak", () => {
    for (const valor of ["keycloak", " Keycloak "]) {
      vi.stubEnv("AUTH_PROVIDER", valor);
      expect(authProvider()).toBe("keycloak");
    }
  });

  it("cada provedor pede as próprias envs", () => {
    for (const e of ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_URL", "SESSION_SECRET", "AUTH_PROVIDER"]) vi.stubEnv(e, "");
    expect(isAuthConfigured()).toBe(false);
    vi.stubEnv("SUPABASE_URL", "https://projeto.supabase.test");
    vi.stubEnv("SUPABASE_ANON_KEY", "chave-publica-de-teste");
    expect(isAuthConfigured()).toBe(true);
    vi.stubEnv("AUTH_PROVIDER", "keycloak");
    expect(isAuthConfigured()).toBe(false);
    vi.stubEnv("SESSION_SECRET", "curto");
    expect(isAuthConfigured()).toBe(false);
    vi.stubEnv("SESSION_SECRET", SEGREDO);
    expect(isAuthConfigured()).toBe(true);
    expect(isOidcConfigured()).toBe(false);
  });
});

describe("papel vindo do Keycloak", () => {
  it("lê só os client roles do próprio client", () => {
    const access = {
      realm_access: { roles: ["admin"] },
      resource_access: { formularios: { roles: ["operador", 7, "outro"] }, pastavisa: { roles: ["admin"] } },
    };
    expect(clientRoles(access, "formularios")).toEqual(["operador", "outro"]);
    expect(clientRoles(access, "pastavisa")).toEqual(["admin"]);
    expect(clientRoles({ realm_access: { roles: ["admin"] } }, "formularios")).toEqual([]);
    expect(clientRoles({ resource_access: { formularios: { roles: "admin" } } }, "formularios")).toEqual([]);
  });

  it("admin vence operador; sem nenhum dos dois, sem papel", () => {
    expect(roleFromRoles(["operador", "admin"])).toBe("admin");
    expect(roleFromRoles(["outro", "operador"])).toBe("operador");
    expect(roleFromRoles(["offline_access", "Admin"])).toBeNull();
    expect(roleFromRoles([])).toBeNull();
  });
});

describe("sessão do Keycloak", () => {
  it("assina e lê a sessão; segredo trocado, token de fluxo ou papel inválido não valem", async () => {
    vi.stubEnv("SESSION_SECRET", SEGREDO);
    const token = await signSession({ sub: "u1", role: "admin", email: "a@exemplo.test" });
    expect(await readSession(token)).toEqual({ sub: "u1", role: "admin", email: "a@exemplo.test", name: undefined });
    expect(await readSession(await signFlow({ state: "s", verifier: "v", next: "/formularios" }))).toBeNull();
    expect(await readFlow(token)).toBeNull();
    expect(await readSession(await signSession({ sub: "u1", role: "dona" as never }))).toBeNull();
    expect(await readSession(await signSession({ sub: "u1", role: "admin" }, -10))).toBeNull();
    vi.stubEnv("SESSION_SECRET", `${SEGREDO}-outro`);
    expect(await readSession(token)).toBeNull();
    vi.stubEnv("SESSION_SECRET", "");
    expect(await readSession(token)).toBeNull();
  });

  it("requireAdmin: 401 sem sessão, 403 para operador, passa admin, sem olhar o Supabase", async () => {
    keycloak();
    expect((await requireAdmin())?.status).toBe(401);
    mocks.cookies.set(SESSION_COOKIE, await signSession({ sub: "u2", role: "operador" }));
    expect((await requireAdmin())?.status).toBe(403);
    expect(await requireRole()).toBeNull();
    mocks.cookies.set(SESSION_COOKIE, await signSession({ sub: "u1", role: "admin" }));
    expect(await requireAdmin()).toBeNull();
    expect(mocks.getUser).not.toHaveBeenCalled();
  });

  it("com o Supabase ativo, o cookie de sessão do Keycloak não abre nada", async () => {
    vi.stubEnv("SESSION_SECRET", SEGREDO);
    vi.stubEnv("AUTH_PROVIDER", "");
    mocks.cookies.set(SESSION_COOKIE, await signSession({ sub: "u1", role: "admin" }));
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: new Error("sem sessão") });
    expect((await requireAdmin())?.status).toBe(401);
  });
});

describe("rotas de login", () => {
  const pedido = (caminho: string, init?: ConstructorParameters<typeof NextRequest>[1]) => new NextRequest(`https://formularios.exemplo.test${caminho}`, init);

  it("keycloak: GET /api/auth/login manda ao Keycloak com PKCE S256 e guarda o fluxo assinado", async () => {
    keycloak();
    const res = await comecarLogin(pedido("/api/auth/login?next=/formularios/r1"));
    expect(res.status).toBe(307);
    const destino = new URL(res.headers.get("location")!);
    expect(destino.origin + destino.pathname).toBe("https://login.exemplo.test/realms/treinavisa/protocol/openid-connect/auth");
    expect(destino.searchParams.get("client_id")).toBe("formularios");
    expect(destino.searchParams.get("response_type")).toBe("code");
    expect(destino.searchParams.get("redirect_uri")).toBe("https://formularios.exemplo.test/api/auth/callback");
    expect(destino.searchParams.get("code_challenge_method")).toBe("S256");
    expect(res.headers.get("location")).not.toContain("segredo-do-client-de-teste");
    const fluxo = await readFlow(res.cookies.get(OIDC_FLOW_COOKIE)?.value);
    expect(fluxo?.next).toBe("/formularios/r1");
    expect(fluxo?.state).toBe(destino.searchParams.get("state"));
    expect(await pkceChallenge(fluxo!.verifier)).toBe(destino.searchParams.get("code_challenge"));
    expect(res.cookies.get(OIDC_FLOW_COOKIE)?.httpOnly).toBe(true);
  });

  it("keycloak: next de fora vira /formularios, e sem as envs do OIDC responde 503", async () => {
    keycloak();
    const res = await comecarLogin(pedido("/api/auth/login?next=https://evil.test"));
    expect((await readFlow(res.cookies.get(OIDC_FLOW_COOKIE)?.value))?.next).toBe("/formularios");
    vi.stubEnv("OIDC_CLIENT_SECRET", "");
    expect((await comecarLogin(pedido("/api/auth/login"))).status).toBe(503);
  });

  it("keycloak: o login por senha responde 410 sem tocar no Supabase", async () => {
    keycloak();
    const res = await loginPorSenha(pedido("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "a@exemplo.test", password: "x" }) }));
    expect(res.status).toBe(410);
  });

  it("keycloak: callback sem fluxo, com state errado ou cancelado volta ao login sem sessão", async () => {
    keycloak();
    const semFluxo = await callback(pedido("/api/auth/callback?code=abc&state=s"));
    expect(new URL(semFluxo.headers.get("location")!).searchParams.get("erro")).toBe("expirado");
    const fluxo = await signFlow({ state: "certo", verifier: "v", next: "/formularios" });
    const comFluxo = (query: string) => callback(pedido(`/api/auth/callback?${query}`, { headers: { cookie: `${OIDC_FLOW_COOKIE}=${fluxo}` } }));
    const errado = await comFluxo("code=abc&state=errado");
    expect(new URL(errado.headers.get("location")!).searchParams.get("erro")).toBe("expirado");
    expect(errado.cookies.get(SESSION_COOKIE)).toBeUndefined();
    const cancelado = await comFluxo("error=access_denied&state=certo");
    expect(new URL(cancelado.headers.get("location")!).searchParams.get("erro")).toBe("cancelado");
  });

  it("keycloak: sair limpa a sessão e passa pelo logout do Keycloak", async () => {
    keycloak();
    const res = await sair(pedido("/api/auth/logout"));
    const destino = new URL(res.headers.get("location")!);
    expect(destino.pathname).toBe("/realms/treinavisa/protocol/openid-connect/logout");
    expect(destino.searchParams.get("post_logout_redirect_uri")).toBe("https://formularios.exemplo.test/login");
    expect(res.cookies.get(SESSION_COOKIE)?.value).toBe("");
    expect(logoutUrl("idt")).toContain("id_token_hint=idt");
    expect(await authorizationUrl("s", "v")).toContain("scope=openid+email+profile");
  });

  it("supabase (padrão): as rotas do Keycloak ficam desligadas", async () => {
    vi.stubEnv("AUTH_PROVIDER", "");
    expect((await callback(pedido("/api/auth/callback?code=abc&state=s"))).status).toBe(404);
    expect((await comecarLogin(pedido("/api/auth/login"))).status).toBe(405);
    const saida = await sair(pedido("/api/auth/logout"));
    expect(new URL(saida.headers.get("location")!).pathname).toBe("/login");
  });
});

describe("middleware (primeira tranca)", () => {
  const pedido = (caminho: string, cookie?: string) =>
    new NextRequest(`https://formularios.exemplo.test${caminho}`, cookie ? { headers: { cookie: `${SESSION_COOKIE}=${cookie}` } } : undefined);

  it("keycloak: sem sessão vai ao login (ou 401 na API); operador leva 403; admin passa", async () => {
    keycloak();
    const semSessao = await middleware(pedido("/formularios/r1?x=1"));
    const login = new URL(semSessao.headers.get("location")!);
    expect(login.pathname).toBe("/login");
    expect(login.searchParams.get("next")).toBe("/formularios/r1?x=1");
    expect((await middleware(pedido("/api/formularios"))).status).toBe(401);
    expect((await middleware(pedido("/api/formularios", "token-forjado"))).status).toBe(401);
    expect((await middleware(pedido("/formularios", await signSession({ sub: "u2", role: "operador" })))).status).toBe(403);
    const admin = await middleware(pedido("/formularios", await signSession({ sub: "u1", role: "admin" })));
    expect(admin.status).toBe(200);
    expect(admin.headers.get("x-middleware-next")).toBe("1");
    expect(mocks.updateSession).not.toHaveBeenCalled();
  });

  it("keycloak sem SESSION_SECRET: painel fora do ar (503), formulário público segue", async () => {
    keycloak();
    vi.stubEnv("SESSION_SECRET", "");
    expect((await middleware(pedido("/formularios"))).status).toBe(503);
    expect((await middleware(pedido("/pasta"))).headers.get("x-middleware-next")).toBe("1");
  });

  it("supabase (padrão): quem decide é a sessão do Supabase, e o cookie do Keycloak não conta", async () => {
    vi.stubEnv("AUTH_PROVIDER", "");
    vi.stubEnv("SESSION_SECRET", SEGREDO);
    vi.stubEnv("SUPABASE_URL", "https://projeto.supabase.test");
    vi.stubEnv("SUPABASE_ANON_KEY", "chave-publica-de-teste");
    const { NextResponse } = await import("next/server");
    mocks.updateSession.mockResolvedValue({ response: NextResponse.next(), user: null });
    const cookie = await signSession({ sub: "u1", role: "admin" });
    expect(new URL((await middleware(pedido("/formularios", cookie))).headers.get("location")!).pathname).toBe("/login");
    mocks.updateSession.mockResolvedValue({ response: NextResponse.next(), user: { app_metadata: { role: "operador" } } });
    expect((await middleware(pedido("/formularios"))).status).toBe(403);
    mocks.updateSession.mockResolvedValue({ response: NextResponse.next(), user: { app_metadata: { role: "admin" } } });
    expect((await middleware(pedido("/formularios"))).headers.get("x-middleware-next")).toBe("1");
  });
});
