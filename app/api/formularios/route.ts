import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth/authorization";
import { criarLink, formularioDaPasta, PASTA } from "@/lib/pasta/acesso";
import { cpfDaCompra, cpfValido } from "@/lib/pasta/cpf";
import { itemDaLista } from "@/lib/pasta/interna";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVADO = { "Cache-Control": "no-store, private" };

/** Lista do painel: só quem é e em que pé está, sem as respostas. */
export async function GET() {
  const negado = await requireAdmin();
  if (negado) return negado;
  const respostas = await prisma.resposta.findMany({
    where: { formulario: { especial: PASTA } },
    include: { convite: true },
    orderBy: { atualizadaEm: "desc" },
    take: 500,
  });
  const formularios = respostas.flatMap((r) => (r.convite ? [itemDaLista({ ...r, convite: r.convite })] : []));
  return NextResponse.json({ formularios }, { headers: PRIVADO });
}

const campo = (v: unknown, max = 200) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/**
 * Cria o link da pasta personalizada para uma compra. A Ester aperta o botão; a venda pode vir
 * digitada ou, quando existir a fila do ERP, com `vendaId` e `origem: "erp"`. O token só aparece
 * nesta resposta: o banco guarda o hash. O CPF de quem comprou (opcional) vira máscara, HMAC e
 * cifrado (`lib/pasta/cpf.ts`) e não volta na resposta.
 */
export async function POST(req: NextRequest) {
  const negado = await requireAdmin();
  if (negado) return negado;

  const corpo = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const nome = campo(corpo?.nome);
  if (!nome) return NextResponse.json({ error: "Informe o nome da cliente." }, { status: 400 });
  const temCpf = corpo?.cpf !== undefined && corpo?.cpf !== null && corpo?.cpf !== "";
  const cpf = temCpf ? corpo?.cpf : null;
  if (temCpf && !cpfValido(cpf)) return NextResponse.json({ error: "CPF inválido. Mande como texto, com 11 dígitos." }, { status: 400 });

  const formulario = await formularioDaPasta();
  const vendaId = campo(corpo?.vendaId, 80);
  if (vendaId && (await prisma.convite.findFirst({ where: { formularioId: formulario.id, refExterna: vendaId }, select: { id: true } }))) {
    return NextResponse.json({ error: "Esta venda já tem formulário." }, { status: 409 });
  }

  const criado = await criarLink({
    nome,
    email: campo(corpo?.email),
    versao: campo(corpo?.versao, 40),
    vendaId,
    origem: vendaId ? campo(corpo?.origem, 20) ?? "erp" : "manual",
    cpf: cpf ? cpfDaCompra(cpf) : undefined,
  }).catch((erro: unknown) => {
    // Dois pedidos da mesma venda ao mesmo tempo: o índice único segura o segundo.
    if ((erro as { code?: string })?.code === "P2002") return null;
    throw erro;
  });
  if (!criado) return NextResponse.json({ error: "Esta venda já tem formulário." }, { status: 409 });
  const { id, token, expiraEm } = criado;
  return NextResponse.json(
    { id, link: `${req.nextUrl.origin}/formulario/${token}`, expiraEm },
    { status: 201, headers: PRIVADO }
  );
}
