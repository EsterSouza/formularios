/**
 * Gera as imagens de prévia (1200x630) que aparecem quando um link público é enviado no WhatsApp,
 * no Instagram ou no e-mail. Saem em public/compartilhar/<arquivo>.jpg.
 *
 * Roda na máquina da Ester, com o Edge instalado: node scripts/imagens-de-compartilhamento.mjs
 * As fotos vêm das páginas de venda (lps-10243) e o logo e as fontes, do PastaVISA.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const LPS = "C:/Saas/lps-10243";
const MARCA = "C:/Saas/PASTAVISA/public/brand";
const SAIDA = path.join(process.cwd(), "public", "compartilhar");

const PESSOAS = {
  ester: { nome: "Ester Caiafa", foto: `${LPS}/lp-vistoria/public/images/ester-retrato.webp`, foco: "50% 30%" },
  ana: { nome: "Ana Roberta", foto: `${LPS}/lp-vistoria-alimentos/public/images/ana-retrato.webp`, foco: "50% 20%" },
};

const FOTOS_E_DOCUMENTOS = "Responda pelo celular ou computador e envie fotos e documentos no próprio formulário.";
const ANTES_DA_VISTORIA = "Responda antes da vistoria e envie fotos e documentos no próprio formulário.";
const SETE_ITENS = "Responda sobre os 7 itens que a fiscalização confere no seu serviço.";

/** Uma imagem por link público. `geral` vale para os links individuais sem consultora conhecida. */
export const IMAGENS = [
  { arquivo: "geral", titulo: "Responda o seu formulário", texto: FOTOS_E_DOCUMENTOS },
  { arquivo: "pasta", quem: "ester", titulo: "Pasta Sanitária Personalizada", texto: FOTOS_E_DOCUMENTOS },
  { arquivo: "pasta-alimentacao", quem: "ana", titulo: "Pasta Personalizada de Alimentação", texto: FOTOS_E_DOCUMENTOS },
  { arquivo: "vistoria", quem: "ester", titulo: "Diagnóstico da Vistoria", texto: ANTES_DA_VISTORIA },
  { arquivo: "consultoria-360", quem: "ester", titulo: "Diagnóstico da Consultoria 360º", texto: ANTES_DA_VISTORIA.replace("da vistoria", "da consultoria") },
  { arquivo: "vistoria-alimentacao", quem: "ana", titulo: "Diagnóstico da Vistoria de Alimentação", texto: ANTES_DA_VISTORIA },
  { arquivo: "farmacia", titulo: "Triagem farmacêutica", texto: "Responda para a consultora farmacêutica parceira preparar a sua proposta." },
  { arquivo: "diagnostico", quem: "ester", titulo: "Diagnóstico sanitário", texto: SETE_ITENS },
  { arquivo: "diagnostico-alimentacao", quem: "ana", titulo: "Diagnóstico sanitário de alimentação", texto: SETE_ITENS },
];

const url = (f) => pathToFileURL(f).href;

function html({ titulo, texto, quem }) {
  const p = quem && PESSOAS[quem];
  const lado = p
    ? `<div class="foto" style="background-image:url('${url(p.foto)}');background-position:${p.foco}"></div>`
    : `<div class="marca"><img src="${url(`${MARCA}/treinavisa-logo-on-light.png`)}" alt=""></div>`;
  const assinatura = p ? `<div class="quem"><b>${p.nome}</b><span>Consultora sanitária</span></div>` : "";
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><style>
@font-face{font-family:Sora;font-weight:600;src:url('${url(`${MARCA}/fonts/Sora-SemiBold.ttf`)}')}
@font-face{font-family:Source;font-weight:400;src:url('${url(`${MARCA}/fonts/SourceSans3-Regular.ttf`)}')}
@font-face{font-family:Source;font-weight:600;src:url('${url(`${MARCA}/fonts/SourceSans3-SemiBold.ttf`)}')}
*{box-sizing:border-box;margin:0}
html,body{width:1200px;height:630px;overflow:hidden}
body{display:flex;font-family:Source,sans-serif;background:#F3F7FD}
.texto{width:680px;height:630px;background:#244A9B;color:#fff;padding:44px 56px 48px;display:flex;flex-direction:column}
.logo{height:84px;overflow:hidden;margin-left:-14px}
.logo img{width:290px;margin-top:-76px}
.meio{margin-top:auto;margin-bottom:auto}
.selo{display:inline-block;background:#fff;color:#244A9B;font:600 20px Source,sans-serif;letter-spacing:.08em;text-transform:uppercase;padding:6px 14px;border-radius:6px}
h1{font:600 58px/1.08 Sora,sans-serif;letter-spacing:-.02em;margin-top:22px}
p{font-size:27px;line-height:1.35;color:#DCE6F7;margin-top:22px}
.pe{display:flex;align-items:center;gap:22px}
.botao{background:#E2408C;color:#fff;font:600 27px Source,sans-serif;padding:17px 30px;border-radius:12px}
.quem{display:flex;flex-direction:column;font-size:21px;line-height:1.2;color:#DCE6F7}
.quem b{color:#fff;font-weight:600;font-size:24px}
.foto{flex:1;background-size:cover;border-left:14px solid #E2408C}
.marca{flex:1;display:flex;align-items:center;justify-content:center;border-left:14px solid #E2408C}
.marca img{width:440px}
</style><body>
<div class="texto">
  ${p ? `<div class="logo"><img src="${url(`${MARCA}/treinavisa-logo-on-dark.png`)}" alt=""></div>` : ""}
  <div class="meio"><span class="selo">Formulário</span><h1>${titulo}</h1><p>${texto}</p></div>
  <div class="pe"><span class="botao">Preencher agora</span>${assinatura}</div>
</div>${lado}</body></html>`;
}

function gerar() {
  fs.mkdirSync(SAIDA, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "compartilhar-"));
  // Com um nome no fim do comando, gera só aquela imagem.
  const so = process.argv[2];
  for (const img of IMAGENS.filter((i) => !so || i.arquivo === so)) {
    const pagina = path.join(tmp, `${img.arquivo}.html`);
    const png = path.join(tmp, `${img.arquivo}.png`);
    fs.writeFileSync(pagina, html(img));
    execFileSync(EDGE, [
      "--headless=new", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files",
      `--user-data-dir=${path.join(tmp, "perfil")}`, "--window-size=1200,630",
      "--virtual-time-budget=4000", `--screenshot=${png}`, url(pagina),
    ], { stdio: "ignore" });
    const jpg = path.join(SAIDA, `${img.arquivo}.jpg`);
    // JPEG em qualidade 88: a prévia do WhatsApp falha com imagem grande.
    execFileSync("powershell", ["-NoProfile", "-Command", `
Add-Type -AssemblyName System.Drawing
$i=[System.Drawing.Image]::FromFile('${png}')
$c=[System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders()|?{$_.MimeType -eq 'image/jpeg'}
$p=New-Object System.Drawing.Imaging.EncoderParameters 1
$p.Param[0]=New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality,[long]88)
$i.Save('${jpg}',$c,$p);$i.Dispose()`]);
    console.log(`${img.arquivo}.jpg  ${Math.round(fs.statSync(jpg).size / 1024)} KB`);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
}

gerar();
