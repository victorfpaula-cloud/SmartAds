
/** Quem está logado e até onde pode ir. O papel mora no `app_metadata` do usuário do Supabase —
 * só o service role (a área /admin) consegue escrever ali, a pessoa não consegue se promover.
 * Usuário sem papel nenhum = administrador (o dono; todos os logins que já existiam). */
export interface Acesso {
  restrito: boolean;
  /** Empresas que um usuário restrito enxerga (vazio pro administrador, que vê todas). */
  empresas: string[];
  podeEditar: boolean;
  email: string | null;
}

/** APIs que um usuário restrito chama sem ter um ambiente aberto: abrir o ambiente e sair. */
const API_SEM_AMBIENTE = ["/api/ambiente", "/api/auth/logout"];

/** A API lê a empresa do cookie do ambiente (lerAmbiente) e, sem ele, responde sobre TODAS: pro usuário
 * restrito o cookie tem de existir e ser de uma empresa liberada. */
export function apiComAmbienteLiberado(caminho: string, ambiente: string | undefined, empresas: string[]): boolean {
  if (API_SEM_AMBIENTE.includes(caminho)) return true;
  if (!ambiente) return caminho === "/api/financeiro/atualizar"; // a própria rota limita às empresas da pessoa
  return empresas.includes(ambiente.toLowerCase());
}

/** Todo id (de empresa, conta, cliente...) dentro de um texto, em qualquer forma que o banco aceita: com
 * ou sem hífens, e com letras escritas como \u0061, que o JSON desfaz antes de a rota ler. Colado em outras
 * letras não é id: uma foto de fundo liso vai no corpo como milhares de "AAAA" e parecia ter centenas deles. */
const ID = /(?<![0-9a-z])(?:[0-9a-f]{4}-?){7}[0-9a-f]{4}(?![0-9a-z])/gi;
export function idsNoTexto(texto: string): string[] {
  const lido = texto
    .replace(/\\u([0-9a-f]{4})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\[bfnrt]/g, " "); // "\n" antes do id é quebra de linha, não a letra n
  return lido.match(ID) ?? [];
}

/** O endereço como o app entende ("contas%2Dmeta" é "contas-meta"); null quando não dá para ler. */
export function caminhoReal(caminho: string): string | null {
  try {
    return decodeURIComponent(caminho).replace(/\/{2,}/g, "/");
  } catch {
    return null;
  }
}

export function acessoDoUsuario(user: { email?: string | null; app_metadata?: Record<string, unknown> } | null): Acesso {
  const meta = user?.app_metadata ?? {};
  const restrito = meta.papel === "restrito";
  const empresas = Array.isArray(meta.empresas) ? meta.empresas.filter((e): e is string => typeof e === "string") : [];
  return { restrito, empresas: restrito ? empresas : [], podeEditar: !restrito || meta.pode_editar === true, email: user?.email ?? null };
}

