import type { Metadata } from "next";

/**
 * Título, texto e imagem que o WhatsApp e o e-mail mostram quando um link público é enviado.
 * As imagens ficam em public/compartilhar e saem de scripts/imagens-de-compartilhamento.mjs.
 */
export type Previa = "geral" | "pasta" | "pasta-alimentacao" | "vistoria" | "consultoria-360" | "vistoria-alimentacao" | "farmacia" | "diagnostico" | "diagnostico-alimentacao";

const FOTOS = "Responda pelo celular ou computador e envie fotos e documentos no próprio formulário.";
const VISTORIA = "Responda antes da vistoria e envie fotos e documentos no próprio formulário.";

const SETE = "Responda sobre os 7 itens que a fiscalização confere no seu serviço.";

const PREVIAS: Record<Previa, { titulo: string; texto: string }> = {
  geral: { titulo: "Formulário TreinaVISA", texto: FOTOS },
  pasta: { titulo: "Pasta Sanitária Personalizada · Ester Caiafa", texto: FOTOS },
  "pasta-alimentacao": { titulo: "Pasta Personalizada de Alimentação · Ana Roberta", texto: FOTOS },
  vistoria: { titulo: "Diagnóstico da Vistoria · Ester Caiafa", texto: VISTORIA },
  "consultoria-360": { titulo: "Diagnóstico da Consultoria 360º · Ester Caiafa", texto: VISTORIA.replace("da vistoria", "da consultoria") },
  "vistoria-alimentacao": { titulo: "Diagnóstico da Vistoria de Alimentação · Ana Roberta", texto: VISTORIA },
  farmacia: { titulo: "Triagem farmacêutica · TreinaVISA", texto: "Responda para a consultora farmacêutica parceira preparar a sua proposta." },
  diagnostico: { titulo: "Diagnóstico sanitário · Ester Caiafa", texto: SETE },
  "diagnostico-alimentacao": { titulo: "Diagnóstico sanitário de alimentação · Ana Roberta", texto: SETE },
};

export const ENDERECO = new URL("https://formularios.treinavisa.com.br");

export function previa(qual: Previa): Metadata {
  const { titulo, texto } = PREVIAS[qual];
  return {
    title: titulo,
    description: texto,
    robots: { index: false, follow: false },
    openGraph: {
      title: titulo,
      description: texto,
      siteName: "TreinaVISA",
      locale: "pt_BR",
      type: "website",
      images: [{ url: `/compartilhar/${qual}.jpg`, width: 1200, height: 630, alt: titulo }],
    },
  };
}
