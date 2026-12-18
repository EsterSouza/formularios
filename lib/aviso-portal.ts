import { waitUntil } from "@vercel/functions";
import { prisma } from "@/lib/prisma";
import { ENVIADA, PASTA } from "@/lib/pasta/acesso";

/**
 * Conta ao portal do InspecVISA em que pé está o formulário da pasta (Ester, 18/12/2026): em espera
 * (ainda não abriu), em preenchimento ou enviado. Daí em diante quem avisa é o PastaVISA.
 *
 * Vai sempre a situação que está no banco, então repetir só confirma, e abrir a lista do painel manda
 * todas de novo. Nome, e-mail e CNPJ só servem para a equipe achar o cliente certo no InspecVISA;
 * nenhuma resposta do formulário vai.
 */

type Dados = { cad?: { cnpj?: unknown } } | null;

export async function avisarPortal(ids: string[], fetcher: typeof fetch = fetch): Promise<number> {
  const url = process.env.INSPECVISA_SUPABASE_URL?.trim().replace(/\/$/, "");
  const anon = process.env.INSPECVISA_SUPABASE_ANON_KEY?.trim();
  const chave = process.env.INSPECVISA_CHAVE_CONSULTA?.trim();
  if (!url || !anon || !chave || !ids.length) return 0;

  // O banco do InspecVISA aceita até 500 por aviso, o mesmo teto da lista do painel.
  const respostas = await prisma.resposta.findMany({
    where: { id: { in: ids.slice(0, 500) }, formulario: { especial: PASTA }, convite: { revogadoEm: null } },
    select: { id: true, estado: true, travadaEm: true, versaoDados: true, dados: true, convite: { select: { nome: true, email: true, abertoEm: true } } },
  });
  const avisos = respostas.flatMap((r) => {
    if (!r.convite) return [];
    const cnpj = (r.dados as Dados)?.cad?.cnpj;
    return [{
      source: "fichavisa",
      external_id: r.id,
      stage: r.travadaEm || r.estado === ENVIADA ? "enviado" : r.convite.abertoEm || r.versaoDados > 0 ? "preenchendo" : "espera",
      name: r.convite.nome,
      email: r.convite.email,
      document: typeof cnpj === "string" ? cnpj : null,
    }];
  });
  if (!avisos.length) return 0;

  const res = await fetcher(`${url}/rest/v1/rpc/sanitary_folder_notify`, {
    method: "POST",
    // No Supabase compartilhado a função mora no schema `inspecvisa`, e não no padrão da API.
    headers: { apikey: anon, Authorization: `Bearer ${anon}`, "Content-Type": "application/json", "Content-Profile": "inspecvisa" },
    body: JSON.stringify({ p_chave: chave, p_folders: avisos }),
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return avisos.length;
}

/** Avisa depois de responder: quem está no formulário não espera o InspecVISA. */
export function avisarPortalDepois(ids: string[]) {
  waitUntil(
    avisarPortal(ids).then(
      () => undefined,
      (erro) => console.error(JSON.stringify({ rota: "aviso-portal", erro: erro instanceof Error ? erro.message.slice(0, 80) : typeof erro }))
    )
  );
}
