import { comRegistroDeCron } from "@/lib/cronRegistro";
import { NextResponse, type NextRequest } from "next/server";
import { avaliarBoostAutomatico } from "@/lib/automacao/boostAutomatico";

export const dynamic = "force-dynamic";
// 300s é o limite do projeto na Vercel: com 60s a rotina era cortada no meio quando a Meta demorava.
export const maxDuration = 300;

/** Chamado uma vez por hora cheia, das 10h às 20h (SP), por 11 entradas diárias no vercel.json (o plano Hobby não aceita cron com mais de uma execução por dia numa mesma entrada) —
 * mesma autenticação por CRON_SECRET do resto da automação. */
export const GET = comRegistroDeCron("boost-automatico", async function (request: NextRequest) {
  const segredoEsperado = process.env.CRON_SECRET;
  const autorizacao = request.headers.get("authorization");

  if (!segredoEsperado || autorizacao !== `Bearer ${segredoEsperado}`) {
    return NextResponse.json({ erro: "Não autorizado." }, { status: 401 });
  }

  const resultado = await avaliarBoostAutomatico();
  return NextResponse.json({ ...resultado, executadoEm: new Date().toISOString() });
});
