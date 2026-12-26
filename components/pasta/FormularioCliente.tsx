"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  AMBIENTES,
  ATIVIDADES,
  ATIVIDADE_EMBELEZAMENTO,
  CATALOGO_SERVICOS,
  CONSELHO,
  PROFISSOES,
  REGIOES,
  SERVICOS_SAUDE,
  TERCEIRIZADOS,
  TERCEIRIZADOS_FIXOS,
  VIAS,
  cnpjValido,
  semAcento,
  servicoVago,
  VERSOES_PASTA,
} from "@/lib/pasta/opcoes";
import { AUTORIZACAO_USO, termosDaVersao, versaoDosTermos } from "@/lib/pasta/termos";
import { SeusDados } from "@/components/SeusDados";
import { marcarSemCnpj, removerAparelho, removerPessoa, trocarCnpj, trocarPapel } from "@/lib/pasta/ajustes";
import { ONDE_VIU_OPCOES, ONDE_VIU_PERGUNTA } from "@/lib/ondeViu";
import { enviarDireto } from "@/lib/uploadDireto";
import { pedeEntrega, versaoEscolhida } from "@/lib/pasta/pendencias";
import {
  AMBIENTES_ILPI,
  ATIVIDADE_ILPI,
  EQUIPE_ILPI,
  PERGUNTAS_ILPI,
  PROFISSOES_ILPI,
  ROTULOS_ILPI,
  campoIlpiVisivel,
  type ArquivoIlpi,
  type BlocoIlpi,
  type CampoIlpi,
  dispensado,
  faltasDasPerguntas,
  type EtapaIlpi,
} from "@/lib/pasta/ilpi";
import {
  AMBIENTES_ALIMENTACAO,
  ATIVIDADE_ALIMENTACAO,
  EQUIPE_ALIMENTACAO,
  PERGUNTAS_ALIMENTACAO,
  PROFISSOES_ALIMENTACAO,
  ROTULOS_ALIMENTACAO,
  TERCEIRIZADOS_ALIMENTACAO,
} from "@/lib/pasta/alimentacao";
import {
  ATIVIDADE_ODONTO,
  PERGUNTAS_ODONTO,
  PROFISSOES_ODONTO,
  ROTULOS_ODONTO,
  TERCEIRIZADOS_ODONTO,
} from "@/lib/pasta/odontologia";

/* Formulário da Pasta Personalizada (PV-037): o protótipo v2 ligado às rotas do
   PV-036. A resposta é salva sozinha no servidor; arquivos sobem na hora; as
   pendências vêm do servidor, que é quem decide se pode enviar. */

const UFS = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");
const LIMITE_NA_ROTA = 4 * 1024 * 1024;
/** Foto do espaço e da etiqueta: reduzida no celular antes de subir (20 fotos pelo 4G). */
const LADO_MAXIMO_FOTO = 2400;
const CHAVES_QUE_REDUZEM = /^(espaco|obra|termos|et[a-z0-9]+)$/;
const CONTATO = "WhatsApp (21) 99339-7315 ou suporte@consultorasanitaria.com.br";

const ETAPAS = [
  { id: "cad", n: "Cadastro", t: "Dados do seu negócio", d: "Digite seu CNPJ e puxaremos as outras informações direto da Receita Federal. Confira as informações antes de enviar." },
  { id: "eq", n: "Quem atende", t: "Quem atende", d: "Informe quem faz os atendimentos no seu espaço." },
  { id: "ap", n: "Aparelhos", t: "Seus aparelhos", d: "Digite o nome ou o registro de cada aparelho e escolha na lista." },
  { id: "sv", n: "Serviços", t: "Seus serviços", d: "Cadastre cada serviço que você oferece, com a região e o produto usado." },
  { id: "es", n: "Estrutura", t: "Seu espaço", d: "Marque o que existe no seu espaço." },
  { id: "ft", n: "Fotos", t: "Fotos do espaço", d: "Envie fotos de todos os ambientes, na ordem que quiser. Usaremos as fotos para descrever o seu espaço nos documentos." },
  { id: "tm", n: "Termos", t: "Termos e assinatura", d: "Leia os termos e assine para aceitar." },
  { id: "rv", n: "Envio", t: "Confira e envie", d: "Confira o resumo e veja o que ainda falta antes de enviar." },
] as const;

type Etapa = { id: (typeof ETAPAS)[number]["id"]; n: string; t: string; d: string };
/** ILPI (04/12): mesmas posições, outros nomes; aparelhos e serviços viram as perguntas da casa. */
const ETAPAS_ILPI: Etapa[] = ETAPAS.map((e) =>
  e.id === "ap" || e.id === "sv" ? { id: e.id, ...ROTULOS_ILPI[e.id] } : e.id === "eq" ? { id: e.id, n: "Equipe", t: EQUIPE_ILPI.t, d: EQUIPE_ILPI.d } : e
);
/** Serviço de alimentação (PV-045, 05/12): o mesmo arranjo da ILPI, com as perguntas da Ana. */
const ETAPAS_ALIMENTACAO: Etapa[] = ETAPAS.map((e) =>
  e.id === "ap" || e.id === "sv"
    ? { id: e.id, ...ROTULOS_ALIMENTACAO[e.id] }
    : e.id === "eq"
      ? { id: e.id, n: "Equipe", t: EQUIPE_ALIMENTACAO.t, d: EQUIPE_ALIMENTACAO.d }
      : e
);
/** Odontologia (PV-052, 07/12): os aparelhos ficam; os serviços viram as perguntas da clínica. */
const ETAPAS_ODONTO: Etapa[] = ETAPAS.map((e) => (e.id === "ap" || e.id === "sv" ? { id: e.id, ...ROTULOS_ODONTO[e.id] } : e));
const PROFISSOES_DA_ODONTO = [...PROFISSOES.filter((x) => x !== "Outra"), ...PROFISSOES_ODONTO, "Outra"];
/** Atividades que cadastram a equipe inteira e trocam aparelhos e serviços por perguntas próprias. */
const ATIVIDADES_COM_EQUIPE = [ATIVIDADE_ILPI, ATIVIDADE_ALIMENTACAO];

/** `nsCnpj`, `nsNum`: a cliente marcou "Não tenho essa informação". */
type Pessoa = { nome: string; vinc: string; cnpj: string; nsCnpj: boolean; prof: string; profOutra: string; uf: string; num: string; nsNum: boolean; cargo: string; carga: string; turno: string };
/** `sel`: escolhido na lista da Anvisa. `posse`: "Alugado" ou vazio (próprio). */
type Aparelho = { id: string; nome: string; marca: string; reg: string; empresa: string; situacao: string; tom: string; sel: boolean; posse: string; loc: string; locCnpj: string; nsLoc: boolean; naoTem?: boolean };
type AchadoAnvisa = { nome: string; registro: string; empresa: string | null; situacao: string; tom: string };
type Servico = { proc: string; area: string[]; regioes: string; vias: string[]; viaOutra: string; prod: string; ap: string; quem: string[] };
type Terceiro = { serv: string; nome: string; cnpj: string; ns: boolean };
/** `cnpj`: o número buscado, para saber se os dados são mesmo do CNPJ que está no campo. */
type Receita = { cnpj?: string; razao: string; fantasia: string; end: string; cnae: string; socios: string; situacao?: string };

interface Resposta {
  /** Versão gravada no servidor: duas abas abertas não se apagam sem aviso. */
  _v?: number;
  step: number;
  cad: { cnpj: string; semCnpj: boolean; rf: Receita | null; fantasia: string; endereco: string; confere: string; difer: string; ativ: string; ativOutra: string; func: string; horario: string; versao: string; cpfConfere: string; email: string; telefone: string; mesmoEmail: boolean; emailDoc: string; ondeViu: string; ondeViuOutro: string };
  papel: string;
  eu: { nome: string; prof: string; profOutra: string; uf: string; num: string };
  equipe: Pessoa[];
  aparelhos: Aparelho[];
  semAparelhos: boolean;
  servicos: Servico[];
  futuros: string;
  est: { amb: string[]; salas: string; livre: string; dml: string; dmlOnde: string; res: string; resOutro: string; ester: string; refri: string; refriO: string; coleta: string; coletaCnpj: string; nsColeta: boolean };
  terc: Terceiro[];
  termos: boolean;
  /** Versão do termo que estava na tela no aceite (lib/pasta/termos.ts). */
  termosVersao?: number;
  semLogo: boolean;
  autoriza: string;
  adicionais: string;
  entrega: { mesmo: boolean; endereco: string };
  /** Perguntas da ILPI (lib/pasta/ilpi.ts); `<id>Outro` guarda o texto do "Outro". */
  ilpi: Record<string, string | string[]>;
  /** Perguntas do serviço de alimentação (lib/pasta/alimentacao.ts), no mesmo formato. */
  alim: Record<string, string | string[]>;
  /** Perguntas da clínica odontológica (lib/pasta/odontologia.ts), no mesmo formato. */
  odonto: Record<string, string | string[]>;
}

type ArquivoVisto = { nome: string; tipo: string; tamanho: number; em: string };
type Pendencia = { texto: string; bloqueia: boolean; etapa?: number };
interface Visao {
  estado: string;
  travado: boolean;
  compra: { nome: string | null; versao: string | null; cpf: string | null; temCpf?: boolean; temEmail?: boolean; fixo?: boolean };
  liberacao: { comCpf: boolean; livreAte: string | null; bloqueadoAte: string | null };
  resposta: Partial<Resposta>;
  arquivos: Record<string, ArquivoVisto[]>;
  pendencias: Pendencia[];
  enviadoEm: string | null;
}

const vazia = (): Resposta => ({
  step: 0,
  cad: { cnpj: "", semCnpj: false, rf: null, fantasia: "", endereco: "", confere: "", difer: "", ativ: "", ativOutra: "", func: "", horario: "", versao: "", cpfConfere: "", email: "", telefone: "", mesmoEmail: false, emailDoc: "", ondeViu: "", ondeViuOutro: "" },
  papel: "",
  eu: { nome: "", prof: "", profOutra: "", uf: "", num: "" },
  equipe: [],
  aparelhos: [],
  semAparelhos: false,
  servicos: [],
  futuros: "",
  est: { amb: [], salas: "", livre: "", dml: "", dmlOnde: "", res: "", resOutro: "", ester: "", refri: "", refriO: "", coleta: "", coletaCnpj: "", nsColeta: false },
  terc: TERCEIRIZADOS_FIXOS.map((serv) => ({ serv, nome: "", cnpj: "", ns: false })),
  termos: false,
  semLogo: false,
  autoriza: "",
  adicionais: "",
  entrega: { mesmo: false, endereco: "" },
  ilpi: {},
  alim: {},
  odonto: {},
});

/** Junta o rascunho salvo com a resposta vazia, campo a campo, para versões antigas não quebrarem a tela. */
function completar(salva: Partial<Resposta>): Resposta {
  const base = vazia();
  return {
    ...base,
    ...salva,
    cad: { ...base.cad, ...salva.cad },
    eu: { ...base.eu, ...salva.eu },
    est: { ...base.est, ...salva.est },
    entrega: { ...base.entrega, ...salva.entrega },
    ilpi: { ...salva.ilpi },
    alim: { ...salva.alim },
    odonto: { ...salva.odonto },
    // Na ILPI e na alimentação a pessoa que preenche cadastra a equipe inteira, inclusive ela.
    papel: ATIVIDADES_COM_EQUIPE.includes(salva.cad?.ativ ?? "") ? "admin" : salva.papel ?? base.papel,
    aparelhos: (salva.aparelhos ?? []).map((a): Aparelho => ({ ...novoAparelho(), ...(a as Partial<Aparelho>) })),
    equipe: (salva.equipe ?? []).map((p): Pessoa => ({ ...novaPessoa(), ...(p as Partial<Pessoa>) })),
    // Dedetização e caixa d'água sempre aparecem, mesmo em rascunho antigo.
    terc: [
      ...TERCEIRIZADOS_FIXOS.filter((f) => !(salva.terc ?? []).some((t) => t.serv === f)).map((serv) => ({ serv, nome: "", cnpj: "", ns: false })),
      ...(salva.terc ?? []).map((t): Terceiro => ({ serv: "", nome: "", cnpj: "", ns: false, ...(t as Partial<Terceiro>) })),
    ],
  };
}

const uid = () => Math.random().toString(36).slice(2, 8);
const novoAparelho = (): Aparelho => ({ id: uid(), nome: "", marca: "", reg: "", empresa: "", situacao: "", tom: "", sel: false, posse: "", loc: "", locCnpj: "", nsLoc: false });
const novaPessoa = (): Pessoa => ({ nome: "", vinc: "", cnpj: "", nsCnpj: false, prof: "", profOutra: "", uf: "", num: "", nsNum: false, cargo: "", carga: "", turno: "" });

/** Tipo do arquivo; foto do iPhone às vezes chega sem tipo. */
function tipoDe(arquivo: File): string {
  if (arquivo.type) return arquivo.type;
  const ext = arquivo.name.split(".").pop()?.toLowerCase();
  return ({ heic: "image/heic", heif: "image/heif", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", doc: "application/msword" } as Record<string, string>)[ext || ""] || "";
}

/** Reduz a foto do celular (até 2400 px, JPEG 85%) para subir rápido pelo 4G. Se não der, manda a original. */
async function reduzir(arquivo: File): Promise<File> {
  if (!/^image\/(jpeg|png|webp)$/.test(arquivo.type) || arquivo.size < 700 * 1024) return arquivo;
  try {
    const bmp = await createImageBitmap(arquivo, { imageOrientation: "from-image" });
    const escala = Math.min(1, LADO_MAXIMO_FOTO / Math.max(bmp.width, bmp.height));
    const tela = document.createElement("canvas");
    tela.width = Math.round(bmp.width * escala);
    tela.height = Math.round(bmp.height * escala);
    const ctx = tela.getContext("2d");
    if (!ctx) return arquivo;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, tela.width, tela.height);
    ctx.drawImage(bmp, 0, 0, tela.width, tela.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((ok) => tela.toBlob(ok, "image/jpeg", 0.85));
    if (!blob || blob.size >= arquivo.size) return arquivo;
    return new File([blob], arquivo.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return arquivo;
  }
}

const Req = () => <span className="req"> *</span>;

const Radios = ({ valor, opcoes, onChange, nome }: { valor: string; opcoes: Array<string | [string, string, string?]>; onChange: (v: string) => void; nome: string }) => (
  <div className="choices">
    {opcoes.map((o) => {
      const [v, l, h] = Array.isArray(o) ? o : [o, o];
      return (
        <label className="choice" key={v}>
          <input type="radio" name={nome} value={v} checked={valor === v} onChange={() => onChange(v)} />
          <span>
            {l}
            {h && <small>{h}</small>}
          </span>
        </label>
      );
    })}
  </div>
);

const Chips = ({ valores, opcoes, onChange }: { valores: string[]; opcoes: Array<string | [string, string]>; onChange: (v: string[]) => void }) => (
  <div className="chips">
    {opcoes.map((o) => {
      const [v, l] = Array.isArray(o) ? o : [o, o];
      return (
        <label key={v}>
          <input
            type="checkbox"
            checked={valores.includes(v)}
            onChange={(e) => onChange(e.target.checked ? [...valores, v] : valores.filter((x) => x !== v))}
          />
          {l}
        </label>
      );
    })}
  </div>
);

const Texto = ({ valor, onChange, ph, ...resto }: { valor: string; onChange: (v: string) => void; ph?: string; inputMode?: "numeric" | "text"; id?: string; list?: string }) => (
  <input type="text" value={valor} placeholder={ph} onChange={(e) => onChange(e.target.value)} {...resto} />
);

/** Avisa na hora quando o CNPJ digitado não existe. */
const AvisoCnpj = ({ cnpj }: { cnpj: string }) =>
  cnpj.replace(/\D/g, "").length >= 14 && !cnpjValido(cnpj) ? <p className="note w">Este CNPJ não existe. Confira os números.</p> : null;

/** "Não tenho essa informação": a cliente envia sem o dado, e a Ester fica sabendo. */
const NaoSei = ({ marcado, onChange }: { marcado: boolean; onChange: (v: boolean) => void }) => (
  <label className="choice nao-sei">
    <input type="checkbox" checked={marcado} onChange={(e) => onChange(e.target.checked)} />
    <span>Não tenho essa informação</span>
  </label>
);

const ProfConselho = ({
  p,
  onChange,
  naoSei,
  profissoes = PROFISSOES,
}: {
  p: { prof: string; profOutra?: string; uf: string; num: string };
  onChange: (campo: "prof" | "profOutra" | "uf" | "num", v: string) => void;
  naoSei?: { marcado: boolean; onChange: (v: boolean) => void };
  profissoes?: string[];
}) => (
  <div className="two">
    <div className="q">
      <label className="lb">Profissão<Req /></label>
      <select value={p.prof} onChange={(e) => onChange("prof", e.target.value)}>
        {["", ...profissoes].map((v) => (
          <option key={v} value={v}>{v}</option>
        ))}
      </select>
    </div>
    {CONSELHO[p.prof] ? (
      <div className="q">
        <label className="lb">{CONSELHO[p.prof]} e UF<Req /></label>
        {!naoSei?.marcado && (
          <div className="row">
            <input type="text" inputMode="numeric" value={p.num} placeholder="Número" onChange={(e) => onChange("num", e.target.value)} />
            <select value={p.uf} style={{ width: 90 }} onChange={(e) => onChange("uf", e.target.value)}>
              {["", ...UFS].map((v) => (
                <option key={v} value={v}>{v || "UF"}</option>
              ))}
            </select>
          </div>
        )}
        {naoSei && <NaoSei {...naoSei} />}
      </div>
    ) : p.prof === "Outra" ? (
      <div className="q">
        <label className="lb">Qual profissão?<Req /></label>
        <input type="text" value={p.profOutra ?? ""} placeholder="Escreva a profissão" onChange={(e) => onChange("profOutra", e.target.value)} />
      </div>
    ) : (
      <div />
    )}
  </div>
);

export function FormularioCliente({ token }: { token: string }) {
  const [visao, setVisao] = useState<Visao | null>(null);
  const [r, setR] = useState<Resposta>(vazia);
  const [erroAbrir, setErroAbrir] = useState("");
  const [salvo, setSalvo] = useState<{ texto: string; erro?: boolean }>({ texto: "" });
  /** Miniaturas das fotos enviadas nesta visita, por campo, na ordem de envio. */
  const [previas, setPrevias] = useState<Record<string, Array<{ nome: string; url: string }>>>({});
  const [subindo, setSubindo] = useState<Record<string, string>>({});
  const [envio, setEnvio] = useState<{ texto: string; tom: "o" | "w" | "i" } | null>(null);
  const [cnpjMsg, setCnpjMsg] = useState<{ texto: string; tom: "w" | "i" } | null>(null);
  const [avisoAparelho, setAvisoAparelho] = useState("");
  const [conflito, setConflito] = useState("");
  /** Etapas já passadas: só nelas o que falta fica vermelho (05/12/2026, pedido da Ester). */
  const [maisLonge, setMaisLonge] = useState(0);
  const [pausa, setPausa] = useState(false);
  const [linkCopiado, setLinkCopiado] = useState(false);
  /** Compra sem CPF: o número digitado vai uma vez para o servidor e sai da tela. */
  const [cpfNovo, setCpfNovo] = useState("");
  const [cpfMsg, setCpfMsg] = useState("");
  const [salvandoCpf, setSalvandoCpf] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendente = useRef<Resposta | null>(null);
  /** Versão que o servidor tem; vai junto de cada gravação. */
  const versao = useRef(0);
  /** Uma gravação por vez, para a versão nunca andar fora de ordem. */
  const emCurso = useRef<Promise<void> | null>(null);
  const parado = useRef(false);
  const api = `/api/formulario/${encodeURIComponent(token)}`;

  useEffect(() => {
    fetch(api, { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 404) throw new Error("vencido");
        if (!res.ok) throw new Error("falha");
        const v = (await res.json()) as Visao;
        setVisao(v);
        versao.current = Number(v.resposta?._v) || 0;
        setR(completar(v.resposta));
      })
      .catch((e) => setErroAbrir(e.message === "vencido" ? "vencido" : "falha"));
  }, [api]);

  /** Link fixo com CNPJ: os dados da Receita abrem sozinhos, uma vez, ao abrir o formulário. */
  const buscouCnpj = useRef(false);
  useEffect(() => {
    if (!visao || buscouCnpj.current || r.cad.semCnpj || r.cad.rf?.cnpj || r.cad.cnpj.replace(/\D/g, "").length !== 14) return;
    buscouCnpj.current = true;
    void buscarCnpj();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visao]);

  /** Grava o que mudou. Devolve true se não ficou nada por gravar. */
  const salvarAgora = useCallback(async (): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    while (emCurso.current) await emCurso.current;
    if (parado.current) return false;
    const resposta = pendente.current;
    if (!resposta) return true;
    pendente.current = null;
    let ok = false;
    const tarefa = (async () => {
      try {
        const res = await fetch(api, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ resposta: { ...resposta, _v: versao.current } }),
        });
        const d = await res.json().catch(() => ({}));
        if (res.status === 409 && d.enviado) {
          // Enviado em outra aba: a tela passa a pedir o CPF para corrigir.
          pendente.current = null;
          setVisao((v) => (v ? { ...v, estado: "enviada" } : v));
          return;
        }
        if (res.status === 409 && d.conflito) {
          // Outra aba ou aparelho gravou antes: para de gravar e pede para recarregar.
          parado.current = true;
          setConflito(d.error);
          return;
        }
        if (!res.ok) throw new Error(d.error || "Não conseguimos salvar agora. Suas respostas continuam na tela.");
        versao.current = Number(d.resposta?._v) || versao.current + 1;
        setVisao((v) => (v ? { ...v, estado: d.estado, pendencias: d.pendencias, arquivos: d.arquivos } : v));
        setSalvo({ texto: `Salvo às ${new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}.` });
        ok = true;
      } catch (e) {
        pendente.current = pendente.current ?? resposta;
        setSalvo({ texto: e instanceof Error ? e.message : "Não conseguimos salvar agora. Suas respostas continuam na tela.", erro: true });
      }
    })();
    emCurso.current = tarefa;
    await tarefa;
    emCurso.current = null;
    return ok && !pendente.current;
  }, [api]);

  /** Muda a resposta e agenda o salvamento. */
  const mudar = useCallback(
    (fn: (n: Resposta) => void) => {
      setR((anterior) => {
        const n = structuredClone(anterior);
        fn(n);
        pendente.current = n;
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => void salvarAgora(), 900);
        return n;
      });
    },
    [salvarAgora]
  );

  useEffect(() => {
    const sair = () => {
      if (!pendente.current || parado.current) return;
      const resposta = { ...pendente.current, _v: versao.current };
      void fetch(api, { method: "PUT", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ resposta }) });
    };
    // Internet voltou: grava o que ficou pendente sem a cliente precisar mexer.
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

  async function recarregar() {
    const res = await fetch(api, { cache: "no-store" });
    if (res.ok) {
      const v = (await res.json()) as Visao;
      setVisao((atual) => (atual ? { ...atual, arquivos: v.arquivos, pendencias: v.pendencias, estado: v.estado } : v));
    }
  }

  /** O servidor anota o arquivo grande antes de ele subir: se não subiu, sai da lista. Sem internet, o envio confere. */
  async function descartar(chave: string, nome: string, tamanho: number) {
    try {
      const v = (await (await fetch(api, { cache: "no-store" })).json()) as Visao;
      const indice = (v.arquivos?.[chave] ?? []).map((a) => a.nome === nome && a.tamanho === tamanho).lastIndexOf(true);
      if (indice < 0) return;
      await fetch(`${api}/arquivo`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chave, indice, nome }) });
    } catch {
      // Sem internet: a rota de enviar recusa e diz qual arquivo não chegou.
    }
  }

  async function subirUm(chave: string, arquivo: File) {
    const tipo = tipoDe(arquivo);
    if (arquivo.size <= LIMITE_NA_ROTA) {
      const dados = new FormData();
      dados.append("chave", chave);
      dados.append("arquivo", new File([arquivo], arquivo.name, { type: tipo }));
      const res = await fetch(`${api}/arquivo`, { method: "POST", body: dados });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Não conseguimos receber o arquivo.");
      return;
    }
    const res = await fetch(`${api}/arquivo`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chave, nome: arquivo.name, tipo, tamanho: arquivo.size }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || "Não conseguimos receber o arquivo.");
    if (d.mode !== "direct") throw new Error("Arquivo grande demais. Envie um de até 4 MB.");
    if (!(await enviarDireto(d, arquivo, tipo))) {
      await descartar(chave, arquivo.name.slice(-120), arquivo.size);
      throw new Error("O arquivo não terminou de subir. Tente de novo.");
    }
  }

  async function subir(chave: string, lista: FileList | null) {
    const arquivos = Array.from(lista || []);
    if (!arquivos.length) return;
    const falhas: string[] = [];
    for (let i = 0; i < arquivos.length; i++) {
      setSubindo((s) => ({ ...s, [chave]: arquivos.length > 1 ? `Enviando ${i + 1} de ${arquivos.length}…` : "Enviando…" }));
      try {
        const arquivo = CHAVES_QUE_REDUZEM.test(chave) ? await reduzir(arquivos[i]) : arquivos[i];
        await subirUm(chave, arquivo);
        if (arquivo.type.startsWith("image/") && !/hei[cf]/.test(arquivo.type) && chave !== "rubrica") {
          const previa = { nome: arquivo.name.slice(-120), url: URL.createObjectURL(arquivo) };
          setPrevias((p) => ({ ...p, [chave]: [...(p[chave] || []), previa] }));
        }
      } catch (e) {
        falhas.push(`${arquivos[i].name}: ${e instanceof Error ? e.message : "falhou"}`);
      }
    }
    setSubindo((s) => ({ ...s, [chave]: falhas.length ? `Não foi: ${falhas.join("; ")}` : "" }));
    // Assinar é aceitar os termos de contratação (03/12).
    if (chave === "rubrica" && !falhas.length) mudar((n) => { n.termosVersao = versaoDosTermos(n); n.termos = true; });
    await recarregar();
  }

  async function apagar(chave: string, indice: number, nome: string) {
    setSubindo((s) => ({ ...s, [chave]: "Apagando…" }));
    try {
      const res = await fetch(`${api}/arquivo`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chave, indice, nome }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok && res.status !== 404) throw new Error(d.error || "Não conseguimos apagar o arquivo.");
      setPrevias((p) => {
        const lista = [...(p[chave] || [])];
        const i = lista.findIndex((x) => x.nome === nome);
        if (i >= 0) lista.splice(i, 1);
        return { ...p, [chave]: lista };
      });
      setSubindo((s) => ({ ...s, [chave]: "" }));
    } catch (e) {
      setSubindo((s) => ({ ...s, [chave]: `Não foi: ${e instanceof Error ? e.message : "tente de novo."}` }));
    }
    await recarregar();
  }

  async function buscarCnpj() {
    const d = r.cad.cnpj.replace(/\D/g, "");
    if (d.length !== 14) return setCnpjMsg({ texto: "O CNPJ tem 14 números.", tom: "w" });
    if (!cnpjValido(d)) return setCnpjMsg({ texto: "Este CNPJ não existe. Confira os números.", tom: "w" });
    setCnpjMsg({ texto: "Buscando na Receita Federal…", tom: "i" });
    // A BrasilAPI às vezes falha na primeira chamada; tenta duas vezes.
    const consultar = async () => {
      const ctl = new AbortController();
      const espera = setTimeout(() => ctl.abort(), 8000);
      try {
        const res = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${d}`, { signal: ctl.signal });
        if (!res.ok) throw new Error(res.status === 404 ? "nf" : "x");
        return await res.json();
      } finally {
        clearTimeout(espera);
      }
    };
    try {
      const j = await consultar().catch((e) => (e instanceof Error && e.message === "nf" ? Promise.reject(e) : consultar()));
      const rf: Receita = {
        cnpj: d,
        razao: String(j.razao_social || ""),
        fantasia: String(j.nome_fantasia || ""),
        end: [j.logradouro, j.numero, j.complemento, j.bairro, j.municipio && `${j.municipio}/${j.uf}`, j.cep].filter(Boolean).map(String).join(", "),
        cnae: [j.cnae_fiscal, j.cnae_fiscal_descricao].filter(Boolean).map(String).join(" "),
        situacao: String(j.descricao_situacao_cadastral || ""),
        socios: Array.isArray(j.qsa) ? j.qsa.map((s: { nome_socio?: string }) => String(s.nome_socio || "")).filter(Boolean).join("; ") : "",
      };
      setCnpjMsg(null);
      mudar((n) => {
        // O número mudou enquanto a busca corria: estes dados já não são dele.
        if (n.cad.semCnpj || n.cad.cnpj.replace(/\D/g, "") !== d) return;
        if (n.cad.rf && n.cad.rf.razao !== rf.razao) {
          n.cad.confere = "";
          n.cad.difer = "";
        }
        n.cad.rf = rf;
      });
    } catch (e) {
      setCnpjMsg({
        texto: e instanceof Error && e.message === "nf" ? "Este CNPJ não foi encontrado na Receita Federal. Confira os números." : "Não conseguimos consultar a Receita Federal agora. Tente de novo em instantes.",
        tom: "w",
      });
    }
  }

  /** "Salvar e continuar depois": grava agora e mostra como voltar. */
  async function salvarDepois() {
    setPausa(false);
    if (!pendente.current) pendente.current = r;
    if (await salvarAgora()) setPausa(true);
  }

  function irPara(i: number) {
    setMaisLonge((m) => Math.max(m, r.step + 1));
    mudar((n) => {
      n.step = Math.max(0, Math.min(ETAPAS.length - 1, i));
    });
    void salvarAgora();
    window.scrollTo(0, 0);
  }

  async function enviar() {
    setEnvio({ texto: "Enviando…", tom: "i" });
    // O envio usa o que está gravado: sem salvar a última alteração, iria a versão anterior.
    if (!(await salvarAgora())) {
      setEnvio({ texto: "Não conseguimos salvar sua última alteração. Confira a internet e clique em enviar de novo.", tom: "w" });
      return;
    }
    try {
      const res = await fetch(`${api}/enviar`, { method: "POST" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.bloqueios?.length ? `Ainda falta: ${d.bloqueios.join(" ")}` : d.error || "Não conseguimos enviar agora.");
      // A liberação vem junto: sem ela, "Editar envio" das 24 h só aparecia depois de recarregar.
      setVisao((v) => (v ? { ...v, estado: d.estado, enviadoEm: d.enviadoEm, pendencias: d.pendencias, liberacao: d.liberacao ?? v.liberacao } : v));
      setEnvio({ texto: "Recebido. Em até 2 dias úteis você recebe o planejamento da sua pasta.", tom: "o" });
    } catch (e) {
      setEnvio({ texto: e instanceof Error ? e.message : "Não conseguimos enviar agora. Suas respostas continuam salvas.", tom: "w" });
    }
  }

  if (erroAbrir) {
    return (
      <div className="fp">
        <main className="shell center">
          <h2>{erroAbrir === "vencido" ? "Este link não abre mais" : "Não conseguimos abrir agora"}</h2>
          <p className="help" style={{ marginTop: 12 }}>
            {erroAbrir === "vencido"
              ? `Este link venceu ou foi trocado por um novo. Fale conosco pelo ${CONTATO} e enviaremos outro.`
              : "Tente de novo em instantes. Se continuar, fale conosco pelo " + CONTATO + "."}
          </p>
        </main>
      </div>
    );
  }
  if (!visao) {
    return (
      <div className="fp">
        <main className="shell center">
          <p className="help">Abrindo seu formulário…</p>
        </main>
      </div>
    );
  }
  if (visao.estado === "enviada" && !visao.travado) {
    return (
      <FormularioEnviado
        api={api}
        quem={r.cad.ativ === ATIVIDADE_ALIMENTACAO ? "Ana" : "Ester"}
        visao={visao}
        onLiberado={(v) => {
          versao.current = Number(v.resposta?._v) || 0;
          parado.current = false;
          setEnvio(null);
          setVisao(v);
          setR(completar(v.resposta));
        }}
      />
    );
  }
  if (visao.travado) {
    return (
      <div className="fp">
        <main className="shell center">
          <h2>A produção da sua pasta já começou</h2>
          <p className="help" style={{ marginTop: 12 }}>
            As respostas não podem mais ser alteradas por aqui. Se precisar corrigir algo, fale conosco pelo {CONTATO}.
          </p>
        </main>
      </div>
    );
  }

  const embel = r.cad.ativ === ATIVIDADE_EMBELEZAMENTO;
  const ilpi = r.cad.ativ === ATIVIDADE_ILPI;
  const alim = r.cad.ativ === ATIVIDADE_ALIMENTACAO;
  const odonto = r.cad.ativ === ATIVIDADE_ODONTO;
  /** PV-045: a pasta de alimentação é da Ana; a cliente fala com ela, não com a Ester. */
  const quem = alim ? "Ana" : "Ester";
  /** Etapas que a cliente já passou (ou todas, na de envio): só nelas o que falta fica vermelho. */
  const passou = (i: number) => r.step === ETAPAS.length - 1 || i < Math.max(maisLonge, r.step);
  const faltasDa = (i: number) => (passou(i) ? (visao.pendencias || []).filter((p) => p.bloqueia && p.etapa === i) : []);
  /** ILPI ou alimentação: equipe inteira e perguntas próprias no lugar de aparelhos e serviços. */
  const comEquipe = ilpi || alim;
  const equipeDoPerfil = ilpi ? EQUIPE_ILPI : alim ? EQUIPE_ALIMENTACAO : null;
  const etapas: Etapa[] = ilpi ? ETAPAS_ILPI : alim ? ETAPAS_ALIMENTACAO : odonto ? ETAPAS_ODONTO : [...ETAPAS];
  const etapa = etapas[r.step] ?? etapas[0];
  const sozinha = r.papel === "sozinha";
  const obra = r.cad.func === "obra";
  const arquivos = visao.arquivos || {};
  const compraNome = visao.compra.nome || "";

  /** Compra sem CPF: grava cifrado no servidor; a tela passa a mostrar só a máscara. */
  async function salvarCpf() {
    setSalvandoCpf(true);
    setCpfMsg("");
    try {
      const res = await fetch(`${api}/cpf`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cpf: cpfNovo }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCpfMsg(d.error || "Não conseguimos salvar o CPF agora. Tente de novo.");
        return;
      }
      setCpfNovo("");
      setVisao((v) => (v ? { ...v, compra: d.compra, liberacao: d.liberacao ?? v.liberacao, pendencias: d.pendencias } : v));
      mudar((n) => { n.cad.cpfConfere = "sim"; });
    } catch {
      setCpfMsg("Não conseguimos salvar o CPF agora. Tente de novo.");
    } finally {
      setSalvandoCpf(false);
    }
  }

  /* ---------- peças ---------- */
  /** Chamado como função (não como <Arquivo/>) para o campo não ser recriado a cada letra. */
  const Arquivo = ({ chave, rotulo, dica, obrigatorio, varios, aceita = "image/*,application/pdf,.doc,.docx" }: { chave: string; rotulo: string; dica?: string; obrigatorio?: boolean; varios?: boolean; aceita?: string }) => {
    const enviados = arquivos[chave] || [];
    const estado = subindo[chave];
    return (
      <div className="q">
        <span className="lb">
          {rotulo}
          {obrigatorio && <Req />}
        </span>
        {dica && <span className="hint">{dica}</span>}
        <label className="file">
          <input type="file" accept={aceita} multiple={varios} aria-label={rotulo} onChange={(e) => { void subir(chave, e.target.files); e.target.value = ""; }} />
          <span className="btn s">{varios ? "Tirar foto ou escolher arquivos" : "Escolher arquivo"}</span>
          <span className="hint" style={{ margin: 0 }}>{enviados.length ? "Pode enviar mais." : "Nenhum arquivo ainda."}</span>
        </label>
        {estado && <p className={`hint${estado.startsWith("Não foi") ? " err" : ""}`} role="status">{estado}</p>}
        {enviados.length > 0 && (
          <>
            {varios && <p className="hint">{enviados.length} {enviados.length === 1 ? "arquivo enviado" : "arquivos enviados"}</p>}
            <ul className="arqs">
              {(() => {
                const sobra = [...(previas[chave] || [])];
                return enviados.map((a, i) => {
                  const j = sobra.findIndex((x) => x.nome === a.nome);
                  const previa = j >= 0 ? sobra.splice(j, 1)[0] : null;
                  return (
                    <li key={`${a.nome}-${a.em}-${i}`}>
                      {previa ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={previa.url} alt="" />
                      ) : (
                        <span className="ext">{(a.nome.split(".").pop() || "arq").slice(0, 4).toUpperCase()}</span>
                      )}
                      <span className="nm" title={a.nome}>{a.nome}</span>
                      <button type="button" className="del" aria-label={`Apagar ${a.nome}`} onClick={() => void apagar(chave, i, a.nome)}>
                        Apagar
                      </button>
                    </li>
                  );
                });
              })()}
            </ul>
          </>
        )}
      </div>
    );
  };


  /* ---------- etapas ---------- */
  function sCad(): ReactNode {
    const c = r.cad;
    const enderecoDoNegocio = c.semCnpj ? c.endereco : c.rf?.end || "";
    const versao = versaoEscolhida(c.versao, visao!.compra.versao);
    return (
      <>
        <div className="card">
          <h3>Seu CNPJ</h3>
          <p className="help">
            Olá{compraNome ? `, ${compraNome}` : ""}.{visao!.compra.temEmail === false || visao!.compra.fixo ? "" : " Seu nome e e-mail já vieram da sua compra."}
          </p>
          {visao!.compra.temEmail === false && (
            <div className="q">
              <label className="lb" htmlFor="email">E-mail comercial<Req /></label>
              <span className="hint">Digite o e-mail que você usa no trabalho. Nele chegam os avisos e o acesso à sua pasta digital.</span>
              <input id="email" type="email" inputMode="email" autoComplete="email" placeholder="nome@seunegocio.com.br" value={c.email} onChange={(e) => mudar((n) => { n.cad.email = e.target.value; })} />
            </div>
          )}
          {visao!.compra.temCpf === false && (
            <div className="q">
              <label className="lb" htmlFor="cpf-compra">CPF de quem comprou<Req /></label>
              <span className="hint">Digite o CPF. Usamos para confirmar que é você{pedeEntrega(versao) ? " e na etiqueta de envio da sua pasta" : ""}.</span>
              <div className="row">
                <input id="cpf-compra" type="text" inputMode="numeric" autoComplete="off" maxLength={14} placeholder="000.000.000-00" value={cpfNovo} onChange={(e) => { setCpfNovo(e.target.value); setCpfMsg(""); }} />
                <button className="btn s" type="button" disabled={salvandoCpf || cpfNovo.replace(/\D/g, "").length !== 11} onClick={() => void salvarCpf()}>
                  {salvandoCpf ? "Salvando..." : "Salvar CPF"}
                </button>
              </div>
              {cpfMsg && <p className="note w" role="status">{cpfMsg}</p>}
            </div>
          )}
          {visao!.compra.cpf && (
            <div className="q">
              <span className="lb">CPF de quem comprou<Req /></span>
              <span className="hint">
                <b>{visao!.compra.cpf}</b>. Mostramos só parte do número. Usamos o CPF para confirmar que é você{pedeEntrega(versao) ? " e na etiqueta de envio da sua pasta" : ""}.
              </span>
              <Radios nome="cpfConfere" valor={c.cpfConfere} opcoes={[["sim", "Está certo"], ["nao", "Não é o meu CPF"]]} onChange={(v) => mudar((n) => { n.cad.cpfConfere = v; })} />
              {c.cpfConfere === "nao" && <p className="note i">Sem problema. A {quem} confere com você antes de começar.</p>}
            </div>
          )}
          {!c.semCnpj && (
            <div className="q">
              <label className="lb" htmlFor="cnpj">CNPJ<Req /></label>
              <div className="row">
                <Texto id="cnpj" inputMode="numeric" ph="00.000.000/0000-00" valor={c.cnpj} onChange={(v) => mudar((n) => { trocarCnpj(n.cad, v); })} />
                <button className="btn s" type="button" onClick={() => void buscarCnpj()}>Buscar</button>
              </div>
              {cnpjMsg && <p className={`note ${cnpjMsg.tom}`}>{cnpjMsg.texto}</p>}
            </div>
          )}
          <div className="q">
            <label className="choice">
              <input type="checkbox" checked={c.semCnpj} onChange={(e) => mudar((n) => { marcarSemCnpj(n.cad, e.target.checked); })} />
              <span>Ainda não tenho CNPJ<small>Digite o nome do negócio e o endereço.</small></span>
            </label>
          </div>
          {c.rf && !c.semCnpj && (
            <>
              <div className="found">
                <b>Dados da Receita Federal</b>
                <dl>
                  <dt>Razão social</dt><dd>{c.rf.razao}</dd>
                  <dt>Nome fantasia</dt><dd>{c.rf.fantasia || "Não consta"}</dd>
                  <dt>Endereço</dt><dd>{c.rf.end}</dd>
                  <dt>Atividade</dt><dd>{c.rf.cnae}</dd>
                  <dt>Sócios</dt><dd>{c.rf.socios || "Não consta"}</dd>
                  {c.rf.situacao && <><dt>Situação</dt><dd>{c.rf.situacao}</dd></>}
                </dl>
              </div>
              {c.rf.situacao && c.rf.situacao.toUpperCase() !== "ATIVA" && (
                <p className="note w">Este CNPJ está com situação {c.rf.situacao.toLowerCase()} na Receita Federal. Vamos tratar disso no planejamento.</p>
              )}
              <div className="q">
                <span className="lb">Esses dados estão certos?<Req /></span>
                <Radios nome="confere" valor={c.confere} opcoes={[["sim", "Sim, está tudo certo"], ["nao", "Tem algo diferente"]]} onChange={(v) => mudar((n) => { n.cad.confere = v; })} />
              </div>
              {c.confere === "nao" && (
                <div className="q">
                  <label className="lb" htmlFor="difer">O que está diferente?</label>
                  <span className="hint">Ex.: mudei de endereço, uso outro nome fantasia.</span>
                  <textarea id="difer" value={c.difer} onChange={(e) => mudar((n) => { n.cad.difer = e.target.value; })} />
                </div>
              )}
            </>
          )}
          {c.semCnpj && (
            <>
              <div className="q">
                <label className="lb">Nome do negócio<Req /></label>
                <Texto ph="Nome que seus clientes conhecem" valor={c.fantasia} onChange={(v) => mudar((n) => { n.cad.fantasia = v; })} />
              </div>
              <div className="q">
                <label className="lb">Endereço completo<Req /></label>
                <Texto ph="Rua, número, sala, bairro, cidade e estado" valor={c.endereco} onChange={(v) => mudar((n) => { n.cad.endereco = v; })} />
              </div>
            </>
          )}
        </div>
        <div className="card">
          <h3>Sua pasta</h3>
          <div className="q">
            <span className="lb">Qual versão você comprou?<Req /></span>
            <Radios nome="versao" valor={versao} opcoes={VERSOES_PASTA} onChange={(v) => mudar((n) => { n.cad.versao = v; })} />
          </div>
          {pedeEntrega(versao) && (
            <>
            <div className="q">
              <label className="choice">
                <input type="checkbox" checked={r.entrega.mesmo} onChange={(e) => mudar((n) => { n.entrega.mesmo = e.target.checked; })} />
                <span>
                  Enviar para o endereço do estabelecimento
                  {r.entrega.mesmo && enderecoDoNegocio && <small>{enderecoDoNegocio}</small>}
                </span>
              </label>
            </div>
            {!r.entrega.mesmo && (
              <div className="q">
                <label className="lb" htmlFor="ent-end">Endereço para receber a pasta<Req /></label>
                <Texto id="ent-end" ph="Rua, número, complemento, bairro, cidade, estado e CEP" valor={r.entrega.endereco} onChange={(v) => mudar((n) => { n.entrega.endereco = v; })} />
              </div>
            )}
            </>
          )}
        </div>
        <div className="card">
          <h3>Seu negócio</h3>
          <div className="q">
            {!alim && <span className="lb">Qual é a atividade?<Req /></span>}
            {!alim && <Radios nome="ativ" valor={c.ativ} opcoes={ATIVIDADES} onChange={(v) => mudar((n) => { n.cad.ativ = v; if (ATIVIDADES_COM_EQUIPE.includes(v)) n.papel = "admin"; })} />}
            {c.ativ === "Outra" && (
              <div style={{ marginTop: 10 }}>
                <Texto ph="Escreva qual é" valor={c.ativOutra} onChange={(v) => mudar((n) => { n.cad.ativOutra = v; })} />
              </div>
            )}
          </div>
          <div className="q">
            <span className="lb">Já está funcionando?<Req /></span>
            <Radios nome="func" valor={c.func} opcoes={[["sim", "Sim, já atendo"], ["obra", "Ainda não, está em obra ou vai abrir"]]} onChange={(v) => mudar((n) => { n.cad.func = v; })} />
          </div>
          <div className="q">
            <label className="lb" htmlFor="hor">Horário de funcionamento{!obra && <Req />}</label>
            <Texto id="hor" ph="Ex.: seg a sex, 9h às 19h; sáb, 9h às 14h" valor={c.horario} onChange={(v) => mudar((n) => { n.cad.horario = v; })} />
          </div>
          {!alim && (
            <>
              <div className="q">
                <label className="lb" htmlFor="tel">Telefone comercial<Req /></label>
                <span className="hint">Digite o telefone que seus clientes usam para falar com você. Ele vai nos documentos da pasta.</span>
                <input id="tel" type="tel" inputMode="tel" autoComplete="tel" placeholder="(21) 99999-9999" value={c.telefone} onChange={(e) => mudar((n) => { n.cad.telefone = e.target.value; })} />
              </div>
              <div className="q">
                <span className="lb">E-mail nos documentos<Req /></span>
                <span className="hint">Este e-mail aparece nos documentos da pasta. Os nossos avisos continuam chegando no e-mail {visao!.compra.temEmail === false ? "que você digitou acima" : "da sua compra"}.</span>
                <label className="choice">
                  <input type="checkbox" checked={c.mesmoEmail} onChange={(e) => mudar((n) => { n.cad.mesmoEmail = e.target.checked; })} />
                  <span>Usar o mesmo e-mail {visao!.compra.temEmail === false ? "que digitei acima" : "da compra"}</span>
                </label>
                {!c.mesmoEmail && (
                  <input id="email-doc" style={{ marginTop: 10 }} type="email" inputMode="email" autoComplete="email" placeholder="contato@seunegocio.com.br" aria-label="E-mail nos documentos" value={c.emailDoc} onChange={(e) => mudar((n) => { n.cad.emailDoc = e.target.value; })} />
                )}
              </div>
            </>
          )}
          <div className="q">
            <span className="lb">{ONDE_VIU_PERGUNTA}<Req /></span>
            <Radios nome="onde-viu" valor={c.ondeViu} opcoes={ONDE_VIU_OPCOES} onChange={(v) => mudar((n) => { n.cad.ondeViu = v; })} />
            {c.ondeViu === "Outro" && (
              <input type="text" style={{ marginTop: 10 }} placeholder="Escreva onde foi" aria-label="Onde foi" value={c.ondeViuOutro} onChange={(e) => mudar((n) => { n.cad.ondeViuOutro = e.target.value; })} />
            )}
          </div>
        </div>
      </>
    );
  }

  function sEq(): ReactNode {
    const listaDaEquipe = !!equipeDoPerfil && (arquivos[equipeDoPerfil.lista.chave]?.length ?? 0) > 0;
    return (
      <>
        {equipeDoPerfil && (
          <div className="card">
            <h3>Quem cadastrar</h3>
            <p className="help">{ilpi ? "Cadastre toda a equipe da casa, não só quem é da saúde." : "Cadastre toda a equipe, não só quem cozinha."}</p>
            <div className="niveis">
              {equipeDoPerfil.grupos.map((g) => (
                <div className="nivel" key={g.nivel}>
                  <b>{g.nivel}</b>
                  <span>{g.quem}</span>
                </div>
              ))}
            </div>
            <p className="help">{equipeDoPerfil.ajuda}</p>
            <div className="item">
              {Arquivo({ ...equipeDoPerfil.lista, varios: true, aceita: "image/*,application/pdf,.doc,.docx,.xls,.xlsx,.csv" })}
            </div>
          </div>
        )}
        {!comEquipe && (
        <div className="card">
          <h3>Qual é o seu papel?</h3>
          <p className="help">Escolha a opção que descreve você.</p>
          <div className="q">
            <Radios
              nome="papel"
              valor={r.papel}
              opcoes={[
                ["sozinha", "Sou a profissional e trabalho sozinha", "Todos os serviços serão registrados no seu nome."],
                ["equipe", "Sou a profissional e tenho equipe ou parceiras", "Você indica quem faz cada serviço."],
                ["admin", "Sou a administradora, não atendo", "Você cadastra as profissionais que atendem."],
              ]}
              onChange={(v) => mudar((n) => { trocarPapel(n, v); })}
            />
          </div>
        </div>
        )}
        {r.papel && r.papel !== "admin" && (
          <div className="card">
            <h3>Seus dados profissionais</h3>
            <div className="q">
              <label className="lb">Nome completo<Req /></label>
              <Texto ph="Como aparece no conselho" valor={r.eu.nome} onChange={(v) => mudar((n) => { n.eu.nome = v; })} />
            </div>
            <ProfConselho p={r.eu} profissoes={odonto ? PROFISSOES_DA_ODONTO : PROFISSOES} onChange={(campo, v) => mudar((n) => { n.eu[campo] = v; })} />
          </div>
        )}
        {(r.papel === "equipe" || r.papel === "admin") && (
          <div className={`card${listaDaEquipe ? " sem-req" : ""}`}>
            <h3>{comEquipe ? "Equipe" : r.papel === "admin" ? "Profissionais que atendem" : "Equipe e parceiras"}</h3>
            <p className="help">
              {listaDaEquipe
                ? "Você mandou a lista da equipe. Cadastrar aqui é opcional."
                : ilpi
                  ? "Uma pessoa por vez. Inclua você, se trabalha na casa."
                  : alim
                  ? "Uma pessoa por vez. Inclua você, se trabalha no negócio."
                  : "Cadastre as funcionárias e parceiras que atendem no espaço."}
            </p>
            {r.equipe.map((p, i) => (
              <div className="item" key={i}>
                <div className="top">
                  <b>{p.nome || `Pessoa ${i + 1}`}</b>
                  <button className="del" type="button" onClick={() => mudar((n) => { removerPessoa(n, i); })}>Remover</button>
                </div>
                <div className="q">
                  <span className="lb">Vínculo<Req /></span>
                  <Radios nome={`vinc${i}`} valor={p.vinc} opcoes={ilpi ? [["CLT", "Funcionária (CLT)"], ["PJ", "Parceira (PJ)"], ["Autônoma (RPA)", "Autônoma (RPA)"], ["Terceirizada", "De empresa terceirizada"], ["Voluntária", "Voluntária"]] : alim ? [["CLT", "Funcionária (CLT)"], ["PJ", "Parceira (PJ)"], ["Freelancer", "Freelancer ou diarista"], ["Sócia ou familiar", "Sócia ou familiar"]] : [["CLT", "Funcionária (CLT)"], ["PJ", "Parceira (PJ)"]]} onChange={(v) => mudar((n) => { n.equipe[i].vinc = v; })} />
                </div>
                <div className="q">
                  <label className="lb">Nome completo<Req /></label>
                  <Texto valor={p.nome} onChange={(v) => mudar((n) => { n.equipe[i].nome = v; })} />
                </div>
                {p.vinc === "PJ" && (
                  <div className="q">
                    <label className="lb">CNPJ da parceira<Req /></label>
                    {!p.nsCnpj && <Texto inputMode="numeric" ph="00.000.000/0000-00" valor={p.cnpj} onChange={(v) => mudar((n) => { n.equipe[i].cnpj = v; })} />}
                    <AvisoCnpj cnpj={p.cnpj} />
                    <NaoSei marcado={p.nsCnpj} onChange={(v) => mudar((n) => { n.equipe[i].nsCnpj = v; if (v) n.equipe[i].cnpj = ""; })} />
                  </div>
                )}
                <ProfConselho
                  p={p}
                  onChange={(campo, v) => mudar((n) => { n.equipe[i][campo] = v; })}
                  naoSei={{ marcado: p.nsNum, onChange: (v) => mudar((n) => { n.equipe[i].nsNum = v; }) }}
                  profissoes={ilpi ? [...PROFISSOES.filter((x) => x !== "Outra"), ...PROFISSOES_ILPI, "Outra"] : alim ? PROFISSOES_ALIMENTACAO : odonto ? PROFISSOES_DA_ODONTO : PROFISSOES}
                />
                {ilpi && (
                  <>
                    <div className="q">
                      <label className="lb">Cargo na casa</label>
                      <Texto ph="Ex.: enfermeira responsável técnica, cuidadora do turno da noite" valor={p.cargo} onChange={(v) => mudar((n) => { n.equipe[i].cargo = v; })} />
                    </div>
                    <div className="two">
                      <div className="q">
                        <label className="lb">Carga horária<Req /></label>
                        <Texto ph="Ex.: 40 horas por semana" valor={p.carga} onChange={(v) => mudar((n) => { n.equipe[i].carga = v; })} />
                      </div>
                      <div className="q">
                        <label className="lb">Turno ou escala<Req /></label>
                        <Texto ph="Ex.: 12x36 diurno, segunda a sexta 8h às 17h" valor={p.turno} onChange={(v) => mudar((n) => { n.equipe[i].turno = v; })} />
                      </div>
                    </div>
                  </>
                )}
                {alim && (
                  <div className="q">
                    <label className="lb">Dias e horário de trabalho</label>
                    <Texto ph="Ex.: segunda a sábado, das 7h às 15h" valor={p.turno} onChange={(v) => mudar((n) => { n.equipe[i].turno = v; })} />
                  </div>
                )}
              </div>
            ))}
            <button className="add" type="button" onClick={() => mudar((n) => { n.equipe.push(novaPessoa()); })}>
              + Adicionar pessoa
            </button>
          </div>
        )}
      </>
    );
  }

  function sAp(): ReactNode {
    const soNumeros = (x: string) => x.replace(/\D/g, "");
    const adicionar = (a: Partial<Aparelho>) => {
      // O mesmo registro não entra duas vezes (03/12).
      const repetido = a.reg && r.aparelhos.find((x) => x.reg && soNumeros(x.reg) === soNumeros(a.reg!));
      if (repetido) {
        setAvisoAparelho(`Este aparelho já está na lista: ${repetido.nome || `registro ${repetido.reg}`}.`);
        return;
      }
      setAvisoAparelho("");
      mudar((n) => {
        n.aparelhos.push({ ...novoAparelho(), ...a });
      });
    };
    return (
      <>
        <div className="card">
          <div className="q">
            <label className="choice">
              <input type="checkbox" checked={r.semAparelhos && r.aparelhos.length === 0} disabled={r.aparelhos.length > 0} onChange={(e) => mudar((n) => { n.semAparelhos = e.target.checked; })} />
              <span>Não uso aparelhos</span>
            </label>
          </div>
        </div>
        {!(r.semAparelhos && r.aparelhos.length === 0) && (
        <div className="card">
          <BuscaAparelho
            api={api}
            onEscolher={(x) => adicionar({ nome: x.nome, reg: x.registro, empresa: x.empresa || "", situacao: x.situacao, tom: x.tom, sel: true })}
            onDigitado={(nome) => adicionar(/^\d[\d .\/-]*$/.test(nome) ? { reg: nome } : { nome })}
          />
          {avisoAparelho && <p className="note w">{avisoAparelho}</p>}
          <button className="link" type="button" onClick={() => adicionar({})}>
            Não sei o nome exato nem o registro: enviar foto da etiqueta
          </button>
        </div>
        )}
        {r.aparelhos.length > 0 && (
          <div className="card">
            <h3>Seus aparelhos ({r.aparelhos.length})</h3>
            {r.aparelhos.map((a, i) => (
              <div className="item" key={a.id}>
                <div className="top">
                  <b>{a.nome || (a.reg ? `Registro ${a.reg}` : `Aparelho ${i + 1}`)}</b>
                  <button className="del" type="button" onClick={() => mudar((n) => { removerAparelho(n, i); })}>Remover</button>
                </div>
                {a.sel ? (
                  <p className="help">
                    Registro Anvisa {a.reg}
                    {a.empresa ? ` · ${a.empresa}` : ""}
                  </p>
                ) : (
                  <>
                    <div className="q">
                      <label className="lb">Nome do aparelho<Req /></label>
                      <Texto ph="Ex.: laser de depilação" valor={a.nome} onChange={(v) => mudar((n) => { n.aparelhos[i].nome = v; })} />
                      <span className="hint">Escreva um nome que diferencie este aparelho dos outros. Ele vai aparecer na etapa Serviços.</span>
                    </div>
                    {!a.reg && (
                      <div className="q">
                        <label className="choice">
                          <input type="checkbox" checked={!!a.naoTem} onChange={(e) => mudar((n) => { n.aparelhos[i].naoTem = e.target.checked; })} />
                          <span>Ainda não tenho este aparelho</span>
                        </label>
                      </div>
                    )}
                    {!a.reg && !a.naoTem && <p className="help">Envie a foto da etiqueta ou do aparelho mostrando a marca e o modelo.</p>}
                    {(!a.naoTem || (arquivos[`et${a.id}`]?.length ?? 0) > 0) && Arquivo({ chave: `et${a.id}`, rotulo: "Foto da etiqueta", obrigatorio: !a.reg && !a.naoTem, aceita: "image/*" })}
                  </>
                )}
                {a.sel && a.tom === "ruim" && (
                  <p className="note w">Este registro aparece como {a.situacao.toLowerCase() || "irregular"} na Anvisa. Vamos conferir no planejamento.</p>
                )}
                <div className="q">
                  <label className="choice">
                    <input type="checkbox" checked={a.posse === "Alugado"} onChange={(e) => mudar((n) => { n.aparelhos[i].posse = e.target.checked ? "Alugado" : ""; })} />
                    <span>Este aparelho é alugado</span>
                  </label>
                </div>
                {a.posse === "Alugado" && (
                  <div className="q">
                    <label className="lb">Empresa que aluga<Req /></label>
                    {!a.nsLoc && <Texto ph="Nome da empresa" valor={a.loc} onChange={(v) => mudar((n) => { n.aparelhos[i].loc = v; })} />}
                    <NaoSei marcado={a.nsLoc} onChange={(v) => mudar((n) => { n.aparelhos[i].nsLoc = v; })} />
                  </div>
                )}
                {!r.servicos.some((s) => s.ap === a.id) && (
                  <p className="hint">Na etapa Serviços, escolha este aparelho no serviço em que você usa.</p>
                )}
              </div>
            ))}
          </div>
        )}
      </>
    );
  }

  function sSv(): ReactNode {
    const pessoas = [
      ...(r.papel !== "admin" && r.eu.nome ? [{ k: "eu", n: r.eu.nome }] : []),
      ...r.equipe.map((p, i) => ({ k: `e${i}`, n: p.nome })).filter((p) => p.n),
    ];
    const catalogo = CATALOGO_SERVICOS.filter((c) => !(embel && SERVICOS_SAUDE.has(c)));
    return (
      <>
        <div className="card">
          <p className="note i" style={{ marginTop: 0 }}>
            Exemplo: <b>Toxina botulínica</b>, região facial, via intramuscular, produto toxina botulínica tipo A.
          </p>
          {r.servicos.map((s, i) => (
            <div className="item" key={i}>
              <div className="top">
                <b>{s.proc || `Serviço ${i + 1}`}</b>
                <button className="del" type="button" onClick={() => mudar((n) => { n.servicos.splice(i, 1); })}>Remover</button>
              </div>
              <CampoServico
                id={`servico-${i}`}
                valor={s.proc}
                catalogo={catalogo}
                onChange={(v) => mudar((n) => { n.servicos[i].proc = v; })}
              />
              <div className="q">
                <span className="lb">Região</span>
                <Chips valores={s.area} opcoes={REGIOES} onChange={(v) => mudar((n) => { n.servicos[i].area = v; })} />
                <input type="text" style={{ marginTop: 10 }} value={s.regioes} placeholder="Quer detalhar? Ex.: testa e glabela, intramuscular" onChange={(e) => mudar((n) => { n.servicos[i].regioes = e.target.value; })} />
              </div>
              {/oz[oô]n/i.test(s.proc) && (
              <div className="q">
                <span className="lb">Via</span>
                <span className="hint">Marque uma ou mais, se o serviço tiver via.</span>
                <Chips valores={s.vias} opcoes={VIAS} onChange={(v) => mudar((n) => { n.servicos[i].vias = v; })} />
                {s.vias.includes("Outra") && (
                  <div style={{ marginTop: 10 }}>
                    <Texto ph="Qual via?" valor={s.viaOutra} onChange={(v) => mudar((n) => { n.servicos[i].viaOutra = v; })} />
                  </div>
                )}
              </div>
              )}
              <div className="two">
                <div className="q">
                  <label className="lb">Produto</label>
                  <Texto ph="Marca ou ativo, se usar" valor={s.prod} onChange={(v) => mudar((n) => { n.servicos[i].prod = v; })} />
                </div>
                <div className="q">
                  <label className="lb">Aparelho usado</label>
                  <select value={s.ap} onChange={(e) => mudar((n) => { n.servicos[i].ap = e.target.value; })}>
                    <option value="">Não usa aparelho</option>
                    {r.aparelhos.map((a, i) => (
                      <option key={a.id} value={a.id}>{a.nome || (a.reg ? `Registro ${a.reg}` : `Aparelho ${i + 1}`)}</option>
                    ))}
                  </select>
                </div>
              </div>
              {/oz[oô]n/i.test(s.proc) && s.vias.some((v) => !["Não se aplica", "Tópica"].includes(v)) && (
                <p className="note w">Essa via não é reconhecida para o ozônio pela Nota Técnica Anvisa nº 41/2026. Vamos tratar disso no planejamento.</p>
              )}
              {!sozinha && (
                <div className="q">
                  <span className="lb">Quem faz<Req /></span>
                  {pessoas.length ? (
                    <Chips valores={s.quem} opcoes={pessoas.map((p) => [p.k, p.n] as [string, string])} onChange={(v) => mudar((n) => { n.servicos[i].quem = v; })} />
                  ) : (
                    <span className="hint">Cadastre as pessoas na etapa &quot;Quem atende&quot;.</span>
                  )}
                </div>
              )}
            </div>
          ))}
          <button
            className="add"
            type="button"
            onClick={() => mudar((n) => { n.servicos.push({ proc: "", area: [], regioes: "", vias: [], viaOutra: "", prod: "", ap: "", quem: n.papel === "equipe" ? ["eu"] : [] }); })}
          >
            + Adicionar serviço
          </button>
        </div>
        <div className="card">
          <div className="q">
            <label className="lb" htmlFor="fut">Vai começar algum serviço nos próximos 6 meses?</label>
            <textarea id="fut" value={r.futuros} placeholder="Se sim, quais?" onChange={(e) => mudar((n) => { n.futuros = e.target.value; })} />
          </div>
        </div>
      </>
    );
  }

  function sEs(): ReactNode {
    const e = r.est;
    return (
      <>
        <div className="card">
          <h3>Ambientes<Req /></h3>
          <p className="help">Marque tudo o que existe no espaço.</p>
          <div className="q">
            <Chips valores={e.amb} opcoes={ilpi ? [...AMBIENTES, ...AMBIENTES_ILPI] : alim ? AMBIENTES_ALIMENTACAO : AMBIENTES} onChange={(v) => mudar((n) => { n.est.amb = v; })} />
          </div>
          {e.amb.includes("Sala de atendimento") && (
            <div className="q">
              <label className="lb">Quantas salas de atendimento?<Req /></label>
              <input type="number" min={1} value={e.salas} style={{ maxWidth: 120 }} onChange={(ev) => mudar((n) => { n.est.salas = ev.target.value; })} />
            </div>
          )}
          <div className="q">
            <label className="lb" htmlFor="livre">Quer descrever do seu jeito?</label>
            <span className="hint">Ex.: como é cada sala, o que tem nela, se você divide o espaço com outra profissional.</span>
            <textarea id="livre" value={e.livre} onChange={(ev) => mudar((n) => { n.est.livre = ev.target.value; })} />
          </div>
        </div>
        <div className="card">
          <h3>Limpeza e resíduos</h3>
          <div className="q">
            <span className="lb">Depósito de material de limpeza (DML)<Req /></span>
            <Radios nome="dml" valor={e.dml} opcoes={["Tem, só nosso", "Tem, compartilhado com o prédio", "Não tem"]} onChange={(v) => mudar((n) => { n.est.dml = v; })} />
            {e.dml === "Não tem" && (
              <div style={{ marginTop: 10 }}>
                <Texto ph="Onde ficam os produtos de limpeza?" valor={e.dmlOnde} onChange={(v) => mudar((n) => { n.est.dmlOnde = v; })} />
              </div>
            )}
          </div>
          <div className="q">
            <span className="lb">Onde ficam os resíduos até a coleta?<Req /></span>
            <Radios nome="res" valor={e.res} opcoes={["Abrigo de resíduos próprio", "Abrigo do prédio ou do condomínio", "Outro"]} onChange={(v) => mudar((n) => { n.est.res = v; })} />
            {e.res === "Outro" && (
              <div style={{ marginTop: 10 }}>
                <Texto ph="Conte como você faz" valor={e.resOutro} onChange={(v) => mudar((n) => { n.est.resOutro = v; })} />
              </div>
            )}
          </div>
          <div className="q">
            <span className="lb">Empresa que coleta os resíduos{!embel && !alim && <Req />}</span>
            <span className="hint">Se souber só o nome, digite o nome e marque &quot;Não tenho essa informação&quot;.</span>
              <div className={e.nsColeta ? undefined : "two"}>
                <div className="q">
                  <label className="lb sub" htmlFor="coleta">Nome da empresa</label>
                  <Texto id="coleta" valor={e.coleta} onChange={(v) => mudar((n) => { n.est.coleta = v; })} />
                </div>
                {!e.nsColeta && <div className="q">
                  <label className="lb sub" htmlFor="coletaCnpj">CNPJ</label>
                  <Texto id="coletaCnpj" inputMode="numeric" ph="00.000.000/0000-00" valor={e.coletaCnpj} onChange={(v) => mudar((n) => { n.est.coletaCnpj = v; })} />
                  <AvisoCnpj cnpj={e.coletaCnpj} />
                </div>}
              </div>
            <NaoSei marcado={e.nsColeta} onChange={(v) => mudar((n) => { n.est.nsColeta = v; if (v) n.est.coletaCnpj = ""; })} />
          </div>
        </div>
        {!embel && !alim && !odonto && (
          <div className="card">
            <h3>Materiais e produtos</h3>
            <div className="q">
              <span className="lb">Materiais que entram na pele<Req /></span>
              <Radios nome="ester" valor={e.ester} opcoes={["Todos os materiais são descartáveis", "Esterilizo em autoclave própria", "Terceirizo a esterilização"]} onChange={(v) => mudar((n) => { n.est.ester = v; })} />
            </div>
            <div className="q">
              <span className="lb">{ilpi ? "Tem geladeira só para medicamentos?" : "Tem geladeira ou frigobar para produtos?"}<Req /></span>
              <Radios nome="refri" valor={e.refri} opcoes={["Sim", "Não"]} onChange={(v) => mudar((n) => { n.est.refri = v; })} />
              {e.refri === "Sim" && (
                <div style={{ marginTop: 10 }}>
                  <Texto ph={ilpi ? "O que fica guardado? Ex.: insulina, colírios" : "O que fica guardado? Ex.: toxina, enzimas"} valor={e.refriO} onChange={(v) => mudar((n) => { n.est.refriO = v; })} />
                </div>
              )}
            </div>
          </div>
        )}
        <div className="card">
          <h3>Empresas terceirizadas</h3>
          <p className="help">Informe o nome e o CNPJ de cada empresa. Se souber só o nome, digite o nome e marque &quot;Não tenho essa informação&quot;.</p>
          {r.terc.map((t, i) => {
            const fixo = TERCEIRIZADOS_FIXOS.includes(t.serv) && r.terc.findIndex((x) => x.serv === t.serv) === i;
            return (
              <div className="item" key={i}>
                <div className="top">
                  <b>{t.serv || "Serviço terceirizado"}{fixo && <Req />}</b>
                  {!fixo && <button className="del" type="button" onClick={() => mudar((n) => { n.terc.splice(i, 1); })}>Remover</button>}
                </div>
                {!fixo && (
                  <div className="q">
                    <label className="lb">Serviço<Req /></label>
                    <select value={t.serv} onChange={(ev) => mudar((n) => { n.terc[i].serv = ev.target.value; })}>
                      {["", ...TERCEIRIZADOS.filter((v) => !TERCEIRIZADOS_FIXOS.includes(v) && v !== "Outro"), ...(alim ? TERCEIRIZADOS_ALIMENTACAO : []), ...(odonto ? TERCEIRIZADOS_ODONTO : []), "Outro"].map((v) => (
                        <option key={v} value={v}>{v}</option>
                      ))}
                    </select>
                  </div>
                )}
                  <div className={t.ns ? undefined : "two"}>
                    <div className="q">
                      <label className="lb">Nome da empresa</label>
                      <Texto valor={t.nome} onChange={(v) => mudar((n) => { n.terc[i].nome = v; })} />
                    </div>
                    {!t.ns && <div className="q">
                      <label className="lb">CNPJ</label>
                      <Texto inputMode="numeric" ph="00.000.000/0000-00" valor={t.cnpj} onChange={(v) => mudar((n) => { n.terc[i].cnpj = v; })} />
                      <AvisoCnpj cnpj={t.cnpj} />
                    </div>}
                  </div>
                <NaoSei marcado={t.ns} onChange={(v) => mudar((n) => { n.terc[i].ns = v; if (v) n.terc[i].cnpj = ""; })} />
              </div>
            );
          })}
          <button className="add" type="button" onClick={() => mudar((n) => { n.terc.push({ serv: "", nome: "", cnpj: "", ns: false }); })}>
            + Adicionar outra empresa
          </button>
        </div>
      </>
    );
  }

  function sFt(): ReactNode {
    const logo = (
      <div className="card">
        {!(r.semLogo && !(arquivos.logo?.length)) && Arquivo({ chave: "logo", rotulo: "Sua logo", dica: "Em boa qualidade, de preferência PNG.", obrigatorio: true, aceita: "image/*,application/pdf" })}
        <div className="q">
          <label className="choice">
            <input type="checkbox" checked={r.semLogo && !(arquivos.logo?.length)} disabled={(arquivos.logo?.length ?? 0) > 0} onChange={(e) => mudar((n) => { n.semLogo = e.target.checked; })} />
            <span>Ainda não tenho logo</span>
          </label>
        </div>
      </div>
    );
    if (obra) {
      return (
        <>
          <div className="card">
            <h3>O espaço está em obra</h3>
            <p className="help">Envie o projeto arquitetônico ou as imagens 3D. Usaremos o projeto para descrever o seu espaço nos documentos.</p>
            {Arquivo({ chave: "projeto", rotulo: "Projeto arquitetônico ou 3D", dica: "Foto, PDF ou Word. Você pode enviar mais de um arquivo.", obrigatorio: true, varios: true })}
            {Arquivo({ chave: "obra", rotulo: "Fotos da obra, se já tiver", varios: true })}
          </div>
          {logo}
        </>
      );
    }
    return (
      <>
        <div className="card">
          {Arquivo({
            chave: "espaco",
            rotulo: "Fotos do espaço",
            dica: "Fotografe da porta, mostrando cada ambiente inteiro: salas, banheiro, DML, abrigo de resíduos, recepção e fachada. Envie quantas quiser, na ordem que quiser.",
            obrigatorio: true,
            varios: true,
            aceita: "image/*,application/pdf,.doc,.docx",
          })}
        </div>
        {logo}
      </>
    );
  }

  function sTm(): ReactNode {
    const assinou = (arquivos.rubrica?.length ?? 0) > 0;
    return (
      <>
        <div className="card">
          <h3>Termos de contratação, personalização, cancelamento e reembolso</h3>
          <div className="q">
            <div className="terms" tabIndex={0} dangerouslySetInnerHTML={{ __html: termosDaVersao(versaoDosTermos(r)) ?? "" }} />
          </div>
          <div className="q">
            <span className="lb">Assinatura<Req /></span>
            <span className="hint">Assine no quadro com o dedo ou o mouse para aceitar os termos. Usamos sua assinatura só para registrar este aceite.</span>
            <Rubrica temRubrica={assinou} estado={subindo.rubrica} onPronta={(arquivo) => void subir("rubrica", arquivo)} />
          </div>
          <div className="q">
            <label className="choice">
              <input type="checkbox" checked={r.termos && assinou} disabled={!assinou} onChange={(e) => mudar((n) => { n.termosVersao = versaoDosTermos(n); n.termos = e.target.checked; })} />
              <span>
                Li e concordo com os termos de contratação
                <small>{assinou ? "Marcado quando você assinou." : "É marcado quando você assina."}</small>
              </span>
            </label>
          </div>
        </div>
        <div className="card">
          <h3>Autorização opcional de uso institucional e prova social</h3>
          <div className="q">
            <div className="terms" tabIndex={0} dangerouslySetInnerHTML={{ __html: AUTORIZACAO_USO }} />
          </div>
          <div className="q">
            <Radios nome="autoriza" valor={r.autoriza} opcoes={["Autorizo", "Não autorizo"]} onChange={(v) => mudar((n) => { n.autoriza = v; })} />
          </div>
        </div>
        <div className="card">
          <h3>Documentos para a personalização</h3>
          <p className="help">Opcional. Envie arquivos que ajudam a personalizar sua pasta, como termos de consentimento, fichas ou protocolos que você já usa.</p>
          {Arquivo({ chave: "termos", rotulo: "Seus documentos", dica: "Word, PDF ou foto. Você pode enviar mais de um.", varios: true, aceita: "image/*,application/pdf,.doc,.docx" })}
        </div>
        <div className="card">
          <div className="q">
            <label className="lb" htmlFor="adic">Informações adicionais</label>
            <textarea id="adic" value={r.adicionais} placeholder="Tem algo que precisamos saber?" onChange={(e) => mudar((n) => { n.adicionais = e.target.value; })} />
          </div>
        </div>
      </>
    );
  }

  function sRv(): ReactNode {
    const pend = visao!.pendencias || [];
    const travas = pend.filter((p) => p.bloqueia);
    const nomePessoa = (k: string) => (k === "eu" ? (r.papel === "admin" ? "" : r.eu.nome) : r.equipe[Number(k.slice(1))]?.nome);
    return (
      <>
        <div className="card">
          <h3>O que ainda falta</h3>
          {travas.length > 0 && (
            <p className="help">Complete os itens abaixo para enviar. Se não souber alguma informação, marque &quot;Não tenho essa informação&quot; no campo.</p>
          )}
          {pend.length ? (
            <ul className="chk">
              {pend.map((p, i) => (
                <li key={`${p.texto}-${i}`} className={p.bloqueia ? "bad" : "pend"}>
                  <span>{p.texto}</span>
                  {typeof p.etapa === "number" && etapas[p.etapa] && (
                    <button className="link ir" type="button" onClick={() => irPara(p.etapa!)}>
                      Ir para {etapas[p.etapa].n}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <ul className="chk">
              <li className="good">Nada faltando. Pode enviar.</li>
            </ul>
          )}
        </div>
        <div className="card">
          <h3>Resumo</h3>
          <table className="sum">
            <tbody>
              <tr><td>Negócio</td><td>{(!r.cad.semCnpj && (r.cad.rf?.fantasia || r.cad.rf?.razao)) || r.cad.fantasia}</td></tr>
              <tr><td>Atividade</td><td>{r.cad.ativ === "Outra" ? r.cad.ativOutra : r.cad.ativ}</td></tr>
              <tr><td>Situação</td><td>{obra ? "Em obra ou vai abrir" : r.cad.func ? "Funcionando" : ""}</td></tr>
              {visao!.compra.temEmail === false && <tr><td>E-mail comercial</td><td>{r.cad.email}</td></tr>}
              {!alim && r.cad.telefone && <tr><td>Telefone nos documentos</td><td>{r.cad.telefone}</td></tr>}
              {!alim && (r.cad.mesmoEmail || r.cad.emailDoc) && <tr><td>E-mail nos documentos</td><td>{r.cad.mesmoEmail ? (visao!.compra.temEmail === false ? r.cad.email : "O mesmo da compra") : r.cad.emailDoc}</td></tr>}
              <tr><td>Versão da pasta</td><td>{versaoEscolhida(r.cad.versao, visao!.compra.versao)}</td></tr>
              {pedeEntrega(versaoEscolhida(r.cad.versao, visao!.compra.versao)) && (
                <tr><td>Entrega da pasta</td><td>{r.entrega.mesmo ? "No endereço do estabelecimento" : r.entrega.endereco}</td></tr>
              )}
              {r.servicos.filter((s) => s.proc).map((s, i) => (
                <tr key={i}>
                  <td>{s.proc}</td>
                  <td>
                    {[
                      s.area.join(", "),
                      s.regioes,
                      s.vias.map((v) => (v === "Outra" ? s.viaOutra || v : v)).join(", "),
                      s.prod,
                      r.aparelhos.find((a) => a.id === s.ap)?.nome,
                      sozinha ? r.eu.nome : s.quem.map(nomePessoa).filter(Boolean).join(", "),
                    ].filter(Boolean).join(" · ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card">
          {/* O botão de enviar fica na barra de baixo, ao lado de "Salvar e continuar depois" (03/12). */}
          {!envio && (
            <p className="note i" style={{ marginTop: 0 }}>
              {travas.length > 0
                ? `O botão "Enviar para a ${quem}", na barra de baixo, fica liberado quando nada faltar.`
                : `Nada faltando. Clique em "Enviar para a ${quem}", na barra de baixo.`}
            </p>
          )}
          {envio && <p className={`note ${envio.tom}`}>{envio.texto}</p>}
          {!envio && visao!.enviadoEm && visao!.estado === "enviada" && (
            <p className="note o">Enviado em {new Date(visao!.enviadoEm).toLocaleString("pt-BR")}. Se corrigir algo, envie de novo.</p>
          )}
          {visao!.enviadoEm && visao!.estado === "rascunho" && (
            <p className="note i">Formulário liberado para corrigir. Envie de novo para a {quem} receber a versão nova.</p>
          )}
        </div>
      </>
    );
  }

  /**
   * Perguntas da ILPI (04/12) ou do serviço de alimentação (05/12), no lugar de aparelhos e
   * serviços. Definidas em lib/pasta/ilpi.ts e lib/pasta/alimentacao.ts.
   */
  function sIlpi(qual: EtapaIlpi): ReactNode {
    const chave = alim ? "alim" : odonto ? "odonto" : "ilpi";
    const perguntas = alim ? PERGUNTAS_ALIMENTACAO : odonto ? PERGUNTAS_ODONTO : PERGUNTAS_ILPI;
    // Odontologia (07/12): RT, substituto e supervisor são escolhidos entre as pessoas cadastradas.
    const nomes = [...(r.papel !== "admin" && r.eu.nome ? [r.eu.nome] : []), ...(sozinha ? [] : r.equipe.map((p) => p.nome))].filter(Boolean);
    const opcoesDe = (c: CampoIlpi) => (c.daEquipe ? [...nomes, ...(c.opcoes ?? [])] : c.opcoes ?? []);
    const d = r[chave];
    const valor = (id: string) => (typeof d[id] === "string" ? (d[id] as string) : "");
    const lista = (id: string) => (Array.isArray(d[id]) ? (d[id] as string[]) : []);
    const por = (id: string, v: string | string[]) => mudar((n) => { n[chave] = { ...n[chave], [id]: v }; });
    // Anexo num quadro próprio, para não colar na caixa de resposta de cima.
    const anexo = (a: ArquivoIlpi) => (
      <div className="item" key={a.chave}>
        {Arquivo({ chave: a.chave, rotulo: a.rotulo, dica: a.dica, obrigatorio: a.obrigatorio, varios: true, aceita: a.aceita ?? "image/*,application/pdf,.doc,.docx" })}
      </div>
    );
    const subiu = (chave: string) => (arquivos[chave]?.length ?? 0) > 0;
    // Bloco com obrigatória em branco fica com a barra vermelha, depois que a cliente passou da etapa.
    const faltaNoBloco = (b: BlocoIlpi) => passou(r.step) && faltasDasPerguntas({ ap: [b], sv: [] }, d, subiu).length > 0;
    const campo = (c: CampoIlpi, b: BlocoIlpi) => {
      if (!campoIlpiVisivel(c, d)) return null;
      const id = `${chave}-${c.id}`;
      const rotulo = (
        <>
          {c.rotulo}
          {c.obrigatorio && !dispensado(c, b, subiu) && <Req />}
        </>
      );
      const ph = c.exemplo ? `Ex.: ${c.exemplo}` : undefined;
      const marcouOutro = c.outro && (c.tipo === "multipla" ? lista(c.id).includes("Outro") : valor(c.id) === "Outro");
      return (
        <div className="q" key={c.id}>
          {c.tipo === "escolha" || c.tipo === "multipla" ? <span className="lb">{rotulo}</span> : <label className="lb" htmlFor={id}>{rotulo}</label>}
          {c.dica && <span className="hint">{c.dica}</span>}
          {c.tipo === "texto" && <Texto id={id} ph={ph} valor={valor(c.id)} onChange={(v) => por(c.id, v)} />}
          {c.tipo === "numero" && (
            <input id={id} type="number" min={0} inputMode="numeric" value={valor(c.id)} style={{ maxWidth: 160 }} onChange={(e) => por(c.id, e.target.value)} />
          )}
          {c.tipo === "textoLongo" && <textarea id={id} value={valor(c.id)} placeholder={ph} onChange={(e) => por(c.id, e.target.value)} />}
          {c.daEquipe && !nomes.length && <span className="hint">Cadastre as pessoas na etapa &quot;Quem atende&quot;.</span>}
          {c.tipo === "escolha" && <Radios nome={id} valor={valor(c.id)} opcoes={opcoesDe(c)} onChange={(v) => por(c.id, v)} />}
          {c.tipo === "multipla" && <Chips valores={lista(c.id)} opcoes={opcoesDe(c)} onChange={(v) => por(c.id, v)} />}
          {marcouOutro && (
            <div style={{ marginTop: 10 }}>
              <Texto ph="Escreva qual é" valor={valor(`${c.id}Outro`)} onChange={(v) => por(`${c.id}Outro`, v)} />
            </div>
          )}
          {c.ouArquivo && anexo(c.ouArquivo)}
        </div>
      );
    };
    return (
      <>
        {perguntas[qual].filter((b) => campoIlpiVisivel(b, d)).map((b) => (
          <div className={`card${faltaNoBloco(b) ? " falta" : ""}`} key={b.titulo}>
            <h3>{b.titulo}</h3>
            {b.ajuda && <p className="help">{b.ajuda}</p>}
            {b.campos.map((c) => campo(c, b))}
            {b.arquivos?.filter((a) => campoIlpiVisivel(a, d)).map(anexo)}
            {b.complemento && anexo(b.complemento)}
          </div>
        ))}
      </>
    );
  }

  const telas: Record<(typeof ETAPAS)[number]["id"], () => ReactNode> = {
    cad: sCad,
    eq: sEq,
    ap: comEquipe ? () => sIlpi("ap") : sAp,
    sv: comEquipe || odonto ? () => sIlpi("sv") : sSv,
    es: sEs,
    ft: sFt,
    tm: sTm,
    rv: sRv,
  };

  const editouDepois = !!visao.enviadoEm && visao.estado === "rascunho";

  return (
    <div className="fp">
      <div className="shell">
        <header className="brand">
          {alim ? (
            <div className="assina">
              <b>Ana Roberta</b>
              <span>Consultora sanitária · Pasta de alimentação</span>
            </div>
          ) : (
            <b>Pasta Sanitária Personalizada</b>
          )}
          <span>TreinaVISA</span>
        </header>
        <aside className="lado">
          <p className="atual">
            Etapa {r.step + 1} de {ETAPAS.length}: <b>{etapa.n}</b>
          </p>
          <nav className="stepper" aria-label="Etapas">
            {etapas.map((e, i) => (
              <button
                key={e.id}
                type="button"
                className={i === r.step ? "cur" : faltasDa(i).length ? "falta" : i < r.step ? "done" : ""}
                aria-current={i === r.step ? "step" : undefined}
                aria-label={`Etapa ${i + 1}: ${e.n}${i !== r.step && faltasDa(i).length ? " (falta responder)" : ""}`}
                onClick={() => irPara(i)}
              >
                <span className="n">{i + 1}</span>
                <span className="t">{e.n}</span>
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
          {editouDepois && r.step !== ETAPAS.length - 1 && (
            <p className="note i aviso-topo">
              Formulário liberado para corrigir. Depois,{" "}
              <button className="link" type="button" onClick={() => irPara(ETAPAS.length - 1)}>envie de novo</button> para a {quem} receber a versão nova.
            </p>
          )}
          <div className="head">
            <h2>{etapa.t}</h2>
            <p>{etapa.d}</p>
            <div className={`saved${salvo.erro ? " err" : ""}`} role="status">{salvo.texto}</div>
          </div>
          {r.step === 0 && <SeusDados tipo="pasta" />}
          {etapa.id !== "rv" && faltasDa(r.step).length > 0 && (
            <div className="note w falta-nota aviso-topo" role="alert">
              <b>Falta nesta etapa:</b>
              <ListaDoQueFalta itens={faltasDa(r.step).map((p) => p.texto)} />
            </div>
          )}
          {telas[etapa.id]()}
        </main>
      </div>
      {pausa && (
        <div className="pausa" role="dialog" aria-modal="true" aria-labelledby="pausa-t">
          <div className="caixa">
            <h3 id="pausa-t">Suas respostas estão salvas</h3>
            <p>Para continuar, abra este mesmo link. Ele está no e-mail que você recebeu.</p>
            <div className="row">
              <button className="btn s" type="button" onClick={() => void navigator.clipboard?.writeText(window.location.href).then(() => setLinkCopiado(true))}>
                {linkCopiado ? "Link copiado" : "Copiar o link"}
              </button>
              <button className="btn p" type="button" onClick={() => { setPausa(false); setLinkCopiado(false); }}>
                Continuar agora
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="nav">
        <div className="in">
          {r.step > 0 ? (
            <button className="link" type="button" onClick={() => irPara(r.step - 1)}>Voltar</button>
          ) : (
            <span />
          )}
          <div className="acoes">
            <button className="link" type="button" disabled={!!conflito} onClick={() => void salvarDepois()}>
              <span className="longo">Salvar e continuar depois</span>
              <span className="curto">Salvar e sair</span>
            </button>
            {r.step < ETAPAS.length - 1 ? (
              <button className="btn p" type="button" onClick={() => irPara(r.step + 1)}>
                <span className="longo">Continuar para {etapas[r.step + 1].n}</span>
                <span className="curto">Continuar</span>
              </button>
            ) : (
              <button
                className="btn p"
                type="button"
                disabled={(visao.pendencias || []).some((p) => p.bloqueia) || envio?.texto === "Enviando…" || !!conflito}
                title={(visao.pendencias || []).some((p) => p.bloqueia) ? "Complete o que falta para enviar." : undefined}
                onClick={() => void enviar()}
              >
                <span className="longo">Enviar para a {quem}</span>
                <span className="curto">Enviar</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Quadro da rubrica. Ao soltar o dedo, manda a imagem como arquivo "rubrica". "Limpar assinatura"
 * (08/12/2026) cancela o envio que estava para sair, para um quadro limpo nunca virar assinatura,
 * e quadro sem traço não é enviado.
 */
function Rubrica({ temRubrica, estado, onPronta }: { temRubrica: boolean; estado?: string; onPronta: (arquivos: FileList) => void }) {
  const tela = useRef<HTMLCanvasElement>(null);
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tracos = useRef(0);
  const avisar = useRef(onPronta);
  avisar.current = onPronta;
  const [limpo, setLimpo] = useState(false);

  const preparar = useCallback(() => {
    const c = tela.current;
    if (!c) return null;
    const caixa = c.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    c.width = caixa.width * dpr;
    c.height = caixa.height * dpr;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    ctx.scale(dpr, dpr);
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0B1F3A";
    return ctx;
  }, []);
  const ctxAtual = useRef<CanvasRenderingContext2D | null>(null);

  function limpar() {
    if (espera.current) clearTimeout(espera.current);
    espera.current = null;
    tracos.current = 0;
    ctxAtual.current = preparar();
    setLimpo(true);
  }

  useEffect(() => {
    const c = tela.current;
    ctxAtual.current = preparar();
    if (!c || !ctxAtual.current) return;
    let desenhando = false;
    const ponto = (e: PointerEvent) => {
      const b = c.getBoundingClientRect();
      return [e.clientX - b.left, e.clientY - b.top] as const;
    };
    const desce = (e: PointerEvent) => {
      const ctx = ctxAtual.current;
      if (!ctx) return;
      desenhando = true;
      c.setPointerCapture(e.pointerId);
      const [x, y] = ponto(e);
      ctx.beginPath();
      ctx.moveTo(x, y);
      if (espera.current) clearTimeout(espera.current);
    };
    const move = (e: PointerEvent) => {
      const ctx = ctxAtual.current;
      if (!desenhando || !ctx) return;
      const [x, y] = ponto(e);
      ctx.lineTo(x, y);
      ctx.stroke();
      tracos.current++;
    };
    const sobe = () => {
      if (!desenhando) return;
      desenhando = false;
      if (!tracos.current) return;
      setLimpo(false);
      // Espera a pessoa terminar a rubrica (vários traços) antes de mandar.
      espera.current = setTimeout(() => {
        espera.current = null;
        if (!tracos.current) return;
        c.toBlob((blob) => {
          if (!blob || !tracos.current) return;
          const dt = new DataTransfer();
          dt.items.add(new File([blob], "rubrica.png", { type: "image/png" }));
          avisar.current(dt.files);
        }, "image/png");
      }, 1200);
    };
    c.addEventListener("pointerdown", desce);
    c.addEventListener("pointermove", move);
    c.addEventListener("pointerup", sobe);
    c.addEventListener("pointercancel", sobe);
    return () => {
      c.removeEventListener("pointerdown", desce);
      c.removeEventListener("pointermove", move);
      c.removeEventListener("pointerup", sobe);
      c.removeEventListener("pointercancel", sobe);
      if (espera.current) clearTimeout(espera.current);
    };
  }, [preparar]);

  return (
    <div className="q">
      <div className="sig-caixa">
        <canvas className="sig" ref={tela} aria-label="Quadro para assinatura" />
        <button className="btn s sig-limpar" type="button" onClick={limpar}>
          Limpar assinatura
        </button>
      </div>
      <span className="hint" role="status">
        {estado ||
          (limpo
            ? temRubrica
              ? "Quadro limpo. Assine de novo. Até lá, vale a assinatura anterior."
              : "Quadro limpo. Assine de novo."
            : temRubrica
              ? "Assinatura recebida. Para trocar, clique em Limpar assinatura e assine de novo."
              : "")}
      </span>
    </div>
  );
}

/** Campo único de aparelho: a cliente digita o nome ou o registro e escolhe na lista da Anvisa. */
function BuscaAparelho({ api, onEscolher, onDigitado }: { api: string; onEscolher: (a: AchadoAnvisa) => void; onDigitado: (texto: string) => void }) {
  const [termo, setTermo] = useState("");
  const [achados, setAchados] = useState<AchadoAnvisa[]>([]);
  const [estado, setEstado] = useState<"" | "buscando" | "pronto" | "fora">("");
  const [aproximado, setAproximado] = useState(false);
  const [aberta, setAberta] = useState(false);
  const [marcado, setMarcado] = useState(0);
  const campo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = termo.trim();
    if (t.length < 3) {
      setAchados([]);
      setEstado("");
      return;
    }
    setEstado("buscando");
    const ctl = new AbortController();
    const espera = setTimeout(async () => {
      try {
        const res = await fetch(`${api}/aparelhos?q=${encodeURIComponent(t)}`, { signal: ctl.signal, cache: "no-store" });
        const d = await res.json().catch(() => ({}));
        setAchados(Array.isArray(d.aparelhos) ? d.aparelhos : []);
        setAproximado(d.aproximado === true);
        setEstado(d.indisponivel || !res.ok ? "fora" : "pronto");
        setMarcado(0);
      } catch (e) {
        if (!(e instanceof DOMException && e.name === "AbortError")) setEstado("fora");
      }
    }, 300);
    return () => {
      clearTimeout(espera);
      ctl.abort();
    };
  }, [termo, api]);

  const t = termo.trim();
  const opcoes = [...achados.map((a) => ({ tipo: "anvisa" as const, a })), ...(t ? [{ tipo: "texto" as const, a: null }] : [])];

  function escolher(i: number) {
    const o = opcoes[i];
    if (!o) return;
    if (o.tipo === "anvisa" && o.a) onEscolher(o.a);
    else onDigitado(t);
    setTermo("");
    setAchados([]);
    setAberta(false);
    campo.current?.focus();
  }

  return (
    <div className="q busca">
      <label className="lb" htmlFor="busca-aparelho">Nome ou registro do aparelho</label>
      <span className="hint">Comece a digitar e escolha na lista. Os dados vêm da Anvisa.</span>
      <input
        id="busca-aparelho"
        ref={campo}
        type="text"
        autoComplete="off"
        role="combobox"
        aria-expanded={aberta && opcoes.length > 0}
        aria-controls="lista-aparelhos"
        value={termo}
        placeholder="Ex.: Ultraformer ou 80380269001"
        onChange={(e) => {
          setTermo(e.target.value);
          setAberta(true);
        }}
        onFocus={() => setAberta(true)}
        onBlur={() => setTimeout(() => setAberta(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setMarcado((m) => Math.min(m + 1, opcoes.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setMarcado((m) => Math.max(m - 1, 0));
          } else if (e.key === "Enter" && opcoes.length) {
            e.preventDefault();
            escolher(marcado);
          } else if (e.key === "Escape") setAberta(false);
        }}
      />
      {aberta && t.length >= 3 && (
        <ul className="lista" id="lista-aparelhos" role="listbox">
          {estado === "buscando" && achados.length === 0 && <li className="aviso">Buscando na Anvisa…</li>}
          {estado === "fora" && <li className="aviso">A busca na Anvisa está fora do ar agora. Adicione como você digitou.</li>}
          {estado === "pronto" && achados.length === 0 && <li className="aviso">Não achamos na Anvisa. Confira o nome ou adicione como você digitou.</li>}
          {estado === "pronto" && aproximado && achados.length > 0 && <li className="aviso">Não achamos exatamente &quot;{t}&quot;. Veja os parecidos:</li>}
          {opcoes.map((o, i) => (
            <li key={o.a ? `${o.a.registro}-${i}` : "texto"} role="option" aria-selected={i === marcado}>
              <button type="button" className={i === marcado ? "on" : ""} onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setMarcado(i)} onClick={() => escolher(i)}>
                {o.a ? (
                  <>
                    <b>{o.a.nome}</b>
                    <small>
                      Registro {o.a.registro}
                      {o.a.empresa ? ` · ${o.a.empresa}` : ""}
                      {o.a.tom === "ruim" ? ` · ${o.a.situacao}` : ""}
                    </small>
                  </>
                ) : (
                  <b className="mais">+ Adicionar &quot;{t}&quot; como está</b>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Campo do serviço: a cliente digita e escolhe na nossa lista, ou deixa o que
 * escreveu. Substitui o datalist, que no iPhone aparece pequeno e fora do padrão.
 */
function CampoServico({ id, valor, catalogo, onChange }: { id: string; valor: string; catalogo: string[]; onChange: (v: string) => void }) {
  const [aberta, setAberta] = useState(false);
  const [marcado, setMarcado] = useState(0);
  const t = semAcento(valor);
  const opcoes = t ? catalogo.filter((c) => semAcento(c).includes(t) && semAcento(c) !== t).slice(0, 8) : [];
  const vago = valor.trim() ? servicoVago(valor) : null;
  const lista = `${id}-lista`;

  function escolher(i: number) {
    const o = opcoes[i];
    if (!o) return;
    onChange(o);
    setAberta(false);
  }

  return (
    <div className="q busca">
      <label className="lb" htmlFor={id}>Serviço<Req /></label>
      <input
        id={id}
        type="text"
        autoComplete="off"
        role="combobox"
        aria-expanded={aberta && opcoes.length > 0}
        aria-controls={lista}
        aria-autocomplete="list"
        value={valor}
        placeholder="Comece a digitar: micro, toxina, limpeza..."
        onChange={(e) => {
          onChange(e.target.value);
          setAberta(true);
          setMarcado(0);
        }}
        onFocus={() => setAberta(true)}
        onBlur={() => setTimeout(() => setAberta(false), 150)}
        onKeyDown={(e) => {
          if (!aberta || !opcoes.length) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setMarcado((m) => Math.min(m + 1, opcoes.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setMarcado((m) => Math.max(m - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            escolher(marcado);
          } else if (e.key === "Escape") setAberta(false);
        }}
      />
      {aberta && opcoes.length > 0 && (
        <ul className="lista" id={lista} role="listbox">
          {opcoes.map((o, i) => (
            <li key={o} role="option" aria-selected={i === marcado}>
              <button type="button" className={i === marcado ? "on" : ""} onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setMarcado(i)} onClick={() => escolher(i)}>
                <b>{o}</b>
              </button>
            </li>
          ))}
        </ul>
      )}
      {vago ? (
        <p className="note w">&quot;{valor.trim()}&quot; é muito geral. {vago}</p>
      ) : (
        <span className="hint" style={{ marginTop: 6 }}>
          Escolha da lista ou digite o nome.
        </span>
      )}
    </div>
  );
}

/**
 * Formulário enviado. Nas 24 h seguintes, "Editar envio" reabre só com o link.
 * Depois, o link pode ter sido repassado: para corrigir, a cliente digita o CPF
 * da compra; o número vai só para o servidor conferir e sai da tela na hora.
 */
function FormularioEnviado({ api, quem, visao, onLiberado }: { api: string; quem: string; visao: Visao; onLiberado: (v: Visao) => void }) {
  const [abrir, setAbrir] = useState(false);
  const [cpf, setCpf] = useState("");
  const [msg, setMsg] = useState<{ texto: string; tom: "w" | "i" } | null>(null);
  const [conferindo, setConferindo] = useState(false);
  const bloqueado = visao.liberacao?.bloqueadoAte && new Date(visao.liberacao.bloqueadoAte).getTime() > Date.now();
  const livreAte = visao.liberacao?.livreAte ? new Date(visao.liberacao.livreAte) : null;
  const livre = !!livreAte && livreAte.getTime() > Date.now();

  async function conferir(corpo: { cpf?: string } = { cpf }) {
    setConferindo(true);
    setMsg(null);
    try {
      const res = await fetch(`${api}/liberar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(corpo),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok) {
        onLiberado(d as Visao);
        return;
      }
      const resto = typeof d.restantes === "number" ? ` ${d.restantes === 1 ? "Resta 1 tentativa" : `Restam ${d.restantes} tentativas`} antes de travar por 24 horas.` : "";
      setMsg({ texto: `${d.error || "Não conseguimos conferir agora. Tente de novo."}${resto}`, tom: "w" });
    } catch {
      setMsg({ texto: "Não conseguimos conferir agora. Tente de novo.", tom: "w" });
    } finally {
      setCpf("");
      setConferindo(false);
    }
  }

  return (
    <div className="fp">
      <main className="shell center">
        <h2>Recebemos seu formulário</h2>
        <p className="help" style={{ marginTop: 12 }}>
          {visao.enviadoEm ? `Enviado em ${new Date(visao.enviadoEm).toLocaleString("pt-BR")}. ` : ""}
          Em até 2 dias úteis você recebe o planejamento da sua pasta.
        </p>
        {livre ? (
          <>
            <p className="help" style={{ marginTop: 12 }}>
              Você pode editar até {livreAte!.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} às{" "}
              {livreAte!.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}. Depois disso, pedimos o CPF de quem comprou.
            </p>
            <button className="btn p" type="button" style={{ marginTop: 20 }} disabled={conferindo} onClick={() => void conferir({})}>
              {conferindo ? "Abrindo…" : "Editar envio"}
            </button>
            {msg && <p className={`note ${msg.tom}`} style={{ marginTop: 12 }}>{msg.texto}</p>}
          </>
        ) : !abrir ? (
          <button className="btn s" type="button" style={{ marginTop: 20 }} onClick={() => setAbrir(true)}>
            Quero corrigir algo
          </button>
        ) : !visao.liberacao?.comCpf ? (
          <p className="note i" style={{ marginTop: 20 }}>Para corrigir, fale com a {quem} pelo {CONTATO}.</p>
        ) : bloqueado ? (
          <p className="note w" style={{ marginTop: 20 }}>Muitas tentativas com CPF errado. Tente de novo amanhã ou fale com a {quem} pelo {CONTATO}.</p>
        ) : (
          <form
            className="q"
            style={{ marginTop: 20, textAlign: "left" }}
            onSubmit={(e) => {
              e.preventDefault();
              if (!conferindo) void conferir();
            }}
          >
            <label className="lb" htmlFor="cpf-liberar">Digite o CPF de quem comprou</label>
            <span className="hint">Por segurança, só quem comprou corrige depois de enviar. O CPF digitado aqui serve só para conferir.</span>
            <div className="row">
              <input
                id="cpf-liberar"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                maxLength={14}
                placeholder="000.000.000-00"
                value={cpf}
                onChange={(e) => setCpf(e.target.value.replace(/[^\d.\-]/g, ""))}
              />
              <button className="btn p" type="submit" disabled={conferindo || cpf.replace(/\D/g, "").length !== 11}>
                {conferindo ? "Conferindo…" : "Liberar para corrigir"}
              </button>
            </div>
            {msg && <p className={`note ${msg.tom}`}>{msg.texto}</p>}
          </form>
        )}
      </main>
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
