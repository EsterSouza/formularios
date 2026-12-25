#!/usr/bin/env node
/**
 * Auditoria da fronteira pública do app Formulários (adaptada do PastaVISA, PV-012).
 *
 * Quem acrescenta um caminho ao `isPublicPath` abre o app para a internet sem que nenhum teste de
 * unidade reclame. Este script torna essa abertura um ato deliberado: a lista abaixo tem de ser
 * editada junto. Também confere que cada rota interna chama `requireAdmin`, que cada rota pública
 * da pasta confere o token e o limite, o vocabulário do que a cliente lê e o .gitignore de um
 * repositório público.
 *
 * Roda sem servidor e sem segredo: `npm run check:public-boundary`.
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const root = process.cwd();
let falhas = 0;
const ok = (m) => console.log(`OK   ${m}`);
const falha = (m, d) => {
  console.error(`FAIL ${m}`);
  if (d) console.error(`     ${d}`);
  falhas += 1;
};
const ler = (f) => fs.readFileSync(path.join(root, f), "utf8");
function walk(dir, filtro) {
  const full = path.join(root, dir);
  if (!fs.existsSync(full)) return [];
  return fs.readdirSync(full, { withFileTypes: true }).flatMap((e) => {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) return walk(rel, filtro);
    return e.isFile() && filtro(e.name) ? [rel] : [];
  });
}
const fonte = (n) => /\.(ts|tsx|mjs|js)$/.test(n);

// 1. Superfície pública declarada. Cada linha responde sem sessão.
const PUBLICO = [
  "/",
  "/login",
  "/api/auth",
  // Motor genérico: tela e rotas pelo token do convite.
  "/f",
  "/api/f",
  // Pasta personalizada: tela e rotas pelo token (conferido em 3).
  "/formulario",
  "/pasta",
  "/api/formulario",
  // Link fixo: só POST, com limite (conferido em 3).
  "/api/pasta",
  // Link fixo da pasta de alimentação, da Ana: só a tela; o POST é /api/pasta.
  "/pasta-alimentacao",
  // Link fixo das triagens: tela e um POST com limite por IP e teto do dia.
  "/triagem",
  "/api/triagem",
  // Respostas das páginas de diagnóstico: um POST com segredo no cabeçalho (conferido em 3c).
  "/api/integracao/diagnostico",
  // Imagens de prévia dos links (arquivos estáticos em public/compartilhar).
  "/compartilhar",
  // Só fora de produção; a rota responde 404 em produção (conferido em 2).
  "/api/dev",
];
{
  const src = ler("lib/auth/authorization.ts");
  const ini = src.indexOf("export function isPublicPath");
  const corpo = src.slice(ini, src.indexOf("\n}", ini)).replace(/\/\/.*$/gm, "");
  const declarados = [...corpo.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  const extra = declarados.filter((d) => !PUBLICO.includes(d));
  const faltando = PUBLICO.filter((d) => !declarados.includes(d));
  if (extra.length) falha("isPublicPath expõe caminho que a fronteira não declara", `${extra.join(", ")}: se é intencional, acrescente em PUBLICO neste script.`);
  if (faltando.length) falha("a fronteira declara caminho que isPublicPath não tem mais", faltando.join(", "));
  if (!extra.length && !faltando.length) ok(`superfície pública inalterada (${PUBLICO.length} caminhos)`);
}

// 2. Rotas internas: toda rota fora da superfície pública chama requireAdmin em cada método.
{
  const problemas = [];
  for (const file of walk("app/api", (n) => n === "route.ts")) {
    const rota = "/" + path.dirname(file).split(path.sep).slice(1).join("/");
    const publica = PUBLICO.some((p) => p !== "/" && (rota === p || rota.startsWith(`${p}/`)));
    const src = ler(file);
    if (rota.startsWith("/api/dev")) {
      if (!/NODE_ENV === "production"/.test(src)) problemas.push(`${file}: rota de desenvolvimento sem trava de produção`);
      continue;
    }
    if (publica) continue;
    for (const corpo of src.split(/export async function /).slice(1)) {
      if (!/await requireAdmin\(\)/.test(corpo)) problemas.push(`${file} ${corpo.match(/^\w+/)?.[0]}: sem requireAdmin`);
    }
  }
  if (problemas.length) falha("rota interna sem a segunda tranca", problemas.join("; "));
  else ok("rotas internas chamam requireAdmin em cada método");
}

// 3. Pasta personalizada pública: só as rotas previstas, cada método com limite e token.
{
  const ACOES = { "route.ts": ["GET", "PUT"], "arquivo/route.ts": ["POST", "DELETE"], "enviar/route.ts": ["POST"], "aparelhos/route.ts": ["GET"], "liberar/route.ts": ["POST"], "cpf/route.ts": ["POST"] };
  const base = path.join("app", "api", "formulario", "[token]");
  const rotas = walk(path.join("app", "api", "formulario"), (n) => n === "route.ts");
  const esperadas = Object.keys(ACOES).map((r) => path.join(base, r));
  const problemas = rotas.filter((f) => !esperadas.includes(f)).map((f) => `rota pública não declarada: ${f}`);
  for (const [rel, metodos] of Object.entries(ACOES)) {
    const file = path.join(base, rel);
    if (!fs.existsSync(path.join(root, file))) {
      problemas.push(`${file} não existe`);
      continue;
    }
    const src = ler(file);
    const exportados = [...src.matchAll(/export async function (\w+)/g)].map((m) => m[1]);
    exportados.filter((m) => !metodos.includes(m)).forEach((m) => problemas.push(`${file}: método ${m} não previsto`));
    for (const corpo of src.split(/export async function /).slice(1)) {
      const nome = corpo.match(/^\w+/)?.[0];
      if (!/limitar\(req, "/.test(corpo)) problemas.push(`${file} ${nome}: sem limite de pedidos`);
      if (!/respostaPorToken\(params\.token\)/.test(corpo)) problemas.push(`${file} ${nome}: não confere o token`);
    }
  }
  // Link fixo: só cria, com limite; contar e procurar ficam em lib/pasta/fixo.ts.
  const fixo = path.join("app", "api", "pasta", "route.ts");
  if (!fs.existsSync(path.join(root, fixo))) problemas.push(`${fixo} não existe`);
  else {
    const src = ler(fixo);
    const metodos = [...src.matchAll(/export async function (\w+)/g)].map((m) => m[1]);
    if (metodos.join() !== "POST") problemas.push(`${fixo}: só POST é previsto (tem ${metodos.join(", ")})`);
    if (!/limitar\(req, "comecar"\)/.test(src)) problemas.push(`${fixo}: sem limite de pedidos`);
    if (/prisma\./.test(src)) problemas.push(`${fixo}: banco direto na rota`);
  }
  const extras = walk(path.join("app", "api", "pasta"), (n) => n === "route.ts").filter((f) => f !== fixo);
  extras.forEach((f) => problemas.push(`rota pública não declarada: ${f}`));
  for (const file of [...rotas, fixo, ...walk("lib/pasta", fonte)].filter((f) => fs.existsSync(path.join(root, f)))) {
    const src = ler(file);
    for (const m of src.matchAll(/prisma\.(\w+)\.(\w+)/g)) {
      if (rotas.includes(file) && /^(findMany|groupBy|aggregate|count|deleteMany|delete)$/.test(m[2])) problemas.push(`${file}: ${m[0]} (lista, conta ou apaga)`);
    }
    if (/\bconsole\.\w+\(/.test(src) && !file.endsWith(path.join("pasta", "acesso.ts"))) problemas.push(`${file}: console.* fora de logFormulario`);
  }
  if (problemas.length) falha("formulário público fora da regra", problemas.join("; "));
  else ok(`pasta pública: ${rotas.length} rotas com token e limite, sem listar nem apagar`);
}

// 3b. Link fixo das triagens: uma rota só, só POST, com limite por IP.
{
  const problemas = [];
  const esperada = path.join("app", "api", "triagem", "[link]", "route.ts");
  const rotas = walk(path.join("app", "api", "triagem"), (n) => n === "route.ts");
  rotas.filter((f) => f !== esperada).forEach((f) => problemas.push(`rota pública não declarada: ${f}`));
  if (!rotas.includes(esperada)) problemas.push(`${esperada} não existe`);
  else {
    const src = ler(esperada);
    const metodos = [...src.matchAll(/export async function (\w+)/g)].map((m) => m[1]);
    if (metodos.join() !== "POST") problemas.push(`${esperada}: só POST é previsto (tem ${metodos.join(", ")})`);
    if (!/limitar\(req, "triagem"/.test(src)) problemas.push(`${esperada}: sem limite de pedidos`);
    for (const m of src.matchAll(/prisma\.(\w+)\.(\w+)/g)) {
      if (/^(findMany|groupBy|aggregate|deleteMany|delete|update|updateMany)$/.test(m[2])) problemas.push(`${esperada}: ${m[0]} (lista, muda ou apaga)`);
    }
  }
  if (problemas.length) falha("link fixo da triagem fora da regra", problemas.join("; "));
  else ok("link fixo da triagem: só cria, com limite");
}

// 3c. Entrada das páginas de diagnóstico: um POST só, com limite e segredo antes de ler o corpo.
{
  const problemas = [];
  const esperada = path.join("app", "api", "integracao", "diagnostico", "route.ts");
  walk(path.join("app", "api", "integracao"), (n) => n === "route.ts").filter((f) => f !== esperada).forEach((f) => problemas.push(`rota não declarada: ${f}`));
  const src = ler(esperada);
  const metodos = [...src.matchAll(/export async function (\w+)/g)].map((m) => m[1]);
  if (metodos.join() !== "POST") problemas.push(`só POST é previsto (tem ${metodos.join(", ")})`);
  const ordem = ['limitar(req, "integracao-diagnostico"', "!segredoConfere(", "req.json()"].map((t) => src.indexOf(t));
  if (ordem.includes(-1) || ordem[0] > ordem[1] || ordem[1] > ordem[2]) problemas.push("limite, segredo e corpo fora de ordem");
  if (/prisma\./.test(src)) problemas.push("banco direto na rota");
  if (problemas.length) falha("entrada das páginas de diagnóstico fora da regra", problemas.join("; "));
  else ok("entrada das páginas de diagnóstico: só cria, com limite e segredo");
}

// 4. Vocabulário do que a cliente lê: sem IA, template, prompt, modelo de linguagem, travessão.
{
  const PROIBIDO = [
    [/\bintelig[eê]ncia artificial\b/i, "inteligência artificial"],
    [/\bmodelo de linguagem\b/i, "modelo de linguagem"],
    [/\btemplates?\b/i, "template"],
    [/\bprompts?\b/i, "prompt"],
    [/(^|[^A-Za-z])IA([^A-Za-z]|$)/, "IA"],
  ];
  const arquivos = [
    ...walk("app/api/formulario", fonte),
    ...walk("app/api/pasta", fonte),
    ...walk("app/formulario", fonte),
    ...walk("app/pasta", fonte),
    ...walk("app/f", fonte),
    ...walk("app/triagem", fonte),
    ...walk("app/api/triagem", fonte),
    ...walk("modelos", (n) => n.endsWith(".json")),
    "components/ComecarTriagem.tsx",
    ...walk("components/pasta", fonte),
    "components/Formulario.tsx",
    "lib/pasta/pendencias.ts",
    "lib/pasta/opcoes.ts",
    "lib/pasta/termos.ts",
  ];
  const achados = [];
  for (const file of arquivos) {
    const src = ler(file);
    for (const [re, nome] of PROIBIDO) if (re.test(src)) achados.push(`${file}: ${nome}`);
    // Travessão só vale em comentário; texto da cliente não leva.
    const semComentario = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    if (/—/.test(semComentario)) achados.push(`${file}: travessão`);
  }
  if (achados.length) falha("vocabulário proibido no que a cliente lê", achados.join("; "));
  else ok(`vocabulário da cliente limpo em ${arquivos.length} arquivos`);
}

// 5. Texto sem largura máxima em caracteres (regra da Ester).
{
  const achados = [...walk("app", (n) => /\.(css|tsx)$/.test(n)), ...walk("components", (n) => n.endsWith(".tsx"))].filter((f) =>
    /max-width\s*:\s*[\d.]+ch|maxWidth:\s*["'][\d.]+ch|max-w-\[[\d.]+ch\]|max-w-prose/.test(ler(f))
  );
  if (achados.length) falha("texto com largura máxima em caracteres", achados.join(", "));
  else ok("nenhum texto com largura máxima em ch");
}

// 6. Repositório público: o .gitignore segura segredo, banco e arquivo de cliente.
{
  const gi = ler(".gitignore").split(/\r?\n/);
  const faltam = [".env", "prisma/*.db", "storage/"].filter((l) => !gi.includes(l));
  if (faltam.length) falha(".gitignore sem proteção de repositório público", faltam.join(", "));
  else ok(".gitignore cobre .env, banco local e storage/");
  const nomes = [...walk("app", fonte), ...walk("lib", fonte), ...walk("components", fonte), ".env.example"]
    .map((f) => [f, ler(f).match(/NEXT_PUBLIC_\w*(SERVICE_ROLE|SECRET|SEGREDO|PASSWORD|PRIVATE|DATABASE)\w*/)?.[0]])
    .filter(([, m]) => m);
  if (nomes.length) falha("variável NEXT_PUBLIC_ com nome de segredo", nomes.map(([f, m]) => `${f}: ${m}`).join("; "));
  else ok("nenhuma variável NEXT_PUBLIC_ com nome de segredo");
}

if (falhas) {
  console.error(`\n${falhas} problema(s) na fronteira pública.`);
  process.exit(1);
}
console.log("\nFronteira pública conferida.");
