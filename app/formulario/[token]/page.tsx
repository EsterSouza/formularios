import type { Metadata } from "next";
import { previa } from "@/lib/compartilhar";
import { pastaDoToken } from "@/lib/pasta/acesso";
import { FormularioCliente } from "@/components/pasta/FormularioCliente";
import "../../formulario.css";

export async function generateMetadata({ params }: { params: { token: string } }): Promise<Metadata> {
  return previa((await pastaDoToken(params.token)) ?? "geral");
}

/** Formulário da cliente da Pasta Personalizada (PV-037). Público: quem abre é o token do link. */
export default function FormularioPage({ params }: { params: { token: string } }) {
  return <FormularioCliente token={params.token} />;
}
