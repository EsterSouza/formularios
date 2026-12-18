import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth/authorization";
import { avisarPortalDepois } from "@/lib/aviso-portal";
import { entregarDepois, sincronizarComPastavisa } from "@/lib/fila";
import { ligarVendasPendentes } from "@/lib/pasta/fixo";
import { criarLink, formularioDaPasta, PASTA, PASTA_ALIMENTACAO } from "@/lib/pasta/acesso";
import { ATIVIDADE_ALIMENTACAO } from "@/lib/pasta/alimentacao";
import { cpfDaCompra, cpfValido } from "@/lib/pasta/cpf";
import { itemDaLista } from "@/lib/pasta/interna";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVADO = { "Cache-Control": "no-store, private" };

/** `?pasta=alimentacao`: a pasta da Ana; sem isso, a da Ester. */
const qualPasta = (v: unknown) => (v === "alimentacao" ? PASTA_ALIMENTACAO : PASTA);

/** Lista do painel: só quem é e em que pé está, sem as respostas. Uma pasta por vez. */
export async function GET(req: NextRequest) {
  const negado = await requireAdmin();
  if (negado) return negado;
  const buscar = () =>
    prisma.resposta.findMany({
      where: { formulario: { slug: qualPasta(req.nextUrl.searchParams.get("pasta")) } },
      include: { convite: true },
      orderBy: { atualizadaEm: "desc" },
      take: 500,
    });
  let respostas = await buscar();
  // Quem estava "Sem venda" e a venda já chegou ao ERP: liga agora e relê a lista.
  if ((await ligarVendasPendentes(respostas.flatMap((r) => (r.convite ? [{ ...r, convite: r.convite }] : [])))).size) respostas = await buscar();
  // Rede de segurança: o que ficou na fila (PastaVISA fora do ar ou venda que acabou de ligar) sai agora.
  entregarDepois();
  const sinc = await sincronizarComPastavisa(respostas);
  // E o portal do InspecVISA confere a situação de todas, inclusive do aviso que se perdeu.
  avisarPortalDepois(sinc.respostas.map((r) => r.id));
  const formularios = sinc.respostas.flatMap((r) =>
    r.convite
      ? [{ ...itemDaLista({ ...r, convite: r.convite }), noPastavisa: sinc.noPastavisa.has(r.id), versaoNoPastavisa: sinc.versoes[r.id] ?? null }]
      : []
  );
  return NextResponse.json({ formularios }, { headers: PRIVADO });
}

const campo = (v: unknown, max = 200) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/**
 * Cria o link da pasta personalizada para uma compra. A Ester aperta o botão; a venda pode vir
 * digitada ou, quando existir a fila do ERP, com `vendaId` e `origem: "erp"`. O token só aparece
 * nesta resposta: o banco guarda o hash. O CPF de quem comprou (opcional) vira máscara, HMAC e
 * cifrado (`lib/pasta/cpf.ts`) e não volta na resposta.
 */
export async function POST(req: NextRequest) {
  const negado = await requireAdmin();
  if (negado) return negado;

  const corpo = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const nome = campo(corpo?.nome);
  if (!nome) return NextResponse.json({ error: "Informe o nome da cliente." }, { status: 400 });
  const temCpf = corpo?.cpf !== undefined && corpo?.cpf !== null && corpo?.cpf !== "";
  const cpf = temCpf ? corpo?.cpf : null;
  if (temCpf && !cpfValido(cpf)) return NextResponse.json({ error: "CPF inválido. Mande como texto, com 11 dígitos." }, { status: 400 });

  const pasta = qualPasta(corpo?.pasta);
  const formulario = await formularioDaPasta(pasta);
  const vendaId = campo(corpo?.vendaId, 80);
  if (vendaId && (await prisma.convite.findFirst({ where: { formularioId: formulario.id, refExterna: vendaId }, select: { id: true } }))) {
    return NextResponse.json({ error: "Esta venda já tem formulário." }, { status: 409 });
  }

  const criado = await criarLink({
    nome,
    email: campo(corpo?.email),
    versao: campo(corpo?.versao, 40),
    vendaId,
    origem: vendaId ? campo(corpo?.origem, 20) ?? "erp" : "manual",
    cpf: cpf ? cpfDaCompra(cpf) : undefined,
    pasta,
    ...(pasta === PASTA_ALIMENTACAO ? { dados: { cad: { ativ: ATIVIDADE_ALIMENTACAO } } } : {}),
  }).catch((erro: unknown) => {
    // Dois pedidos da mesma venda ao mesmo tempo: o índice único segura o segundo.
    if ((erro as { code?: string })?.code === "P2002") return null;
    throw erro;
  });
  if (!criado) return NextResponse.json({ error: "Esta venda já tem formulário." }, { status: 409 });
  const { id, token, expiraEm } = criado;
  avisarPortalDepois([id]);
  return NextResponse.json(
    { id, link: `${req.nextUrl.origin}/pasta/${token}`, expiraEm },
    { status: 201, headers: PRIVADO }
  );
}
