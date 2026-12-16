// Regras de acesso para agentes de IA (API + MCP). Funções puras, sem Node: rodam no middleware (Edge)
// e nos testes. A chave tem o formato "sa_" + 48 hex; no banco fica só o hash SHA-256.

export const PREFIXO_CHAVE = "sa_";
export type EscopoAgente = "leitura" | "total";

const CHAVE_VALIDA = /^sa_[0-9a-f]{48}$/;

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

export function gerarChave(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return PREFIXO_CHAVE + hex(bytes);
}

export async function hashChave(chave: string): Promise<string> {
  const dados = new TextEncoder().encode(chave);
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", dados)));
}

/** Chave vinda de "Authorization: Bearer sa_..." ou do cabeçalho "x-api-key". Só reconhece o formato
 * do agente; qualquer outro Bearer segue o fluxo normal (sessão do usuário). */
export function chaveDosCabecalhos(h: { get(nome: string): string | null }): string | null {
  const auth = h.get("authorization") ?? "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  const candidata = bearer.startsWith(PREFIXO_CHAVE) ? bearer : (h.get("x-api-key") ?? "").trim();
  return candidata.startsWith(PREFIXO_CHAVE) ? candidata : null;
}

export const formatoDeChaveValido = (chave: string) => CHAVE_VALIDA.test(chave);

/** Rotas que NUNCA aceitam chave de agente: gerenciar acessos, login/conexão com a Meta, cadastro de
 * contas, apagar/alterar empresas e clientes, e a aprovação de sugestões por e-mail. */
const SEMPRE_BLOQUEADAS = ["/api/admin", "/api/auth", "/api/meta/contas-disponiveis", "/api/sugestoes"];
const SO_LEITURA_PARA_AGENTE = ["/api/empresas", "/api/clientes"];

const sob = (caminho: string, base: string) => caminho === base || caminho.startsWith(base + "/");

export function caminhoBloqueadoParaAgente(metodo: string, caminho: string): boolean {
  const c = caminho.replace(/\/{2,}/g, "/").replace(/\/+$/, "") || "/";
  if (SEMPRE_BLOQUEADAS.some((b) => sob(c, b))) return true;
  // Cadastrar contas de anúncio (a raiz): só pela interface. As sub-rotas (boost, orçamento) liberam.
  if (c === "/api/contas-meta") return true;
  if (SO_LEITURA_PARA_AGENTE.some((b) => sob(c, b)) && metodo.toUpperCase() !== "GET") return true;
  return false;
}

const LEITURA_PERMITIDA = [
  /^\/api\/campanhas\/status$/,
  /^\/api\/resultado-24h$/,
  /^\/api\/publicos$/,
  /^\/api\/meta\/posts-instagram$/,
  /^\/api\/contas-meta\/[0-9a-f-]{36}\/boost-automatico$/i,
];

export type Decisao = { ok: true } | { ok: false; status: 403; erro: string };

export function decidirAcesso(escopo: EscopoAgente, metodo: string, caminho: string): Decisao {
  const m = metodo.toUpperCase();
  const c = caminho.replace(/\/{2,}/g, "/").replace(/\/+$/, "") || "/";
  if (caminhoBloqueadoParaAgente(m, c)) return { ok: false, status: 403, erro: "Esta ação não é liberada para agentes." };
  if (escopo === "total") return { ok: true };
  // Só leitura: consultas em /api/agente/*, as rotas GET de consulta que as ferramentas de leitura do
  // MCP usam, e o próprio MCP (que esconde as ferramentas de escrita).
  if (m === "GET" && (sob(c, "/api/agente") || LEITURA_PERMITIDA.some((r) => r.test(c)))) return { ok: true };
  if (sob(c, "/api/mcp")) return { ok: true };
  return { ok: false, status: 403, erro: "Chave de só leitura: use as consultas em /api/agente." };
}
