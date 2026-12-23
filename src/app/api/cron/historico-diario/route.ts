import { comRegistroDeCron } from "@/lib/cronRegistro";
import { NextResponse, type NextRequest } from "next/server";
import { atualizarHistoricoDiario } from "@/lib/historicoDiario";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Roda 1x/dia, de madrugada (ver vercel.json): guarda os números de ontem de cada conta. Mesma
 * autenticação por CRON_SECRET das outras rotinas. */
export const GET = comRegistroDeCron("historico-diario", async function (request: NextRequest) {
  const segredoEsperado = process.env.CRON_SECRET;
  if (!segredoEsperado || request.headers.get("authorization") !== `Bearer ${segredoEsperado}`) {
    return NextResponse.json({ erro: "Não autorizado." }, { status: 401 });
  }
  const resultado = await atualizarHistoricoDiario();
  return NextResponse.json({ ...resultado, executadoEm: new Date().toISOString() });
});
