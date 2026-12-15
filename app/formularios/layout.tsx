import type { Metadata } from "next";
import Link from "next/link";
import "../painel.css";

export const metadata: Metadata = { title: "FichaVISA · Painel", robots: { index: false, follow: false } };

/** Painel da equipe: só administradora (middleware e requireAdmin em cada rota). */
export default function LayoutDoPainel({ children }: { children: React.ReactNode }) {
  return (
    <div className="painel">
      <header className="topo">
        <Link href="/formularios" className="marca" aria-label="Voltar ao início do painel">
          <b>TreinaVISA</b>
          <span>FichaVISA</span>
        </Link>
        <nav>
          <Link href="/formularios/avisos">Avisos</Link>
          <a href="/api/auth/logout">Sair</a>
        </nav>
      </header>
      <main>{children}</main>
    </div>
  );
}
