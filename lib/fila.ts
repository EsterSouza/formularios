/**
 * Entrega da fila de eventos (`Evento`) para os outros sistemas. Por enquanto só o PastaVISA:
 * `POST {PASTAVISA_URL}/api/integracao/formularios` com `Authorization: Bearer
 * {PASTAVISA_INTEGRACAO_CHAVE}`. Sem as duas variáveis, não tenta e não falha: o evento fica
 * pendente até a integração ser ligada.
 *
 * Respostas do PastaVISA: 201 criada e 200 atualizada (entregue); 409 pasta já em produção, 400
 * corpo inválido e 413 grande demais (recusado: tentar de novo não resolve); 401, 503, 5xx e falha
 * de rede ficam pendentes para a próxima rodada. Se a mesma resposta foi enviada de novo, só o
 * evento mais novo vai; os anteriores ficam "substituido", para um envio velho nunca chegar depois
 * de um novo.
 */

import { waitUntil } from "@vercel/functions";
import { prisma } from "@/lib/prisma";

export const DESTINO_PASTAVISA = "pastavisa";
const MAXIMO_TENTATIVAS = 20;
const RECUSA_DEFINITIVA = new Set([400, 409, 413]);

export type ResultadoFila = { entregues: number; recusados: number; substituidos: number; pendentes: number; desligada?: boolean };

export async function entregarFila(fetcher: typeof fetch = fetch): Promise<ResultadoFila> {
  const resultado: ResultadoFila = { entregues: 0, recusados: 0, substituidos: 0, pendentes: 0 };
  const url = process.env.PASTAVISA_URL?.trim().replace(/\/$/, "");
  const chave = process.env.PASTAVISA_INTEGRACAO_CHAVE?.trim();
  if (!url || !chave) return { ...resultado, desligada: true };

  const eventos = await prisma.evento.findMany({
    where: { destino: DESTINO_PASTAVISA, situacao: "pendente" },
    orderBy: { criadoEm: "desc" },
    take: 50,
  });
  const vistos = new Set<string>();
  for (const evento of eventos) {
    const chaveResposta = `${evento.tipo}:${evento.respostaId ?? evento.id}`;
    if (vistos.has(chaveResposta)) {
      await prisma.evento.updateMany({ where: { id: evento.id, situacao: "pendente" }, data: { situacao: "substituido" } });
      resultado.substituidos++;
      continue;
    }
    vistos.add(chaveResposta);
    let status = 0;
    let erro: string;
    try {
      const res = await fetcher(`${url}/api/integracao/formularios`, {
        method: "POST",
        headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
        body: JSON.stringify(evento.payload),
        signal: AbortSignal.timeout(15_000),
        cache: "no-store",
      });
      status = res.status;
      erro = `HTTP ${status}`;
    } catch (e) {
      erro = e instanceof Error ? e.name : "erro";
    }
    const tentativas = evento.tentativas + 1;
    if (status === 200 || status === 201) {
      await prisma.evento.update({ where: { id: evento.id }, data: { situacao: "entregue", entregueEm: new Date(), tentativas, ultimoErro: null } });
      resultado.entregues++;
    } else if (RECUSA_DEFINITIVA.has(status) || tentativas >= MAXIMO_TENTATIVAS) {
      await prisma.evento.update({ where: { id: evento.id }, data: { situacao: "recusado", tentativas, ultimoErro: erro } });
      resultado.recusados++;
    } else {
      await prisma.evento.update({ where: { id: evento.id }, data: { tentativas, ultimoErro: erro } });
      resultado.pendentes++;
    }
  }
  return resultado;
}

/**
 * Entrega depois de responder. Na Vercel, trabalho solto depois da resposta congela até o próximo
 * acesso (08/12/2026: respostas chegaram ao PastaVISA com 20 h de atraso); o `waitUntil` mantém a
 * função viva até a fila terminar. Fora da Vercel (testes, dev), a promessa só roda.
 */
export function entregarDepois(aoFalhar: (erro: unknown) => void = () => undefined) {
  waitUntil(entregarFila().then(() => undefined, aoFalhar));
}

/**
 * Quais respostas já viraram pasta no PastaVISA e a versão marcada lá (`GET {PASTAVISA_URL}/api/
 * integracao/formularios?ids=`). Fora do ar, sem integração ou resposta estranha: null, e a lista
 * segue sem perguntar.
 */
export async function emProducaoNoPastavisa(
  ids: string[],
  fetcher: typeof fetch = fetch
): Promise<{ ids: string[]; versoes: Record<string, string> } | null> {
  const url = process.env.PASTAVISA_URL?.trim().replace(/\/$/, "");
  const chave = process.env.PASTAVISA_INTEGRACAO_CHAVE?.trim();
  if (!url || !chave || !ids.length) return null;
  try {
    const res = await fetcher(`${url}/api/integracao/formularios?ids=${ids.slice(0, 200).map(encodeURIComponent).join(",")}`, {
      headers: { Authorization: `Bearer ${chave}` },
      signal: AbortSignal.timeout(4_000),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const corpo = (await res.json()) as { emProducao?: unknown; versoes?: unknown };
    if (!Array.isArray(corpo.emProducao)) return null;
    const versoes: Record<string, string> = {};
    if (corpo.versoes && typeof corpo.versoes === "object") {
      for (const [id, v] of Object.entries(corpo.versoes)) if (typeof v === "string" && v.trim()) versoes[id] = v.trim().slice(0, 80);
    }
    return { ids: corpo.emProducao.filter((i): i is string => typeof i === "string"), versoes };
  } catch {
    return null;
  }
}

/**
 * Etiquetas da lista do painel: entregue ao PastaVISA e, se a pasta já foi criada lá, trava a
 * resposta (`travadaEm`), que vira "Em produção" e a cliente não muda mais (08/12/2026). Traz
 * também a versão que a Ester marcou na pasta, que vale mais que a da compra.
 */
export async function sincronizarComPastavisa<R extends { id: string; estado: string; travadaEm: Date | null }>(
  respostas: R[],
  fetcher: typeof fetch = fetch
): Promise<{ respostas: R[]; noPastavisa: Set<string>; versoes: Record<string, string> }> {
  const enviadas = respostas.filter((r) => r.estado === "enviada").map((r) => r.id);
  if (!enviadas.length) return { respostas, noPastavisa: new Set(), versoes: {} };
  const entregues = await prisma.evento.findMany({
    where: { destino: DESTINO_PASTAVISA, situacao: "entregue", respostaId: { in: enviadas } },
    select: { respostaId: true },
  });
  const noPastavisa = new Set(entregues.map((e) => e.respostaId).filter((i): i is string => !!i));
  const perguntar = respostas.filter((r) => noPastavisa.has(r.id)).map((r) => r.id);
  const resposta = perguntar.length ? await emProducaoNoPastavisa(perguntar, fetcher) : null;
  const versoes = resposta?.versoes ?? {};
  const novas = (resposta?.ids ?? []).filter((id) => respostas.some((r) => r.id === id && !r.travadaEm));
  if (!novas.length) return { respostas, noPastavisa, versoes };
  const agora = new Date();
  await prisma.resposta.updateMany({ where: { id: { in: novas }, travadaEm: null }, data: { travadaEm: agora } });
  const travar = new Set(novas);
  return { respostas: respostas.map((r) => (travar.has(r.id) ? { ...r, travadaEm: agora } : r)), noPastavisa, versoes };
}
