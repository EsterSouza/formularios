import type { Metadata } from "next";
import { previa } from "@/lib/compartilhar";
import { pastaDoToken } from "@/lib/pasta/acesso";
import { FormularioCliente } from "@/components/pasta/FormularioCliente";
import "../../formulario.css";

export async function generateMetadata({ params }: { params: { codigo: string } }): Promise<Metadata> {
  return previa((await pastaDoToken(params.codigo)) ?? "geral");
}

/** Link curto da pasta (formularios.treinavisa.com.br/pasta/k7q2x-m9pw3-ah8cd). Público pelo código. */
export default function PastaPage({ params }: { params: { codigo: string } }) {
  return <FormularioCliente token={params.codigo} />;
}
