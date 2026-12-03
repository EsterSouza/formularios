/** Caminho interno seguro para voltar depois do login; qualquer outra coisa vira "/formularios". */
export function safeNextPath(value: string | null | undefined): string {
  if (!value?.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/formularios";
  try {
    const base = new URL("https://formularios.local");
    const target = new URL(value, base);
    return target.origin === base.origin ? `${target.pathname}${target.search}${target.hash}` : "/formularios";
  } catch {
    return "/formularios";
  }
}
