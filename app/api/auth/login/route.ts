import { NextRequest, NextResponse } from "next/server";
import { getUserRole } from "@/lib/auth/authorization";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Entra com o e-mail e a senha do PastaVISA (mesmo Supabase Auth). Só `admin` usa o painel. */
export async function POST(req: NextRequest) {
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
