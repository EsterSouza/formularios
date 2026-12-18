import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { avisarPortalDepois } from "@/lib/aviso-portal";
import { ENVIADA, limitar, logFormulario, naoEncontrado, PARCIAL, reler, respostaPorToken, SEM_CACHE } from "@/lib/pasta/acesso";
import { cpfConfere } from "@/lib/pasta/cpf";
import { edicaoLivreAte, emProducao, formularioEnviado, formularioTravado, visaoPublica } from "@/lib/pasta/visao";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: { token: string } };

/** Tentativas antes de travar; a trava dura 24 h ou até a Ester liberar. */
const TENTATIVAS = 5;
const TRAVA_MS = 24 * 60 * 60 * 1000;

/**
 * Libera para corrigir um formulário já enviado (03/12/2026, pedido da Ester). Nas 24 h depois
 * do envio basta o link. Depois, só o link não dá, porque ele pode ter sido repassado: a cliente
 * digita o CPF da compra; o servidor compara com o HMAC (o CPF nunca é gravado nem registrado em
 * log) e, se conferir, volta o estado para parcial. Ela corrige e envia de novo.
 *
 * A tentativa é gasta ANTES de comparar, numa gravação só, condicionada a não estar travado e a
 * ter tentativa sobrando. Assim pedidos em paralelo não furam o limite: no máximo 5 chegam à
 * comparação. A trava não zera o contador; só a trava vencida (ou a Ester) zera. O limite por IP
 * é só um reforço.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const limite = limitar(req, "liberar");
  if (limite) return limite;
  let respostaId: string | undefined;
  try {
    const resposta = await respostaPorToken(params.token);
    if (!resposta) return naoEncontrado();
    const id = (respostaId = resposta.id);
    const conviteId = resposta.convite.id;
    if (formularioTravado(resposta)) return emProducao();
    if (!formularioEnviado(resposta)) return NextResponse.json(visaoPublica(resposta), { headers: SEM_CACHE });
    // Nas 24 h depois do envio, editar não pede CPF (pedido da Ester, 03/12).
    if (edicaoLivreAte(resposta)) {
      await prisma.resposta.updateMany({ where: { id, estado: ENVIADA, travadaEm: null }, data: { estado: PARCIAL } });
      const atual = await reler(id);
      if (!atual) return naoEncontrado();
      if (formularioTravado(atual)) return emProducao();
      avisarPortalDepois([id]);
      logFormulario("liberar", 200, undefined, id);
      return NextResponse.json(visaoPublica(atual), { headers: SEM_CACHE });
    }
    if (!resposta.convite.cpfHash) {
      return NextResponse.json(
        { semCpf: true, error: "Para corrigir, fale com a Ester. Ela libera o formulário para você." },
        { status: 409, headers: SEM_CACHE }
      );
    }

    const agora = new Date();
    // Trava vencida: recomeça a contagem.
    await prisma.convite.updateMany({
      where: { id: conviteId, liberarBloqueadoAte: { lte: agora } },
      data: { liberarBloqueadoAte: null, liberarErros: 0 },
    });
    // Gasta a tentativa antes de comparar.
    const reserva = await prisma.convite.updateMany({
      where: { id: conviteId, liberarBloqueadoAte: null, liberarErros: { lt: TENTATIVAS } },
      data: { liberarErros: { increment: 1 } },
    });
    if (!reserva.count) return await semTentativa(id, conviteId, agora);

    const corpo = (await req.json().catch(() => null)) as { cpf?: unknown } | null;
    if (!cpfConfere(corpo?.cpf, resposta.convite.cpfHash)) {
      const linha = await prisma.convite.findUnique({ where: { id: conviteId }, select: { liberarErros: true } });
      const erros = linha?.liberarErros ?? TENTATIVAS;
      logFormulario("liberar", 403, undefined, id);
      if (erros >= TENTATIVAS) return await travar(conviteId, agora, id);
      return NextResponse.json(
        { error: "Esse CPF não é o da compra. Confira e tente de novo.", restantes: TENTATIVAS - erros },
        { status: 403, headers: SEM_CACHE }
      );
    }

    // Só sai de "enviada" se ainda não travou nem entrou em produção no meio.
    const naoTravado = await prisma.convite.updateMany({ where: { id: conviteId, liberarBloqueadoAte: null }, data: { liberarErros: 0 } });
    if (naoTravado.count) {
      await prisma.resposta.updateMany({ where: { id, estado: ENVIADA, travadaEm: null }, data: { estado: PARCIAL } });
    }
    const atual = await reler(id);
    if (!atual) return naoEncontrado();
    if (formularioTravado(atual)) return emProducao();
    if (!naoTravado.count && atual.convite.liberarBloqueadoAte) return bloqueado(atual.convite.liberarBloqueadoAte);
    avisarPortalDepois([id]);
    logFormulario("liberar", 200, undefined, id);
    return NextResponse.json(visaoPublica(atual), { headers: SEM_CACHE });
  } catch (erro) {
    logFormulario("liberar", 500, erro, respostaId);
    return NextResponse.json({ error: "Não conseguimos conferir agora. Tente de novo." }, { status: 500, headers: SEM_CACHE });
  }
}

/** Sem tentativa sobrando: trava (se ainda não travou) ou explica por quê. */
async function semTentativa(id: string, conviteId: string, agora: Date) {
  const atual = await reler(id);
  if (!atual) return naoEncontrado();
  if (formularioTravado(atual)) return emProducao();
  if (atual.estado !== ENVIADA) return NextResponse.json(visaoPublica(atual), { headers: SEM_CACHE });
  if (atual.convite.liberarBloqueadoAte) return bloqueado(atual.convite.liberarBloqueadoAte);
  return travar(conviteId, agora, id);
}

async function travar(conviteId: string, agora: Date, respostaId: string) {
  const ate = new Date(agora.getTime() + TRAVA_MS);
  // Só grava se ninguém travou antes; o contador fica como está.
  await prisma.convite.updateMany({ where: { id: conviteId, liberarBloqueadoAte: null }, data: { liberarBloqueadoAte: ate } });
  const linha = await prisma.convite.findUnique({ where: { id: conviteId }, select: { liberarBloqueadoAte: true } });
  logFormulario("liberar", 429, undefined, respostaId);
  return bloqueado(linha?.liberarBloqueadoAte ?? ate);
}

const bloqueado = (ate: Date) =>
  NextResponse.json(
    { bloqueadoAte: ate, error: "Muitas tentativas com CPF errado. Tente de novo amanhã ou fale com a Ester." },
    { status: 429, headers: SEM_CACHE }
  );
