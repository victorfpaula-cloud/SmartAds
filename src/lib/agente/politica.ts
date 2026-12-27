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

const UUID36 = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

/** O que um agente pode chamar, mesmo com chave TOTAL: uma lista de permissões (não de proibições),
 * para uma rota nova do app nascer fechada para agentes. Fora daqui: gerenciar chaves e usuários,
 * login e conexão com a Meta, cadastrar contas, empresas e clientes, teto mensal, aportes e metas,
 * envio de e-mails e relatórios em lote, regras da rede, sugestões. */
const PERMITIDAS_TOTAL: Array<[RegExp, string[]]> = [
  [/^\/api\/agente(\/.*)?$/, ["GET"]],
  [/^\/api\/mcp$/, ["POST"]],
  [/^\/api\/campanhas$/, ["POST"]],
  [/^\/api\/campanhas\/status$/, ["GET"]],
  [/^\/api\/campanhas\/posts-usados$/, ["GET"]],
  [/^\/api\/campanhas\/acao$/, ["POST"]],
  [/^\/api\/resultado-24h$/, ["GET"]],
  [/^\/api\/publicos$/, ["GET", "POST"]],
  [/^\/api\/meta\/posts-instagram$/, ["GET"]],
  [new RegExp(`^/api/contas-meta/${UUID36}/boost-automatico$`, "i"), ["GET", "PATCH"]],
  [new RegExp(`^/api/contas-meta/${UUID36}/orcamento-mensal$`, "i"), ["PATCH"]],
  [new RegExp(`^/api/contas-meta/${UUID36}/administrada$`, "i"), ["PATCH"]],
  [/^\/api\/delivery$/, ["POST"]],
  [/^\/api\/ciclo-recarga$/, ["PATCH"]],
  [/^\/api\/financeiro\/atualizar$/, ["POST"]],
  [/^\/api\/analise-trafego$/, ["POST"]],
  [/^\/api\/anotacoes$/, ["GET", "POST"]],
  [/^\/api\/unidade-eventos$/, ["GET", "POST"]],
];

export const normalizar = (caminho: string) => caminho.replace(/\/{2,}/g, "/").replace(/\/+$/, "") || "/";
const sob = (caminho: string, base: string) => caminho === base || caminho.startsWith(base + "/");

/** Fora da lista de permissões do agente? */
export function caminhoBloqueadoParaAgente(metodo: string, caminho: string): boolean {
  const c = normalizar(caminho);
  const m = metodo.toUpperCase();
  return !PERMITIDAS_TOTAL.some(([re, metodos]) => re.test(c) && metodos.includes(m));
}

const LEITURA_PERMITIDA = [
  /^\/api\/campanhas\/status$/,
  /^\/api\/campanhas\/posts-usados$/,
  /^\/api\/resultado-24h$/,
  /^\/api\/publicos$/,
  /^\/api\/meta\/posts-instagram$/,
  /^\/api\/contas-meta\/[0-9a-f-]{36}\/boost-automatico$/i,
  /^\/api\/anotacoes$/,
  /^\/api\/unidade-eventos$/,
];

export type Decisao = { ok: true } | { ok: false; status: 403; erro: string };

export function decidirAcesso(escopo: EscopoAgente, metodo: string, caminho: string): Decisao {
  const m = metodo.toUpperCase();
  const c = normalizar(caminho);
  if (caminhoBloqueadoParaAgente(m, c)) return { ok: false, status: 403, erro: "Esta ação não é liberada para agentes." };
  if (escopo === "total") return { ok: true };
  // Só leitura: consultas em /api/agente/*, as rotas GET de consulta que as ferramentas de leitura do
  // MCP usam, e o próprio MCP (que esconde as ferramentas de escrita).
  if (m === "GET" && (sob(c, "/api/agente") || LEITURA_PERMITIDA.some((r) => r.test(c)))) return { ok: true };
  if (sob(c, "/api/mcp")) return { ok: true };
  return { ok: false, status: 403, erro: "Chave de só leitura: use as consultas em /api/agente." };
}
