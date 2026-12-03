import { NextResponse } from "next/server";
import { definicaoSchema, type Dados, type Definicao } from "./definicao";
import { calcularPendencias, limparDados, paraQuemResponde } from "./regras";
import { prisma } from "./prisma";
import { hashToken, tokenComFormato } from "./token";

export const SEM_CACHE = { "Cache-Control": "no-store" };

const pedidos = new Map<string, number[]>();
/** Limite simples por IP e ação; a produção pode trocar por um limite compartilhado. */
export function limitar(req: Request, acao: string, max = 60, janelaMs = 60_000) {
  const ip = (req.headers.get("x-forwarded-for") || "local").split(",")[0].trim();
  const chave = `${acao}:${ip}`;
  const agora = Date.now();
  const lista = (pedidos.get(chave) ?? []).filter((t) => agora - t < janelaMs);
  lista.push(agora);
  pedidos.set(chave, lista);
  return lista.length > max ? NextResponse.json({ error: "Muitas tentativas. Espere um minuto." }, { status: 429 }) : null;
}

export const naoEncontrado = () => NextResponse.json({ error: "Este link não abre mais." }, { status: 404, headers: SEM_CACHE });

/** Convite válido pelo token, com o formulário, a marca e a versão que vale para ele. */
export async function abrirConvite(token: string) {
  if (!tokenComFormato(token)) return null;
  const convite = await prisma.convite.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { formulario: { include: { consultora: true, versoes: { orderBy: { numero: "desc" }, take: 1 } } }, resposta: true },
  });
  if (!convite || convite.revogadoEm || (convite.expiraEm && convite.expiraEm < new Date())) return null;
  // Formulário especial (tela própria, ex.: pasta personalizada) não abre pelo motor genérico.
  if (!convite.formulario.ativo || convite.formulario.especial) return null;
  // Quem já começou continua na versão em que começou.
  const versao = convite.resposta?.versaoId
    ? await prisma.formularioVersao.findUnique({ where: { id: convite.resposta.versaoId } })
    : convite.formulario.versoes[0];
  if (!versao) return null;
  const definicao = definicaoSchema.parse(versao.definicao);
  return { convite, versao, definicao };
}

export type Aberto = NonNullable<Awaited<ReturnType<typeof abrirConvite>>>;

/** O que a tela de quem responde recebe. Sem avisos internos. */
export function visao(a: Aberto) {
  const r = a.convite.resposta;
  const dados: Dados = r ? limparDados(a.definicao, r.dados) : limparDados(a.definicao, a.convite.preenchido ?? {});
  const consultora = a.convite.formulario.consultora;
  return {
    consultora: consultora ? { nome: consultora.nome, titulo: consultora.titulo, destaque: consultora.destaque } : null,
    nome: a.convite.nome,
    definicao: a.definicao as Definicao,
    dados,
    etapa: r?.etapa ?? 0,
    versaoDados: r?.versaoDados ?? 0,
    estado: r?.estado ?? "parcial",
    enviadaEm: r?.enviadaEm?.toISOString() ?? null,
    pendencias: paraQuemResponde(calcularPendencias(a.definicao, dados)),
  };
}
export type Visao = ReturnType<typeof visao>;
