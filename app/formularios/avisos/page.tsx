"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Aviso } from "@/components/painel/ui";

type Canal = "push" | "email" | "whatsapp";
type Avisado = { id: string; canal: Canal; destino: string; nome: string; quais: string };
type Dados = { avisados: Avisado[]; chavePublica: string | null; ligados: Record<Canal, boolean> };
type Msg = { tom: "erro" | "sucesso"; texto: string } | null;

const CANAL: Record<Canal, string> = { push: "Navegador", email: "E-mail", whatsapp: "WhatsApp" };
const QUAIS: Array<[string, string]> = [
  ["todos", "Todos os formulários"],
  ["demais", "Só saúde e estética"],
  ["alimentacao", "Só alimentação"],
];
const API = "/api/formularios/avisos";

async function pedir(url: string, method: string, corpo?: object) {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: corpo ? JSON.stringify(corpo) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Não deu certo. Tente de novo.");
  return d;
}

/** A chave pública em base64url vira bytes: o Safari não aceita o texto. */
const bytes = (b64: string) => Uint8Array.from(atob(b64.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(b64.length / 4) * 4, "=")), (c) => c.charCodeAt(0));

/** Um nome para a Ester reconhecer o aparelho na lista. */
function nomeDoNavegador() {
  const ua = navigator.userAgent;
  const navegador = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : "Safari";
  return `${navegador} ${/Android|iPhone|iPad/.test(ua) ? "no celular" : "no computador"}`;
}

async function inscrever(chavePublica: string) {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    throw new Error("Este navegador não mostra avisos. Abra o painel no Chrome ou no Edge e ative por lá.");
  }
  if ((await Notification.requestPermission()) !== "granted") {
    throw new Error("Os avisos estão bloqueados. Clique no cadeado ao lado do endereço, permita Notificações e tente de novo.");
  }
  const registro = await navigator.serviceWorker.register("/avisos-sw.js");
  await navigator.serviceWorker.ready;
  const assinar = () => registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(chavePublica) });
  // Inscrição antiga com outra chave: cancela e faz de novo.
  const inscricao = await assinar().catch(async (e: unknown) => {
    const velha = await registro.pushManager.getSubscription();
    if (!velha) throw e;
    await velha.unsubscribe();
    return assinar();
  });
  const { endpoint, keys } = inscricao.toJSON();
  return { destino: endpoint, chaves: keys };
}

/** Quem é avisado quando uma cliente envia um formulário, e por onde. */
export default function Avisos() {
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  const [ocupado, setOcupado] = useState("");

  const carregar = useCallback(async () => {
    try {
      setDados(await pedir(API, "GET"));
    } catch {
      setErro("Não deu para carregar os avisos.");
    }
  }, []);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function fazer(qual: string, acao: () => Promise<unknown>, ok: string) {
    setOcupado(qual);
    setMsg(null);
    try {
      await acao();
      setMsg({ tom: "sucesso", texto: ok });
      await carregar();
      return true;
    } catch (e) {
      const texto = e instanceof Error && e.name === "AbortError" ? "Este navegador não conseguiu ativar os avisos. Abra o painel no Chrome ou no Edge." : e instanceof Error ? e.message : "Não deu certo.";
      setMsg({ tom: "erro", texto });
      return false;
    } finally {
      setOcupado("");
    }
  }

  return (
    <>
      <header className="cabecalho">
        <Link href="/formularios">Voltar para o início</Link>
        <h1>Avisos</h1>
        <p className="descricao">Receba um aviso quando a cliente terminar e enviar o formulário. Quem ainda está preenchendo não gera aviso.</p>
      </header>
      {erro && <Aviso tom="erro">{erro}</Aviso>}
      {msg && <Aviso tom={msg.tom}>{msg.texto}</Aviso>}
      {!dados && !erro && <p className="mudo">Carregando…</p>}
      {dados && (
        <>
          <div className="canais">
            <CartaoDoCanal titulo="Neste navegador" texto="O aviso aparece mesmo com o painel fechado, se o navegador estiver aberto. Ative em cada aparelho que você usa." ligado={dados.ligados.push} ocupado={ocupado === "push"} rotulo="Ativar neste navegador"
              onEnviar={(quais) => fazer("push", async () => pedir(API, "POST", { canal: "push", nome: nomeDoNavegador(), quais, ...(await inscrever(dados.chavePublica!)) }), "Avisos ativados neste navegador. Clique em Mandar teste para ver.")}
            />
            <CartaoDoCanal titulo="Por e-mail" texto="O e-mail chega com o nome da cliente e o botão para abrir as respostas." ligado={dados.ligados.email} ocupado={ocupado === "email"} rotulo="Adicionar e-mail" campo={{ rotulo: "E-mail", tipo: "email" }}
              onEnviar={(quais, nome, destino) => fazer("email", () => pedir(API, "POST", { canal: "email", nome, destino, quais }), "E-mail adicionado.")}
            />
            <CartaoDoCanal titulo="Por WhatsApp" texto="A mensagem sai do número do TreinaVISA com o nome da cliente e o link das respostas." ligado={dados.ligados.whatsapp} ocupado={ocupado === "whatsapp"} rotulo="Adicionar WhatsApp" campo={{ rotulo: "Celular com DDD", tipo: "tel" }}
              onEnviar={(quais, nome, destino) => fazer("whatsapp", () => pedir(API, "POST", { canal: "whatsapp", nome, destino, quais }), "WhatsApp adicionado.")}
            />
          </div>
          <section className="card">
            <h2>Quem recebe</h2>
            {!dados.avisados.length ? (
              <p className="mudo">Ninguém ainda. Ative um aviso acima.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Nome</th>
                    <th>Por onde</th>
                    <th>Formulários</th>
                    <th aria-label="Ações" />
                  </tr>
                </thead>
                <tbody>
                  {dados.avisados.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <b>{a.nome}</b>
                        {a.canal !== "push" && <span className="mudo">{a.destino}</span>}
                      </td>
                      <td>{CANAL[a.canal]}</td>
                      <td>{QUAIS.find(([v]) => v === a.quais)?.[1]}</td>
                      <td className="acao-linha">
                        <button type="button" className="botao secundario pequeno" disabled={!!ocupado || !dados.ligados[a.canal]} onClick={() => void fazer(a.id, () => pedir(`${API}/${a.id}`, "POST"), `Teste enviado para ${a.nome}.`)}>
                          {ocupado === a.id ? "Aguarde…" : "Mandar teste"}
                        </button>{" "}
                        <button type="button" className="botao perigo pequeno contorno" disabled={!!ocupado} onClick={() => void fazer(a.id, () => pedir(`${API}/${a.id}`, "DELETE"), `${a.nome} não recebe mais avisos.`)}>
                          Retirar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}
    </>
  );
}

function CartaoDoCanal({ titulo, texto, ligado, ocupado, rotulo, campo, onEnviar }: {
  titulo: string;
  texto: string;
  ligado: boolean;
  ocupado: boolean;
  rotulo: string;
  campo?: { rotulo: string; tipo: string };
  onEnviar: (quais: string, nome: string, destino: string) => Promise<boolean>;
}) {
  const [quais, setQuais] = useState("todos");
  const [nome, setNome] = useState("");
  const [destino, setDestino] = useState("");
  return (
    <section className="canal">
      <header>
        <h2>{titulo}</h2>
        <p>{texto}</p>
      </header>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void onEnviar(quais, nome, destino).then((ok) => {
            if (!ok) return;
            setNome("");
            setDestino("");
          });
        }}
      >
        {campo && (
          <>
            <label>
              Nome de quem recebe
              <input value={nome} onChange={(e) => setNome(e.target.value)} required />
            </label>
            <label>
              {campo.rotulo}
              <input type={campo.tipo} value={destino} onChange={(e) => setDestino(e.target.value)} required />
            </label>
          </>
        )}
        <label>
          Avisar sobre
          <select value={quais} onChange={(e) => setQuais(e.target.value)}>
            {QUAIS.map(([v, r]) => (
              <option key={v} value={v}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="botao" disabled={ocupado || !ligado}>
          {ocupado ? "Salvando…" : rotulo}
        </button>
        {!ligado && <p className="mudo">Este canal ainda não foi ligado.</p>}
      </form>
    </section>
  );
}
