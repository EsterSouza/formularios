/**
 * Respostas das páginas de diagnóstico da Ester e da Ana (25/12/2026, pedido da Ester: todos os
 * formulários num lugar só). A página continua gravando na planilha e avisando o ERP; aqui entra a
 * mesma resposta, como formulário já enviado.
 *
 * O corpo é o MESMO que a página manda ao fluxo de formulários (função `paraOErp` de
 * `api/diagnostico.js` nas duas páginas). Os rótulos são curtos, e viram aqui a opção da pergunta.
 */
import crypto from "node:crypto";
import { CATALOGO, DIAGNOSTICO_SANITARIO, DIAGNOSTICO_SANITARIO_ALIMENTACAO, garantirTriagem } from "./catalogo";
import { comOndeViu } from "./ondeViu";
import { definicaoSchema, type Dados } from "./definicao";
import { gerarToken } from "./pasta/acesso";
import { emailValido } from "./pasta/pendencias";
import { prisma } from "./prisma";
import { limparDados } from "./regras";

export const ORIGEM_PAGINA = "pagina-diagnostico";
const PRODUTO = "Página do diagnóstico";

/** Nome do formulário que a página manda → formulário daqui. */
const FORMULARIOS: Record<string, string> = {
  "diagnostico-sanitario": DIAGNOSTICO_SANITARIO,
  "diagnostico-alimentos": DIAGNOSTICO_SANITARIO_ALIMENTACAO,
};

/** Rótulo da página → opção do formulário, quando o texto é diferente. */
const OPCOES: Record<string, Record<string, string>> = {
  servico: { "Clínica ou consultório": "Clínica ou consultório de saúde", "Outro serviço de saúde": "Outros serviços de saúde" },
  momento: {
    "Vai abrir": "Vou abrir",
    "Com licença": "Funciono com licença",
    "Sem licença ou vencida": "Funciono sem licença ou com ela vencida",
    "Recebeu visita, auto ou notificação": "Recebi visita, auto ou notificação",
  },
  conferido: { "Há mais de um ano": "Sim, há mais de um ano", "Neste ano": "Sim, neste ano" },
  h5: { "Não se aplica": "Não esterilizo no local" },
};
const METODO: Record<string, Record<string, string>> = {
  [DIAGNOSTICO_SANITARIO]: {
    "Pasta pronta": "Com modelos prontos, que eu adapto",
    "Pasta personalizada": "Com documentos montados para a rotina do meu negócio",
    Vistoria: "Com alguém avaliando o meu espaço e dizendo o que ajustar",
    "Consultoria 360º": "Com uma consultora me acompanhando o ano todo",
    "Ainda não sei": "Ainda não sei. Quero uma indicação",
  },
  [DIAGNOSTICO_SANITARIO_ALIMENTACAO]: {
    "Pasta pronta": "Com modelos prontos, que eu adapto",
    "Pasta personalizada": "Com documentos montados para a rotina do meu negócio",
    Vistoria: "Com alguém avaliando a minha cozinha e dizendo o que ajustar",
    Consultoria: "Com uma consultora acompanhando a rotina de perto",
    "Ainda não sei": "Ainda não sei. Quero uma indicação",
  },
};

type Objeto = Record<string, unknown>;
const obj = (v: unknown): Objeto => (v && typeof v === "object" && !Array.isArray(v) ? (v as Objeto) : {});
const txt = (v: unknown, limite = 200) => (typeof v === "string" ? v.trim().slice(0, limite) : "");
const soComTexto = (o: Objeto, chaves: string[]) => Object.fromEntries(chaves.map((k) => [k, txt(o[k])]).filter(([, v]) => v));

export type RespostaDaPagina = {
  slug: string;
  eventoId: string;
  nome: string;
  email: string;
  enviadaEm: Date;
  dados: Dados;
  origem: { pagina?: string; utm: Record<string, string>; resultado: Record<string, string> };
};

/** Confere o corpo e traduz para o formulário daqui. Devolve o motivo quando não serve. */
export function lerDaPagina(corpo: unknown): RespostaDaPagina | { erro: string } {
  const c = obj(corpo);
  const slug = Object.hasOwn(FORMULARIOS, txt(c.formulario)) ? FORMULARIOS[txt(c.formulario)] : undefined;
  if (!slug) return { erro: "formulario" };
  const eventoId = txt(c.evento_id);
  if (!eventoId) return { erro: "evento_id" };
  const nome = txt(c.nome);
  if (!nome) return { erro: "nome" };
  const email = txt(c.email).toLowerCase();
  if (!emailValido(email)) return { erro: "email" };
  const quando = new Date(txt(c.enviado_em));
  const campos = obj(c.campos);
  const opcao = (id: string) => {
    const rotulo = txt(campos[id]);
    return (id === "metodo" ? METODO[slug][rotulo] : OPCOES[id]?.[rotulo]) ?? rotulo;
  };
  const respostas: Objeto = { nome, email, telefone: txt(c.telefone) };
  for (const id of ["servico", "momento", "h1", "h2", "h3", "h4", "h5", "h6", "h7", "metodo", "conferido"]) respostas[id] = opcao(id);
  // Quem ainda vai abrir viu a outra pergunta do alvará.
  if (respostas.momento === "Vou abrir") {
    respostas.h1Abrir = respostas.h1;
    delete respostas.h1;
  }
  const def = comOndeViu(definicaoSchema.parse(CATALOGO.find((i) => i.slug === slug)!.modelo));
  return {
    slug,
    eventoId,
    nome,
    email,
    enviadaEm: Number.isNaN(quando.getTime()) || quando.getTime() > Date.now() ? new Date() : quando,
    dados: limparDados(def, respostas),
    origem: {
      ...(txt(c.pagina) ? { pagina: txt(c.pagina) } : {}),
      utm: soComTexto(obj(c.utm), ["source", "medium", "campaign", "content", "term"]),
      resultado: soComTexto(campos, ["nivel", "destino", "segundo"]),
    },
  };
}

/** Grava uma vez só: a mesma resposta mandada de novo não vira outra. */
export async function guardarDaPagina(r: RespostaDaPagina): Promise<"criada" | "repetida"> {
  const formulario = await garantirTriagem(CATALOGO.find((i) => i.slug === r.slug)!);
  const versao = await prisma.formularioVersao.findFirst({ where: { formularioId: formulario.id }, orderBy: { numero: "desc" }, select: { id: true } });
  const { tokenHash, tokenCifrado } = gerarToken();
  try {
    await prisma.convite.create({
      data: {
        tokenHash,
        tokenCifrado,
        formularioId: formulario.id,
        origem: ORIGEM_PAGINA,
        refExterna: r.eventoId,
        nome: r.nome,
        email: r.email,
        produto: PRODUTO,
        resposta: {
          create: { formularioId: formulario.id, versaoId: versao?.id, estado: "enviada", dados: r.dados as object, origem: r.origem, enviadaEm: r.enviadaEm },
        },
      },
    });
    return "criada";
  } catch (e) {
    // Índice único (formulário, refExterna): a página repetiu o envio.
    if ((e as { code?: string }).code === "P2002") return "repetida";
    throw e;
  }
}

/** Seção "Como chegou" da ficha: a página, o anúncio e o resultado que a pessoa viu. */
export function comoChegou(origem: unknown): Array<[string, string]> {
  const o = obj(origem);
  const utm = obj(o.utm);
  const res = obj(o.resultado);
  const linhas: Array<[string, string]> = [
    ["Risco mostrado para a pessoa", txt(res.nivel)],
    ["Indicado para a pessoa", [txt(res.destino), txt(res.segundo)].filter(Boolean).join(", depois ")],
    ["Página", txt(o.pagina)],
    ["Origem", [txt(utm.source), txt(utm.medium)].filter(Boolean).join(" / ")],
    ["Campanha", txt(utm.campaign)],
    ["Anúncio", txt(utm.content)],
    ["Público", txt(utm.term)],
  ];
  return linhas.filter(([, v]) => v);
}

/** O segredo do cabeçalho confere? Sem a variável, a entrada fica fechada. */
export function segredoConfere(recebido: string | null): boolean {
  const certo = process.env.DIAGNOSTICO_SEGREDO?.trim();
  if (!certo || !recebido) return false;
  const resumo = (v: string) => crypto.createHash("sha256").update(v).digest();
  return crypto.timingSafeEqual(resumo(certo), resumo(recebido.trim()));
}
