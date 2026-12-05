/**
 * Porta de entrada pública da Pasta Personalizada (PV-036 do PastaVISA, trazido para cá em
 * 03/12/2026). O link é protegido só pelo token, longo e aleatório, e vence em 90 dias (a Ester
 * gera outro quando precisar). O banco guarda o SHA-256 do token, nunca o token.
 *
 * Modelo de dados (ver docs/PLANO.md): a pasta usa as tabelas de todos os formulários.
 * - `Convite`: token, compra (nome, e-mail, produto = versão, refExterna = id da venda), CPF
 *   (máscara, HMAC, cifrado) e as tentativas de CPF;
 * - `Resposta`: dados, arquivos, aceite, estado (parcial ou enviada), trava de produção.
 * A resposta nasce junto com o convite, para os arquivos terem área (`storage/formularios/<id>/`)
 * desde o primeiro upload.
 */

import { NextResponse } from "next/server";
import type { Convite, Resposta } from "@/app/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { FORMATO_CODIGO, hashToken, novoCodigo } from "@/lib/token";
import { guardarCodigo } from "@/lib/pasta/linkGuardado";

/** Slug do formulário e valor de `Formulario.especial`: tela própria, sem definição JSON. */
export const PASTA = "pasta-personalizada";
/**
 * Pasta personalizada de serviço de alimentação, da Ana Roberta (PV-045, 05/12/2026): outro
 * formulário, com link, lista e assinatura próprios. Usa a mesma tela (`especial` = PASTA), já com a
 * atividade marcada; a da Ester não oferece alimentação.
 */
export const PASTA_ALIMENTACAO = "pasta-alimentacao";

const ESTER = { slug: "ester", nome: "Ester Caiafa", titulo: "Consultora sanitária", area: "saude" };
const ANA = { slug: "ana-roberta", nome: "Ana Roberta", titulo: "Consultora sanitária", area: "alimentos" };
const PASTAS = {
  [PASTA]: { nome: "Pasta Sanitária Personalizada", consultora: ESTER },
  [PASTA_ALIMENTACAO]: { nome: "Pasta Personalizada de Alimentação", consultora: ANA },
};
export type QualPasta = keyof typeof PASTAS;
export const DIAS_VALIDADE_LINK = 90;
/** Links antigos: 32 bytes em base64url, 43 caracteres. Continuam valendo. */
const FORMATO_TOKEN_ANTIGO = /^[A-Za-z0-9_-]{43}$/;

/** O token como foi gravado: código novo em minúsculas, antigo como veio; null se não é token. */
export function tokenNormalizado(token: string): string | null {
  const codigo = token.trim().toLowerCase();
  if (FORMATO_CODIGO.test(codigo)) return codigo;
  return FORMATO_TOKEN_ANTIGO.test(token) ? token : null;
}

export const PARCIAL = "parcial";
export const ENVIADA = "enviada";

/** O código do link, o hash que acha o convite e a cópia cifrada que o painel copia. */
export function gerarToken(): { token: string; tokenHash: string; tokenCifrado: string | null } {
  const token = novoCodigo();
  return { token, tokenHash: hashToken(token), tokenCifrado: guardarCodigo(token) };
}

export function validadeDoLink(agora = new Date()): Date {
  return new Date(agora.getTime() + DIAS_VALIDADE_LINK * 24 * 60 * 60 * 1000);
}

/** O registro da pasta: a resposta com o convite dela. */
export type RespostaPasta = Resposta & { convite: Convite };

/** Cria (uma vez) o formulário da pasta: a da Ester ou a de alimentação, da Ana. */
export async function formularioDaPasta(qual: QualPasta = PASTA) {
  const existente = await prisma.formulario.findUnique({ where: { slug: qual } });
  if (existente) return existente;
  const { nome, consultora: quem } = PASTAS[qual];
  const consultora = await prisma.consultora.upsert({ where: { slug: quem.slug }, update: {}, create: quem });
  return prisma.formulario.upsert({
    where: { slug: qual },
    update: {},
    create: { slug: qual, nome, tipo: "pasta", especial: PASTA, consultoraId: consultora.id },
  });
}

/**
 * Cria o convite (link) e a resposta vazia de uma compra. A resposta nasce com o link: os
 * arquivos já têm área própria no primeiro upload. O token só volta aqui; o banco guarda o hash.
 */
export async function criarLink(compra: {
  nome: string;
  email?: string | null;
  versao?: string | null;
  vendaId?: string | null;
  origem: string;
  cpf?: { cpfHash: string; cpfMascara: string; cpfCifrado: string };
  /** Resposta que já nasce preenchida (link fixo: o CNPJ que a cliente digitou). */
  dados?: Record<string, unknown>;
  /** Pasta da Ester (padrão) ou de alimentação. */
  pasta?: QualPasta;
}) {
  const formulario = await formularioDaPasta(compra.pasta);
  const { token, tokenHash, tokenCifrado } = gerarToken();
  const expiraEm = validadeDoLink();
  const convite = await prisma.convite.create({
    data: {
      tokenHash,
      tokenCifrado,
      formularioId: formulario.id,
      origem: compra.origem,
      refExterna: compra.vendaId ?? null,
      nome: compra.nome,
      email: compra.email ?? null,
      produto: compra.versao ?? null,
      ...(compra.cpf ?? {}),
      expiraEm,
      resposta: { create: { formularioId: formulario.id, dados: JSON.parse(JSON.stringify(compra.dados ?? {})), arquivos: {} } },
    },
    include: { resposta: { select: { id: true } } },
  });
  return { id: convite.resposta!.id, conviteId: convite.id, token, expiraEm };
}

/** A resposta da pasta pelo id (painel), com o convite. */
export async function respostaPorId(id: string): Promise<RespostaPasta | null> {
  const r = await prisma.resposta.findUnique({ where: { id }, include: { convite: true, formulario: { select: { especial: true } } } });
  if (!r || !r.convite || r.formulario.especial !== PASTA) return null;
  const { formulario: _f, convite, ...resposta } = r;
  void _f;
  return { ...resposta, convite };
}

/**
 * Devolve a resposta do token, ou null para token mal formado, desconhecido, vencido, revogado
 * ou de outro formulário. Todos os casos respondem igual para quem está do lado de fora.
 */
export async function respostaPorToken(token: string): Promise<RespostaPasta | null> {
  const normalizado = tokenNormalizado(token);
  if (!normalizado) return null;
  const c = await prisma.convite.findUnique({
    where: { tokenHash: hashToken(normalizado) },
    include: { resposta: true, formulario: { select: { especial: true, ativo: true } } },
  });
  if (!c || !c.resposta || c.revogadoEm || !c.expiraEm || c.expiraEm.getTime() <= Date.now()) return null;
  if (c.formulario.especial !== PASTA || !c.formulario.ativo) return null;
  const { resposta, formulario: _f, ...convite } = c;
  void _f;
  return { ...resposta, convite };
}

/** De qual pasta é o código, para a prévia do link no WhatsApp; null se o código não existe. */
export async function pastaDoToken(token: string): Promise<"pasta" | "pasta-alimentacao" | null> {
  const normalizado = tokenNormalizado(token);
  if (!normalizado) return null;
  const c = await prisma.convite.findUnique({
    where: { tokenHash: hashToken(normalizado) },
    select: { formulario: { select: { slug: true, especial: true } } },
  });
  if (c?.formulario.especial !== PASTA) return null;
  return c.formulario.slug === PASTA_ALIMENTACAO ? "pasta-alimentacao" : "pasta";
}

/** Relê a resposta (depois de gravar) com o convite. */
export async function reler(id: string): Promise<RespostaPasta | null> {
  const r = await prisma.resposta.findUnique({ where: { id }, include: { convite: true } });
  return r && r.convite ? { ...r, convite: r.convite } : null;
}

export const SEM_CACHE = { "Cache-Control": "no-store" };

export const naoEncontrado = () => NextResponse.json({ error: "Link inválido ou vencido." }, { status: 404, headers: SEM_CACHE });

/* ------------------------------------------------------------------ *
 * Limite de pedidos por IP
 * ------------------------------------------------------------------ */

// Por instância da função: segura rajada e robô de um IP só. Um limite global por IP fica para o
// firewall da Vercel.
const LIMITES = {
  abrir: { pedidos: 30, janelaMs: 60_000 },
  salvar: { pedidos: 60, janelaMs: 60_000 },
  arquivo: { pedidos: 40, janelaMs: 60_000 },
  enviar: { pedidos: 10, janelaMs: 60_000 },
  // Busca de aparelho enquanto a cliente digita.
  aparelhos: { pedidos: 60, janelaMs: 60_000 },
  // Conferência do CPF para corrigir depois de enviar; o limite que vale é o do convite (5 erros).
  liberar: { pedidos: 10, janelaMs: 60_000 },
  // CPF da compra que veio sem: grava uma vez só.
  cpf: { pedidos: 10, janelaMs: 60_000 },
  // Link fixo (/pasta): cada pedido cria um formulário; o teto do dia fica em lib/pasta/fixo.ts.
  comecar: { pedidos: 5, janelaMs: 60 * 60_000 },
} as const;

export type AcaoFormulario = keyof typeof LIMITES;

const pedidos = new Map<string, number[]>();

function ipDe(req: Request): string {
  const encaminhado = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return encaminhado || req.headers.get("x-real-ip") || "desconhecido";
}

/** Devolve a resposta 429 quando o IP passou do limite da ação; senão null. */
export function limitar(req: Request, acao: AcaoFormulario, agora = Date.now()): NextResponse | null {
  const { pedidos: maximo, janelaMs } = LIMITES[acao];
  const chave = `${acao}:${ipDe(req)}`;
  const recentes = (pedidos.get(chave) ?? []).filter((t) => agora - t < janelaMs);
  if (recentes.length >= maximo) {
    pedidos.set(chave, recentes);
    return NextResponse.json(
      { error: "Muitas tentativas seguidas. Espere um minuto e tente de novo." },
      { status: 429, headers: { ...SEM_CACHE, "Retry-After": "60" } }
    );
  }
  recentes.push(agora);
  pedidos.set(chave, recentes);
  if (pedidos.size > 5_000) pedidos.clear();
  return null;
}

/** Só para teste: zera o contador entre um caso e outro. */
export function zerarLimites() {
  pedidos.clear();
}

/**
 * Único log das rotas da pasta: rota, status e o id interno. Nunca o token, o CPF, o conteúdo da
 * resposta nem o nome de arquivo.
 */
export function logFormulario(rota: string, status: number, erro?: unknown, respostaId?: string) {
  const tipo = erro instanceof Error ? erro.name : erro ? typeof erro : undefined;
  console.error(JSON.stringify({ rota: `formulario/${rota}`, status, respostaId, erro: tipo }));
}
