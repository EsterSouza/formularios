import { NextRequest, NextResponse } from "next/server";
import { getUserRole, isPublicPath, isSupabaseAuthConfigured } from "./lib/auth/authorization";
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
 * com papel `admin`. Cada rota interna confere de novo com `requireAdmin`.
 */
export async function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname;
  if (isPublicPath(path)) return NextResponse.next();

  if (!isSupabaseAuthConfigured()) {
    if (path.startsWith("/api/")) return NextResponse.json({ error: "Login não configurado." }, { status: 503 });
    return new NextResponse("Login não configurado.", { status: 503 });
  }

  const { response, user } = await updateSession(req);
  if (!user) return semSessao(req, response);
  if (getUserRole(user) !== "admin") return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
