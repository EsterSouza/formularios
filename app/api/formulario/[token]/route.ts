import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { limitar, logFormulario, naoEncontrado, PARCIAL, reler, respostaPorToken, SEM_CACHE, type RespostaPasta } from "@/lib/pasta/acesso";
import { emProducao, formularioEnviado, formularioTravado, jaEnviado, lerResposta, TAMANHO_MAXIMO_RESPOSTA, visaoPublica } from "@/lib/pasta/visao";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: { token: string } };

/** Abre o formulário pelo link. Rascunho salvo em um aparelho abre em outro. */
export async function GET(req: NextRequest, { params }: Params) {
  const limite = limitar(req, "abrir");
  if (limite) return limite;
  try {
    const resposta = await respostaPorToken(params.token);
    if (!resposta) return naoEncontrado();
    await marcarAcesso(resposta.convite.id);
    return NextResponse.json(visaoPublica(resposta), { headers: SEM_CACHE });
  } catch (erro) {
    logFormulario("abrir", 500, erro);
    return NextResponse.json({ error: "Não conseguimos abrir agora. Tente de novo." }, { status: 500 });
  }
}

/** Grava a primeira abertura e o último acesso, no máximo uma vez a cada 5 minutos por link. */
async function marcarAcesso(conviteId: string) {
  const agora = new Date();
  try {
    await prisma.convite.updateMany({ where: { id: conviteId, abertoEm: null }, data: { abertoEm: agora } });
    await prisma.convite.updateMany({
      where: { id: conviteId, OR: [{ ultimoAcessoEm: null }, { ultimoAcessoEm: { lt: new Date(agora.getTime() - 5 * 60_000) } }] },
      data: { ultimoAcessoEm: agora },
    });
  } catch (erro) {
    // O rastreio nunca impede a cliente de abrir o formulário.
    logFormulario("acesso", 500, erro);
  }
}

/**
 * Salva o rascunho: substitui a resposta inteira. Depois de enviado, só grava de novo quem
 * liberou (`.../liberar` volta o estado para parcial); aí corrige e envia de novo, até a produção
 * começar.
 */
export async function PUT(req: NextRequest, { params }: Params) {
  const limite = limitar(req, "salvar");
  if (limite) return limite;
  let respostaId: string | undefined;
  try {
    const resposta = await respostaPorToken(params.token);
    if (!resposta) return naoEncontrado();
    respostaId = resposta.id;
    if (formularioTravado(resposta)) return emProducao();
    if (formularioEnviado(resposta)) return jaEnviado();

    const texto = await req.text();
    if (Buffer.byteLength(texto) > TAMANHO_MAXIMO_RESPOSTA) {
      return NextResponse.json({ error: "Resposta grande demais." }, { status: 413 });
    }
    let corpo: unknown;
    try {
      corpo = JSON.parse(texto);
    } catch {
      corpo = null;
    }
    const nova = (corpo as { resposta?: unknown } | null)?.resposta;
    if (!nova || typeof nova !== "object" || Array.isArray(nova)) {
      return NextResponse.json({ error: "Resposta inválida." }, { status: 400 });
    }

    const atualizado = await gravar(resposta, nova as Record<string, unknown>);
    if (atualizado === "enviado") return jaEnviado();
    if (!atualizado) {
      return NextResponse.json(
        { conflito: true, error: "Este formulário foi alterado em outra aba ou aparelho. Recarregue a página para continuar." },
        { status: 409, headers: SEM_CACHE }
      );
    }
    return NextResponse.json(visaoPublica(atualizado), { headers: SEM_CACHE });
  } catch (erro) {
    logFormulario("salvar", 500, erro, respostaId);
    return NextResponse.json({ error: "Não conseguimos salvar agora. Suas respostas continuam na tela." }, { status: 500 });
  }
}

/**
 * Grava com a versão `_v` que a tela leu. Se outra aba ou outro aparelho gravou antes, a versão
 * não bate e nada é gravado (devolve null), para uma não apagar a outra sem aviso. Resposta sem
 * `_v` (tela antiga) grava sobre a versão atual. Só grava em rascunho e fora de produção: se o
 * envio chegou no meio, devolve "enviado" em vez de destrancar o formulário. Upload de arquivo
 * mexe só em `arquivos` e não atrapalha.
 */
async function gravar(resposta: RespostaPasta, nova: Record<string, unknown>) {
  let atual: Pick<RespostaPasta, "versaoDados" | "estado" | "travadaEm"> = resposta;
  const dados = JSON.parse(JSON.stringify(lerResposta(nova)));
  const etapa = Math.max(0, Math.min(7, Number(nova.step) || 0));
  for (let tentativa = 0; tentativa < 6; tentativa++) {
    if (atual.estado !== PARCIAL || atual.travadaEm) return "enviado" as const;
    if (typeof nova._v === "number" && nova._v !== atual.versaoDados) return null;
    const { count } = await prisma.resposta.updateMany({
      where: { id: resposta.id, versaoDados: atual.versaoDados, estado: PARCIAL, travadaEm: null },
      data: { dados, etapa, versaoDados: atual.versaoDados + 1 },
    });
    if (count === 1) return reler(resposta.id);
    const relido = await prisma.resposta.findUnique({ where: { id: resposta.id }, select: { versaoDados: true, estado: true, travadaEm: true } });
    if (!relido) return null;
    atual = relido;
  }
  throw new Error("Concorrência ao salvar o formulário");
}
