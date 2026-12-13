// Validação da sessão "por hora": depois de validar a sessão no servidor de Auth, o servidor grava um
// cookie assinado (HMAC-SHA256 com um segredo só do servidor), preso ao id do usuário e à hora.
// Cookie falso, de outro usuário ou vencido não vale. Usa só Web Crypto, então roda no middleware
// (Edge) e nas páginas (Node). Sem segredo configurado não há atalho: valida sempre.

export const COOKIE_VALIDACAO = "smartads_val";
export const VALIDADE_MS = 60 * 60 * 1000;

async function assinar(texto: string): Promise<string | null> {
  const segredo = process.env.SMARTADS_COOKIE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!segredo) return null;
  const chave = await crypto.subtle.importKey("raw", new TextEncoder().encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", chave, new TextEncoder().encode(texto)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Comparação que não para no primeiro caractere diferente. */
function iguais(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function emitirValidacao(usuarioId: string): Promise<string | null> {
  const ts = String(Date.now());
  const sig = await assinar(`${usuarioId}.${ts}`);
  return sig ? `${ts}.${sig}` : null;
}

export async function validacaoVale(valor: string | undefined, usuarioId: string): Promise<boolean> {
  if (!valor) return false;
  const [ts, sig] = valor.split(".");
  const quando = Number(ts);
  if (!sig || !Number.isFinite(quando) || Date.now() - quando > VALIDADE_MS || quando > Date.now() + 60_000) return false;
  const esperado = await assinar(`${usuarioId}.${ts}`);
  return esperado !== null && iguais(esperado, sig);
}
