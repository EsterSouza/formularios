/**
 * Os formulários que o painel mostra na página inicial (04/12/2026, pedido da Ester: uma página
 * inicial de verdade, com a pasta e a triagem da vistoria e da Consultoria 360).
 *
 * A pasta personalizada tem tela própria (lib/pasta). O diagnóstico inicial é definição JSON em
 * `modelos/`, desenhada pelo motor genérico (/f/<código>). A vistoria e a Consultoria 360 sempre
 * usaram o mesmo diagnóstico no forms.app ("Diagnóstico Inicial - Consultoria Sanitária"): aqui é um
 * formulário só, com um link fixo para cada serviço, e cada resposta guarda o serviço comprado.
 */
import { definicaoSchema, type Definicao } from "./definicao";
import type { Area } from "./areas";
import { comOndeViu } from "./ondeViu";
import { prisma } from "./prisma";
import { PASTA, PASTA_ALIMENTACAO } from "./pasta/acesso";
import diagnosticoInicial from "@/modelos/diagnostico-inicial.json";
import diagnosticoAlimentacao from "@/modelos/diagnostico-alimentacao.json";
import diagnosticoSanitario from "@/modelos/diagnostico-sanitario.json";
import diagnosticoSanitarioAlimentacao from "@/modelos/diagnostico-sanitario-alimentacao.json";
import triagemFarmaceutica from "@/modelos/triagem-farmaceutica.json";

export type LinkFixo = {
  /** Caminho que a equipe manda para a cliente. */
  caminho: string;
  /** Rótulo no painel. */
  rotulo: string;
  /** Serviço comprado, gravado no convite (só nas triagens). */
  produto?: string;
  /** Título da página de entrada, quando "nome da rótulo" não serve. */
  titulo?: string;
};

export type ItemDoCatalogo = {
  slug: string;
  nome: string;
  /** Uma frase para o cartão da página inicial. */
  resumo: string;
  /** Em que momento a cliente recebe, em poucas palavras. */
  para: string;
  links: LinkFixo[];
  /** Lista das respostas no painel. */
  painel: string;
  /** Definição do motor genérico; a pasta não tem (tela própria). */
  modelo?: unknown;
  /** Quem assina o formulário no cabeçalho; sem isso, a Ester. `null`: só a marca TreinaVISA. */
  consultora?: keyof typeof CONSULTORAS | null;
};

/** As consultoras que assinam os formulários, sobre a marca TreinaVISA (decisão de 03/12/2026). */
const CONSULTORAS = {
  ester: { slug: "ester", nome: "Ester Caiafa", titulo: "Consultora sanitária", area: "saude" },
  "ana-roberta": { slug: "ana-roberta", nome: "Ana Roberta", titulo: "Consultora sanitária", area: "alimentos" },
};

export function areaDe(item: Pick<ItemDoCatalogo, "consultora">): Area {
  if (item.consultora === null) return "farmacia";
  return item.consultora === "ana-roberta" ? "alimentos" : "saude";
}

export const DIAGNOSTICO = "diagnostico-inicial";
/** Diagnóstico da vistoria de serviço de alimentação, da Ana Roberta (PV-050, 05/12/2026). */
export const DIAGNOSTICO_ALIMENTACAO = "diagnostico-alimentacao";

/** Triagem de farmácia, distribuidora e demais serviços farmacêuticos (Ester, 22/12/2026; antes no site). */
export const TRIAGEM_FARMACEUTICA = "triagem-farmaceutica";

/** Cópia do diagnóstico das páginas da Ester e da Ana, que mandam as respostas para cá (lib/diagnosticoDaPagina.ts). */
export const DIAGNOSTICO_SANITARIO = "diagnostico-sanitario";
export const DIAGNOSTICO_SANITARIO_ALIMENTACAO = "diagnostico-sanitario-alimentacao";

/** Em cada área, na ordem do caminho da cliente: diagnóstico, vistoria e pasta. */
export const CATALOGO: ItemDoCatalogo[] = [
  {
    slug: DIAGNOSTICO_SANITARIO,
    nome: "Diagnóstico de saúde e beleza",
    resumo: "Os 7 itens que a fiscalização confere em clínica, consultório e estética.",
    para: "Ainda não comprou",
    links: [{ caminho: "/triagem/diagnostico", rotulo: "Diagnóstico", titulo: "Diagnóstico sanitário" }],
    painel: `/formularios/f/${DIAGNOSTICO_SANITARIO}`,
    modelo: diagnosticoSanitario,
  },
  {
    slug: DIAGNOSTICO,
    nome: "Vistoria e Consultoria 360º",
    resumo: "O negócio, a situação com a Vigilância, os dados do contrato, a planta e os objetivos.",
    para: "Comprou a vistoria ou a 360º",
    links: [
      { caminho: "/triagem/vistoria", rotulo: "Vistoria", produto: "Vistoria", titulo: "Diagnóstico inicial da Vistoria" },
      { caminho: "/triagem/consultoria-360", rotulo: "Consultoria 360º", produto: "Consultoria 360º", titulo: "Diagnóstico inicial da Consultoria 360º" },
    ],
    painel: `/formularios/f/${DIAGNOSTICO}`,
    modelo: diagnosticoInicial,
  },
  {
    slug: PASTA,
    nome: "Pasta Personalizada",
    resumo: "Dados do negócio, equipe, aparelhos, serviços, estrutura, fotos e termos.",
    para: "Comprou a pasta",
    links: [{ caminho: "/pasta", rotulo: "Link fixo" }],
    painel: "/formularios/pasta",
  },
  {
    slug: DIAGNOSTICO_SANITARIO_ALIMENTACAO,
    nome: "Diagnóstico de alimentos",
    resumo: "Os 7 itens que a fiscalização confere em serviço de alimentação.",
    para: "Ainda não comprou",
    links: [{ caminho: "/triagem/diagnostico-alimentacao", rotulo: "Diagnóstico de alimentação", titulo: "Diagnóstico sanitário de alimentação" }],
    painel: `/formularios/f/${DIAGNOSTICO_SANITARIO_ALIMENTACAO}`,
    modelo: diagnosticoSanitarioAlimentacao,
    consultora: "ana-roberta",
  },
  {
    slug: DIAGNOSTICO_ALIMENTACAO,
    nome: "Vistoria de alimentos",
    resumo: "Equipe, estrutura, água, equipamentos, cardápio, estoque, higiene, entrega, documentos e fotos.",
    para: "Comprou a vistoria",
    links: [{ caminho: "/triagem/vistoria-alimentacao", rotulo: "Vistoria de alimentação", produto: "Vistoria de alimentação", titulo: "Diagnóstico sanitário da Vistoria de alimentação" }],
    painel: `/formularios/f/${DIAGNOSTICO_ALIMENTACAO}`,
    modelo: diagnosticoAlimentacao,
    consultora: "ana-roberta",
  },
  {
    // PV-045 (05/12/2026): a pasta de alimentação é da Ana, separada da pasta da Ester.
    slug: PASTA_ALIMENTACAO,
    nome: "Pasta de alimentos",
    resumo: "Tipo de serviço, cardápio, estoque, temperatura, boas práticas, equipe, fotos e termos.",
    para: "Comprou a pasta",
    links: [{ caminho: "/pasta-alimentacao", rotulo: "Link fixo" }],
    painel: "/formularios/pasta-alimentacao",
    consultora: "ana-roberta",
  },
  {
    slug: TRIAGEM_FARMACEUTICA,
    nome: "Triagem de farmácia",
    resumo: "Empresa, atividades, produtos, licenças e o que precisa na proposta.",
    para: "Quer uma proposta",
    links: [{ caminho: "/triagem/farmacia", rotulo: "Farmácia e distribuidora", produto: "Serviços farmacêuticos", titulo: "Triagem farmacêutica" }],
    painel: `/formularios/f/${TRIAGEM_FARMACEUTICA}`,
    modelo: triagemFarmaceutica,
    // Quem conduz é a parceira (Eliane ou Rebecca), definida depois da triagem.
    consultora: null,
  },
];

/** Triagem e serviço pelo trecho do link fixo ("vistoria", "consultoria-360", "vistoria-alimentacao"). */
export function triagemDoLink(trecho: string) {
  for (const item of CATALOGO) {
    if (!item.modelo) continue;
    const link = item.links.find((l) => l.caminho === `/triagem/${trecho}`);
    if (link) return { item, link };
  }
  return null;
}

/**
 * Garante o formulário da triagem no banco e publica versão nova quando o modelo muda. Quem já
 * começou continua na versão em que começou (lib/acesso.ts).
 */
/** JSON com as chaves dos objetos em ordem alfabética, para comparar conteúdo. */
export function semOrdem(v: unknown): string {
  return JSON.stringify(v, (_k, x) =>
    x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x
  );
}

export async function garantirTriagem(item: ItemDoCatalogo) {
  if (!item.modelo) throw new Error(`${item.slug} não é do motor genérico.`);
  const definicao: Definicao = comOndeViu(definicaoSchema.parse(item.modelo));
  const quem = item.consultora === null ? null : CONSULTORAS[item.consultora ?? "ester"];
  const consultora = quem && (await prisma.consultora.upsert({ where: { slug: quem.slug }, update: {}, create: quem }));
  const formulario = await prisma.formulario.upsert({
    where: { slug: item.slug },
    update: {},
    create: { slug: item.slug, nome: item.nome, tipo: "triagem", consultoraId: consultora?.id ?? null },
  });
  const ultima = await prisma.formularioVersao.findFirst({ where: { formularioId: formulario.id }, orderBy: { numero: "desc" } });
  // O Postgres (jsonb) devolve as chaves em outra ordem: comparar sem ordem, senão cada servidor
  // novo publicava uma versão igual (11/12/2026: versões 93 a 98 idênticas).
  if (!ultima || semOrdem(ultima.definicao) !== semOrdem(definicao)) {
    await prisma.formularioVersao
      .create({ data: { formularioId: formulario.id, numero: (ultima?.numero ?? 0) + 1, definicao } })
      // Dois pedidos ao mesmo tempo: o índice único (formulário, número) segura o segundo.
      .catch(() => null);
  }
  return formulario;
}
