import { NextRequest, NextResponse } from "next/server";
import { isOidcConfigured, logoutUrl } from "@/lib/auth/oidc";
import { authProvider } from "@/lib/auth/provider";
import { ID_TOKEN_COOKIE, OIDC_FLOW_COOKIE, SESSION_COOKIE } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function signOut(response: NextResponse) {
  try {
    const supabase = await createClient();
    await supabase.auth.signOut();
  } catch {
    // A missing or expired session is already logged out from the app's perspective.
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

function limpar(response: NextResponse) {
  for (const nome of [SESSION_COOKIE, ID_TOKEN_COOKIE, OIDC_FLOW_COOKIE]) response.cookies.delete(nome);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

/** Com o Keycloak, sai do app e da sessão de lá (senão o próximo "Entrar" volta logado). */
function destino(req: NextRequest): string {
  if (!isOidcConfigured()) return new URL("/login", req.url).toString();
  return logoutUrl(req.cookies.get(ID_TOKEN_COOKIE)?.value);
}

export async function POST(req: NextRequest) {
  if (authProvider() === "keycloak") return limpar(NextResponse.json({ ok: true, logoutUrl: destino(req) }));
  return signOut(NextResponse.json({ ok: true }));
}

export async function GET(req: NextRequest) {
  if (authProvider() === "keycloak") return limpar(NextResponse.redirect(destino(req)));
  return signOut(NextResponse.redirect(new URL("/login", req.url)));
}
