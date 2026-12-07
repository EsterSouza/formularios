"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SeusDados } from "@/components/SeusDados";

/** Link fixo da pasta: nome, e-mail e CPF ou CNPJ; abre o formulário da cliente. */
export function ComecarPasta({ pasta }: { pasta?: "alimentacao" }) {
  const router = useRouter();
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [documento, setDocumento] = useState("");
  const [msg, setMsg] = useState("");
  const [enviando, setEnviando] = useState(false);
  const digitos = documento.replace(/\D/g, "").length;

  async function comecar(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    setEnviando(true);
    try {
      const res = await fetch("/api/pasta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome, email, documento, pasta }),
      });
      const d = (await res.json().catch(() => ({}))) as { codigo?: string; error?: string };
      if (!res.ok || !d.codigo) throw new Error(d.error || "Não conseguimos abrir seu formulário agora. Tente de novo.");
      router.push(`/pasta/${d.codigo}`);
    } catch (erro) {
      setMsg(erro instanceof Error ? erro.message : "Não conseguimos abrir seu formulário agora. Tente de novo.");
      setEnviando(false);
    }
  }

  return (
    <div className="fp">
      <main className="shell unica">
        <header className="brand">
          {pasta === "alimentacao" ? (
            <div className="assina">
              <b>Ana Roberta</b>
              <span>Consultora sanitária · Pasta de alimentação</span>
            </div>
          ) : (
            <b>Pasta Sanitária Personalizada</b>
          )}
          <span>TreinaVISA</span>
        </header>
        <form className="card" onSubmit={comecar}>
          <h3>Comece seu formulário</h3>
          <p className="help">Preencha seus dados para abrir o formulário da sua pasta. Para continuar depois, volte a esta página e digite o mesmo e-mail e o mesmo CPF ou CNPJ.</p>
          <div className="q">
            <label className="lb" htmlFor="nome">Nome completo</label>
            <input id="nome" type="text" autoComplete="name" value={nome} onChange={(e) => setNome(e.target.value)} required />
          </div>
          <div className="q">
            <label className="lb" htmlFor="email">E-mail</label>
            <span className="hint">Use o mesmo e-mail da compra.</span>
            <input id="email" type="email" inputMode="email" autoComplete="email" placeholder="nome@seunegocio.com.br" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div className="q">
            <label className="lb" htmlFor="documento">CPF ou CNPJ</label>
            <span className="hint">Digite um dos dois. Com o CNPJ, puxamos os dados da Receita Federal.</span>
            <input id="documento" type="text" inputMode="numeric" autoComplete="off" maxLength={18} value={documento} onChange={(e) => setDocumento(e.target.value)} required />
          </div>
          {msg && <p className="note w" role="alert">{msg}</p>}
          <div className="q">
            <button className="btn p" type="submit" disabled={enviando || nome.trim().length < 3 || !email.includes("@") || (digitos !== 11 && digitos !== 14)}>
              {enviando ? "Abrindo..." : "Começar"}
            </button>
          </div>
          <SeusDados tipo="pasta" />
        </form>
      </main>
    </div>
  );
}
