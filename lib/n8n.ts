/**
 * Envio ao fluxo de formulários do n8n (11/12/2026, pedido do Michel: o forms.app sai e a FichaVISA
 * manda direto). O fluxo "Treinavisa · Marketing · Formulários dos sites" confere o contrato, entrega
 * ao ERP (`POST /api/integracao/formularios`, card 10242), não duplica o mesmo `evento_id` e passa o
 * envio às trilhas. É o mesmo caminho das páginas de diagnóstico.
 *
 * O que vai: o nome do formulário, nome, e-mail e telefone de quem respondeu, o que foi comprado, o
 * id da venda, onde a pessoa viu a gente pela primeira vez e o link do envio no painel. As demais respostas, o CPF, o RG e os arquivos NÃO vão: ficam
 * aqui e no PastaVISA; quem precisa abre pelo link do painel.
 *
 * Variáveis: `N8N_FORMULARIOS_URL` (o endereço do webhook) e `N8N_FORMULARIOS_SEGREDO` (vai no
 * cabeçalho `X-Form-Token`), as mesmas das páginas de diagnóstico. Sem as duas, a fila só guarda.
 */

import { ondeViuEmTexto } from "./ondeViu";

export const DESTINO_N8N = "n8n-formularios";
export const SITE_FORMULARIOS = "formularios.treinavisa.com.br";
/** Prefixo do nome do formulário no ERP: diz de onde veio e não se confunde com os das páginas. */
const PREFIXO = "fichavisa-";
const CHAVES_UTM = ["source", "medium", "campaign", "content", "term"] as const;

type Objeto = Record<string, unknown>;
const ehObjeto = (v: unknown): v is Objeto => v !== null && typeof v === "object" && !Array.isArray(v);
const obj = (v: unknown): Objeto => (ehObjeto(v) ? v : {});

/** O primeiro texto não vazio, aparado e cortado no tamanho do contrato. */
function texto(limite: number, ...valores: unknown[]): string | undefined {
  for (const v of valores) {
    if (typeof v === "string" && v.trim()) return v.trim().slice(0, limite);
  }
  return undefined;
}

/** O nome do formulário no contrato: minúsculas, números e hífen, até 60. */
export function nomeDoFormulario(slug: string): string {
  const limpo = slug
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return (PREFIXO + (limpo || "formulario")).slice(0, 60).replace(/-+$/, "");
}

/** UTM guardada na resposta (`utm_source` ou `source`, solta ou em `utm`): só as cinco chaves. */
function utmDaResposta(origem: unknown): Record<string, string> | undefined {
  const o = obj(origem);
  const fontes = [obj(o.utm), o];
  const utm: Record<string, string> = {};
  for (const k of CHAVES_UTM) {
    for (const f of fontes) {
      const v = texto(200, f[k], f[`utm_${k}`]);
      if (v) {
        utm[k] = v;
        break;
      }
    }
  }
  return Object.keys(utm).length ? utm : undefined;
}

export type EnvioFormulario = {
  respostaId: string;
  /** A ficha do motor genérico abre pelo convite, não pela resposta. */
  conviteId?: string | null;
  /** O slug do formulário aqui (na pasta, `pasta-personalizada` ou `pasta-alimentacao`). */
  slug: string;
  /** Pasta tem tela própria no painel (`/formularios/<id>`); o motor genérico, `/formularios/r/<id do convite>`. */
  pasta: boolean;
  dados: unknown;
  convite: { nome?: string | null; email?: string | null; produto?: string | null; refExterna?: string | null; origem?: string | null } | null;
  /** `Resposta.origem`: UTM e campos ocultos. */
  origem?: unknown;
  enviadaEm: Date;
};

/** Onde o envio abre no painel. */
export const caminhoNoPainel = (e: Pick<EnvioFormulario, "pasta" | "respostaId" | "conviteId">) =>
  e.pasta ? `/formularios/${encodeURIComponent(e.respostaId)}` : `/formularios/r/${encodeURIComponent(e.conviteId ?? e.respostaId)}`;

/**
 * O corpo para o fluxo de formulários, sem o `evento_id`: ele é posto na entrega, com o id do
 * `Evento` (`fichavisa-<id>`), para a mesma entrega repetida não virar dois registros no ERP e um
 * envio novo da mesma resposta (depois de liberada para corrigir) virar outro.
 */
export function envioParaN8n(e: EnvioFormulario): Objeto {
  const dados = obj(e.dados);
  const cad = obj(dados.cad);
  const c = e.convite ?? {};
  const email = texto(254, c.email, dados.email, cad.email);
  const campos: Objeto = {
    painel: `https://${SITE_FORMULARIOS}${caminhoNoPainel(e)}`,
  };
  const produto = texto(200, c.produto);
  const venda = texto(200, c.refExterna);
  const comoChegou = texto(60, c.origem);
  if (produto) campos.produto = produto;
  if (venda) campos.venda = venda;
  if (comoChegou) campos.convite = comoChegou;
  const ondeViu = texto(200, ondeViuEmTexto(dados));
  if (ondeViu) campos.onde_viu = ondeViu;

  const corpo: Objeto = {
    formulario: nomeDoFormulario(e.slug),
    site: SITE_FORMULARIOS,
    enviado_em: e.enviadaEm.toISOString(),
    nome: texto(255, dados.nome, c.nome, cad.nome, dados.rubNome),
    email,
    telefone: texto(40, dados.telefone, cad.telefone, cad.tel, cad.whatsapp),
    campos,
  };
  const utm = utmDaResposta(e.origem);
  if (utm) corpo.utm = utm;
  for (const k of Object.keys(corpo)) if (corpo[k] === undefined) delete corpo[k];
  return corpo;
}

/** Onde entregar, ou null se a integração não está ligada. */
export function alvoN8n(): { url: string; headers: Record<string, string> } | null {
  const url = process.env.N8N_FORMULARIOS_URL?.trim();
  const segredo = process.env.N8N_FORMULARIOS_SEGREDO?.trim();
  if (!url || !segredo || !/^https:\/\//.test(url)) return null;
  return { url, headers: { "X-Form-Token": segredo } };
}
