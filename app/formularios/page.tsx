"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Aviso } from "@/components/painel/ui";
import { AREAS, type Area } from "@/lib/areas";

type Cartao = {
  area: Area;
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

/** Página inicial do painel: uma seção por área, na cor dela, e os formulários lado a lado. */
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
          <p className="descricao">Copie o link e mande para a cliente.</p>
        </div>
        {cartoes && (
          <div className="soma">
            <span>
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
        <>
          {AREAS.map((area) => (
            <section key={area.chave} className={`secao area-${area.chave}`}>
              <header>
                <h2>{area.titulo}</h2>
                <p>{area.quem}</p>
              </header>
              <div className="colunas">
                {cartoes
                  .filter((c) => c.area === area.chave)
                  .map((c) => (
                    <article key={c.slug} className="modelo">
                      <span className="para">{c.para}</span>
                      <h3>
                        <Link href={c.painel}>{c.nome}</Link>
                      </h3>
                      <p className="resumo">{c.resumo}</p>
                      <p className="numeros">
                        <span>
                          <b>{c.enviados}</b> enviados
                        </span>
                        <span>
                          <b>{c.preenchendo}</b> em aberto
                        </span>
                      </p>
                      <div className="acoes">
                        <Link className="botao" href={c.painel}>
                          Ver respostas
                        </Link>
                        {c.links.map((l) => (
                          <CopiarLink key={l.caminho} rotulo={c.links.length > 1 ? `Copiar link da ${l.rotulo}` : "Copiar link"} url={`${origem}${l.caminho}`} />
                        ))}
                      </div>
                    </article>
                  ))}
              </div>
            </section>
          ))}
        </>
      )}
    </>
  );
}

function CopiarLink({ rotulo, url }: { rotulo: string; url: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <button type="button" className="botao secundario" title={url} onClick={() => void navigator.clipboard.writeText(url).then(() => setCopiado(true))}>
      {copiado ? "Link copiado" : rotulo}
    </button>
  );
}
