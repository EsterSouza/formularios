"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { safeNextPath } from "@/lib/auth/proximo";
import "../painel.css";

/** Entrada do painel com a conta do PastaVISA (mesmo Supabase Auth). */
export default function Entrar() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [entrando, setEntrando] = useState(false);

  async function entrar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErro("");
    setEntrando(true);
    try {
      const r = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password: senha }),
      });
      if (!r.ok) {
        setErro(r.status === 403 ? "Esta conta não tem acesso ao painel." : "E-mail ou senha inválidos.");
        return;
      }
      router.replace(safeNextPath(new URLSearchParams(window.location.search).get("next")));
      router.refresh();
    } catch {
      setErro("Não foi possível entrar. Tente de novo.");
    } finally {
      setEntrando(false);
    }
  }

  return (
    <div className="painel">
      <div className="entrar">
        <section className="caixa">
          <div className="lado">
            <h1>TreinaVISA</h1>
            <p>Formulários das clientes, num lugar só.</p>
          </div>
          <form onSubmit={entrar}>
            <div>
              <h2>Entre no painel</h2>
              <p className="mudo">Use o mesmo e-mail e a mesma senha do PastaVISA.</p>
            </div>
            <label>
              E-mail
              <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </label>
            <label>
              Senha
              <input type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required />
            </label>
            {erro && (
              <p role="alert" className="aviso erro">
                {erro}
              </p>
            )}
            <button type="submit" className="botao" disabled={entrando}>
              {entrando ? "Entrando…" : "Entrar"}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
