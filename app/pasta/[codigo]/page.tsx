import type { Metadata } from "next";
import { FormularioCliente } from "@/components/pasta/FormularioCliente";
import "../../formulario.css";

export const metadata: Metadata = {
  title: "Formulário da Pasta Personalizada",
  robots: { index: false, follow: false },
};

/** Link curto da pasta (formularios.treinavisa.com.br/pasta/k7q2x-m9pw3-ah8cd). Público pelo código. */
export default function PastaPage({ params }: { params: { codigo: string } }) {
  return <FormularioCliente token={params.codigo} />;
}
