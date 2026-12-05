import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { limitar, logFormulario, naoEncontrado, reler, respostaPorToken, SEM_CACHE } from "@/lib/pasta/acesso";
import { cpfDaCompra, cpfValido } from "@/lib/pasta/cpf";
import { cpfJaUsado, ORIGEM_FIXO } from "@/lib/pasta/fixo";
import { emProducao, formularioEnviado, formularioTravado, jaEnviado, visaoPublica } from "@/lib/pasta/visao";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: { token: string } };

/**
 * A compra veio sem CPF (ex.: link direto do banco, 03/12/2026): a cliente informa uma vez. O CPF
 * vai para o convite como máscara, HMAC e cifrado, igual ao da compra, e nunca para a resposta nem
 * para o log. Só grava se o convite ainda não tem CPF: quem tem o link não troca o CPF de outra
 * pessoa. Se ela errou, marca "Não é o meu CPF" e a Ester corrige pelo painel.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const limite = limitar(req, "cpf");
  if (limite) return limite;
  let respostaId: string | undefined;
  try {
    const resposta = await respostaPorToken(params.token);
    if (!resposta) return naoEncontrado();
    respostaId = resposta.id;
    if (formularioTravado(resposta)) return emProducao();
    if (formularioEnviado(resposta)) return jaEnviado();
    if (resposta.convite.cpfHash) {
      return NextResponse.json({ error: "O CPF já foi informado." }, { status: 409, headers: SEM_CACHE });
    }
    const corpo = (await req.json().catch(() => null)) as { cpf?: unknown } | null;
    if (!cpfValido(corpo?.cpf)) {
      return NextResponse.json({ error: "Confira o CPF. Esse número não existe." }, { status: 400, headers: SEM_CACHE });
    }
    // Link fixo: um formulário por CPF.
    if (resposta.convite.origem === ORIGEM_FIXO && (await cpfJaUsado(String(corpo!.cpf), resposta.convite.id, resposta.formularioId))) {
      return NextResponse.json(
        { error: "Já existe um formulário com este CPF. Fale com a gente no WhatsApp (21) 99339-7315." },
        { status: 409, headers: SEM_CACHE }
      );
    }
    const { count } = await prisma.convite.updateMany({
      where: { id: resposta.convite.id, cpfHash: null },
      data: cpfDaCompra(corpo!.cpf),
    });
    if (count === 0) return NextResponse.json({ error: "O CPF já foi informado." }, { status: 409, headers: SEM_CACHE });
    const atual = await reler(resposta.id);
    if (!atual) return naoEncontrado();
    logFormulario("cpf", 200, undefined, resposta.id);
    return NextResponse.json(visaoPublica(atual), { headers: SEM_CACHE });
  } catch (erro) {
    logFormulario("cpf", 500, erro, respostaId);
    return NextResponse.json({ error: "Não conseguimos salvar o CPF agora. Tente de novo." }, { status: 500, headers: SEM_CACHE });
  }
}
