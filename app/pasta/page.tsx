import type { Metadata } from "next";
import { ComecarPasta } from "@/components/pasta/ComecarPasta";
import "../formulario.css";

export const metadata: Metadata = {
  title: "Formulário da Pasta Personalizada",
  robots: { index: false, follow: false },
};

/** Link fixo da pasta (formularios.treinavisa.com.br/pasta), igual para todas as clientes. */
export default function ComecarPage() {
  return <ComecarPasta />;
}
