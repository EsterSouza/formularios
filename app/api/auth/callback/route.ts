import { NextRequest, NextResponse } from "next/server";
import { exchangeCode, roleFromRoles } from "@/lib/auth/oidc";
import { authProvider } from "@/lib/auth/provider";
import { safeNextPath } from "@/lib/auth/proximo";
import { ID_TOKEN_COOKIE, OIDC_FLOW_COOKIE, SESSION_COOKIE, SESSION_TTL_SECONDS, cookieOptions, readFlow, signSession } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function voltarAoLogin(req: NextRequest, motivo: string) {
  const url = new URL("/login", req.url);
  url.searchParams.set("erro", motivo);
  const response = NextResponse.redirect(url);
  response.cookies.delete(OIDC_FLOW_COOKIE);
  return response;
}

/**
 * Volta do Keycloak (`AUTH_PROVIDER=keycloak`): confere o state, troca o código, verifica os
 * tokens e abre a sessão. O painel é só de `admin`: outro papel não ganha sessão, como no login
 * por senha.
 */
export async function GET(req: NextRequest) {
  if (authProvider() !== "keycloak") return NextResponse.json({ error: "Não encontrado." }, { status: 404 });

  const flow = await readFlow(req.cookies.get(OIDC_FLOW_COOKIE)?.value);
  const params = req.nextUrl.searchParams;
  if (params.get("error")) return voltarAoLogin(req, "cancelado");
  if (!flow || !params.get("code") || params.get("state") !== flow.state) return voltarAoLogin(req, "expirado");

  try {
    const identity = await exchangeCode(params.get("code")!, flow.verifier);
    const role = roleFromRoles(identity.roles);
    if (role !== "admin") {
      // A sessão do Keycloak fica aberta; guardar o id_token deixa o "Sair" encerrá-la.
      const response = voltarAoLogin(req, "sem-acesso");
      response.cookies.set(ID_TOKEN_COOKIE, identity.idToken, cookieOptions(SESSION_TTL_SECONDS));
      return response;
    }

    const response = NextResponse.redirect(new URL(safeNextPath(flow.next), req.url));
    response.cookies.set(
      SESSION_COOKIE,
      await signSession({ sub: identity.sub, role, email: identity.email, name: identity.name }),
      cookieOptions(SESSION_TTL_SECONDS)
    );
    response.cookies.set(ID_TOKEN_COOKIE, identity.idToken, cookieOptions(SESSION_TTL_SECONDS));
    response.cookies.delete(OIDC_FLOW_COOKIE);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch {
    return voltarAoLogin(req, "falhou");
  }
}
