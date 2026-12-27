import { NextResponse, type NextRequest } from "next/server";
import { criarClienteAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** Liga ou desliga a marca "administrada" de uma unidade de franquia: ela separa as unidades que o dono do app
 * administra das outras no filtro, no Raio-X, nos dados gerais e na comparação. Não mexe no boost. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const corpo = await request.json().catch(() => null);
  if (typeof corpo?.administrada !== "boolean") {
    return NextResponse.json({ erro: "Diga se a unidade é administrada (true) ou não (false)." }, { status: 400 });
  }

  const db = criarClienteAdmin();
  const { data: conta, error } = await db.from("smartads_contas_meta").select("id, smartads_clientes(smartads_empresas(tipo))").eq("id", id).maybeSingle();
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
  if (!conta) return NextResponse.json({ erro: "Conta não encontrada." }, { status: 404 });
  const um = (v: any) => (Array.isArray(v) ? v[0] : v);
  if (um(um(conta.smartads_clientes)?.smartads_empresas)?.tipo !== "franquia") {
    return NextResponse.json({ erro: "Essa chave só existe nas unidades de uma franquia." }, { status: 400 });
  }

  const { error: falha } = await db.from("smartads_contas_meta").update({ administrada: corpo.administrada }).eq("id", id);
  if (falha) return NextResponse.json({ erro: falha.message }, { status: 500 });
  return NextResponse.json({ ok: true, administrada: corpo.administrada });
}
