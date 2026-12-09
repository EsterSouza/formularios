import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/authorization";
import { refDaResposta, signedStorageDownloads } from "@/lib/armazenamento";
import { respostaPorId } from "@/lib/pasta/acesso";
import { lerArquivos } from "@/lib/pasta/arquivos";
import { gruposDeArquivos } from "@/lib/pasta/leitura";
import { caminhosNoZip, nomeSeguro } from "@/lib/pasta/pacote";
import { lerResposta } from "@/lib/pasta/visao";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Lista dos arquivos da cliente para o navegador da Ester montar o PDF e o zip (só
 * administradora). Cada arquivo vem com o caminho no zip e um link de leitura que vence em 10
 * minutos; sem Storage remoto (no computador), o link é a rota de arquivo por posição.
 */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const negado = await requireAdmin();
  if (negado) return negado;
  const r = await respostaPorId(params.id);
  if (!r) return NextResponse.json({ error: "Formulário não encontrado." }, { status: 404 });

  const arquivos = lerArquivos(r.arquivos);
  const grupos = gruposDeArquivos(arquivos, lerResposta(r.dados));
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
      nome: `Envio - ${nomeSeguro(r.convite.nome || "", "sem nome")}`,
      arquivos: itens.map(({ ref: _ref, ...i }, n) => {
        void _ref;
        return { ...i, url: links[n] ?? `/api/formularios/${r.id}/arquivo?chave=${encodeURIComponent(i.chave)}&i=${i.indice}` };
      }),
    },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}
