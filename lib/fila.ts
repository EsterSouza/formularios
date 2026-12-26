/**
 * Entrega da fila de eventos (`Evento`) para os outros sistemas. Três destinos:
 *
 * - PastaVISA: `POST {PASTAVISA_URL}/api/integracao/formularios` com `Authorization: Bearer
 *   {PASTAVISA_INTEGRACAO_CHAVE}`. 201 criada e 200 atualizada (entregue); 409 pasta já em produção,
 *   400 corpo inválido e 413 grande demais (recusado: tentar de novo não resolve).
 * - n8n (`lib/n8n.ts`, 11/12/2026): o fluxo de formulários, que entrega ao ERP. `POST
 *   {N8N_FORMULARIOS_URL}` com `X-Form-Token`. 200 entregue; 400, 413 e 422 recusado. 403 (segredo
 *   errado), 502 e 503 (o ERP falhou) ficam pendentes.
 * - Cópia do termo aceito (26/12/2026): o PastaVISA manda o e-mail à cliente, `POST
 *   {PASTAVISA_URL}/api/integracao/copia-termo`. O evento é também o registro da versão e da data.
 *
 * Sem as variáveis de um destino, ele não tenta e não falha: o evento fica pendente até a integração
 * ser ligada. 401, 5xx e falha de rede ficam pendentes para a próxima rodada. Se a mesma resposta foi
 * enviada de novo, só o evento mais novo vai; os anteriores ficam "substituido", para um envio velho
 * nunca chegar depois de um novo.
 */

import { waitUntil } from "@vercel/functions";
import { prisma } from "@/lib/prisma";
import { alvoN8n, DESTINO_N8N } from "@/lib/n8n";
import { entregarAvisos } from "@/lib/avisos";

export const DESTINO_PASTAVISA = "pastavisa";
export const DESTINO_COPIA_TERMO = "copia-termo";
const MAXIMO_TENTATIVAS = 20;

type Alvo = { url: string; headers: Record<string, string> };
type Destino = {
  nome: string;
  alvo: () => Alvo | null;
  entregue: Set<number>;
  recusa: Set<number>;
  corpo: (evento: { id: string; payload: unknown }) => unknown;
};

function alvoPastavisa(rota: string): Alvo | null {
  const url = process.env.PASTAVISA_URL?.trim().replace(/\/$/, "");
  const chave = process.env.PASTAVISA_INTEGRACAO_CHAVE?.trim();
  return url && chave ? { url: `${url}/api/integracao/${rota}`, headers: { Authorization: `Bearer ${chave}` } } : null;
}

const DESTINOS: Destino[] = [
  {
    nome: DESTINO_PASTAVISA,
    alvo: () => alvoPastavisa("formularios"),
    entregue: new Set([200, 201]),
    recusa: new Set([400, 409, 413]),
    corpo: (evento) => evento.payload,
  },
  {
    nome: DESTINO_N8N,
    alvo: alvoN8n,
    entregue: new Set([200]),
    recusa: new Set([400, 413, 422]),
    // O id do evento é o evento_id: a repetição da mesma entrega não duplica no ERP.
    corpo: (evento) => ({ ...(evento.payload as Record<string, unknown>), evento_id: `fichavisa-${evento.id}` }),
  },
  {
    nome: DESTINO_COPIA_TERMO,
    alvo: () => alvoPastavisa("copia-termo"),
    entregue: new Set([200]),
    recusa: new Set([400]),
    corpo: (evento) => evento.payload,
  },
];

export type ResultadoFila = { entregues: number; recusados: number; substituidos: number; pendentes: number; desligada?: boolean };

export async function entregarFila(fetcher: typeof fetch = fetch): Promise<ResultadoFila> {
  const resultado: ResultadoFila = { entregues: 0, recusados: 0, substituidos: 0, pendentes: 0 };
  let ligados = 0;
  for (const destino of DESTINOS) {
    const alvo = destino.alvo();
    if (!alvo) continue;
    ligados++;
    await entregarDestino(destino, alvo, fetcher, resultado);
  }
  return ligados ? resultado : { ...resultado, desligada: true };
}

async function entregarDestino(destino: Destino, alvo: Alvo, fetcher: typeof fetch, resultado: ResultadoFila) {
  const eventos = await prisma.evento.findMany({
    where: { destino: destino.nome, situacao: "pendente" },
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
      const res = await fetcher(alvo.url, {
        method: "POST",
        headers: { ...alvo.headers, "Content-Type": "application/json" },
        body: JSON.stringify(destino.corpo(evento)),
        signal: AbortSignal.timeout(15_000),
        cache: "no-store",
      });
      status = res.status;
      erro = `HTTP ${status}`;
    } catch (e) {
      erro = e instanceof Error ? e.name : "erro";
    }
    const tentativas = evento.tentativas + 1;
    if (destino.entregue.has(status)) {
      await prisma.evento.update({ where: { id: evento.id }, data: { situacao: "entregue", entregueEm: new Date(), tentativas, ultimoErro: null } });
      resultado.entregues++;
    } else if (destino.recusa.has(status) || tentativas >= MAXIMO_TENTATIVAS) {
      await prisma.evento.update({ where: { id: evento.id }, data: { situacao: "recusado", tentativas, ultimoErro: erro } });
      resultado.recusados++;
    } else {
      await prisma.evento.update({ where: { id: evento.id }, data: { tentativas, ultimoErro: erro } });
      resultado.pendentes++;
    }
  }
}

/**
 * Entrega depois de responder. Na Vercel, trabalho solto depois da resposta congela até o próximo
 * acesso (08/12/2026: respostas chegaram ao PastaVISA com 20 h de atraso); o `waitUntil` mantém a
 * função viva até a fila terminar. Fora da Vercel (testes, dev), a promessa só roda.
 */
export function entregarDepois(aoFalhar: (erro: unknown) => void = () => undefined) {
  // Os avisos da equipe não esperam o PastaVISA nem o n8n responderem.
  waitUntil(Promise.all([entregarFila().then(() => undefined, aoFalhar), entregarAvisos().catch(aoFalhar)]).then(() => undefined));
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
  const resposta = noPastavisa.size ? await emProducaoNoPastavisa(Array.from(noPastavisa), fetcher) : null;
  const versoes = resposta?.versoes ?? {};
  const novas = (resposta?.ids ?? []).filter((id) => respostas.some((r) => r.id === id && !r.travadaEm));
  if (!novas.length) return { respostas, noPastavisa, versoes };
  const agora = new Date();
  await prisma.resposta.updateMany({ where: { id: { in: novas }, travadaEm: null }, data: { travadaEm: agora } });
  const travar = new Set(novas);
  return { respostas: respostas.map((r) => (travar.has(r.id) ? { ...r, travadaEm: agora } : r)), noPastavisa, versoes };
}
