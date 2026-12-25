import { CATALOGO } from "@/lib/catalogo";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/authorization";
import { refDaResposta, signedStorageDownloads } from "@/lib/armazenamento";
import { definicaoSchema } from "@/lib/definicao";
import { prisma } from "@/lib/prisma";
import { lerArquivos } from "@/lib/pasta/arquivos";
import type { GrupoDeArquivos } from "@/lib/pasta/leitura";
import { caminhosNoZip, nomeSeguro } from "@/lib/pasta/pacote";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Arquivos de uma triagem (diagnóstico e qualquer formulário do motor genérico) para o navegador
 * da Ester montar o PDF e o zip, como na pasta (09/12/2026: o diagnóstico da Consultoria 360º não
 * tinha como baixar tudo). Só administradora. Uma pasta no zip por pergunta, na ordem do formulário.
 */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const negado = await requireAdmin();
  if (negado) return negado;
  const c = await prisma.convite.findUnique({ where: { id: params.id }, include: { resposta: true, formulario: true } });
  const r = c && !c.formulario.especial ? c.resposta : null;
  if (!c || !r) return NextResponse.json({ error: "Formulário não encontrado." }, { status: 404 });

  const versao = r.versaoId ? await prisma.formularioVersao.findUnique({ where: { id: r.versaoId } }) : null;
  const campos = versao ? definicaoSchema.parse(versao.definicao).etapas.flatMap((e) => e.campos) : [];
  const posicao = (chave: string) => {
    const i = campos.findIndex((campo) => campo.id === chave);
    return i < 0 ? campos.length : i;
  };
  const arquivos = lerArquivos(r.arquivos);
  const grupos: GrupoDeArquivos[] = Object.entries(arquivos)
    .filter(([, lista]) => lista.length)
    .sort(([a], [b]) => posicao(a) - posicao(b))
    .map(([chave, lista]) => ({
      chave,
      titulo: campos.find((campo) => campo.id === chave)?.rotulo ?? chave,
      arquivos: lista.map(({ nome, tipo, tamanho, em }, indice) => ({ indice, nome, tipo, tamanho, em })),
    }));
  const caminhos = caminhosNoZip(grupos);
  const itens = grupos
    .flatMap((g, gi) =>
      g.arquivos.map((a, ai) => ({ chave: g.chave, titulo: g.titulo, indice: a.indice, nome: a.nome, tipo: a.tipo, tamanho: a.tamanho, caminho: caminhos[gi][ai], ref: arquivos[g.chave]?.[a.indice]?.ref }))
    )
    .filter((i) => refDaResposta(i.ref, r.id));

  let links: Array<string | null>;
  try {
    links = await signedStorageDownloads(itens.map((i) => i.ref!));
  } catch {
    return NextResponse.json({ error: "Não deu para preparar os arquivos agora. Tente de novo." }, { status: 502 });
  }

  return NextResponse.json(
    {
      nome: `${nomeSeguro(CATALOGO.find((i) => i.slug === c.formulario.slug)?.nome ?? c.formulario.nome, "Formulário")} - ${nomeSeguro(c.nome || "", "sem nome")}`,
      arquivos: itens.map(({ ref: _ref, ...i }, n) => {
        void _ref;
        return { ...i, url: links[n] ?? `/api/formularios/r/${c.id}/arquivo?chave=${encodeURIComponent(i.chave)}&i=${i.indice}` };
      }),
    },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}
