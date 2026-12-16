import { NextResponse, type NextRequest } from "next/server";
import { exigirAdministrador } from "@/lib/agente/admin";
import { criarClienteAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** Revoga a chave: vale na hora (o middleware confere no banco a cada chamada). */
export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const barrado = await exigirAdministrador();
  if (barrado) return barrado;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ erro: "Id inválido." }, { status: 400 });
  const { error } = await criarClienteAdmin()
    .from("smartads_agent_keys")
    .update({ revogada_em: new Date().toISOString() })
    .eq("id", id)
    .is("revogada_em", null);
  if (error) return NextResponse.json({ erro: "Não consegui revogar." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
