import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ComecarTriagem } from "@/components/ComecarTriagem";
import { triagemDoLink } from "@/lib/catalogo";
import { definicaoSchema } from "@/lib/definicao";
import { previa, type Previa } from "@/lib/compartilhar";
import "../../formulario.css";

export function generateMetadata({ params }: { params: { link: string } }): Metadata {
  return previa(triagemDoLink(params.link) ? (params.link as Previa) : "geral");
}

/** Link fixo da triagem (/triagem/vistoria, /triagem/consultoria-360), igual para todas as clientes. */
export default function Pagina({ params }: { params: { link: string } }) {
  const achado = triagemDoLink(params.link);
  if (!achado) notFound();
  const { item, link } = achado;
  return (
    <ComecarTriagem
      link={params.link}
      nome={link.titulo ?? `${item.nome} da ${link.rotulo}`}
      seusDados={definicaoSchema.parse(item.modelo).seusDados}
    />
  );
}
