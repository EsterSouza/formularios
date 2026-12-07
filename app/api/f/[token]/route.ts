import { NextRequest, NextResponse } from "next/server";
import { abrirConvite, jaEnviada, limitar, marcarAcesso, naoEncontrado, recusaEnviada, SEM_CACHE, visao } from "@/lib/acesso";
import { calcularPendencias, comArquivos, limparDados } from "@/lib/regras";
import { lerArquivos } from "@/lib/pasta/arquivos";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: { token: string } };

export async function GET(req: NextRequest, { params }: Params) {
  const limite = limitar(req, "abrir", 30);
  if (limite) return limite;
  const aberto = await abrirConvite(params.token);
  if (!aberto) return naoEncontrado();
  await marcarAcesso(aberto.convite.id);
  return NextResponse.json(visao(aberto), { headers: SEM_CACHE });
}

/**
 * Salva o rascunho. `versaoDados` é a versão que a tela leu: se outra aba gravou antes, nada é
 * gravado e a tela pede para recarregar, para uma não apagar a outra sem aviso.
 */
export async function PUT(req: NextRequest, { params }: Params) {
  const limite = limitar(req, "salvar", 90);
  if (limite) return limite;
  const aberto = await abrirConvite(params.token);
  if (!aberto) return naoEncontrado();

  const texto = await req.text();
  if (texto.length > 200_000) return NextResponse.json({ error: "Resposta grande demais." }, { status: 413 });
  let corpo: { dados?: unknown; etapa?: unknown; versaoDados?: unknown } = {};
  try {
    corpo = JSON.parse(texto);
  } catch {
    return NextResponse.json({ error: "Resposta inválida." }, { status: 400 });
  }
  const dados = limparDados(aberto.definicao, corpo.dados);
  const etapa = Math.max(0, Math.min(aberto.definicao.etapas.length - 1, Number(corpo.etapa) || 0));
  const lida = Number(corpo.versaoDados) || 0;
  const pendencias = calcularPendencias(aberto.definicao, comArquivos(aberto.definicao, dados, lerArquivos(aberto.convite.resposta?.arquivos)));
  const conflito = () =>
    NextResponse.json(
      { conflito: true, error: "Este formulário foi alterado em outra aba ou aparelho. Recarregue a página para continuar." },
      { status: 409, headers: SEM_CACHE }
    );

  const atual = aberto.convite.resposta;
  if (jaEnviada(atual?.estado)) return recusaEnviada();
  if (!atual) {
    if (lida !== 0) return conflito();
    try {
      await prisma.resposta.create({
        data: {
          formularioId: aberto.convite.formularioId,
          versaoId: aberto.versao.id,
          conviteId: aberto.convite.id,
          dados,
          etapa,
          versaoDados: 1,
          pendencias: JSON.parse(JSON.stringify(pendencias)),
        },
      });
    } catch {
      return conflito();
    }
  } else {
    const { count } = await prisma.resposta.updateMany({
      where: { id: atual.id, versaoDados: lida, estado: { not: "enviada" } },
      // A versão acompanha a troca para a mais nova (lib/acesso.ts), para o painel ler igual.
      data: { dados, etapa, versaoId: aberto.versao.id, versaoDados: lida + 1, estado: "parcial", pendencias: JSON.parse(JSON.stringify(pendencias)) },
    });
    if (count !== 1) {
      const relida = await prisma.resposta.findUnique({ where: { id: atual.id }, select: { estado: true } });
      return jaEnviada(relida?.estado) ? recusaEnviada() : conflito();
    }
  }
  const relido = await abrirConvite(params.token);
  return NextResponse.json(relido ? visao(relido) : {}, { headers: SEM_CACHE });
}
