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
import { prisma } from "./prisma";
import { PASTA } from "./pasta/acesso";
import diagnosticoInicial from "@/modelos/diagnostico-inicial.json";

export type LinkFixo = {
  /** Caminho que a equipe manda para a cliente. */
  caminho: string;
  /** Rótulo no painel. */
  rotulo: string;
  /** Serviço comprado, gravado no convite (só nas triagens). */
  produto?: string;
};

export type ItemDoCatalogo = {
  slug: string;
  nome: string;
  /** Uma frase para o cartão da página inicial. */
  resumo: string;
  /** Quem recebe o link, em poucas palavras. */
  para: string;
  links: LinkFixo[];
  /** Lista das respostas no painel. */
  painel: string;
  /** Definição do motor genérico; a pasta não tem (tela própria). */
  modelo?: unknown;
};

export const DIAGNOSTICO = "diagnostico-inicial";

export const CATALOGO: ItemDoCatalogo[] = [
  {
    slug: PASTA,
    nome: "Pasta Sanitária Personalizada",
    resumo: "Dados do negócio, equipe, aparelhos, serviços, estrutura, fotos e termos.",
    para: "Quem comprou a pasta personalizada",
    links: [{ caminho: "/pasta", rotulo: "Link fixo" }],
    painel: "/formularios/pasta",
  },
  {
    slug: DIAGNOSTICO,
    nome: "Diagnóstico inicial",
    resumo: "O negócio, a situação com a Vigilância, os dados do contrato, a planta e os objetivos.",
    para: "Quem comprou a vistoria ou a Consultoria 360º",
    links: [
      { caminho: "/triagem/vistoria", rotulo: "Vistoria", produto: "Vistoria" },
      { caminho: "/triagem/consultoria-360", rotulo: "Consultoria 360º", produto: "Consultoria 360º" },
    ],
    painel: `/formularios/f/${DIAGNOSTICO}`,
    modelo: diagnosticoInicial,
  },
];

/** Triagem e serviço pelo trecho do link fixo ("vistoria", "consultoria-360"). */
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
export async function garantirTriagem(item: ItemDoCatalogo) {
  if (!item.modelo) throw new Error(`${item.slug} não é do motor genérico.`);
  const definicao: Definicao = definicaoSchema.parse(item.modelo);
  const ester = await prisma.consultora.upsert({
    where: { slug: "ester" },
    update: {},
    create: { slug: "ester", nome: "Ester Caiafa", titulo: "Consultora sanitária", area: "saude" },
  });
  const formulario = await prisma.formulario.upsert({
    where: { slug: item.slug },
    update: {},
    create: { slug: item.slug, nome: item.nome, tipo: "triagem", consultoraId: ester.id },
  });
  const ultima = await prisma.formularioVersao.findFirst({ where: { formularioId: formulario.id }, orderBy: { numero: "desc" } });
  if (!ultima || JSON.stringify(ultima.definicao) !== JSON.stringify(definicao)) {
    await prisma.formularioVersao
      .create({ data: { formularioId: formulario.id, numero: (ultima?.numero ?? 0) + 1, definicao } })
      // Dois pedidos ao mesmo tempo: o índice único (formulário, número) segura o segundo.
      .catch(() => null);
  }
  return formulario;
}
