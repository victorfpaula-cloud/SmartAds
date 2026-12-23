/** Destino de um redirecionamento vindo da URL (?ir=): só caminho dentro do próprio app. Resolve o
 * endereço do mesmo jeito que o navegador e confere a origem: "/\site.com" e "/<tab>/site.com"
 * começam com "/" mas levam pra outro site. */
export function destinoSeguro(ir: string | null, padrao: string): string {
  if (!ir || !ir.startsWith("/")) return padrao;
  try {
    const base = "https://app.invalid";
    const alvo = new URL(ir, base);
    const destino = alvo.pathname + alvo.search + alvo.hash;
    // "/.//site.com" vira "//site.com" depois de normalizado: também levaria pra fora.
    return alvo.origin === base && !destino.startsWith("//") ? destino : padrao;
  } catch {
    return padrao;
  }
}
