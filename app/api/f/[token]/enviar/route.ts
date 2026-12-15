import { NextRequest, NextResponse } from "next/server";
import { abrirConvite, jaEnviada, limitar, naoEncontrado, SEM_CACHE, visao } from "@/lib/acesso";
import { bloqueios, calcularPendencias, comArquivos, limparDados } from "@/lib/regras";
import { lerArquivos } from "@/lib/pasta/arquivos";
import { prisma } from "@/lib/prisma";
import { entregarDepois } from "@/lib/fila";
import { caminhoNoPainel, DESTINO_N8N, envioParaN8n } from "@/lib/n8n";
import { criarAvisos } from "@/lib/avisos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Envia a resposta salva. O servidor refaz as pendências: se falta algo, recusa, não importa o que
 * a tela diga. O envio entra na fila de eventos para o sistema que mandou o convite e para o fluxo
 * de formulários do n8n, que registra no ERP (`lib/n8n.ts`).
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
    prisma.evento.create({
      data: {
        tipo: "resposta.enviada",
        respostaId: resposta.id,
        destino: DESTINO_N8N,
        payload: JSON.parse(
          JSON.stringify(
            envioParaN8n({
              respostaId: resposta.id,
              conviteId: aberto.convite.id,
              slug: aberto.convite.formulario.slug,
              pasta: false,
              dados,
              convite: aberto.convite,
              origem: resposta.origem,
              enviadaEm: agora,
            })
          )
        ),
      },
    }),
  ]);
  await criarAvisos({
    respostaId: resposta.id,
    slug: aberto.convite.formulario.slug,
    formulario: aberto.convite.formulario.nome,
    cliente: aberto.convite.nome ?? (typeof dados.nome === "string" ? dados.nome : null),
    detalhe: aberto.convite.produto ?? "",
    caminho: caminhoNoPainel({ pasta: false, respostaId: resposta.id, conviteId: aberto.convite.id }),
  });
  // Tenta entregar já; o que não for fica na fila.
  entregarDepois((erro) => console.error(JSON.stringify({ rota: "fila", status: 500, erro: erro instanceof Error ? erro.name : typeof erro })));
  const relido = await abrirConvite(params.token);
  return NextResponse.json(relido ? visao(relido) : {}, { headers: SEM_CACHE });
}
