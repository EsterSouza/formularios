import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { limitar, SEM_CACHE } from "@/lib/acesso";
import { garantirTriagem, triagemDoLink } from "@/lib/catalogo";
import { gerarToken, logFormulario, validadeDoLink } from "@/lib/pasta/acesso";
import { emailValido } from "@/lib/pasta/pendencias";
import { codigoAberto } from "@/lib/pasta/linkGuardado";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WHATSAPP = "Fale com a gente no WhatsApp (21) 99339-7315.";
/** Triagens novas por link em 24 horas; passou disso, a cliente fala no WhatsApp. */
const TETO_DO_DIA = 30;
const erro = (texto: string, status: number) => NextResponse.json({ error: texto }, { status, headers: SEM_CACHE });

/**
 * Link fixo da triagem (formularios.treinavisa.com.br/triagem/vistoria e /consultoria-360): cria o
 * formulário da cliente com nome e e-mail, guarda o serviço do link e devolve o código do link dela.
 * Uma triagem por e-mail em cada serviço: o mesmo e-mail de novo reabre a dela, até ela enviar.
 * O CNPJ ela digita dentro do formulário.
 */
export async function POST(req: NextRequest, { params }: { params: { link: string } }) {
  const limite = limitar(req, "triagem", 10);
  if (limite) return limite;
  const achado = triagemDoLink(params.link);
  if (!achado) return erro("Este link não existe.", 404);
  const { item, link } = achado;
  try {
    const corpo = (await req.json().catch(() => null)) as { nome?: unknown; email?: unknown } | null;
    const nome = typeof corpo?.nome === "string" ? corpo.nome.trim().replace(/\s+/g, " ").slice(0, 200) : "";
    const email = typeof corpo?.email === "string" ? corpo.email.trim().toLowerCase().slice(0, 200) : "";
    if (nome.length < 3) return erro("Digite seu nome completo.", 400);
    if (!emailValido(email)) return erro("Confira o e-mail.", 400);

    const formulario = await garantirTriagem(item);
    // Quem fechou a página e voltou pelo link fixo com o mesmo e-mail continua o dela (07/12/2026).
    const dela = await prisma.convite.findFirst({
      where: { formularioId: formulario.id, email, produto: link.produto ?? null, revogadoEm: null },
      orderBy: { criadoEm: "desc" },
      select: { tokenCifrado: true, revogadoEm: true, expiraEm: true, resposta: { select: { estado: true } } },
    });
    if (dela?.resposta?.estado === "enviada") return erro(`Seu formulário já foi enviado. ${WHATSAPP}`, 409);
    const codigo = dela && codigoAberto(dela);
    if (codigo) return NextResponse.json({ codigo }, { headers: SEM_CACHE });

    const desde = new Date(Date.now() - 24 * 60 * 60 * 1000);
    if ((await prisma.convite.count({ where: { formularioId: formulario.id, origem: "link-fixo", criadoEm: { gt: desde } } })) >= TETO_DO_DIA) {
      return erro(`Não conseguimos abrir um formulário novo agora. ${WHATSAPP}`, 429);
    }
    if (await prisma.convite.findFirst({ where: { formularioId: formulario.id, email, produto: link.produto ?? null }, select: { id: true } })) {
      return erro(`Já existe um formulário com este e-mail. Abra o link que você recebeu ao começar ou ${WHATSAPP.charAt(0).toLowerCase()}${WHATSAPP.slice(1)}`, 409);
    }

    const { token, tokenHash, tokenCifrado } = gerarToken();
    await prisma.convite.create({
      data: {
        tokenHash,
        tokenCifrado,
        formularioId: formulario.id,
        origem: "link-fixo",
        nome,
        email,
        produto: link.produto ?? null,
        preenchido: { nome, email },
        expiraEm: validadeDoLink(),
      },
    });
    logFormulario("triagem", 201);
    return NextResponse.json({ codigo: token }, { status: 201, headers: SEM_CACHE });
  } catch (e) {
    logFormulario("triagem", 500, e);
    return erro("Não conseguimos abrir seu formulário agora. Tente de novo.", 500);
  }
}
