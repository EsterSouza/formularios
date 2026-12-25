"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Aviso, dataHora, Selo } from "@/components/painel/ui";
import { ApagarFormulario, LiberarParaCorrigir, LinkDaCliente } from "@/components/painel/LinkDaCliente";
import { BaixarEnvio } from "@/components/painel/BaixarEnvio";

type Ficha = {
  formulario: { nome: string; painel: string; area: string | null };
  daPagina: boolean;
  nome: string | null;
  email: string | null;
  produto: string | null;
  situacao: string;
  criadoEm: string;
  abertoEm: string | null;
  ultimoAcessoEm: string | null;
  enviadoEm: string | null;
  expiraEm: string | null;
  link: string | null;
  versao: number;
  secoes: Array<{ titulo: string; linhas: Array<[string, string, Array<{ nome: string; url: string }>?]> }>;
  pendencias: Array<{ texto: string; bloqueia: boolean; interno?: boolean }>;
  /** Pontos de atenção que a definição calcula das respostas; a cliente não vê. */
  alertas?: string[];
};

/** Ficha de uma triagem: as respostas por etapa. */
export default function FichaDaTriagem({ params }: { params: { id: string } }) {
  const [f, setF] = useState<Ficha | null>(null);
  const [erro, setErro] = useState("");

  const api = `/api/formularios/r/${params.id}`;
  const carregar = useCallback(() => {
    fetch(api, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setF)
      .catch(() => setErro("Não deu para carregar este formulário."));
  }, [api]);
  useEffect(carregar, [carregar]);

  if (erro) return <Aviso tom="erro">{erro}</Aviso>;
  if (!f) return <p className="mudo">Carregando…</p>;

  return (
    <>
      <header className={`cabecalho area-${f.formulario.area}`}>
        <Link href={f.formulario.painel}>Voltar para a lista</Link>
        <div className="cabeca">
          <h1>{f.nome || "Sem nome"}</h1>
          <Selo situacao={f.situacao} />
        </div>
        <p className="descricao">
          {[f.formulario.nome, f.produto, f.email].filter(Boolean).join(" · ")}
        </p>
      </header>
      {!f.daPagina && <LinkDaCliente link={f.link} api={api} onMudou={carregar} />}
      {f.situacao === "Enviado" && !f.daPagina && <LiberarParaCorrigir api={api} onMudou={carregar} />}
      <BaixarEnvio
        api={api}
        titulo={f.formulario.nome}
        rotuloVersao="Serviço"
        f={{
          nome: f.nome,
          email: f.email,
          versao: f.produto,
          situacao: f.situacao,
          cpfMascara: null,
          enviadoEm: f.enviadoEm,
          aceiteEm: null,
          aceiteNome: null,
          // Pontos de atenção entram no PDF da equipe, antes das respostas.
          secoes: [
            ...(f.alertas?.length ? [{ titulo: "Pontos de atenção", linhas: f.alertas.map((a): [string, string] => ["Atenção", a]) }] : []),
            ...f.secoes.map((s) => ({ titulo: s.titulo, linhas: s.linhas.map(([rotulo, valor, arquivos]): [string, string] => [rotulo, valor || (arquivos ?? []).map((a) => a.nome).join(", ")]) })),
          ],
          pendencias: f.pendencias,
        }}
      />
      <div className="grade3">
        <section className="card">
          <h2>Andamento</h2>
          <dl>
            <Item rotulo="Começou" valor={dataHora(f.criadoEm)} />
            <Item rotulo="Último acesso" valor={dataHora(f.ultimoAcessoEm) || "Ainda não"} />
            <Item rotulo="Enviado" valor={dataHora(f.enviadoEm) || "Ainda não"} />
            {f.expiraEm && <Item rotulo="Link vale até" valor={dataHora(f.expiraEm)} />}
          </dl>
        </section>
        <section className="card" style={{ gridColumn: "span 2" }}>
          <h2>O que ficou sem resposta</h2>
          {f.pendencias.length ? (
            <ul className="pendencias">
              {f.pendencias.map((p, i) => (
                <li key={i}>
                  <i className={p.bloqueia ? "erro" : "atencao"} />
                  <span>{p.texto}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mudo">Nada. Está tudo respondido.</p>
          )}
        </section>
      </div>
      {!!f.alertas?.length && (
        <section className="card alertas">
          <h2>Pontos de atenção</h2>
          <p className="mudo">Calculados das respostas. Só a equipe vê.</p>
          <ul>
            {f.alertas.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </section>
      )}
      {f.secoes.map((s) => (
        <section key={s.titulo} className="card">
          <h2>{s.titulo}</h2>
          <dl className="largo">
            {s.linhas.map(([rotulo, valor, arquivos], i) => (
              <Item key={`${rotulo}-${i}`} rotulo={rotulo} valor={valor} arquivos={arquivos} />
            ))}
          </dl>
        </section>
      ))}
      <ApagarFormulario api={api} nome={f.nome || "este formulário"} voltar={f.formulario.painel} />
    </>
  );
}

function Item({ rotulo, valor, arquivos }: { rotulo: string; valor: string; arquivos?: Array<{ nome: string; url: string }> }) {
  return (
    <>
      <dt>{rotulo}</dt>
      <dd>
        {arquivos?.length ? (
          <ul className="anexos">
            {arquivos.map((a) => (
              <li key={a.url}>
                <a href={a.url} target="_blank" rel="noopener noreferrer">{a.nome}</a>
              </li>
            ))}
          </ul>
        ) : (
          valor
        )}
      </dd>
    </>
  );
}
