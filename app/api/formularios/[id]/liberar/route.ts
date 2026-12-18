import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth/authorization";
import { avisarPortalDepois } from "@/lib/aviso-portal";
import { PARCIAL, respostaPorId } from "@/lib/pasta/acesso";
import { cpfDaCompra, cpfValido } from "@/lib/pasta/cpf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * A Ester libera para corrigir um formulário já enviado, sem o CPF da cliente (só administradora).
 * Serve para compra sem CPF, cliente travada por erro e CPF errado na compra; nesse caso manda
 * `cpf` e ele é trocado (máscara, HMAC e cifrado, como na criação). Zera a trava de tentativas.
 * Não libera em produção. Com `soCpf: true`, só grava o CPF e não mexe no estado.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const negado = await requireAdmin();
  if (negado) return negado;

  const corpo = (await req.json().catch(() => null)) as { cpf?: unknown; soCpf?: unknown } | null;
  const trocaCpf = corpo?.cpf !== undefined && corpo?.cpf !== null && corpo?.cpf !== "";
  if (trocaCpf && !cpfValido(corpo?.cpf)) return NextResponse.json({ error: "CPF inválido. Mande como texto, com 11 dígitos." }, { status: 400 });
  const soCpf = corpo?.soCpf === true;
  if (soCpf && !trocaCpf) return NextResponse.json({ error: "Digite o CPF." }, { status: 400 });

  const r = await respostaPorId(params.id);
  if (!r) return NextResponse.json({ error: "Formulário não encontrado." }, { status: 404 });
  if (r.travadaEm) return NextResponse.json({ error: "A produção dessa pasta já começou." }, { status: 409 });

  const ok = await prisma.$transaction(async (tx) => {
    if (!soCpf) {
      const { count } = await tx.resposta.updateMany({ where: { id: r.id, travadaEm: null }, data: { estado: PARCIAL } });
      if (!count) return false;
    }
    await tx.convite.update({
      where: { id: r.convite.id },
      data: { ...(soCpf ? {} : { liberarErros: 0, liberarBloqueadoAte: null }), ...(trocaCpf ? cpfDaCompra(corpo?.cpf) : {}) },
    });
    return true;
  });
  if (!ok) return NextResponse.json({ error: "A produção dessa pasta já começou." }, { status: 409 });
  if (!soCpf) avisarPortalDepois([r.id]);
  return NextResponse.json({ id: r.id, liberado: !soCpf, cpfTrocado: trocaCpf }, { headers: { "Cache-Control": "no-store" } });
}
