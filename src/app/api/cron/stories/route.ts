import { comRegistroDeCron } from "@/lib/cronRegistro";
import { NextResponse, type NextRequest } from "next/server";
import { coletarStoriesAtivos } from "@/lib/stories";
import { obterRelatorioPostagens } from "@/lib/relatorioPostagens";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Rotina do Radar: às 6h20 e depois de 3 em 3 horas (ver vercel.json). Registra os stories no ar (por
 * que várias vezes: ver coletarStoriesAtivos) e lê os posts, que ficam guardados — é o que deixa o Radar
 * aberto na hora e os alertas das 8h30 com o último post certo. Mesma autenticação por CRON_SECRET do
 * resto da automação. */
export const GET = comRegistroDeCron("stories", async function (request: NextRequest) {
  const segredoEsperado = process.env.CRON_SECRET;
  const autorizacao = request.headers.get("authorization");

  if (!segredoEsperado || autorizacao !== `Bearer ${segredoEsperado}`) {
    return NextResponse.json({ erro: "Não autorizado." }, { status: 401 });
  }

  // Um depois do outro: a contagem de stories é a que não dá pra refazer depois, então vai primeiro.
  const resultado = await coletarStoriesAtivos();
  const radar = await obterRelatorioPostagens(undefined, "ao_vivo");
  return NextResponse.json({ ...resultado, unidadesNoRadar: radar.length, executadoEm: new Date().toISOString() });
});
