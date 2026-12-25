"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Aviso, CopiarTexto, dataHora, Selo } from "@/components/painel/ui";
import { VERSOES_PASTA } from "@/lib/pasta/opcoes";
import { EmailDoLink } from "@/components/painel/EmailDoLink";
import { ApagarNaLinha } from "@/components/painel/ApagarNaLinha";

type Item = { id: string; nome: string | null; email: string | null; versao: string | null; situacao: string;
  enviadoEm: string | null;
  ultimoAcessoEm: string | null;
  parouEm: string | null;
  semVenda: boolean;
  noPastavisa?: boolean;
  versaoNoPastavisa?: string | null;
};

/**
 * Pasta Personalizada: criar o link de cada compra e acompanhar as respostas. `pasta` separa a da
 * Ester da de alimentação, da Ana (PV-045).
 */
export function PainelDaPasta({ pasta, titulo }: { pasta?: "alimentacao"; titulo: string }) {
  const consulta = pasta ? `?pasta=${pasta}` : "";
  const [itens, setItens] = useState<Item[] | null>(null);
  const [erro, setErro] = useState("");

  async function carregar() {
    try {
      const r = await fetch(`/api/formularios${consulta}`, { cache: "no-store" });
      if (!r.ok) throw new Error();
      setItens((await r.json()).formularios);
    } catch {
      setErro("Não deu para carregar os formulários.");
    }
  }
  useEffect(() => {
    void carregar();
    // A pasta da página não muda: carrega uma vez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <header className={`cabecalho ${pasta === "alimentacao" ? "area-alimentos" : "area-saude"}`}>
        <Link href="/formularios">Voltar para o início</Link>
        <h1>{titulo}</h1>
        <p className="descricao">Crie o link de cada compra e leia o que a cliente enviou.</p>
      </header>
      <NovoLink onCriado={carregar} pasta={pasta} />
      {erro && <Aviso tom="erro">{erro}</Aviso>}
      {!itens && !erro && <p className="mudo">Carregando…</p>}
      {itens && !itens.length && <Aviso>Nenhum formulário ainda. Crie o primeiro link acima.</Aviso>}
      {itens && itens.length > 0 && (
        <section className="card">
          <table>
            <thead>
              <tr>
                <th>Cliente</th>
                <th>Versão</th>
                <th>Situação</th>
                <th>Último acesso</th>
                <th>Enviado em</th>
                <th aria-label="Ações" />
              </tr>
            </thead>
            <tbody>
              {itens.map((f) => (
                <tr key={f.id} className={f.situacao === "Em produção" ? "em-producao" : undefined}>
                  <td>
                    <Link href={`/formularios/${f.id}`}>{f.nome || "Sem nome"}</Link>
                    {f.email && <span className="mudo">{f.email}</span>}
                  </td>
                  <td>
                    {f.versaoNoPastavisa || f.versao}
                    {f.versaoNoPastavisa && <span className="mudo">Marcada no PastaVISA</span>}
                  </td>
                  <td>
                    <Selo situacao={f.situacao} />
                    {f.situacao === "Enviado" && f.noPastavisa && <Selo situacao="No PastaVISA" />}
                    {f.semVenda && <Selo situacao="Sem venda" />}
                    {f.parouEm && <span className="mudo">Parou em {f.parouEm}</span>}
                  </td>
                  <td className="mudo">{dataHora(f.ultimoAcessoEm)}</td>
                  <td>{dataHora(f.enviadoEm)}</td>
                  <td className="acao-linha">
                    <ApagarNaLinha api={`/api/formularios/${f.id}`} nome={f.nome || "este formulário"} onApagado={carregar} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}

function NovoLink({ onCriado, pasta }: { onCriado: () => void; pasta?: "alimentacao" }) {
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [versao, setVersao] = useState(VERSOES_PASTA[0][0]);
  const [cpf, setCpf] = useState("");
  const [criando, setCriando] = useState(false);
  const [msg, setMsg] = useState<{ tom: "erro" | "sucesso"; texto: string; link?: string; nome?: string } | null>(null);

  async function criar() {
    setCriando(true);
    setMsg(null);
    try {
      const r = await fetch("/api/formularios", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome, email, versao, cpf, pasta }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setMsg({ tom: "erro", texto: d.error || "Não deu para criar o link." });
        return;
      }
      setMsg({ tom: "sucesso", texto: `Link criado. Vale até ${dataHora(d.expiraEm)}. Copie e mande para a cliente:`, link: d.link, nome });
      setNome("");
      setEmail("");
      setCpf("");
      onCriado();
    } catch {
      setMsg({ tom: "erro", texto: "Não deu para criar o link." });
    } finally {
      setCriando(false);
    }
  }

  return (
    <section className="card">
      <h2>Novo link para uma compra</h2>
      <p className="mudo">Cada cliente recebe um link só dela. O CPF fica cifrado e a cliente vê só dois dígitos.</p>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!criando) void criar();
        }}
      >
        <label>
          Nome de quem comprou
          <input value={nome} onChange={(e) => setNome(e.target.value)} />
        </label>
        <label>
          E-mail da compra
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>
          Versão comprada
          <select value={versao} onChange={(e) => setVersao(e.target.value)}>
            {VERSOES_PASTA.map(([v]) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          CPF de quem comprou
          <input
            value={cpf}
            autoComplete="off"
            placeholder="000.000.000-00"
            onChange={(e) => setCpf(e.target.value.replace(/[^\d.\-]/g, "").slice(0, 14))}
          />
          <small>Usado na etiqueta de envio e para a cliente corrigir depois de 24 horas.</small>
        </label>
        <div className="tudo">
          <button type="submit" className="botao" disabled={criando || !nome.trim()}>
            {criando ? "Criando…" : "Criar link"}
          </button>
        </div>
      </form>
      {msg && (
        <div style={{ marginTop: 16 }}>
          <Aviso tom={msg.tom}>
            <p>{msg.texto}</p>
            {msg.link && <CopiarTexto texto={msg.link} />}
          </Aviso>
          {msg.link && !pasta && <EmailDoLink key={msg.link} link={msg.link} nome={msg.nome ?? null} />}
        </div>
      )}
    </section>
  );
}
