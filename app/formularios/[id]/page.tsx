"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Aviso, CopiarTexto, dataHora, Selo } from "@/components/painel/ui";
import { BaixarEnvio } from "@/components/painel/BaixarEnvio";
import { ApagarFormulario, LinkDaCliente } from "@/components/painel/LinkDaCliente";

type Arquivo = { indice: number; nome: string; tipo: string; tamanho: number; em: string };
type Formulario = {
  id: string;
  nome: string | null;
  email: string | null;
  versao: string | null;
  situacao: string;
  estado: string;
  travado: boolean;
  cpfMascara: string | null;
  temCpf: boolean;
  semVenda: boolean;
  criadoEm: string;
  atualizadoEm: string;
  enviadoEm: string | null;
  abertoEm: string | null;
  ultimoAcessoEm: string | null;
  parouEm: string | null;
  expiraEm: string;
  link: string | null;
  lista: string;
  aceiteEm: string | null;
  aceiteNome: string | null;
  livreAte: string | null;
  bloqueadoAte: string | null;
  secoes: Array<{ titulo: string; linhas: Array<[string, string]> }>;
  arquivos: Array<{ chave: string; titulo: string; arquivos: Arquivo[] }>;
  pendencias: Array<{ texto: string; bloqueia: boolean; interno?: boolean }>;
};

const MOSTRA_FOTO = /^image\/(jpeg|png|webp)$/;
const tamanho = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/** Um formulário: o que a cliente respondeu, por etapa, os arquivos, o CPF da etiqueta e as ações da Ester. */
export default function FormularioDaCliente({ params }: { params: { id: string } }) {
  const api = `/api/formularios/${params.id}`;
  const [f, setF] = useState<Formulario | null>(null);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    try {
      const r = await fetch(api, { cache: "no-store" });
      if (!r.ok) throw new Error(r.status === 404 ? "Formulário não encontrado." : "Não deu para carregar o formulário.");
      setF(await r.json());
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não deu para carregar o formulário.");
    }
  }, [api]);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  if (erro) return <Aviso tom="erro">{erro}</Aviso>;
  if (!f) return <p className="mudo">Carregando…</p>;

  const faltas = f.pendencias.filter((p) => p.bloqueia);
  const avisos = f.pendencias.filter((p) => !p.bloqueia);

  return (
    <>
      <header className={`cabecalho ${f.lista === "/formularios/pasta-alimentacao" ? "area-alimentos" : "area-saude"}`}>
        <Link href={f?.lista ?? "/formularios/pasta"}>Voltar para a lista</Link>
        <div className="cabeca">
          <h1>{f.nome || "Sem nome"}</h1>
          <Selo situacao={f.situacao} />
          {f.semVenda && <Selo situacao="Sem venda" />}
        </div>
        <p className="descricao">{[f.email, f.versao].filter(Boolean).join(" · ")}</p>
        <BaixarEnvio api={api} f={f} />
      </header>

      <LinkDaCliente
        link={f.link}
        api={api}
        onMudou={carregar}
        email={f.lista === "/formularios/pasta" ? { nome: f.nome } : undefined}
      />

      <div className="grade3">
        <section className="card">
          <h2>Andamento</h2>
          <dl>
            <Item rotulo="Link criado" valor={dataHora(f.criadoEm)} />
            <Item rotulo="Abriu pela primeira vez" valor={dataHora(f.abertoEm) || "Ainda não"} />
            <Item rotulo="Último acesso" valor={dataHora(f.ultimoAcessoEm) || "Ainda não"} />
            {f.parouEm && <Item rotulo="Parou em" valor={f.parouEm} />}
            <Item rotulo="Última mudança" valor={dataHora(f.atualizadoEm)} />
            <Item rotulo="Enviado" valor={dataHora(f.enviadoEm) || "Ainda não"} />
            <Item rotulo="Aceite dos termos" valor={f.aceiteEm ? `${f.aceiteNome || ""}, ${dataHora(f.aceiteEm)}` : "Ainda não"} />
            <Item rotulo="Link vale até" valor={dataHora(f.expiraEm)} />
            {f.livreAte && <Item rotulo="Edita sem CPF até" valor={dataHora(f.livreAte)} />}
            {f.bloqueadoAte && <Item rotulo="Travado por CPF errado até" valor={dataHora(f.bloqueadoAte)} />}
          </dl>
        </section>
        <CpfDaEtiqueta api={api} mascara={f.cpfMascara} temCpf={f.temCpf} />
        <Acoes api={api} f={f} onMudou={carregar} />
      </div>

      {(faltas.length > 0 || avisos.length > 0) && (
        <section className="card">
          <h2>Pendências e avisos</h2>
          <ul className="pendencias">
            {[...faltas, ...avisos].map((p, i) => (
              <li key={`${p.texto}-${i}`}>
                <i className={p.bloqueia ? "erro" : p.interno ? "atencao" : ""} aria-hidden />
                <span>{p.texto}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {f.secoes.map((s) => (
        <section key={s.titulo} className="card">
          <h2>{s.titulo}</h2>
          <dl className="largo">
            {s.linhas.map(([rotulo, valor], i) => (
              <Item key={`${rotulo}-${i}`} rotulo={rotulo} valor={valor} />
            ))}
          </dl>
        </section>
      ))}
      {!f.secoes.length && <Aviso>A cliente ainda não respondeu nada.</Aviso>}

      {f.arquivos.map((g) => (
        <section key={g.chave} className="card">
          <h2>
            {g.titulo} <span className="mudo">({g.arquivos.length})</span>
          </h2>
          <ul className="arquivos">
            {g.arquivos.map((a) => {
              const href = `${api}/arquivo?chave=${encodeURIComponent(g.chave)}&i=${a.indice}`;
              return (
                <li key={a.indice}>
                  <a href={href} target="_blank" rel="noreferrer">
                    {MOSTRA_FOTO.test(a.tipo) ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={href} alt={a.nome} loading="lazy" />
                    ) : (
                      <span className="tipo">{a.tipo.split("/")[1]?.toUpperCase() || "Arquivo"}</span>
                    )}
                    <span className="nome">{a.nome}</span>
                    <span className="mudo">{tamanho(a.tamanho)}</span>
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <ApagarFormulario api={api} nome={f.nome || "este formulário"} voltar={f.lista} />
    </>
  );
}

function Item({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <>
      <dt>{rotulo}</dt>
      <dd>{valor}</dd>
    </>
  );
}

function CpfDaEtiqueta({ api, mascara, temCpf }: { api: string; mascara: string | null; temCpf: boolean }) {
  const [cpf, setCpf] = useState("");
  const [erro, setErro] = useState("");
  return (
    <section className="card">
      <h2>CPF para a etiqueta</h2>
      {!temCpf ? (
        <p className="mudo">Esta compra está sem CPF guardado. Grave em Ações, no botão Trocar CPF da compra.</p>
      ) : cpf ? (
        <div>
          <CopiarTexto texto={cpf} />
          <button type="button" className="botao discreto" onClick={() => setCpf("")}>
            Esconder
          </button>
        </div>
      ) : (
        <div className="acoes">
          <p>{mascara}</p>
          <button
            type="button"
            className="botao secundario"
            onClick={async () => {
              setErro("");
              const r = await fetch(`${api}/cpf`, { cache: "no-store" });
              const d = await r.json().catch(() => ({}));
              if (r.ok) setCpf(d.cpf);
              else setErro(d.error || "Não deu para mostrar o CPF.");
            }}
          >
            Mostrar CPF completo
          </button>
        </div>
      )}
      {erro && <Aviso tom="erro">{erro}</Aviso>}
    </section>
  );
}

function Acoes({ api, f, onMudou }: { api: string; f: Formulario; onMudou: () => void }) {
  const [msg, setMsg] = useState<{ tom: "erro" | "sucesso"; texto: string; link?: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [trocando, setTrocando] = useState(false);
  const [novoCpf, setNovoCpf] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const [venda, setVenda] = useState("");

  const marcarProducao = (emProducao: boolean) =>
    void pedir("producao", { emProducao }, () => ({ texto: emProducao ? "Marcado como em produção. A cliente não muda mais as respostas." : "Saiu de produção." }));

  async function pedir(caminho: string, corpo: object, ok: (d: { link?: string }) => { texto: string; link?: string }) {
    setOcupado(true);
    setMsg(null);
    try {
      const r = await fetch(`${api}/${caminho}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setMsg({ tom: "erro", texto: d.error || "Não deu certo. Tente de novo." });
      else {
        setMsg({ tom: "sucesso", ...ok(d) });
        onMudou();
      }
    } catch {
      setMsg({ tom: "erro", texto: "Não deu certo. Tente de novo." });
    } finally {
      setOcupado(false);
      setNovoCpf("");
    }
  }

  return (
    <section className="card">
      <h2>Ações</h2>
      {f.semVenda && (
        <div style={{ marginBottom: 12 }}>
          <Aviso>
            <p>Veio pelo link fixo e não achamos a venda pelo e-mail. A pasta só vai para a produção depois que você confirmar o pagamento.</p>
          </Aviso>
        </div>
      )}
      <div className="acoes">
        {f.semVenda &&
          (confirmando ? (
            <form
              className="acoes"
              onSubmit={(e) => {
                e.preventDefault();
                void pedir("venda", { venda }, () => ({ texto: "Pagamento confirmado." })).then(() => {
                  setConfirmando(false);
                  setVenda("");
                });
              }}
            >
              <input aria-label="Número da venda no ERP (opcional)" placeholder="Número da venda (opcional)" autoComplete="off" value={venda} onChange={(e) => setVenda(e.target.value.slice(0, 100))} />
              <button type="submit" className="botao" disabled={ocupado}>
                Confirmar pagamento
              </button>
            </form>
          ) : (
            <button type="button" className="botao" onClick={() => setConfirmando(true)}>
              Confirmar pagamento
            </button>
          ))}
        {f.estado === "enviada" && !f.travado && (
          <button
            type="button"
            className="botao secundario"
            disabled={ocupado}
            onClick={() => void pedir("liberar", {}, () => ({ texto: "Liberado. A cliente já pode corrigir pelo mesmo link." }))}
          >
            Liberar para a cliente corrigir
          </button>
        )}
        {f.estado === "enviada" && (
          <button type="button" className="botao secundario" disabled={ocupado} onClick={() => marcarProducao(!f.travado)}>
            {f.travado ? "Tirar de produção" : "Marcar como em produção"}
          </button>
        )}
        {!f.travado &&
          (trocando ? (
            <form
              className="acoes"
              onSubmit={(e) => {
                e.preventDefault();
                void pedir("liberar", { cpf: novoCpf, soCpf: true }, () => ({ texto: "CPF da compra gravado." })).then(() => setTrocando(false));
              }}
            >
              <input
                aria-label="CPF correto de quem comprou"
                placeholder="000.000.000-00"
                autoComplete="off"
                value={novoCpf}
                onChange={(e) => setNovoCpf(e.target.value.replace(/[^\d.\-]/g, "").slice(0, 14))}
              />
              <button type="submit" className="botao" disabled={ocupado || novoCpf.replace(/\D/g, "").length !== 11}>
                Gravar CPF
              </button>
            </form>
          ) : (
            <button type="button" className="botao discreto" onClick={() => setTrocando(true)}>
              Trocar CPF da compra
            </button>
          ))}
      </div>
      {msg && (
        <div style={{ marginTop: 12 }}>
          <Aviso tom={msg.tom}>
            <p>{msg.texto}</p>
            {msg.link && <CopiarTexto texto={msg.link} />}
          </Aviso>
        </div>
      )}
    </section>
  );
}
