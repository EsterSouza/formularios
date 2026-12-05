import type { Metadata } from "next";
import { previa } from "@/lib/compartilhar";
import { ComecarPasta } from "@/components/pasta/ComecarPasta";
import "../formulario.css";

export const metadata: Metadata = previa("pasta");

/** Link fixo da pasta (formularios.treinavisa.com.br/pasta), igual para todas as clientes. */
export default function ComecarPage() {
  return <ComecarPasta />;
}
