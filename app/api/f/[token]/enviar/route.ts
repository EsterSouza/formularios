import { NextRequest, NextResponse } from "next/server";
import { abrirConvite, jaEnviada, limitar, naoEncontrado, SEM_CACHE, visao } from "@/lib/acesso";
import { bloqueios, calcularPendencias, comArquivos, limparDados } from "@/lib/regras";
import { lerArquivos } from "@/lib/pasta/arquivos";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Envia a resposta salva. O servidor refaz as pendências: se falta algo, recusa, não importa o que
 * a tela diga. O envio entra na fila de eventos para o sistema que mandou o convite.
 */
export async function POST(req: NextRequest, { params }: { params: { token: string } }) {
  const limite = limitar(req, "enviar", 10);
  if (limite) return limite;
  const aberto = await abrirConvite(params.token);
  if (!aberto) return naoEncontrado();
  const resposta = aberto.convite.resposta;
  if (!resposta) return NextResponse.json({ error: "Responda o formulário antes de enviar." }, { status: 422 });
  // Já enviado: não manda de novo (clique duplo, aba antiga). Fica só para leitura.
  if (jaEnviada(resposta.estado)) return NextResponse.json(visao(aberto), { headers: SEM_CACHE });

  const dados = comArquivos(aberto.definicao, limparDados(aberto.definicao, resposta.dados), lerArquivos(resposta.arquivos));
  const pendencias = calcularPendencias(aberto.definicao, dados);
  const travas = bloqueios(pendencias);
  if (travas.length) {
    return NextResponse.json({ error: "Ainda falta o que é obrigatório.", bloqueios: travas.map((p) => p.texto) }, { status: 422, headers: SEM_CACHE });
  }

  const agora = new Date();
  await prisma.$transaction([
    prisma.resposta.update({
      where: { id: resposta.id },
      data: { estado: "enviada", enviadaEm: agora, versaoId: aberto.versao.id, pendencias: JSON.parse(JSON.stringify(pendencias)) },
    }),
    prisma.evento.create({
      data: {
        tipo: "resposta.enviada",
        respostaId: resposta.id,
        destino: aberto.convite.origem,
        payload: {
          formulario: aberto.convite.formulario.slug,
          versao: aberto.versao.numero,
          refExterna: aberto.convite.refExterna,
          enviadaEm: agora.toISOString(),
        },
      },
    }),
  ]);
  const relido = await abrirConvite(params.token);
  return NextResponse.json(relido ? visao(relido) : {}, { headers: SEM_CACHE });
}
