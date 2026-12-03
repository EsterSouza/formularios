// Gera, na máquina da Ester, os segredos de produção do app Formulários (03/12/2026).
// Nada é gravado em disco nem enviado: o script só mostra o que colar no Supabase e na Vercel.
// Rodar UMA vez. Rodar de novo gera outros valores, e aí tudo tem de ser colado de novo.
import { randomBytes } from "node:crypto";

const novo = () => randomBytes(32).toString("base64url");
const senha = novo();
const segredo = novo();
const chave = novo();

const url =
  `postgresql://formularios_app.imywcumdngkzkeszvyxv:${senha}` +
  `@aws-1-sa-east-1.pooler.supabase.com:6543/postgres`;

console.log(`
1) SUPABASE > projeto pastavisa > SQL Editor. Cole e clique em Run:

alter role formularios_app with password '${senha}';

2) VERCEL > formularios > Settings > Environment Variables
   (Production e Preview, marcar Sensitive). Uma variável por vez:

DATABASE_URL
${url}

FORMULARIOS_SEGREDO
${segredo}

PASTAVISA_INTEGRACAO_CHAVE
${chave}

3) VERCEL > pasta-visa > Settings > Environment Variables (Production, Sensitive):

FORMULARIOS_INTEGRACAO_CHAVE
${chave}

Depois feche esta janela. Os valores não ficam guardados em lugar nenhum além da Vercel e do Supabase.
`);
