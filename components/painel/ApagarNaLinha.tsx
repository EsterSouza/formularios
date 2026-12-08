"use client";

import { useState } from "react";

/**
 * Apagar direto da lista, sem abrir a ficha (08/12/2026, pedido da Ester). Dois passos, como na
 * ficha: "Apagar" e depois "Sim, apagar". Sai tudo: respostas, arquivos e link.
 */
export function ApagarNaLinha({ api, nome, onApagado }: { api: string; nome: string; onApagado: () => void }) {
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
      onApagado();
    } catch (e) {
      setErro(e instanceof Error && e.message ? e.message : "Não deu para apagar.");
      setOcupado(false);
    }
  }

  if (!confirmando) {
    return (
      <button type="button" className="botao perigo pequeno contorno" aria-label={`Apagar ${nome}`} onClick={() => setConfirmando(true)}>
        Apagar
      </button>
    );
  }
  return (
    <div className="apagar-linha">
      <span>Apagar de vez? Não tem como desfazer.</span>
      <div>
        <button type="button" className="botao perigo pequeno" disabled={ocupado} onClick={() => void apagar()}>
          {ocupado ? "Apagando…" : "Sim, apagar"}
        </button>
        <button type="button" className="botao discreto pequeno" disabled={ocupado} onClick={() => setConfirmando(false)}>
          Cancelar
        </button>
      </div>
      {erro && <span className="erro-linha">{erro}</span>}
    </div>
  );
}
