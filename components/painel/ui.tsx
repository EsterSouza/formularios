"use client";

import { useState, type ReactNode } from "react";

/** Cor de cada situação do formulário (lib/pasta/interna.ts). */
export const TOM_DA_SITUACAO: Record<string, string> = {
  Enviado: "sucesso",
  "Em produção": "producao",
  "No PastaVISA": "info",
  "Liberado para corrigir": "atencao",
  Preenchendo: "neutro",
  "Não abriu": "atencao",
  "Link vencido": "erro",
  "Sem venda": "atencao",
};

export const dataHora = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";

export function Selo({ situacao }: { situacao: string }) {
  return <span className={`selo ${TOM_DA_SITUACAO[situacao] ?? "neutro"}`}>{situacao}</span>;
}

export function Aviso({ tom = "neutro", children }: { tom?: "erro" | "sucesso" | "neutro"; children: ReactNode }) {
  return (
    <div className={`aviso ${tom}`} role={tom === "erro" ? "alert" : "status"}>
      {children}
    </div>
  );
}

export function CopiarTexto({ texto }: { texto: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="copiar">
      <code>{texto}</code>
      <button type="button" className="botao secundario" onClick={() => void navigator.clipboard.writeText(texto).then(() => setCopiado(true))}>
        {copiado ? "Copiado" : "Copiar"}
      </button>
    </div>
  );
}
