/**
 * Regras que valem igual na tela e no servidor: o que aparece, o que falta, se pode enviar.
 * O servidor sempre refaz a conta antes de aceitar o envio.
 */
import type { Campo, Condicao, Dados, Definicao, Etapa, Valor } from "./definicao";

export interface Pendencia {
  texto: string;
  /** Trava o envio. A falta é de quem responde, não da equipe (decisão de 03/12/2026). */
  bloqueia: boolean;
  /** Só a equipe vê. */
  interno?: boolean;
  etapa?: number;
  campo?: string;
}

const vazio = (v: Valor) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0) || v === false;

export function condicaoAtende(cond: Condicao | undefined, dados: Dados): boolean {
  if (!cond) return true;
  if (Array.isArray(cond.campo)) return cond.campo.some((campo) => condicaoAtende({ ...cond, campo }, dados));
  const v = dados[cond.campo];
  if (cond.preenchido !== undefined) return cond.preenchido === !vazio(v);
  if (cond.nao) {
    // Sem resposta não conta: o ponto de atenção só aparece depois que a pessoa respondeu.
    if (vazio(v)) return false;
    if (Array.isArray(v)) return !v.some((x) => cond.nao!.includes(x));
    return !(typeof v === "string" && cond.nao.includes(v));
  }
  if (cond.igual) {
    if (Array.isArray(v)) return v.some((x) => cond.igual!.includes(x));
    return typeof v === "string" && cond.igual.includes(v);
  }
  if (cond.entre) {
    const n = typeof v === "number" ? v : Number.NaN;
    return n >= cond.entre[0] && n <= cond.entre[1];
  }
  return true;
}

export const etapaVisivel = (e: Etapa, dados: Dados) => condicaoAtende(e.mostrarSe, dados);
export const campoVisivel = (c: Campo, dados: Dados) => condicaoAtende(c.mostrarSe, dados);

export function etapasVisiveis(def: Definicao, dados: Dados) {
  return def.etapas.map((etapa, indice) => ({ etapa, indice })).filter(({ etapa }) => etapaVisivel(etapa, dados));
}

/** Confere os dois dígitos verificadores do CNPJ. */
export function cnpjValido(cnpj: string): boolean {
  const d = cnpj.replace(/\D/g, "");
  if (!/^\d{14}$/.test(d) || /^(\d)\1+$/.test(d)) return false;
  const dv = (base: string) => {
    const pesos = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const resto = base.split("").reduce((soma, n, i) => soma + Number(n) * pesos[i], 0) % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  const d1 = dv(d.slice(0, 12));
  return d1 === Number(d[12]) && dv(d.slice(0, 12) + d1) === Number(d[13]);
}

/** Confere os dois dígitos verificadores do CPF. */
export function cpfValido(cpf: string): boolean {
  const d = cpf.replace(/\D/g, "");
  if (!/^\d{11}$/.test(d) || /^(\d)\1+$/.test(d)) return false;
  const dv = (base: string) => {
    const soma = base.split("").reduce((s, n, i) => s + Number(n) * (base.length + 1 - i), 0);
    const resto = (soma * 10) % 11;
    return resto === 10 ? 0 : resto;
  };
  return dv(d.slice(0, 9)) === Number(d[9]) && dv(d.slice(0, 10)) === Number(d[10]);
}

/** Erro de formato de um valor preenchido, ou null. */
export function erroDeFormato(campo: Campo, v: Valor): string | null {
  if (vazio(v) || typeof v !== "string") return null;
  switch (campo.tipo) {
    case "email":
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? null : "Confira o e-mail.";
    case "telefone":
      return v.replace(/\D/g, "").length >= 10 ? null : "Digite o telefone com DDD.";
    case "cnpj":
      return cnpjValido(v) ? null : "Este CNPJ não existe. Confira os números.";
    case "cpf":
      return cpfValido(v) ? null : "Este CPF não existe. Confira os números.";
    default:
      return null;
  }
}

const rotuloCurto = (r: string) => r.replace(/[?:.]+$/, "").trim();
/** "Prazo de entrega" vira "prazo de entrega"; sigla como "CNPJ" fica como está. */
const minuscula = (s: string) => {
  const primeira = s.split(" ")[0];
  return primeira.length > 1 && primeira === primeira.toUpperCase() ? s : s.charAt(0).toLowerCase() + s.slice(1);
};

/** Tudo o que falta, na ordem do formulário. Campo escondido pela condição não conta. */
export function calcularPendencias(def: Definicao, dados: Dados): Pendencia[] {
  const out: Pendencia[] = [];
  const naoSei = new Set(dados._naoSei ?? []);
  for (const { etapa, indice } of etapasVisiveis(def, dados)) {
    for (const campo of etapa.campos) {
      if (!campoVisivel(campo, dados)) continue;
      const v = dados[campo.id];
      const nome = minuscula(rotuloCurto(campo.rotulo));
      if (campo.naoSei && naoSei.has(campo.id) && vazio(v)) {
        out.push({ texto: `Não informado pela pessoa: ${nome}.`, bloqueia: false, interno: true, etapa: indice, campo: campo.id });
        continue;
      }
      const formato = erroDeFormato(campo, v);
      if (formato) {
        out.push({ texto: `${rotuloCurto(campo.rotulo)}: ${formato}`, bloqueia: true, etapa: indice, campo: campo.id });
        continue;
      }
      if (campo.obrigatorio && vazio(v) && campo.ou) {
        if ([campo.ou.campo].flat().every((alt) => vazio(dados[alt]))) out.push({ texto: campo.ou.falta, bloqueia: true, etapa: indice, campo: campo.id });
        continue;
      }
      if (campo.obrigatorio && vazio(v)) {
        out.push({
          texto: campo.tipo === "aceite" ? `Falta aceitar: ${nome}.` : `Falta responder: ${nome}.`,
          bloqueia: true,
          etapa: indice,
          campo: campo.id,
        });
        continue;
      }
      const marcouOutro = v === "Outro" || (Array.isArray(v) && v.includes("Outro"));
      if (campo.outro && marcouOutro && !dados._outro?.[campo.id]?.trim()) {
        out.push({ texto: `Falta escrever qual é: ${nome}.`, bloqueia: true, etapa: indice, campo: campo.id });
      }
    }
  }
  return out;
}

export const bloqueios = (p: Pendencia[]) => p.filter((x) => x.bloqueia);

/** Resposta em texto dentro de um alerta: data em dd/mm/aaaa, lista separada por vírgula. */
function emTexto(v: Valor): string {
  if (Array.isArray(v)) return v.join(", ");
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v.split("-").reverse().join("/");
  return v === undefined || v === null ? "" : String(v);
}

/** Pontos de atenção da definição que batem com as respostas. Só a equipe vê. */
export function alertasDe(def: Definicao, dados: Dados): string[] {
  return def.alertas
    .filter((a) => a.se.every((c) => condicaoAtende(c, dados)))
    .map((a) => a.texto.replace(/\{(\w+)\}/g, (_, campo: string) => emTexto(dados[campo])));
}
export const paraQuemResponde = (p: Pendencia[]) => p.filter((x) => !x.interno);

/** Tira dos dados o que a definição não conhece e o que não tem o tipo certo. */
export function limparDados(def: Definicao, bruto: unknown): Dados {
  const entrada = bruto && typeof bruto === "object" && !Array.isArray(bruto) ? (bruto as Record<string, unknown>) : {};
  const dados: Dados = {};
  for (const etapa of def.etapas) {
    for (const c of etapa.campos) {
      const v = entrada[c.id];
      if (v === undefined || v === null) continue;
      // Arquivo nunca vem de quem responde: o servidor monta a lista pelo que chegou no Storage.
      if (c.tipo === "arquivo") continue;
      if (c.tipo === "multipla") {
        if (Array.isArray(v)) dados[c.id] = v.filter((x): x is string => typeof x === "string" && !!c.opcoes?.includes(x));
      } else if (c.tipo === "nps" || c.tipo === "nota" || c.tipo === "numero") {
        const n = typeof v === "number" ? v : Number(v);
        if (Number.isFinite(n)) dados[c.id] = n;
      } else if (c.tipo === "aceite") {
        dados[c.id] = v === true;
      } else if (c.tipo === "escolha") {
        if (typeof v === "string" && c.opcoes?.includes(v)) dados[c.id] = v;
      } else if (typeof v === "string") {
        dados[c.id] = v.slice(0, 5000);
      }
    }
  }
  const ids = new Set(def.etapas.flatMap((e) => e.campos.map((c) => c.id)));
  if (Array.isArray(entrada._naoSei)) dados._naoSei = entrada._naoSei.filter((x): x is string => typeof x === "string" && ids.has(x));
  if (entrada._outro && typeof entrada._outro === "object") {
    dados._outro = Object.fromEntries(
      Object.entries(entrada._outro as Record<string, unknown>)
        .filter(([k, v]) => ids.has(k) && typeof v === "string")
        .map(([k, v]) => [k, (v as string).slice(0, 1000)])
    );
  }
  return dados;
}

/** Os arquivos que chegaram entram nos dados como lista de nomes, para pendência e ficha. */
export function comArquivos(def: Definicao, dados: Dados, arquivos: Record<string, { nome: string }[]>): Dados {
  const n: Dados = { ...dados };
  for (const etapa of def.etapas) {
    for (const c of etapa.campos) {
      if (c.tipo !== "arquivo") continue;
      const lista = Object.hasOwn(arquivos, c.id) ? arquivos[c.id] : [];
      if (lista?.length) n[c.id] = lista.map((a) => a.nome);
      else delete n[c.id];
    }
  }
  return n;
}
