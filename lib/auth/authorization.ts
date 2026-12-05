import type { User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Login do painel: Supabase Auth do MESMO projeto do PastaVISA (mesmos usuários), copiado de
 * `lib/auth/authorization.ts` de lá. O papel vem de `app_metadata.role`, que só o servidor do
 * Supabase grava. Aqui o painel inteiro é só de `admin` (respostas das clientes, CPF da etiqueta).
 */
export const ROLES = ["admin", "operador"] as const;
export type UserRole = (typeof ROLES)[number];

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function getUserRole(user: Pick<User, "app_metadata"> | null | undefined): UserRole | null {
  const role = user?.app_metadata?.role;
  return ROLES.find((allowed) => allowed === role) ?? null;
}

/**
 * Responde sem sessão. Cada rota pública confere o token do link e o limite de pedidos sozinha.
 * Acrescentar um caminho aqui é expor à internet: `scripts/check-public-boundary.mjs` falha até a
 * decisão ser escrita lá também.
 */
export function isPublicPath(pathname: string): boolean {
  return (
    pathname === "/" ||
    pathname === "/login" ||
    matchesPrefix(pathname, "/api/auth") ||
    // Motor genérico: tela e rotas pelo token do convite.
    matchesPrefix(pathname, "/f") ||
    matchesPrefix(pathname, "/api/f") ||
    // Pasta personalizada (PV-036/PV-037 do PastaVISA): tela e rotas pelo token.
    matchesPrefix(pathname, "/formulario") ||
    // Link curto da pasta (03/12/2026); /formulario segue valendo para os links já enviados.
    matchesPrefix(pathname, "/pasta") ||
    matchesPrefix(pathname, "/api/formulario") ||
    // Link fixo da pasta (03/12/2026): cria o formulário pelo CPF ou CNPJ, com limite por IP e por dia.
    pathname === "/api/pasta" ||
    // Link fixo da pasta de alimentação, da Ana (PV-045, 05/12/2026); o formulário abre em /pasta/<código>.
    pathname === "/pasta-alimentacao" ||
    // Link fixo das triagens (04/12/2026): cria o formulário pelo e-mail, com limite por IP e por dia.
    matchesPrefix(pathname, "/triagem") ||
    matchesPrefix(pathname, "/api/triagem") ||
    // Imagens de prévia dos links no WhatsApp e no e-mail (05/12/2026); o robô que lê não tem sessão.
    matchesPrefix(pathname, "/compartilhar") ||
    // Só fora de produção: a própria rota responde 404 em produção.
    matchesPrefix(pathname, "/api/dev")
  );
}

export function isSupabaseAuthConfigured(): boolean {
  return !!(
    (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL) &&
    (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY)
  );
}

export async function requireRole(allowed: readonly UserRole[] = ROLES) {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return NextResponse.json({ error: "Entre com a sua conta." }, { status: 401 });
    const role = getUserRole(data.user);
    if (!role || !allowed.includes(role)) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
    return null;
  } catch {
    return NextResponse.json({ error: "Login indisponível." }, { status: 503 });
  }
}

/** Segunda tranca de cada rota interna (a primeira é o middleware). */
export function requireAdmin() {
  return requireRole(["admin"]);
}
