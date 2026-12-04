import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/authorization";
import { contentDispositionHeader, readStorageBuffer, refDaResposta } from "@/lib/armazenamento";
import { prisma } from "@/lib/prisma";
import { lerArquivos } from "@/lib/pasta/arquivos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Abre na aba só o que o navegador mostra sem rodar nada; o resto baixa. */
const MOSTRA = /^(image\/(jpeg|png|webp)|application\/pdf)$/;

/**
 * Um arquivo de uma triagem (só administradora), pelo id do convite, pela chave e pela posição.
 * O caminho sai da resposta gravada no servidor.
 */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const negado = await requireAdmin();
  if (negado) return negado;
  const chave = req.nextUrl.searchParams.get("chave") || "";
  const indice = Number(req.nextUrl.searchParams.get("i") ?? "x");
  const convite = await prisma.convite.findUnique({ where: { id: params.id }, include: { resposta: true, formulario: true } });
  const r = convite && !convite.formulario.especial ? convite.resposta : null;
  const lista = r ? lerArquivos(r.arquivos) : {};
  const arquivo = r && Number.isInteger(indice) && Object.hasOwn(lista, chave) ? lista[chave]?.[indice] : undefined;
  if (!r || !arquivo || !refDaResposta(arquivo.ref, r.id)) return NextResponse.json({ error: "Arquivo não encontrado." }, { status: 404 });

  try {
    const corpo = await readStorageBuffer(arquivo.ref);
    const mostra = MOSTRA.test(arquivo.tipo);
    const disposicao = contentDispositionHeader(arquivo.nome);
    return new NextResponse(new Uint8Array(corpo), {
      headers: {
        "Content-Type": mostra ? arquivo.tipo : "application/octet-stream",
        "Content-Disposition": mostra ? disposicao.replace(/^attachment/, "inline") : disposicao,
        "Cache-Control": "no-store, private",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      },
    });
  } catch {
    return NextResponse.json({ error: "Não deu para abrir o arquivo agora." }, { status: 502 });
  }
}
