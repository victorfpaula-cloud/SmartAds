import { NextResponse, type NextRequest } from "next/server";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { exigirAdministrador } from "@/lib/agente/admin";
import { gerarChave, hashChave } from "@/lib/agente/politica";

export const dynamic = "force-dynamic";

const MAX_CHAVES_ATIVAS = 10;

/** Gerenciar as chaves de agentes. Só com a sessão do usuário (o middleware nega chave de agente
 * em /api/admin). Nunca devolve o hash; a chave inteira aparece uma única vez, ao criar. */
export async function GET() {
  const barrado = await exigirAdministrador();
  if (barrado) return barrado;
  const db = criarClienteAdmin();
  const [{ data: chaves }, { data: log }] = await Promise.all([
    db.from("smartads_agent_keys").select("id, nome, prefixo, escopo, criada_em, ultimo_uso, revogada_em").order("criada_em", { ascending: false }),
    db.from("smartads_agent_log").select("id, chave_nome, metodo, caminho, criada_em").order("criada_em", { ascending: false }).limit(50),
  ]);
  return NextResponse.json({ chaves: chaves ?? [], log: log ?? [] });
}

export async function POST(request: NextRequest) {
  const barrado = await exigirAdministrador();
  if (barrado) return barrado;
  const corpo = (await request.json().catch(() => null)) as { nome?: string; escopo?: string } | null;
  const nome = (corpo?.nome ?? "").trim().slice(0, 60);
  const escopo = corpo?.escopo === "total" ? "total" : corpo?.escopo === "leitura" ? "leitura" : null;
  if (!nome || !escopo) return NextResponse.json({ erro: "Informe o nome e o tipo (leitura ou total)." }, { status: 400 });

  const db = criarClienteAdmin();
  const { count } = await db.from("smartads_agent_keys").select("id", { count: "exact", head: true }).is("revogada_em", null);
  if ((count ?? 0) >= MAX_CHAVES_ATIVAS) {
    return NextResponse.json({ erro: `Limite de ${MAX_CHAVES_ATIVAS} chaves ativas. Revogue alguma antes.` }, { status: 400 });
  }

  const chave = gerarChave();
  const { data, error } = await db
    .from("smartads_agent_keys")
    .insert({ nome, escopo, prefixo: chave.slice(0, 7), key_hash: await hashChave(chave) })
    .select("id, nome, prefixo, escopo, criada_em")
    .single();
  if (error || !data) return NextResponse.json({ erro: "Não consegui criar a chave." }, { status: 500 });
  return NextResponse.json({ chave, registro: data }, { status: 201 });
}
