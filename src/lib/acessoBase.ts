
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
  return !!ambiente && empresas.includes(ambiente.toLowerCase());
}

export function acessoDoUsuario(user: { email?: string | null; app_metadata?: Record<string, unknown> } | null): Acesso {
  const meta = user?.app_metadata ?? {};
  const restrito = meta.papel === "restrito";
  const empresas = Array.isArray(meta.empresas) ? meta.empresas.filter((e): e is string => typeof e === "string") : [];
  return { restrito, empresas: restrito ? empresas : [], podeEditar: !restrito || meta.pode_editar === true, email: user?.email ?? null };
}

