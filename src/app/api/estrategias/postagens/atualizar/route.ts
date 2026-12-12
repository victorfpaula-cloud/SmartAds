import { NextResponse } from "next/server";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { coletarStoriesAtivos } from "@/lib/stories";
import { lerAmbiente } from "@/lib/ambiente";
import { listarContasDaRede } from "@/lib/saudeRede";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Botão "Atualizar agora" do Radar de posts: registra já os stories que estão no ar (o que o cron faz
 * de 3 em 3 horas) e apaga o cache dos posts do dia, pra a tela buscar o feed de novo na Meta. */
export async function POST() {
  const supabase = criarClienteAdmin();
  // Limpa primeiro: o recálculo dos posts acontece quando a página recarrega, depois disso.
  // Só as unidades da franquia aberta: apagar as de outras empresas forçaria leituras na Meta à toa.
  const ambiente = await lerAmbiente().catch(() => null);
  const ids = ambiente ? (await listarContasDaRede(ambiente.id)).map((c) => c.contaId) : null;
  if (ids && ids.length > 0) await supabase.from("smartads_relatorio_postagens_cache").delete().in("conta_id", ids);
  else await supabase.from("smartads_relatorio_postagens_cache").delete().not("conta_id", "is", null);
  const stories = await coletarStoriesAtivos();
  return NextResponse.json({ ok: true, ...stories, atualizadoEm: new Date().toISOString() });
}
