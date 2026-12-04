import { NextRequest, NextResponse } from "next/server";
import { criarLink, limitar, logFormulario, SEM_CACHE } from "@/lib/pasta/acesso";
import { cpfDaCompra, cpfValido, soDigitos } from "@/lib/pasta/cpf";
import { cnpjJaUsado, cpfJaUsado, ligarVenda, ORIGEM_FIXO, passouDoTeto } from "@/lib/pasta/fixo";
import { cnpjValido } from "@/lib/pasta/opcoes";
import { emailValido } from "@/lib/pasta/pendencias";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WHATSAPP = "Fale com a gente no WhatsApp (21) 99339-7315.";
const erro = (texto: string, status: number) => NextResponse.json({ error: texto }, { status, headers: SEM_CACHE });

/**
 * Link fixo (formularios.treinavisa.com.br/pasta): cria o formulário da cliente com nome, e-mail
 * e CPF ou CNPJ e devolve o código do link dela. Um formulário por CPF ou CNPJ. Regras em
 * lib/pasta/fixo.ts.
 */
export async function POST(req: NextRequest) {
  const limite = limitar(req, "comecar");
  if (limite) return limite;
  try {
    const corpo = (await req.json().catch(() => null)) as { nome?: unknown; email?: unknown; documento?: unknown } | null;
    const nome = typeof corpo?.nome === "string" ? corpo.nome.trim().replace(/\s+/g, " ").slice(0, 200) : "";
    const email = typeof corpo?.email === "string" ? corpo.email.trim().toLowerCase().slice(0, 200) : "";
    const documento = soDigitos(corpo?.documento);
    if (nome.length < 3) return erro("Digite seu nome completo.", 400);
    if (!emailValido(email)) return erro("Confira o e-mail.", 400);
    const ehCpf = documento.length === 11;
    if (ehCpf ? !cpfValido(documento) : !cnpjValido(documento)) return erro("Confira o CPF ou CNPJ. Esse número não existe.", 400);

    if (await passouDoTeto()) return erro(`Não conseguimos abrir um formulário novo agora. ${WHATSAPP}`, 429);
    if (ehCpf ? await cpfJaUsado(documento) : await cnpjJaUsado(documento)) {
      return erro(`Já existe um formulário com este ${ehCpf ? "CPF" : "CNPJ"}. ${WHATSAPP}`, 409);
    }

    const criado = await criarLink({
      nome,
      email,
      origem: ORIGEM_FIXO,
      ...(ehCpf ? { cpf: cpfDaCompra(documento) } : { dados: { cad: { cnpj: documento } } }),
    });
    await ligarVenda(criado.conviteId, email);
    logFormulario("comecar", 201, undefined, criado.id);
    return NextResponse.json({ codigo: criado.token }, { status: 201, headers: SEM_CACHE });
  } catch (e) {
    logFormulario("comecar", 500, e);
    return erro("Não conseguimos abrir seu formulário agora. Tente de novo.", 500);
  }
}
