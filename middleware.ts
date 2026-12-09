import { NextRequest, NextResponse } from "next/server";
import { getUserRole, isAuthConfigured, isPublicPath } from "./lib/auth/authorization";
import { authProvider } from "./lib/auth/provider";
import { SESSION_COOKIE, readSession } from "./lib/auth/session";
import { updateSession } from "./lib/supabase/middleware";

function semSessao(req: NextRequest, sessao?: NextResponse) {
  let response: NextResponse;
  if (req.nextUrl.pathname.startsWith("/api/")) {
    response = NextResponse.json({ error: "Entre com a sua conta." }, { status: 401 });
  } else {
    const login = req.nextUrl.clone();
    login.pathname = "/login";
    login.search = "";
    login.searchParams.set("next", req.nextUrl.pathname + req.nextUrl.search);
    response = NextResponse.redirect(login);
  }
  sessao?.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
  return response;
}

/**
 * Primeira tranca: tudo que não é público (painel /formularios e /api/formularios) exige login
 * com papel `admin`. Cada rota interna confere de novo com `requireAdmin`. O provedor do login
 * sai de `AUTH_PROVIDER` (Supabase Auth, o padrão, ou a sessão do Keycloak).
 */
export async function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname;
  if (isPublicPath(path)) return NextResponse.next();

  if (!isAuthConfigured()) {
    if (path.startsWith("/api/")) return NextResponse.json({ error: "Login não configurado." }, { status: 503 });
    return new NextResponse("Login não configurado.", { status: 503 });
  }

  if (authProvider() === "keycloak") {
    const session = await readSession(req.cookies.get(SESSION_COOKIE)?.value);
    if (!session) return semSessao(req);
    if (session.role !== "admin") return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
    return NextResponse.next();
  }

  const { response, user } = await updateSession(req);
  if (!user) return semSessao(req, response);
  if (getUserRole(user) !== "admin") return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
