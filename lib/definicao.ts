/**
 * A definição de um formulário: o JSON que fica em `FormularioVersao.definicao`.
 * Todo formulário da plataforma é descrito aqui, sem código novo por formulário.
 */
import { z } from "zod";

/** Mostra o campo (ou a etapa) só quando outra resposta bate. */
export const condicaoSchema = z.object({
  /** Um campo, ou uma lista: basta um deles bater. */
  campo: z.union([z.string(), z.array(z.string()).min(1)]),
  /** Mostra se a resposta é um destes valores (escolha) ou contém um deles (múltipla). */
  igual: z.array(z.string()).optional(),
  /** Mostra se a nota (NPS, nota) está entre os limites, inclusive. */
  entre: z.tuple([z.number(), z.number()]).optional(),
  /** Mostra só se a pessoa respondeu (true) ou não respondeu (false). */
  preenchido: z.boolean().optional(),
  /** Vale se a pessoa respondeu e a resposta não é nenhum destes valores (escolha) ou não contém nenhum (múltipla). */
  nao: z.array(z.string()).optional(),
});
export type Condicao = z.infer<typeof condicaoSchema>;

export const TIPOS = [
  "texto",
  "textoLongo",
  "email",
  "telefone",
  "cnpj",
  "cpf",
  "numero",
  "data",
  "escolha",
  "multipla",
  "nps",
  "nota",
  "aceite",
  "arquivo",
] as const;

export const DADOS_DA_RECEITA = ["razao", "fantasia", "endereco", "municipio", "socios", "cnaes"] as const;
export type DadoDaReceita = (typeof DADOS_DA_RECEITA)[number];

const campoBase = z.object({
  id: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]*$/, "id só com letras, números e _"),
  tipo: z.enum(TIPOS),
  rotulo: z.string().min(1),
  dica: z.string().optional(),
  exemplo: z.string().optional(),
  obrigatorio: z.boolean().default(false),
  /** Oferece "Não tenho essa informação": a pessoa envia sem o dado e a equipe recebe o aviso. */
  naoSei: z.boolean().default(false),
  /** Opções de escolha e múltipla. */
  opcoes: z.array(z.string()).optional(),
  /** Abre um campo de texto quando a pessoa escolhe "Outro". */
  outro: z.boolean().default(false),
  /** Nota: de 1 até este número (padrão 5). */
  maximo: z.number().int().min(2).max(10).optional(),
  /** Texto longo do aceite (termos). */
  termo: z.string().optional(),
  /**
   * CNPJ: ao digitar os 14 números, busca na Receita Federal e preenche outros campos.
   * Chave: id do campo que recebe; valor: o dado da Receita.
   */
  receita: z.record(z.string(), z.enum(DADOS_DA_RECEITA)).optional(),
  mostrarSe: condicaoSchema.optional(),
  /**
   * Obrigatório com alternativa: basta este campo ou o outro preenchido (CPF ou RG do
   * representante, 07/12/2026). `falta` é o texto da pendência quando os dois estão vazios.
   */
  ou: z.object({ campo: z.union([z.string(), z.array(z.string()).min(1)]), falta: z.string() }).optional(),
});

export const campoSchema = campoBase.superRefine((c, ctx) => {
  if ((c.tipo === "escolha" || c.tipo === "multipla") && !c.opcoes?.length) {
    ctx.addIssue({ code: "custom", message: `O campo "${c.id}" precisa de opções.` });
  }
});
export type Campo = z.infer<typeof campoSchema>;

export const etapaSchema = z.object({
  id: z.string(),
  /** Nome curto, para a lista de etapas. */
  nome: z.string(),
  titulo: z.string(),
  /** Instrução curta, no modelo da Ester: imperativo, uma ideia por frase. */
  descricao: z.string().optional(),
  campos: z.array(campoSchema).min(1),
  mostrarSe: condicaoSchema.optional(),
});
export type Etapa = z.infer<typeof etapaSchema>;

export const definicaoSchema = z
  .object({
    titulo: z.string(),
    /** Mensagem depois do envio. */
    agradecimento: z.string().default("Recebido. Obrigada por responder."),
    /** Qual aviso de tratamento de dados aparece: na triagem da parceira, as respostas saem da TreinaVISA (LGPD). */
    seusDados: z.enum(["diagnostico", "parceira", "interesse"]).default("diagnostico"),
    etapas: z.array(etapaSchema).min(1),
    /**
     * Pontos de atenção que só a equipe vê no painel (09/12/2026, pedido da Ester: diagnóstico mais
     * inteligente). Aparece quando todas as condições batem; `{campo}` no texto vira a resposta.
     */
    alertas: z.array(z.object({ texto: z.string().min(1), se: z.array(condicaoSchema).min(1) })).default([]),
  })
  .superRefine((d, ctx) => {
    const ids = new Set<string>();
    for (const e of d.etapas) {
      for (const c of e.campos) {
        if (ids.has(c.id)) ctx.addIssue({ code: "custom", message: `Campo repetido: "${c.id}".` });
        ids.add(c.id);
      }
    }
    // Condição só pode olhar para um campo que existe.
    const conferir = (cond: Condicao | undefined, onde: string) => {
      for (const campo of cond ? [cond.campo].flat() : []) {
        if (!ids.has(campo)) ctx.addIssue({ code: "custom", message: `${onde}: condição aponta para "${campo}", que não existe.` });
      }
    };
    for (const e of d.etapas) {
      conferir(e.mostrarSe, `Etapa "${e.id}"`);
      for (const c of e.campos) {
        conferir(c.mostrarSe, `Campo "${c.id}"`);
        for (const alt of c.ou ? [c.ou.campo].flat() : []) {
          if (!ids.has(alt)) ctx.addIssue({ code: "custom", message: `Campo "${c.id}": alternativa "${alt}" não existe.` });
        }
      }
    }
    d.alertas.forEach((a, i) => a.se.forEach((cond) => conferir(cond, `Alerta ${i + 1}`)));
    for (const a of d.alertas) {
      for (const [, campo] of a.texto.matchAll(/\{(\w+)\}/g)) {
        if (!ids.has(campo)) ctx.addIssue({ code: "custom", message: `Alerta "${a.texto}": campo "${campo}" não existe.` });
      }
    }
  });
export type Definicao = z.infer<typeof definicaoSchema>;

/** Valor guardado de cada campo. "Não tenho essa informação" fica em `_naoSei`. */
export type Valor = string | string[] | number | boolean | null | undefined | Record<string, string>;
export type Dados = Record<string, Valor> & { _naoSei?: string[]; _outro?: Record<string, string> };
