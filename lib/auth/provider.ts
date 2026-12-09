/**
 * Quem faz o login do painel, pela env `AUTH_PROVIDER` (o mesmo contrato do PastaVISA):
 * - `supabase` (ou sem a env): Supabase Auth do projeto do PastaVISA, como sempre foi;
 * - `keycloak`: OIDC no Keycloak da infra (`lib/auth/oidc.ts` e `lib/auth/session.ts`).
 * Puro, sem import de servidor: roda no middleware (Edge) e nas rotas.
 */
export type AuthProvider = "supabase" | "keycloak";

export function authProvider(): AuthProvider {
  return (process.env.AUTH_PROVIDER || "").trim().toLowerCase() === "keycloak" ? "keycloak" : "supabase";
}
