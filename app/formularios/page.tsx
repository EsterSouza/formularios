"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Aviso, CopiarTexto } from "@/components/painel/ui";

type Cartao = { slug: string; nome: string; resumo: string; links: Array<{ caminho: string; rotulo: string }>; painel: string; total: number; enviados: number; preenchendo: number };

/** Página inicial do painel: todos os formulários, com o link fixo para mandar e os números. */
export default function Inicio() {
  const [cartoes, setCartoes] = useState<Cartao[] | null>(null);
  const [erro, setErro] = useState("");
  const [origem, setOrigem] = useState("");

  useEffect(() => {
    setOrigem(window.location.origin);
    fetch("/api/formularios/inicio", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => setCartoes(d.formularios))
      .catch(() => setErro("Não deu para carregar os formulários."));
  }, []);

  return (
    <>
      <div>
        <h1>Formulários</h1>
        <p className="descricao">Copie o link fixo e mande para a cliente. Abra cada formulário para ver quem respondeu.</p>
      </div>
      {erro && <Aviso tom="erro">{erro}</Aviso>}
      {!cartoes && !erro && <p className="mudo">Carregando…</p>}
      {cartoes && (
        <div className="cartoes">
          {cartoes.map((c) => (
            <section key={c.slug} className="card cartao">
              <h2>
                <Link href={c.painel}>{c.nome}</Link>
              </h2>
              <p className="mudo">{c.resumo}</p>
              <p className="numeros">
                <span>
                  <b>{c.enviados}</b> enviados
                </span>
                <span>
                  <b>{c.preenchendo}</b> em aberto
                </span>
              </p>
              {c.links.map((l) => (
                <div key={l.caminho}>
                  <small className="mudo">{c.links.length > 1 ? `Link de quem comprou ${l.rotulo}` : "Link fixo para a cliente"}</small>
                  <CopiarTexto texto={`${origem}${l.caminho}`} />
                </div>
              ))}
              <Link className="botao secundario" href={c.painel}>
                Ver respostas
              </Link>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
