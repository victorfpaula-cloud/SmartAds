import { NextResponse } from "next/server";
import { recalcularCampanhasRede } from "@/lib/campanhasRede";

export const dynamic = "force-dynamic";
// 300s é o limite do projeto na Vercel: com 60s a rotina era cortada no meio quando a Meta demorava.
export const maxDuration = 300;

/** "Atualizar agora" do panorama da rede: roda na hora o mesmo cálculo do cron das campanhas da rede
 * (campanhas ativas + gasto do mês por unidade). Exige login como o resto do painel (middleware). */
export async function POST() {
  try {
    const resultado = await recalcularCampanhasRede();
    return NextResponse.json(resultado);
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : "Falha ao atualizar." }, { status: 500 });
  }
}
