import { NextRequest, NextResponse } from "next/server";
import { getUserRole } from "@/lib/auth/authorization";
import { authorizationUrl, isOidcConfigured, randomToken } from "@/lib/auth/oidc";
import { authProvider } from "@/lib/auth/provider";
import { safeNextPath } from "@/lib/auth/proximo";
import { FLOW_TTL_SECONDS, OIDC_FLOW_COOKIE, cookieOptions, signFlow } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Com `AUTH_PROVIDER=keycloak`, começa o login: manda para o Keycloak com state e PKCE guardados
 * num cookie de 10 minutos. Com o Supabase Auth (padrão), o login é só o POST abaixo (GET segue 405).
 */
export async function GET(req: NextRequest) {
  if (authProvider() !== "keycloak") return new NextResponse(null, { status: 405, headers: { Allow: "POST" } });
  if (!isOidcConfigured()) return NextResponse.json({ error: "Login indisponível." }, { status: 503 });

  const next = safeNextPath(req.nextUrl.searchParams.get("next"));
  const state = randomToken();
  const verifier = randomToken(48);
  const response = NextResponse.redirect(await authorizationUrl(state, verifier));
  response.cookies.set(OIDC_FLOW_COOKIE, await signFlow({ state, verifier, next }), cookieOptions(FLOW_TTL_SECONDS));
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

/** Entra com o e-mail e a senha do PastaVISA (mesmo Supabase Auth). Só `admin` usa o painel. */
export async function POST(req: NextRequest) {
  // Com o Keycloak a senha não passa pelo app: quem chamar recebe para onde ir.
  if (authProvider() === "keycloak") {
    return NextResponse.json({ error: "Use o login pelo Keycloak.", login: "/api/auth/login" }, { status: 410 });
  }

  let body: { email?: unknown; password?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  }
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!email || !password) return NextResponse.json({ error: "E-mail ou senha inválidos." }, { status: 401 });

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.user) return NextResponse.json({ error: "E-mail ou senha inválidos." }, { status: 401 });
    if (getUserRole(data.user) !== "admin") {
      await supabase.auth.signOut();
      return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
    }
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Login indisponível." }, { status: 503 });
  }
}
