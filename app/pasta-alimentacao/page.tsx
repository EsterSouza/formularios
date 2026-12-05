import type { Metadata } from "next";
import { previa } from "@/lib/compartilhar";
import { ComecarPasta } from "@/components/pasta/ComecarPasta";
import "../formulario.css";

export const metadata: Metadata = previa("pasta-alimentacao");

/** Link fixo da pasta de alimentação, da Ana Roberta (PV-045), separado do link da Ester. */
export default function ComecarAlimentacaoPage() {
  return <ComecarPasta pasta="alimentacao" />;
}
