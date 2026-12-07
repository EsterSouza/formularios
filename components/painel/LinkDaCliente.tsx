"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Aviso, CopiarTexto } from "@/components/painel/ui";
import { EmailDoLink } from "@/components/painel/EmailDoLink";

/**
 * O link que a cliente recebeu: copiar para mandar de novo, abrir para editar e gerar outro
 * quando o antigo não ficou guardado, venceu ou vazou (04/12/2026, pedido da Ester).
 * `email` (só na pasta da Ester) mostra o e-mail pronto com o link.
 */
export function LinkDaCliente({
  link,
  api,
  onMudou,
  email,
}: {
  link: string | null;
  api: string;
  onMudou: () => void;
  email?: { nome: string | null };
}) {
  const [novo, setNovo] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const completo = link && typeof window !== "undefined" ? `${window.location.origin}${link}` : "";

  async function gerar() {
    setOcupado(true);
    setErro("");
    try {
      const r = await fetch(`${api}/link`, { method: "POST" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.link) throw new Error(d.error);
      setNovo(d.link);
      setConfirmando(false);
      onMudou();
    } catch (e) {
      setErro(e instanceof Error && e.message ? e.message : "Não deu para gerar o link. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="card link-cliente">
      <h2>Link da cliente</h2>
      {novo ? (
        <Aviso tom="sucesso">
          <p>Link novo criado. O anterior parou de abrir. Mande este:</p>
          <CopiarTexto texto={novo} />
        </Aviso>
      ) : completo ? (
        <>
          <p className="mudo">O mesmo link que ela recebeu. Ela continua de onde parou.</p>
          <CopiarTexto texto={completo} />
        </>
      ) : (
        <p className="mudo">
          Não dá para copiar este link: ele venceu ou foi criado antes desta opção. Gere outro e mande para a cliente. As respostas dela continuam.
        </p>
      )}
      <div className="linha-acoes">
        {(novo || completo) && (
          <a className="botao" href={novo || completo} target="_blank" rel="noopener noreferrer">
            Abrir formulário para editar
          </a>
        )}
        {!completo || novo ? (
          !novo && (
            <button type="button" className="botao" disabled={ocupado} onClick={() => void gerar()}>
              Gerar outro link
            </button>
          )
        ) : confirmando ? (
          <>
            <span>O link atual vai parar de abrir.</span>
            <button type="button" className="botao secundario" disabled={ocupado} onClick={() => void gerar()}>
              Sim, gerar outro
            </button>
            <button type="button" className="botao discreto" onClick={() => setConfirmando(false)}>
              Cancelar
            </button>
          </>
        ) : (
          <button type="button" className="botao discreto" onClick={() => setConfirmando(true)}>
            Gerar outro link
          </button>
        )}
      </div>
      {(novo || completo) && <p className="mudo">Abrir por aqui não conta como acesso da cliente. O que você mudar fica salvo para ela.</p>}
      {erro && <Aviso tom="erro">{erro}</Aviso>}
      {email && (novo || completo) && <EmailDoLink key={novo || completo} link={novo || completo} nome={email.nome} />}
    </section>
  );
}

/**
 * Diagnóstico enviado fica só para leitura. Se a cliente pedir para corrigir, a Ester libera aqui
 * (07/12/2026): volta a "Preenchendo", com as respostas, e a cliente envia de novo pelo mesmo link.
 */
export function LiberarParaCorrigir({ api, onMudou }: { api: string; onMudou: () => void }) {
  const [confirmando, setConfirmando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");

  async function liberar() {
    setOcupado(true);
    setErro("");
    try {
      const r = await fetch(`${api}/liberar`, { method: "POST" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error);
      setConfirmando(false);
      onMudou();
    } catch (e) {
      setErro(e instanceof Error && e.message ? e.message : "Não deu para liberar. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="card">
      <h2>Corrigir depois do envio</h2>
      <p className="mudo">O formulário enviado fica só para leitura. Se a cliente precisar corrigir, libere: as respostas continuam e ela corrige pelo mesmo link.</p>
      <div className="linha-acoes">
        {confirmando ? (
          <>
            <span>Ele volta para &quot;Preenchendo&quot; até ela enviar de novo.</span>
            <button type="button" className="botao" disabled={ocupado} onClick={() => void liberar()}>
              {ocupado ? "Liberando…" : "Sim, liberar"}
            </button>
            <button type="button" className="botao discreto" disabled={ocupado} onClick={() => setConfirmando(false)}>
              Cancelar
            </button>
          </>
        ) : (
          <button type="button" className="botao" onClick={() => setConfirmando(true)}>
            Liberar para corrigir
          </button>
        )}
      </div>
      {erro && <Aviso tom="erro">{erro}</Aviso>}
    </section>
  );
}

/** Apagar de vez, em dois passos. Volta para a lista depois. */
export function ApagarFormulario({ api, nome, voltar }: { api: string; nome: string; voltar: string }) {
  const router = useRouter();
  const [confirmando, setConfirmando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");

  async function apagar() {
    setOcupado(true);
    setErro("");
    try {
      const r = await fetch(api, { method: "DELETE" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error);
      router.push(voltar);
    } catch (e) {
      setErro(e instanceof Error && e.message ? e.message : "Não deu para apagar. Tente de novo.");
      setOcupado(false);
    }
  }

  return (
    <section className="card apagar">
      <h2>Apagar formulário</h2>
      {confirmando ? (
        <>
          <p>
            Apagar <b>{nome}</b> de vez? Saem as respostas, os arquivos e o link. Não tem como desfazer. Se já foi para o PastaVISA, a cópia de lá continua.
          </p>
          <div className="linha-acoes">
            <button type="button" className="botao perigo" disabled={ocupado} onClick={() => void apagar()}>
              {ocupado ? "Apagando…" : "Sim, apagar de vez"}
            </button>
            <button type="button" className="botao secundario" disabled={ocupado} onClick={() => setConfirmando(false)}>
              Cancelar
            </button>
          </div>
        </>
      ) : (
        <div className="linha-acoes entre">
          <p className="mudo">Para cliente de teste ou formulário aberto por engano.</p>
          <button type="button" className="botao perigo" onClick={() => setConfirmando(true)}>
            Apagar
          </button>
        </div>
      )}
      {erro && <Aviso tom="erro">{erro}</Aviso>}
    </section>
  );
}
