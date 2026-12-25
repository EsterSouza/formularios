/**
 * "Onde você viu a gente pela primeira vez?" em todos os formulários (Ester, 25/12/2026): o anúncio e
 * o perfil só aparecem na venda quando a cliente conta. Nos formulários em JSON entra sozinha no fim
 * da primeira etapa; na Pasta Personalizada fica no Cadastro (`cad.ondeViu`).
 */
import type { Campo, Definicao } from "./definicao";

export const ONDE_VIU = "ondeViu";
export const ONDE_VIU_PERGUNTA = "Onde você viu a gente pela primeira vez?";
export const ONDE_VIU_OPCOES = [
  "Instagram da Ester",
  "Instagram da Ana Roberta",
  "Instagram do TreinaVISA",
  "Anúncio no Instagram ou no Facebook",
  "Google",
  "Indicação",
  "Grupo de WhatsApp",
  "Não lembro",
  "Outro",
];

const CAMPO: Campo = { id: ONDE_VIU, tipo: "escolha", rotulo: ONDE_VIU_PERGUNTA, opcoes: ONDE_VIU_OPCOES, outro: true, obrigatorio: true, naoSei: false };

export function comOndeViu(def: Definicao): Definicao {
  if (def.etapas.some((e) => e.campos.some((c) => c.id === ONDE_VIU))) return def;
  const [primeira, ...resto] = def.etapas;
  return { ...def, etapas: [{ ...primeira, campos: [...primeira.campos, CAMPO] }, ...resto] };
}

/** A resposta em texto, do motor genérico (`ondeViu`) ou da pasta (`cad.ondeViu`). */
export function ondeViuEmTexto(dados: unknown): string | undefined {
  const d = (dados ?? {}) as { ondeViu?: unknown; _outro?: { ondeViu?: unknown }; cad?: { ondeViu?: unknown; ondeViuOutro?: unknown } };
  const escolha = d.ondeViu ?? d.cad?.ondeViu;
  if (typeof escolha !== "string" || !escolha) return undefined;
  const outro = d._outro?.ondeViu ?? d.cad?.ondeViuOutro;
  return escolha === "Outro" && typeof outro === "string" && outro.trim() ? `Outro: ${outro.trim()}` : escolha;
}
