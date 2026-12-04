import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ComecarTriagem } from "@/components/ComecarTriagem";
import { triagemDoLink } from "@/lib/catalogo";
import "../../formulario.css";

export const metadata: Metadata = { title: "Formulário de triagem", robots: { index: false, follow: false } };

/** Link fixo da triagem (/triagem/vistoria, /triagem/consultoria-360), igual para todas as clientes. */
export default function Pagina({ params }: { params: { link: string } }) {
  const achado = triagemDoLink(params.link);
  if (!achado) notFound();
  return <ComecarTriagem link={params.link} nome={`${achado.item.nome} da ${achado.link.rotulo}`} />;
}
