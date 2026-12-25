import { NextResponse } from "next/server";
import { coletarStoriesAtivos } from "@/lib/stories";
import { obterRelatorioPostagens } from "@/lib/relatorioPostagens";
import { lerAmbiente } from "@/lib/ambiente";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** "Atualizar agora" do Radar, e também a atualização que a tela faz sozinha quando a leitura passou de
 * meia hora: lê os posts das unidades da franquia aberta e registra os stories que estão no ar. Nada é
 * apagado antes: se o Instagram falhar numa unidade, ela continua com a última leitura. */
export async function POST() {
  const ambiente = await lerAmbiente();
  const inicio = Date.now();
  const [unidades, stories] = await Promise.all([obterRelatorioPostagens(ambiente?.id, "ao_vivo"), coletarStoriesAtivos()]);
  const comInstagram = unidades.filter((u) => u.instagramVinculado);
  const naoLidas = comInstagram.filter((u) => !u.lidoEm || new Date(u.lidoEm).getTime() < inicio).map((u) => u.clienteNome);
  return NextResponse.json({ ok: true, ...stories, lidas: comInstagram.length - naoLidas.length, naoLidas, atualizadoEm: new Date().toISOString() });
}
