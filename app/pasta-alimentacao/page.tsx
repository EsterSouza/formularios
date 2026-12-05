import type { Metadata } from "next";
import { ComecarPasta } from "@/components/pasta/ComecarPasta";
import "../formulario.css";

export const metadata: Metadata = {
  title: "Formulário da Pasta de Alimentação",
  robots: { index: false, follow: false },
};

/** Link fixo da pasta de alimentação, da Ana Roberta (PV-045), separado do link da Ester. */
export default function ComecarAlimentacaoPage() {
  return <ComecarPasta pasta="alimentacao" />;
}
