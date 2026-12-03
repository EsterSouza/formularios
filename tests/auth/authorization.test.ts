import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getUser: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({ auth: { getUser: mocks.getUser } })),
}));

import { getUserRole, isPublicPath, requireAdmin } from "@/lib/auth/authorization";
import { safeNextPath } from "@/lib/auth/proximo";

afterEach(() => mocks.getUser.mockReset());

describe("login do painel (Supabase Auth do PastaVISA)", () => {
  it("aceita apenas papéis vindos de app_metadata", () => {
    expect(getUserRole({ app_metadata: { role: "admin" } })).toBe("admin");
    expect(getUserRole({ app_metadata: { role: "operador" } })).toBe("operador");
    expect(getUserRole({ app_metadata: { role: "outro" } })).toBeNull();
    expect(getUserRole({ app_metadata: {} })).toBeNull();
  });

  it("deixa públicos só o login e os formulários pelo token; o painel exige login", () => {
    for (const publico of ["/", "/login", "/api/auth/login", "/f/abc", "/api/f/abc/enviar", "/formulario/abc", "/api/formulario/abc/liberar", "/api/dev/semear"]) {
      expect(isPublicPath(publico)).toBe(true);
    }
    for (const interno of ["/formularios", "/formularios/r1", "/api/formularios", "/api/formularios/r1/cpf", "/api/formularios/fila", "/api/fx", "/fx", "/formulariox", "/api/authx"]) {
      expect(isPublicPath(interno)).toBe(false);
    }
  });

  it("retorna 401 sem usuário confirmado", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: new Error("expired") });
    expect((await requireAdmin())?.status).toBe(401);
  });

  it("retorna 403 para operador", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { app_metadata: { role: "operador" } } }, error: null });
    expect((await requireAdmin())?.status).toBe(403);
  });

  it("papel no user_metadata (que a própria pessoa edita) não vale", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { app_metadata: {}, user_metadata: { role: "admin" } } }, error: null });
    expect((await requireAdmin())?.status).toBe(403);
  });

  it("autoriza admin", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { app_metadata: { role: "admin" } } }, error: null });
    expect(await requireAdmin()).toBeNull();
  });

  it("depois do login, só volta para caminho interno", () => {
    expect(safeNextPath("/formularios/r1")).toBe("/formularios/r1");
    for (const ruim of ["//evil.test", "https://evil.test", "/\\evil.test", null, "formularios"]) expect(safeNextPath(ruim)).toBe("/formularios");
  });
});
