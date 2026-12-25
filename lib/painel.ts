/**
 * O painel dos formulários do motor genérico (triagens): página inicial, lista e ficha. A pasta
 * personalizada tem o painel dela (lib/pasta/interna.ts).
 */
import type { Convite, Resposta } from "@/app/generated/prisma/client";
import { definicaoSchema, type Campo, type Valor } from "./definicao";
import { areaDe, CATALOGO, garantirTriagem } from "./catalogo";
import { comoChegou, ORIGEM_PAGINA } from "./diagnosticoDaPagina";
import { prisma } from "./prisma";
import { alertasDe, calcularPendencias, campoVisivel, comArquivos, etapasVisiveis, limparDados } from "./regras";
import { lerArquivos } from "./pasta/arquivos";
import { caminhoDoLink } from "./pasta/linkGuardado";
import { deleteFormularioFile } from "./armazenamento";

type ConviteComResposta = Convite & { resposta: Resposta | null };

/** Situação em palavras, igual à da pasta. */
export function situacaoDoConvite(c: ConviteComResposta, agora = Date.now()): string {
  if (c.resposta?.estado === "enviada") return "Enviado";
  if (c.revogadoEm || (c.expiraEm && c.expiraEm.getTime() < agora)) return "Link vencido";
  return c.abertoEm || c.resposta ? "Preenchendo" : "Não abriu";
}

/** Último acesso: a abertura mais recente ou o último rascunho salvo, o que vier depois. */
function ultimoAcesso(c: ConviteComResposta): Date | null {
  const salvo = c.resposta?.atualizadaEm ?? null;
  const aberto = c.ultimoAcessoEm;
  if (!salvo || !aberto) return salvo ?? aberto;
  return salvo > aberto ? salvo : aberto;
}

/** Cartões da página inicial, com os números de cada formulário. */
export async function resumoDoCatalogo() {
  return Promise.all(
    CATALOGO.map(async (item) => {
      const formulario = item.modelo ? await garantirTriagem(item) : await prisma.formulario.findUnique({ where: { slug: item.slug } });
      if (!formulario) return { ...semModelo(item), total: 0, enviados: 0, preenchendo: 0 };
      const [total, enviados] = await Promise.all([
        prisma.convite.count({ where: { formularioId: formulario.id } }),
        prisma.resposta.count({ where: { formularioId: formulario.id, estado: "enviada" } }),
      ]);
      return { ...semModelo(item), total, enviados, preenchendo: Math.max(0, total - enviados) };
    })
  );
}
const semModelo = ({ modelo: _m, ...resto }: (typeof CATALOGO)[number]) => (void _m, { ...resto, area: areaDe(resto) });

/** Lista de um formulário do motor genérico: só quem é e em que pé está. */
export async function listaDoFormulario(slug: string) {
  const item = CATALOGO.find((i) => i.slug === slug && i.modelo);
  if (!item) return null;
  const formulario = await garantirTriagem(item);
  const convites = await prisma.convite.findMany({
    where: { formularioId: formulario.id },
    include: { resposta: true },
    orderBy: { criadoEm: "desc" },
    take: 500,
  });
  const definicao = definicaoSchema.parse((await ultimaVersao(formulario.id))?.definicao);
  return {
    ...semModelo(item),
    itens: convites.map((c) => ({
      id: c.id,
      nome: c.nome,
      email: c.email,
      produto: c.produto,
      situacao: situacaoDoConvite(c),
      parouEm: c.resposta && c.resposta.estado !== "enviada" ? definicao.etapas[c.resposta.etapa]?.nome ?? null : null,
      ultimoAcessoEm: ultimoAcesso(c),
      enviadoEm: c.resposta?.enviadaEm ?? null,
    })),
  };
}

const ultimaVersao = (formularioId: string) => prisma.formularioVersao.findFirst({ where: { formularioId }, orderBy: { numero: "desc" } });

/** Valor em texto para a ficha. */
export function valorEmTexto(campo: Campo, v: Valor, outro?: string): string {
  if (v === undefined || v === null || v === "") return "";
  if (Array.isArray(v)) return v.map((x) => (x === "Outro" && outro ? `Outro: ${outro}` : x)).join(", ");
  if (typeof v === "boolean") return v ? "Sim" : "Não";
  if (campo.tipo === "escolha" && v === "Outro" && outro) return `Outro: ${outro}`;
  return String(v);
}

/** Pergunta, resposta em texto e, nos campos de arquivo, os links para abrir. */
type Linha = [string, string] | [string, string, Array<{ nome: string; url: string }>];

/** Ficha de uma triagem: respostas por etapa, na versão em que a cliente respondeu. */
export async function fichaDoConvite(id: string) {
  const c = await prisma.convite.findUnique({ where: { id }, include: { resposta: true, formulario: true } });
  if (!c || c.formulario.especial) return null;
  const item = CATALOGO.find((i) => i.slug === c.formulario.slug);
  const versao = c.resposta?.versaoId
    ? await prisma.formularioVersao.findUnique({ where: { id: c.resposta.versaoId } })
    : await ultimaVersao(c.formularioId);
  if (!versao) return null;
  const def = definicaoSchema.parse(versao.definicao);
  const dados = comArquivos(def, limparDados(def, c.resposta?.dados ?? c.preenchido ?? {}), lerArquivos(c.resposta?.arquivos));
  const naoSei = new Set(dados._naoSei ?? []);
  // Dados da Receita gravados depois do envio, em campos que a versão dela não tinha (11/12/2026:
  // endereço, sócios e CNAEs completados pelo CNPJ). `limparDados` tira o que a versão não conhece.
  const bruto = (c.resposta?.dados ?? c.preenchido ?? {}) as Record<string, unknown>;
  const idsDaVersao = new Set(def.etapas.flatMap((e) => e.campos.map((campo) => campo.id)));
  const recente = await ultimaVersao(c.formularioId);
  const camposRecentes = recente ? definicaoSchema.parse(recente.definicao).etapas.flatMap((e) => e.campos) : [];
  const daReceita = (campo: Campo): Linha[] =>
    // As ligações com a Receita da versão mais nova: a antiga não sabia do endereço.
    Object.keys({ ...campo.receita, ...camposRecentes.find((x) => x.id === campo.id)?.receita })
      .filter((alvo) => !idsDaVersao.has(alvo) && typeof bruto[alvo] === "string" && (bruto[alvo] as string).trim())
      .map((alvo) => [camposRecentes.find((x) => x.id === alvo)?.rotulo ?? alvo, (bruto[alvo] as string).trim()]);
  const daPagina = c.origem === ORIGEM_PAGINA;
  const secoes = etapasVisiveis(def, dados).map(({ etapa }) => ({
    titulo: etapa.titulo,
    linhas: etapa.campos
      .filter((campo) => campoVisivel(campo, dados))
      .flatMap((campo): Linha[] => [linhaDe(campo), ...daReceita(campo)]),
  }));
  function linhaDe(campo: Campo): Linha {
    if (naoSei.has(campo.id)) return [campo.rotulo, "Não tem essa informação"];
    if (campo.tipo !== "arquivo") return [campo.rotulo, valorEmTexto(campo, dados[campo.id], dados._outro?.[campo.id])];
    // Arquivo abre pela rota do painel, pela chave e pela posição; o caminho nunca sai daqui.
    const nomes = Array.isArray(dados[campo.id]) ? (dados[campo.id] as string[]) : [];
    const links = nomes.map((nome, i) => ({ nome, url: `/api/formularios/r/${c!.id}/arquivo?chave=${encodeURIComponent(campo.id)}&i=${i}` }));
    return [campo.rotulo, nomes.length ? "" : "Não mandou", links];
  }
  return {
    id: c.id,
    formulario: { slug: c.formulario.slug, nome: item?.nome ?? c.formulario.nome, painel: item?.painel ?? "/formularios", area: item ? areaDe(item) : null },
    /** Veio da página de diagnóstico: não há link dela para copiar nem formulário para liberar. */
    daPagina,
    nome: c.nome,
    email: c.email,
    produto: c.produto,
    situacao: situacaoDoConvite({ ...c, resposta: c.resposta }),
    criadoEm: c.criadoEm,
    abertoEm: c.abertoEm,
    ultimoAcessoEm: ultimoAcesso({ ...c, resposta: c.resposta }),
    enviadoEm: c.resposta?.enviadaEm ?? null,
    expiraEm: c.expiraEm,
    link: caminhoDoLink(c, "/f/"),
    versao: versao.numero,
    // Resposta que veio da página: a pessoa só viu as perguntas de lá, então nada ficou faltando.
    secoes: daPagina ? [{ titulo: "Como chegou", linhas: comoChegou(c.resposta?.origem) as Linha[] }, ...secoes] : secoes,
    pendencias: daPagina ? [] : calcularPendencias(def, dados),
    alertas: alertasDe(def, dados),
  };
}

/**
 * Apaga um formulário de vez (04/12/2026, pedido da Ester: tirar clientes de teste do painel):
 * os arquivos no Storage, os envios na fila, a resposta e o link. Os arquivos saem primeiro;
 * se algum falhar, nada mais é apagado e a Ester tenta de novo. A cópia que já chegou ao
 * PastaVISA continua lá.
 */
export async function apagarConvite(conviteId: string): Promise<boolean> {
  const c = await prisma.convite.findUnique({ where: { id: conviteId }, include: { resposta: true } });
  if (!c) return false;
  const refs = Object.values(lerArquivos(c.resposta?.arquivos)).flat().map((a) => a?.ref);
  for (const ref of refs) await deleteFormularioFile(ref);
  const r = c.resposta;
  await prisma.$transaction([
    ...(r ? [prisma.evento.deleteMany({ where: { respostaId: r.id } }), prisma.resposta.delete({ where: { id: r.id } })] : []),
    prisma.convite.delete({ where: { id: c.id } }),
  ]);
  return true;
}
