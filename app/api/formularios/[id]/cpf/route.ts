import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/authorization";
import { respostaPorId } from "@/lib/pasta/acesso";
import { decifrarCpf, formatarCpf } from "@/lib/pasta/cpf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SEM_CACHE = { "Cache-Control": "no-store, private", Pragma: "no-cache" };

/**
 * CPF de quem comprou, inteiro, para a etiqueta de envio (03/12/2026, decisão da Ester). Só
 * administradora. Cada leitura fica registrada no log com o id da resposta, nunca com o número.
 */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const negado = await requireAdmin();
  if (negado) return negado;

  const r = await respostaPorId(params.id);
  if (!r) return NextResponse.json({ error: "Formulário não encontrado." }, { status: 404, headers: SEM_CACHE });
  const cpf = decifrarCpf(r.convite.cpfCifrado);
  console.info(JSON.stringify({ rota: "formularios/cpf", respostaId: r.id, lido: !!cpf }));
  if (!cpf) {
    return NextResponse.json({ error: "Este formulário não tem o CPF da compra. Grave em Trocar CPF da compra." }, { status: 404, headers: SEM_CACHE });
  }
  return NextResponse.json({ cpf: formatarCpf(cpf) }, { headers: SEM_CACHE });
}
