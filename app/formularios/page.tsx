"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Aviso } from "@/components/painel/ui";

type Cartao = {
  slug: string;
  nome: string;
  resumo: string;
  para: string;
  links: Array<{ caminho: string; rotulo: string }>;
  painel: string;
  total: number;
  enviados: number;
  preenchendo: number;
};

/** Página inicial do painel: uma faixa por formulário, com quem recebe, os números e os links fixos. */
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

  const soma = (campo: "preenchendo" | "enviados") => (cartoes ?? []).reduce((n, c) => n + c[campo], 0);

  return (
    <>
      <div className="inicio-topo">
        <div>
          <h1>Formulários</h1>
          <p className="descricao">Copie o link fixo e mande para a cliente. Clique no formulário para ver quem respondeu.</p>
        </div>
        {cartoes && (
          <div className="soma">
            <span className="rosa">
              <b>{soma("preenchendo")}</b> em aberto
            </span>
            <span>
              <b>{soma("enviados")}</b> enviados
            </span>
          </div>
        )}
      </div>
      {erro && <Aviso tom="erro">{erro}</Aviso>}
      {!cartoes && !erro && <p className="mudo">Carregando…</p>}
      {cartoes && (
        <div className="faixas">
          {cartoes.map((c) => (
            <section key={c.slug} className="faixa">
              <div className="info">
                <span className="para">{c.para}</span>
                <h2>
                  <Link href={c.painel}>{c.nome}</Link>
                </h2>
                <p className="resumo">{c.resumo}</p>
                <div className="rodape">
                  <p className="numeros">
                    <span>
                      <b>{c.preenchendo}</b> em aberto
                    </span>
                    <span>
                      <b>{c.enviados}</b> enviados
                    </span>
                  </p>
                  <Link className="ver" href={c.painel}>
                    Ver respostas
                  </Link>
                </div>
              </div>
              <div className="links">
                <h3>{c.links.length > 1 ? "Links fixos, um por serviço" : "Link fixo"}</h3>
                {c.links.map((l) => (
                  <LinkFixo key={l.caminho} rotulo={c.links.length > 1 ? l.rotulo : "Para a cliente"} url={`${origem}${l.caminho}`} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

function LinkFixo({ rotulo, url }: { rotulo: string; url: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="link-fixo">
      <span>{rotulo}</span>
      <code title={url}>{url.replace(/^https?:\/\//, "")}</code>
      <button type="button" onClick={() => void navigator.clipboard.writeText(url).then(() => setCopiado(true))}>
        {copiado ? "Copiado" : "Copiar"}
      </button>
    </div>
  );
}
