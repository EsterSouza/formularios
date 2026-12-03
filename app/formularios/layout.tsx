import type { Metadata } from "next";
import "../painel.css";

export const metadata: Metadata = { title: "Formulários · Painel", robots: { index: false, follow: false } };

/** Painel da equipe: só administradora (middleware e requireAdmin em cada rota). */
export default function LayoutDoPainel({ children }: { children: React.ReactNode }) {
  return (
    <div className="painel">
      <header className="topo">
        <p>
          <b>TreinaVISA</b>
          <span>Formulários</span>
        </p>
        <a href="/api/auth/logout">Sair</a>
      </header>
      <main>{children}</main>
    </div>
  );
}
