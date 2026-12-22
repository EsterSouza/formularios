"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import type { Campo, Dados, DadoDaReceita, Valor } from "@/lib/definicao";
import { calcularPendencias, campoVisivel, cnpjValido, erroDeFormato, etapasVisiveis, paraQuemResponde } from "@/lib/regras";
import type { Visao } from "@/lib/acesso";
import { SeusDados } from "./SeusDados";
import { enviarDireto } from "@/lib/uploadDireto";

/**
 * Desenha qualquer formulário da plataforma a partir da definição. Salva sozinho, com versão
 * (duas abas não se apagam), e só envia quando nada falta. O servidor confere tudo de novo.
 */
export function Formulario({ token, inicial, avisoDados = false }: { token: string; inicial: Visao; avisoDados?: boolean }) {
  const api = `/api/f/${encodeURIComponent(token)}`;
  const def = inicial.definicao;
  const [dados, setDados] = useState<Dados>(inicial.dados);
  const [etapa, setEtapa] = useState(inicial.etapa);
  /** Etapas já passadas: só nelas o que falta fica vermelho (05/12/2026, pedido da Ester). */
  const [maisLonge, setMaisLonge] = useState(inicial.etapa);
  const [salvo, setSalvo] = useState<{ texto: string; erro?: boolean }>({ texto: "" });
  const [conflito, setConflito] = useState("");
  const [pausa, setPausa] = useState(false);
  const [envio, setEnvio] = useState<{ texto: string; tom: "o" | "w" | "i" } | null>(null);
  const [estado, setEstado] = useState({ estado: inicial.estado, enviadaEm: inicial.enviadaEm });
  const versao = useRef(inicial.versaoDados);
  const pendente = useRef<{ dados: Dados; etapa: number } | null>(null);
  const emCurso = useRef<Promise<void> | null>(null);
  const parado = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [receita, setReceita] = useState<Record<string, { texto: string; tom: "w" | "i" }>>({});
  const consultado = useRef<Record<string, string>>({});
  const [subindo, setSubindo] = useState<Record<string, string>>({});

  const visiveis = etapasVisiveis(def, dados);
  const envioIndice = def.etapas.length; // a etapa "Confira e envie" vem depois de todas
  const lista = [...visiveis.map((v) => ({ indice: v.indice, nome: v.etapa.nome })), { indice: envioIndice, nome: "Envio" }];
  const posicao = Math.max(0, lista.findIndex((x) => x.indice === etapa));
  const pendencias = paraQuemResponde(calcularPendencias(def, dados));

  const salvarAgora = useCallback(async (): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    while (emCurso.current) await emCurso.current;
    if (parado.current) return false;
    const corpo = pendente.current;
    if (!corpo) return true;
    pendente.current = null;
    let ok = false;
    const tarefa = (async () => {
      try {
        const res = await fetch(api, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...corpo, versaoDados: versao.current }),
        });
        const d = await res.json().catch(() => ({}));
        if (res.status === 409 && d.conflito) {
          parado.current = true;
          setConflito(d.error);
          return;
        }
        if (res.status === 409 && d.enviada) {
          // Enviado em outra aba: a tela passa a ser só de leitura.
          parado.current = true;
          setEstado((e) => ({ ...e, estado: "enviada" }));
          return;
        }
        if (!res.ok) throw new Error(d.error || "Não conseguimos salvar agora. Suas respostas continuam na tela.");
        versao.current = d.versaoDados;
        setEstado({ estado: d.estado, enviadaEm: d.enviadaEm });
        setSalvo({ texto: `Salvo às ${new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}.` });
        ok = true;
      } catch (e) {
        pendente.current = pendente.current ?? corpo;
        setSalvo({ texto: e instanceof Error ? e.message : "Não conseguimos salvar agora.", erro: true });
      }
    })();
    emCurso.current = tarefa;
    await tarefa;
    emCurso.current = null;
    return ok && !pendente.current;
  }, [api]);

  const agendar = useCallback(
    (novos: Dados, novaEtapa: number) => {
      pendente.current = { dados: novos, etapa: novaEtapa };
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void salvarAgora(), 900);
    },
    [salvarAgora]
  );

  function mudar(id: string, v: Valor) {
    setDados((d) => {
      const n = { ...d, [id]: v };
      agendar(n, etapa);
      return n;
    });
  }
  /** CNPJ com os 14 números: busca na Receita Federal e preenche os campos ligados a ele. */
  async function buscarReceita(c: Campo, valor: string, soVazios = false) {
    const d = valor.replace(/\D/g, "");
    if (!c.receita || d.length !== 14 || !cnpjValido(d) || consultado.current[c.id] === d) return;
    consultado.current[c.id] = d;
    const aviso = (texto: string, tom: "w" | "i" = "w") => setReceita((r) => ({ ...r, [c.id]: { texto, tom } }));
    aviso("Buscando na Receita Federal…", "i");
    const j = await consultarReceita(d).catch((e: Error) => e);
    if (consultado.current[c.id] !== d) return; // a pessoa mudou o CNPJ no meio
    if (j instanceof Error) {
      delete consultado.current[c.id];
      return aviso(j.message === "nf" ? "Este CNPJ não foi encontrado na Receita Federal. Confira os números." : "Não conseguimos consultar a Receita Federal agora. Preencha os dados abaixo.");
    }
    setReceita((r) => {
      const { [c.id]: _, ...resto } = r;
      void _;
      return resto;
    });
    setDados((dd) => {
      const n: Dados = { ...dd };
      const naoSei = new Set(dd._naoSei ?? []);
      for (const [alvo, dado] of Object.entries(c.receita!)) {
        if (!j[dado] || (soVazios && String(dd[alvo] ?? "").trim())) continue;
        n[alvo] = j[dado];
        naoSei.delete(alvo);
      }
      n._naoSei = [...naoSei];
      agendar(n, etapa);
      return n;
    });
  }

  /** Lista de nomes do campo de arquivo, na mesma ordem que o servidor guarda. */
  const nomesDe = (d: Dados, id: string) => (Array.isArray(d[id]) ? (d[id] as string[]) : []);

  async function subirUm(chave: string, arquivo: File) {
    const tipo = tipoDe(arquivo);
    if (arquivo.size > LIMITE_ANEXO) throw new Error("passa de 50 MB");
    if (arquivo.size <= LIMITE_NA_ROTA) {
      const corpo = new FormData();
      corpo.append("chave", chave);
      corpo.append("arquivo", new File([arquivo], arquivo.name, { type: tipo }));
      const res = await fetch(`${api}/arquivo`, { method: "POST", body: corpo });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "não chegou");
      return;
    }
    const res = await fetch(`${api}/arquivo`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chave, nome: arquivo.name, tipo, tamanho: arquivo.size }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || "não chegou");
    if (d.mode !== "direct") throw new Error("grande demais; mande um de até 4 MB");
    if (!(await enviarDireto(d, arquivo, tipo))) {
      // O registro já foi anotado na assinatura: tira, para não contar arquivo que não chegou.
      await fetch(`${api}/arquivo`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chave, indice: d.indice, nome: arquivo.name.slice(-120) }),
      }).catch(() => null);
      throw new Error("não terminou de subir; tente de novo");
    }
  }

  async function subirArquivos(c: Campo, lista: FileList | null) {
    const arquivos = Array.from(lista || []);
    if (!arquivos.length) return;
    const falhas: string[] = [];
    for (let i = 0; i < arquivos.length; i++) {
      setSubindo((s) => ({ ...s, [c.id]: arquivos.length > 1 ? `Enviando ${i + 1} de ${arquivos.length}…` : "Enviando…" }));
      try {
        await subirUm(c.id, arquivos[i]);
        setDados((d) => ({ ...d, [c.id]: [...nomesDe(d, c.id), arquivos[i].name.slice(-120)] }));
        setEstado((e) => ({ ...e, estado: "parcial" }));
      } catch (e) {
        falhas.push(`${arquivos[i].name}: ${e instanceof Error ? e.message : "falhou"}`);
      }
    }
    setSubindo((s) => ({ ...s, [c.id]: falhas.length ? `Não foi: ${falhas.join("; ")}.` : "" }));
  }

  async function apagarArquivo(c: Campo, indice: number, nome: string) {
    setSubindo((s) => ({ ...s, [c.id]: "Apagando…" }));
    const res = await fetch(`${api}/arquivo`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chave: c.id, indice, nome }),
    }).catch(() => null);
    if (!res || (!res.ok && res.status !== 404)) {
      return setSubindo((s) => ({ ...s, [c.id]: "Não foi: não conseguimos apagar. Tente de novo." }));
    }
    setDados((d) => ({ ...d, [c.id]: nomesDe(d, c.id).filter((_, i) => i !== indice) }));
    setEstado((e) => ({ ...e, estado: "parcial" }));
    setSubindo((s) => ({ ...s, [c.id]: "" }));
  }

  function marcarNaoSei(id: string, marcado: boolean) {
    setDados((d) => {
      const lista = new Set(d._naoSei ?? []);
      if (marcado) lista.add(id);
      else lista.delete(id);
      const n = { ...d, _naoSei: [...lista] };
      agendar(n, etapa);
      return n;
    });
  }
  function mudarOutro(id: string, texto: string) {
    setDados((d) => {
      const n = { ...d, _outro: { ...(d._outro ?? {}), [id]: texto } };
      agendar(n, etapa);
      return n;
    });
  }

  function irPara(indice: number) {
    setMaisLonge((m) => Math.max(m, etapa + 1));
    setEtapa(indice);
    window.scrollTo(0, 0);
    if (estado.estado === "enviada") return; // só leitura: nada a salvar
    const salvavel = Math.min(indice, def.etapas.length - 1);
    pendente.current = { dados, etapa: salvavel };
    void salvarAgora();
  }

  async function salvarDepois() {
    if (!pendente.current) pendente.current = { dados, etapa: Math.min(etapa, def.etapas.length - 1) };
    if (await salvarAgora()) setPausa(true);
  }

  async function enviar() {
    if (!(await salvarAgora())) return;
    setEnvio({ texto: "Enviando…", tom: "i" });
    try {
      const res = await fetch(`${api}/enviar`, { method: "POST" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.bloqueios?.length ? `Ainda falta: ${d.bloqueios.join(" ")}` : d.error || "Não conseguimos enviar agora.");
      setEstado({ estado: d.estado, enviadaEm: d.enviadaEm });
      setEnvio({ texto: def.agradecimento, tom: "o" });
    } catch (e) {
      setEnvio({ texto: e instanceof Error ? e.message : "Não conseguimos enviar agora.", tom: "w" });
    }
  }

  /**
   * CNPJ já digitado e campo da Receita vazio (resposta começada antes do campo existir, 11/12/2026):
   * ao abrir a etapa, completa só o que está vazio, sem mexer no que a cliente escreveu.
   */
  const enviadaAgora = estado.estado === "enviada";
  useEffect(() => {
    if (enviadaAgora) return;
    for (const c of def.etapas[etapa]?.campos ?? []) {
      if (!c.receita) continue;
      const faltam = Object.keys(c.receita).some((alvo) => !String(dados[alvo] ?? "").trim() && !(dados._naoSei ?? []).includes(alvo));
      if (faltam) void buscarReceita(c, String(dados[c.id] ?? ""), true);
    }
    // Só ao trocar de etapa: a digitação do CNPJ já chama a busca pelo onBlur.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etapa, enviadaAgora]);

  useEffect(() => {
    const sair = () => {
      if (!pendente.current || parado.current) return;
      void fetch(api, {
        method: "PUT",
        keepalive: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...pendente.current, versaoDados: versao.current }),
      });
    };
    const voltou = () => {
      if (pendente.current) void salvarAgora();
    };
    window.addEventListener("pagehide", sair);
    window.addEventListener("online", voltou);
    return () => {
      window.removeEventListener("pagehide", sair);
      window.removeEventListener("online", voltou);
    };
  }, [api, salvarAgora]);

  // Marca única TreinaVISA, com os dois azuis. A consultora pode ter um destaque, só estético.
  const tema = (inicial.consultora?.destaque ? { "--destaque": inicial.consultora.destaque } : {}) as CSSProperties;
  const naEnvio = etapa >= envioIndice;
  const atual = naEnvio ? null : def.etapas[etapa];
  const proxima = lista[posicao + 1];
  /** Enviado: só leitura (07/12/2026, pedido da Ester). Para corrigir, ela fala com a equipe. */
  const enviada = estado.estado === "enviada";
  /** Já enviou e não está mais "enviada": a Ester liberou para corrigir pelo painel. */
  const editouDepois = !!estado.enviadaEm && !enviada;
  const travas = enviada ? [] : pendencias.filter((p) => p.bloqueia);
  const passou = (indice: number) => naEnvio || indice < maisLonge;
  const faltasDa = (indice: number) => (passou(indice) ? travas.filter((p) => p.etapa === indice) : []);
  const faltasAqui = atual ? faltasDa(etapa) : [];

  return (
    <div className="fp" style={tema}>
      <div className="shell">
        <header className="brand">
          <div className="assina">
            {inicial.consultora ? (
              <>
                <b>{inicial.consultora.nome}</b>
                <span>{inicial.consultora.titulo}</span>
              </>
            ) : (
              <b>{def.titulo}</b>
            )}
          </div>
          <span className="marca">TreinaVISA</span>
        </header>
        <aside className="lado">
          <p className="atual">
            Etapa {posicao + 1} de {lista.length}: <b>{lista[posicao]?.nome}</b>
          </p>
          <nav className="stepper" aria-label="Etapas">
            {lista.map((e, i) => (
              <button
                key={e.indice}
                type="button"
                className={i === posicao ? "cur" : faltasDa(e.indice).length ? "falta" : i < posicao ? "done" : ""}
                aria-current={i === posicao ? "step" : undefined}
                aria-label={`Etapa ${i + 1}: ${e.nome}${i !== posicao && faltasDa(e.indice).length ? " (falta responder)" : ""}`}
                onClick={() => irPara(e.indice)}
              >
                <span className="n">{i + 1}</span>
                <span className="t">{e.nome}</span>
              </button>
            ))}
          </nav>
        </aside>
        <main className="conteudo">
          {conflito && (
            <div className="note w aviso-topo" role="alert">
              {conflito}{" "}
              <button className="link" type="button" onClick={() => window.location.reload()}>Recarregar</button>
            </div>
          )}
          {enviada && (
            <p className="note o aviso-topo">
              {estado.enviadaEm ? `Você enviou este formulário em ${new Date(estado.enviadaEm).toLocaleString("pt-BR")}.` : "Você já enviou este formulário."}{" "}
              Ele fica só para leitura. Para corrigir, fale com a gente no WhatsApp (21) 99339-7315.
            </p>
          )}
          {editouDepois && !naEnvio && (
            <p className="note i aviso-topo">
              Seu formulário foi liberado para correção. Corrija o que precisar e{" "}
              <button className="link" type="button" onClick={() => irPara(envioIndice)}>envie de novo</button>.
            </p>
          )}
          <div className="head">
            <h2>{atual ? atual.titulo : enviada ? "Formulário enviado" : "Confira e envie"}</h2>
            <p>{atual ? atual.descricao : enviada ? "Use as etapas ao lado para ver o que você respondeu." : "Veja o que ainda falta antes de enviar."}</p>
            <div className={`saved${salvo.erro ? " err" : ""}`} role="status">{salvo.texto}</div>
          </div>
          {avisoDados && etapa === 0 && <SeusDados tipo={def.seusDados} />}
          {atual ? (
            <div className={`card${faltasAqui.length ? " falta" : ""}`}>
              {faltasAqui.length > 0 && (
                <div className="note w falta-nota" role="alert">
                  <b>Falta nesta etapa:</b>
                  <ListaDoQueFalta itens={faltasAqui.map((p) => p.texto)} />
                </div>
              )}
              <fieldset className="leitura" disabled={enviada}>
              {atual.campos.filter((c) => campoVisivel(c, dados)).map((c) => (
                <CampoTela
                  key={c.id}
                  campo={c}
                  valor={dados[c.id]}
                  naoSei={(dados._naoSei ?? []).includes(c.id)}
                  outro={dados._outro?.[c.id] ?? ""}
                  aviso={receita[c.id]}
                  subindo={subindo[c.id]}
                  onArquivos={(lista) => void subirArquivos(c, lista)}
                  onApagar={(i, nome) => void apagarArquivo(c, i, nome)}
                  onChange={(v) => {
                    mudar(c.id, v);
                    if (typeof v === "string") void buscarReceita(c, v);
                  }}
                  onNaoSei={(m) => marcarNaoSei(c.id, m)}
                  onOutro={(t) => mudarOutro(c.id, t)}
                />
              ))}
              </fieldset>
            </div>
          ) : enviada ? (
            <div className="card">
              <p className="note o" style={{ marginTop: 0 }}>{envio?.tom === "o" ? envio.texto : def.agradecimento}</p>
            </div>
          ) : (
            <>
              <div className="card">
                <h3>O que ainda falta</h3>
                {travas.length > 0 && <p className="help">Complete os itens abaixo para enviar.</p>}
                <ul className="chk">
                  {pendencias.length ? (
                    pendencias.map((p, i) => (
                      <li key={`${p.texto}-${i}`} className={p.bloqueia ? "bad" : "pend"}>
                        <span>{p.texto}</span>
                        {typeof p.etapa === "number" && (
                          <button className="link ir" type="button" onClick={() => irPara(p.etapa!)}>
                            Ir para {def.etapas[p.etapa].nome}
                          </button>
                        )}
                      </li>
                    ))
                  ) : (
                    <li className="good">Nada faltando. Pode enviar.</li>
                  )}
                </ul>
              </div>
              <div className="card">
                {/* O botão de enviar fica na barra de baixo, ao lado de "Salvar e continuar depois". */}
                {!envio && (
                  <p className="note i" style={{ marginTop: 0 }}>
                    {travas.length > 0
                      ? "O botão \"Enviar\", na barra de baixo, fica liberado quando nada faltar."
                      : "Nada faltando. Clique em \"Enviar\", na barra de baixo."}
                  </p>
                )}
                {envio && <p className={`note ${envio.tom}`}>{envio.texto}</p>}
              </div>
            </>
          )}
        </main>
      </div>
      {pausa && (
        <div className="pausa" role="dialog" aria-modal="true" aria-labelledby="pausa-t">
          <div className="caixa">
            <h3 id="pausa-t">Suas respostas estão salvas</h3>
            <p>Para continuar, abra este mesmo link.</p>
            <div className="row">
              <button className="btn s" type="button" onClick={() => void navigator.clipboard?.writeText(window.location.href)}>Copiar o link</button>
              <button className="btn p" type="button" onClick={() => setPausa(false)}>Continuar agora</button>
            </div>
          </div>
        </div>
      )}
      <div className="nav">
        <div className="in">
          {posicao > 0 ? (
            <button className="link" type="button" onClick={() => irPara(lista[posicao - 1].indice)}>Voltar</button>
          ) : (
            <span />
          )}
          <div className="acoes">
            {!enviada && (
              <button className="link" type="button" disabled={!!conflito} onClick={() => void salvarDepois()}>
                <span className="longo">Salvar e continuar depois</span>
                <span className="curto">Salvar e sair</span>
              </button>
            )}
            {proxima ? (
              <button className="btn p" type="button" onClick={() => irPara(proxima.indice)}>
                <span className="longo">Continuar para {proxima.nome}</span>
                <span className="curto">Continuar</span>
              </button>
            ) : enviada ? null : (
              <button
                className="btn p"
                type="button"
                disabled={travas.length > 0 || envio?.texto === "Enviando…" || !!conflito}
                title={travas.length > 0 ? "Complete o que falta para enviar." : undefined}
                onClick={() => void enviar()}
              >
                Enviar
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Pela rota, a Vercel recusa corpo acima de ~4,5 MB; maior sobe direto para o Storage. */
const LIMITE_NA_ROTA = 4 * 1024 * 1024;
const LIMITE_ANEXO = 50 * 1024 * 1024;
const EXTENSOES: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};
/** Alguns celulares mandam foto HEIC sem tipo: vale a extensão. */
const tipoDe = (a: File) => a.type || EXTENSOES[a.name.split(".").pop()?.toLowerCase() ?? ""] || "";

/** Dados da Receita Federal pela BrasilAPI, que às vezes falha na primeira chamada: tenta duas vezes. */
async function consultarReceita(cnpj: string): Promise<Record<DadoDaReceita, string>> {
  const uma = async () => {
    const ctl = new AbortController();
    const espera = setTimeout(() => ctl.abort(), 8000);
    try {
      const res = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, { signal: ctl.signal });
      if (!res.ok) throw new Error(res.status === 404 ? "nf" : "x");
      return await res.json();
    } finally {
      clearTimeout(espera);
    }
  };
  const j = await uma().catch((e) => (e instanceof Error && e.message === "nf" ? Promise.reject(e) : uma()));
  const t = (v: unknown) => (v ? String(v).trim() : "");
  // 8630501 vira 8630-5/01, como no cartão CNPJ.
  const cnae = (codigo: unknown, descricao: unknown) => {
    const d = String(codigo ?? "").replace(/\D/g, "").padStart(7, "0");
    return codigo ? `${d.slice(0, 4)}-${d.slice(4, 5)}/${d.slice(5)} ${t(descricao)}`.trim() : "";
  };
  type Socio = { nome_socio?: string; qualificacao_socio?: string };
  type Cnae = { codigo?: number | string; descricao?: string };
  const secundarios = (Array.isArray(j.cnaes_secundarios) ? (j.cnaes_secundarios as Cnae[]) : []).filter((c) => Number(c.codigo) > 0);
  return {
    razao: t(j.razao_social),
    fantasia: t(j.nome_fantasia),
    endereco: [j.logradouro, j.numero, j.complemento, j.bairro, j.municipio && `${j.municipio}/${j.uf}`, j.cep].map(t).filter(Boolean).join(", "),
    municipio: j.municipio ? `${t(j.municipio)}, ${t(j.uf)}` : "",
    socios: (Array.isArray(j.qsa) ? (j.qsa as Socio[]) : []).map((s) => [t(s.nome_socio), t(s.qualificacao_socio)].filter(Boolean).join(", ")).filter(Boolean).join("\n"),
    cnaes: [
      cnae(j.cnae_fiscal, j.cnae_fiscal_descricao) && `Principal: ${cnae(j.cnae_fiscal, j.cnae_fiscal_descricao)}`,
      ...secundarios.map((c) => `Secundário: ${cnae(c.codigo, c.descricao)}`),
    ]
      .filter(Boolean)
      .join("\n"),
  };
}

const Req = () => <span className="req"> *</span>;

/** O aviso de CNPJ ou CPF inválido só aparece depois de digitar todos os números. */
const completo = (c: Campo, texto: string) => {
  const n = texto.replace(/\D/g, "").length;
  return c.tipo === "cnpj" ? n >= 14 : c.tipo === "cpf" ? n >= 11 : false;
};

const ENTRADA: Partial<Record<Campo["tipo"], { type: string; inputMode?: "numeric" | "tel" | "email" | "text"; ph?: string }>> = {
  texto: { type: "text" },
  email: { type: "email", inputMode: "email", ph: "nome@exemplo.com.br" },
  telefone: { type: "tel", inputMode: "tel", ph: "(00) 00000-0000" },
  cnpj: { type: "text", inputMode: "numeric", ph: "00.000.000/0000-00" },
  cpf: { type: "text", inputMode: "numeric", ph: "000.000.000-00" },
  numero: { type: "text", inputMode: "numeric" },
  data: { type: "date" },
};

function CampoTela({
  campo: c,
  valor,
  naoSei,
  outro,
  aviso,
  subindo,
  onArquivos,
  onApagar,
  onChange,
  onNaoSei,
  onOutro,
}: {
  campo: Campo;
  valor: Valor;
  naoSei: boolean;
  outro: string;
  aviso?: { texto: string; tom: "w" | "i" };
  subindo?: string;
  onArquivos: (lista: FileList | null) => void;
  onApagar: (indice: number, nome: string) => void;
  onChange: (v: Valor) => void;
  onNaoSei: (m: boolean) => void;
  onOutro: (t: string) => void;
}) {
  const id = `c-${c.id}`;
  const texto = typeof valor === "string" ? valor : typeof valor === "number" ? String(valor) : "";
  const formato = erroDeFormato(c, valor);
  const rotulo = (
    <>
      {c.rotulo}
      {c.obrigatorio && <Req />}
    </>
  );

  let corpo: React.ReactNode = null;
  if (naoSei) {
    corpo = null;
  } else if (ENTRADA[c.tipo]) {
    const e = ENTRADA[c.tipo]!;
    corpo = (
      <input
        id={id}
        type={e.type}
        inputMode={e.inputMode}
        placeholder={c.exemplo ?? e.ph}
        value={texto}
        onChange={(ev) => onChange(c.tipo === "numero" ? (ev.target.value === "" ? null : Number(ev.target.value.replace(",", "."))) : ev.target.value)}
      />
    );
  } else if (c.tipo === "textoLongo") {
    corpo = <textarea id={id} placeholder={c.exemplo} value={texto} onChange={(ev) => onChange(ev.target.value)} />;
  } else if (c.tipo === "escolha") {
    corpo = (
      <>
        <div className="choices" role="radiogroup" aria-labelledby={`${id}-lb`}>
          {(c.opcoes ?? []).map((o) => (
            <label className="choice" key={o}>
              <input type="radio" name={id} checked={valor === o} onChange={() => onChange(o)} />
              <span>{o}</span>
            </label>
          ))}
        </div>
        {c.outro && valor === "Outro" && (
          <input type="text" style={{ marginTop: 10 }} placeholder="Escreva qual é" value={outro} onChange={(ev) => onOutro(ev.target.value)} />
        )}
      </>
    );
  } else if (c.tipo === "multipla") {
    const marcados = Array.isArray(valor) ? valor : [];
    corpo = (
      <div className="chips" role="group" aria-labelledby={`${id}-lb`}>
        {(c.opcoes ?? []).map((o) => (
          <label key={o}>
            <input type="checkbox" checked={marcados.includes(o)} onChange={(ev) => onChange(ev.target.checked ? [...marcados, o] : marcados.filter((x) => x !== o))} />
            {o}
          </label>
        ))}
      </div>
    );
    // "Outro" marcado na lista abre o texto, como na escolha única (09/12/2026: a cliente marcou
    // "Outro" em cirurgias e não tinha onde dizer qual).
    if (c.outro && marcados.includes("Outro")) {
      corpo = (
        <>
          {corpo}
          <input type="text" style={{ marginTop: 10 }} placeholder="Escreva qual é" value={outro} onChange={(ev) => onOutro(ev.target.value)} />
        </>
      );
    }
  } else if (c.tipo === "nps" || c.tipo === "nota") {
    const inicio = c.tipo === "nps" ? 0 : 1;
    const fim = c.tipo === "nps" ? 10 : (c.maximo ?? 5);
    const notas = Array.from({ length: fim - inicio + 1 }, (_, i) => inicio + i);
    corpo = (
      <>
        <div className="escala" role="radiogroup" aria-labelledby={`${id}-lb`} style={{ "--n": notas.length } as CSSProperties}>
          {notas.map((n) => (
            <label key={n}>
              <input type="radio" name={id} checked={valor === n} onChange={() => onChange(n)} />
              {n}
            </label>
          ))}
        </div>
        {c.tipo === "nps" && (
          <div className="escala-legenda">
            <span>Nada provável</span>
            <span>Muito provável</span>
          </div>
        )}
      </>
    );
  } else if (c.tipo === "arquivo") {
    const nomes = Array.isArray(valor) ? (valor as string[]) : [];
    corpo = (
      <>
        <label className="file">
          <input type="file" accept="application/pdf,image/*,.doc,.docx" multiple aria-labelledby={`${id}-lb`} onChange={(ev) => { onArquivos(ev.target.files); ev.target.value = ""; }} />
          <span className="btn s">{nomes.length ? "Mandar mais arquivos" : "Escolher arquivo"}</span>
          <span className="hint" style={{ margin: 0 }}>PDF, foto ou Word, até 50 MB cada.</span>
        </label>
        {subindo && <p className={`hint${subindo.startsWith("Não foi") ? " err" : ""}`} role="status">{subindo}</p>}
        {nomes.length > 0 && (
          <ul className="anexos">
            {nomes.map((nome, i) => (
              <li key={`${i}-${nome}`}>
                <span>{nome}</span>
                <button className="link" type="button" onClick={() => onApagar(i, nome)}>Apagar</button>
              </li>
            ))}
          </ul>
        )}
      </>
    );
  } else if (c.tipo === "aceite") {
    corpo = (
      <>
        {c.termo && <div className="terms" tabIndex={0}>{c.termo}</div>}
        <label className="choice" style={{ marginTop: 12 }}>
          <input type="checkbox" checked={valor === true} onChange={(ev) => onChange(ev.target.checked)} />
          <span>Li e concordo</span>
        </label>
      </>
    );
  }

  return (
    <div className="q">
      {ENTRADA[c.tipo] || c.tipo === "textoLongo" ? (
        <label className="lb" htmlFor={id} id={`${id}-lb`}>{rotulo}</label>
      ) : (
        <span className="lb" id={`${id}-lb`}>{rotulo}</span>
      )}
      {c.dica && <span className="hint">{c.dica}</span>}
      {corpo}
      {formato && !naoSei && completo(c, texto) && <p className="note w">{formato}</p>}
      {aviso && !naoSei && !formato && <p className={`note ${aviso.tom}`}>{aviso.texto}</p>}
      {c.naoSei && (
        <label className="choice nao-sei">
          <input type="checkbox" checked={naoSei} onChange={(ev) => onNaoSei(ev.target.checked)} />
          <span>Não tenho essa informação</span>
        </label>
      )}
    </div>
  );
}

/** O que falta na etapa: até 5 itens, sem repetir "Falta responder" em cada um. */
function ListaDoQueFalta({ itens }: { itens: string[] }) {
  const curtos = itens.map((t) => t.replace(/^Falta responder: /, "")).map((t) => t.charAt(0).toUpperCase() + t.slice(1));
  return (
    <ul>
      {curtos.slice(0, 5).map((t, i) => <li key={i}>{t}</li>)}
      {curtos.length > 5 && <li>E mais {curtos.length - 5} {curtos.length - 5 === 1 ? "item" : "itens"} abaixo.</li>}
    </ul>
  );
}
