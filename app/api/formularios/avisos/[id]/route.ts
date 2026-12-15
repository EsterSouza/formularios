import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth/authorization";
import { canalLigado, enviarAviso, type Canal } from "@/lib/avisos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Manda um aviso de teste agora. */
export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const negado = await requireAdmin();
  if (negado) return negado;
  const a = await prisma.avisado.findUnique({ where: { id: params.id } });
  if (!a) return NextResponse.json({ error: "Este aviso não existe mais." }, { status: 404 });
  if (!canalLigado(a.canal as Canal)) return NextResponse.json({ error: "Este canal ainda não foi ligado." }, { status: 409 });
  const aviso = { cliente: "Cliente de teste", formulario: "Teste de aviso", detalhe: "", caminho: "/formularios" };
  const r = await enviarAviso(a, aviso, `teste:${a.id}:${Date.now()}`);
  if (r.status >= 200 && r.status < 300) return NextResponse.json({ ok: true });
  console.error(JSON.stringify({ rota: "avisos/teste", canal: a.canal, status: r.status, erro: r.erro }));
  return NextResponse.json({ error: "O teste não saiu. Tente de novo." }, { status: 502 });
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const negado = await requireAdmin();
  if (negado) return negado;
  await prisma.avisado.deleteMany({ where: { id: params.id } });
  return NextResponse.json({ ok: true });
}
