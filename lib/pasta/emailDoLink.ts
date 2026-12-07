/**
 * E-mail que leva o link da Pasta Personalizada à cliente (07/12/2026). Mesmo visual dos modelos
 * de e-mail da Ester no PastaVISA; o painel copia o HTML pronto para colar no Gmail. A logo vem de
 * /compartilhar, que abre sem login: o Gmail não mostra imagem embutida em data:.
 * Os itens de "Separe antes de começar" repetem o que o formulário pede; mudou lá, muda aqui.
 */

export const ASSUNTO_EMAIL_DO_LINK = "Formulário da Pasta Sanitária Personalizada";

const esc = (v: string) =>
  v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const FONTE = "font-family:Arial,Helvetica,sans-serif;";
const SERIFA = "font-family:Georgia,'Times New Roman',serif;";
const ROTULO = `${FONTE}font-size:10px;letter-spacing:2.4px;text-transform:uppercase;font-weight:bold;`;
const PARAGRAFO = `${FONTE}font-size:15px;line-height:1.62;color:#16203C;`;

const SEPARAR: Array<[string, string]> = [
  ["CPF de quem fez a compra", ", para confirmar que é você."],
  ["CNPJ do estabelecimento", ". Puxaremos os outros dados direto da Receita Federal."],
  ["Logo da empresa", " em boa qualidade, de preferência PNG."],
  ["Fotos de todos os ambientes", ". Usaremos as fotos para descrever o seu espaço nos documentos."],
  ["Nome e função de cada pessoa da equipe", "."],
  ["Serviços que você oferece", " e os aparelhos que usa."],
];

function itemDaLista([forte, resto]: [string, string], ultimo: boolean): string {
  const fim = ultimo ? "" : "padding-bottom:8px;";
  return `<tr><td valign="top" width="18" style="${FONTE}font-size:14px;line-height:1.6;color:#4A6ED2;font-weight:bold;${fim}">&bull;</td>
<td style="${FONTE}font-size:14px;line-height:1.6;color:#16203C;${fim}"><strong>${forte}</strong>${resto}</td></tr>`;
}

export function emailDoLink({ saudacao, nome, link, origem }: { saudacao: string; nome: string; link: string; origem: string }): string {
  const s = esc(saudacao.trim() || "Prezada");
  const n = esc(nome.trim() || "[nome da cliente]");
  const l = esc(link.trim() || "#");
  const lista = SEPARAR.map((item, i) => itemDaLista(item, i === SEPARAR.length - 1)).join("\n");

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${ASSUNTO_EMAIL_DO_LINK} · TreinaVISA</title>
</head>
<body style="margin:0;padding:0;background-color:#EEF1F7;">
<div style="display:none;font-size:1px;color:#EEF1F7;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">Preencha o formulário para começarmos a sua Pasta Sanitária Personalizada.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#EEF1F7" style="background-color:#EEF1F7;padding:24px 10px;">
<tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;background-color:#ffffff;border:1px solid #DDE3F0;border-radius:10px;">

  <tr>
    <td align="center" bgcolor="#0A1638" style="background-color:#0A1638;padding:34px 30px 28px;border-radius:9px 9px 0 0;">
      <img src="${esc(origem)}/compartilhar/logo-treinavisa.png" alt="TreinaVISA" width="300" style="display:block;width:300px;max-width:80%;height:auto;border:0;outline:none;text-decoration:none;">
      <div style="${FONTE}font-size:10px;letter-spacing:2px;color:#9DB4EE;padding-top:12px;">Consultoria Sanitária &amp; Treinamentos</div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:20px;">
        <tr><td align="center" style="border-top:1px solid rgba(157,180,238,0.3);padding-top:18px;${FONTE}font-size:10px;letter-spacing:3px;text-transform:uppercase;color:#9DB4EE;font-weight:bold;">Formulário da Pasta Personalizada</td></tr>
      </table>
    </td>
  </tr>

  <tr>
    <td style="padding:34px 34px 0;">
      <h1 style="margin:0 0 20px;${SERIFA}font-size:27px;line-height:1.25;color:#0A1638;font-weight:bold;">Vamos começar a sua pasta sanitária.</h1>
      <p style="margin:0 0 15px;${PARAGRAFO}">${s} <strong>${n}</strong>,</p>
      <p style="margin:0 0 15px;${PARAGRAFO}">Agradecemos por escolher a nossa <strong>Pasta Sanitária Personalizada</strong>.</p>
      <p style="margin:0 0 26px;${PARAGRAFO}">O primeiro passo é o formulário abaixo. Com as suas respostas, vamos montar cada documento de acordo com a rotina do seu espaço.</p>
    </td>
  </tr>

  <tr>
    <td style="padding:0 34px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0A1638" style="background-color:#0A1638;border-radius:8px;">
        <tr><td style="padding:26px;">
          <div style="${ROTULO}color:#9DB4EE;padding-bottom:14px;">1. Preencha o formulário</div>
          <h2 style="margin:0 0 10px;${SERIFA}font-size:20px;color:#ffffff;font-weight:bold;">Conte como funciona o seu espaço</h2>
          <p style="margin:0 0 18px;${FONTE}font-size:14px;line-height:1.6;color:#9DB4EE;">Responda pelo computador ou pelo celular. Precisa parar no meio? Clique em <strong style="color:#ffffff;">Salvar e continuar depois</strong> e suas respostas ficam guardadas. No final, leia os termos e assine para enviar.</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
            <td align="center" bgcolor="#4A6ED2" style="background-color:#4A6ED2;border-radius:6px;">
              <a href="${l}" target="_blank" style="display:block;padding:15px 18px;${FONTE}font-size:14px;font-weight:bold;color:#ffffff;text-decoration:none;letter-spacing:0.4px;">Clique aqui e abra o formulário</a>
            </td></tr>
          </table>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:16px;border-top:1px solid rgba(157,180,238,0.25);">
            <tr><td style="padding-top:16px;${FONTE}font-size:13px;line-height:1.6;color:#9DB4EE;">Este link é só seu. Não compartilhe com outras pessoas.</td></tr>
          </table>
        </td></tr>
      </table>
    </td>
  </tr>

  <tr>
    <td style="padding:22px 34px 0;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#E8EEFB" style="background-color:#E8EEFB;border-left:4px solid #4A6ED2;">
        <tr><td style="padding:22px 26px;">
          <div style="${ROTULO}color:#0A1638;padding-bottom:14px;">2. Separe antes de começar</div>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${lista}
          </table>
          <p style="margin:16px 0 0;${FONTE}font-size:14px;line-height:1.6;color:#16203C;">Não tem alguma informação? Marque <strong>Não tenho essa informação</strong> e siga em frente.</p>
        </td></tr>
      </table>
    </td>
  </tr>

  <tr>
    <td style="padding:22px 34px 0;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F4F6FA" style="background-color:#F4F6FA;border:1px solid #DDE3F0;border-radius:8px;">
        <tr><td style="padding:26px;">
          <div style="${ROTULO}color:#4E5975;padding-bottom:12px;">3. Depois do envio</div>
          <h2 style="margin:0 0 10px;${SERIFA}font-size:19px;color:#0A1638;font-weight:bold;">Você recebe o planejamento em até 2 dias úteis</h2>
          <p style="margin:0;${FONTE}font-size:14px;line-height:1.6;color:#4E5975;">Vamos analisar as suas respostas e enviar o planejamento da sua pasta por e-mail.</p>
        </td></tr>
      </table>
    </td>
  </tr>

  <tr>
    <td style="padding:30px 34px 34px;">
      <p style="margin:0 0 22px;${PARAGRAFO}">Ficou com dúvida? Responda a este e-mail ou fale conosco pelo WhatsApp (21) 99339-7315.</p>
      <p style="margin:0 0 22px;${PARAGRAFO}">Atenciosamente,</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid #DDE3F0;">
        <tr><td style="padding-top:20px;">
          <div style="${SERIFA}font-size:20px;color:#0A1638;font-weight:bold;">Ester Caiafa</div>
          <div style="${FONTE}font-size:13px;color:#4E5975;padding-top:5px;line-height:1.65;">
            Enfermeira Sanitarista · Consultora Sanitária<br>
            TreinaVISA Hub de Educação Sanitária<br>
            (21) 99339-7315 · <a href="https://www.consultorasanitaria.com.br" style="color:#4A6ED2;text-decoration:none;">consultorasanitaria.com.br</a>
          </div>
        </td></tr>
      </table>
    </td>
  </tr>

  <tr>
    <td bgcolor="#F4F6FA" style="background-color:#F4F6FA;border-top:1px solid #DDE3F0;padding:22px 34px;border-radius:0 0 9px 9px;">
      <div style="${FONTE}font-size:11.5px;line-height:1.75;color:#4E5975;">
        <strong style="color:#0A1638;">HUB TREINAVISA SERVIÇOS LTDA</strong> · CNPJ 53.297.694/0001-37<br>
        Av. Embaixador Abelardo Bueno, 01, Edifício Lagoa 1, sala 153-D, Barra Olímpica, Rio de Janeiro<br>
        suporte@consultorasanitaria.com.br · (21) 99339-7315
      </div>
    </td>
  </tr>
</table>
<div style="${FONTE}font-size:11px;color:#9AA3B8;padding-top:16px;">Mensagem confidencial destinada a ${n}.</div>
</td></tr>
</table>
</body>
</html>`;
}
