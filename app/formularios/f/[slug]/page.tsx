"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Aviso, CopiarTexto, dataHora, Selo } from "@/components/painel/ui";
import { ApagarNaLinha } from "@/components/painel/ApagarNaLinha";

type Item = { id: string; nome: string | null; email: string | null; produto: string | null; situacao: string; parouEm: string | null; ultimoAcessoEm: string | null; enviadoEm: string | null };
type Lista = { area: string; nome: string; para: string; resumo: string; links: Array<{ caminho: string; rotulo: string }>; itens: Item[] };

/** Lista de uma triagem: quem começou, onde parou e quem já enviou. */
export default function ListaDaTriagem({ params }: { params: { slug: string } }) {
  const [lista, setLista] = useState<Lista | null>(null);
  const [erro, setErro] = useState("");
  const [origem, setOrigem] = useState("");

  const carregar = useCallback(() => {
    fetch(`/api/formularios/f/${params.slug}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setLista)
      .catch(() => setErro("Não deu para carregar este formulário."));
  }, [params.slug]);
  useEffect(() => {
    setOrigem(window.location.origin);
    carregar();
  }, [carregar]);

  return (
    <>
      {!lista && <Link href="/formularios">Voltar para o início</Link>}
      {erro && <Aviso tom="erro">{erro}</Aviso>}
      {!lista && !erro && <p className="mudo">Carregando…</p>}
      {lista && (
        <>
          <header className={`cabecalho area-${lista.area}`}>
            <Link href="/formularios">Voltar para o início</Link>
            <h1>{lista.nome}</h1>
            <p className="descricao">{lista.resumo}</p>
          </header>
          <section className="card">
            <h2>Links fixos para a cliente</h2>
            <p className="mudo">A cliente digita nome e e-mail e o formulário dela abre na hora.</p>
            {lista.links.map((l) => (
              <div key={l.caminho}>
                <small className="mudo">{l.rotulo}</small>
                <CopiarTexto texto={`${origem}${l.caminho}`} />
              </div>
            ))}
          </section>
          {!lista.itens.length && <Aviso>Ninguém começou ainda.</Aviso>}
          {lista.itens.length > 0 && (
            <section className="card">
              <table>
                <thead>
                  <tr>
                    <th>Cliente</th>
                    <th>Serviço</th>
                    <th>Situação</th>
                    <th>Último acesso</th>
                    <th>Enviado em</th>
                    <th aria-label="Ações" />
                  </tr>
                </thead>
                <tbody>
                  {lista.itens.map((f) => (
                    <tr key={f.id}>
                      <td>
                        <Link href={`/formularios/r/${f.id}`}>{f.nome || "Sem nome"}</Link>
                        {f.email && <span className="mudo">{f.email}</span>}
                      </td>
                      <td>{f.produto}</td>
                      <td>
                        <Selo situacao={f.situacao} />
                        {f.parouEm && <span className="mudo">Parou em {f.parouEm}</span>}
                      </td>
                      <td className="mudo">{dataHora(f.ultimoAcessoEm)}</td>
                      <td>{dataHora(f.enviadoEm)}</td>
                      <td className="acao-linha">
                        <ApagarNaLinha api={`/api/formularios/r/${f.id}`} nome={f.nome || "este formulário"} onApagado={carregar} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </>
      )}
    </>
  );
}
