"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Definicao } from "@/lib/definicao";
import { SeusDados } from "./SeusDados";

const DICA_EMAIL: Record<Definicao["seusDados"], string> = {
  diagnostico: "Se você já comprou, use o mesmo e-mail da compra.",
  parceira: "Nele chega a proposta.",
  interesse: "Digite o e-mail que você usa no trabalho.",
};

/** Link fixo da triagem: nome e e-mail; abre o formulário da cliente. */
export function ComecarTriagem({ link, nome: titulo, seusDados }: { link: string; nome: string; seusDados: Definicao["seusDados"] }) {
  const router = useRouter();
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function comecar(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    setEnviando(true);
    try {
      const res = await fetch(`/api/triagem/${link}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome, email }),
      });
      const d = (await res.json().catch(() => ({}))) as { codigo?: string; error?: string };
      if (!res.ok || !d.codigo) throw new Error(d.error || "Não conseguimos abrir seu formulário agora. Tente de novo.");
      router.push(`/f/${d.codigo}`);
    } catch (erro) {
      setMsg(erro instanceof Error ? erro.message : "Não conseguimos abrir seu formulário agora. Tente de novo.");
      setEnviando(false);
    }
  }

  return (
    <div className="fp">
      <main className="shell unica">
        <header className="brand">
          <b>{titulo}</b>
          <span>TreinaVISA</span>
        </header>
        <form className="card" onSubmit={comecar}>
          <h3>Comece seu formulário</h3>
          <p className="help">Digite seu nome e seu e-mail para abrir o formulário. Para continuar depois, volte a esta página e digite o mesmo e-mail.</p>
          <div className="q">
            <label className="lb" htmlFor="nome">Nome completo</label>
            <input id="nome" type="text" autoComplete="name" value={nome} onChange={(e) => setNome(e.target.value)} required />
          </div>
          <div className="q">
            <label className="lb" htmlFor="email">E-mail</label>
            <span className="hint">{DICA_EMAIL[seusDados]}</span>
            <input id="email" type="email" inputMode="email" autoComplete="email" placeholder="nome@seunegocio.com.br" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          {msg && <p className="note w" role="alert">{msg}</p>}
          <div className="q">
            <button className="btn p" type="submit" disabled={enviando || nome.trim().length < 3 || !email.includes("@")}>
              {enviando ? "Abrindo..." : "Começar"}
            </button>
          </div>
          <SeusDados tipo={seusDados} />
        </form>
      </main>
    </div>
  );
}
