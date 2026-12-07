"use client";

import { useState } from "react";
import { Aviso, CopiarTexto } from "@/components/painel/ui";
import { ASSUNTO_EMAIL_DO_LINK, emailDoLink } from "@/lib/pasta/emailDoLink";

/** Quando a área de transferência nega a escrita: seleciona o e-mail montado e copia como texto formatado. */
function copiarPelaSelecao(html: string): boolean {
  const caixa = document.createElement("div");
  caixa.style.cssText = "position:fixed;left:-10000px;top:0;";
  caixa.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
  document.body.appendChild(caixa);
  const faixa = document.createRange();
  faixa.selectNodeContents(caixa);
  const selecao = window.getSelection();
  selecao?.removeAllRanges();
  selecao?.addRange(faixa);
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  selecao?.removeAllRanges();
  caixa.remove();
  return ok;
}

/** E-mail com o link da cliente já no botão, pronto para colar no Gmail (07/12/2026). */
export function EmailDoLink({ link, nome: nomeDaCompra }: { link: string; nome: string | null }) {
  const [saudacao, setSaudacao] = useState("Prezada");
  const [nome, setNome] = useState(nomeDaCompra?.trim() || "");
  const [vendo, setVendo] = useState(false);
  const [msg, setMsg] = useState<{ tom: "erro" | "sucesso"; texto: string } | null>(null);
  const html = emailDoLink({ saudacao, nome, link, origem: typeof window === "undefined" ? "" : window.location.origin });

  async function copiar() {
    if (!nome.trim()) {
      setMsg({ tom: "erro", texto: "Falta o nome da cliente." });
      return;
    }
    let copiou = false;
    try {
      await navigator.clipboard.write([
        new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([html], { type: "text/plain" }) }),
      ]);
      copiou = true;
    } catch {
      copiou = copiarPelaSelecao(html);
    }
    setMsg(
      copiou
        ? { tom: "sucesso", texto: "E-mail copiado. Abra uma mensagem nova no Gmail e cole com Ctrl+V." }
        : { tom: "erro", texto: "O navegador bloqueou a cópia. Clique de novo e permita o acesso à área de transferência." }
    );
  }

  return (
    <div className="email-do-link">
      <h3>E-mail para a cliente</h3>
      <div className="form">
        <label>
          Saudação
          <input value={saudacao} onChange={(e) => setSaudacao(e.target.value)} />
        </label>
        <label>
          Nome da cliente
          <input value={nome} onChange={(e) => setNome(e.target.value)} />
        </label>
      </div>
      <p className="mudo">Assunto:</p>
      <CopiarTexto texto={ASSUNTO_EMAIL_DO_LINK} />
      <div className="linha-acoes">
        <button type="button" className="botao" onClick={() => void copiar()}>
          Copiar e-mail para o Gmail
        </button>
        <button type="button" className="botao secundario" onClick={() => setVendo(!vendo)}>
          {vendo ? "Esconder e-mail" : "Ver e-mail"}
        </button>
      </div>
      {msg && <Aviso tom={msg.tom}>{msg.texto}</Aviso>}
      {vendo && (
        <iframe
          title="Prévia do e-mail"
          srcDoc={html}
          onLoad={(e) => {
            const corpo = e.currentTarget.contentDocument?.body;
            if (corpo) e.currentTarget.style.height = `${corpo.scrollHeight + 4}px`;
          }}
        />
      )}
    </div>
  );
}
