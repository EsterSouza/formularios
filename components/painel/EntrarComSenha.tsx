"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { safeNextPath } from "@/lib/auth/proximo";

/** Entrada do painel com o e-mail e a senha do PastaVISA (Supabase Auth, `AUTH_PROVIDER=supabase`). */
export function EntrarComSenha() {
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
  );
}
