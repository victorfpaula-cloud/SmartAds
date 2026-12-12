import Cabecalho from "@/components/Cabecalho";
import { exigirAmbiente } from "@/lib/ambiente";
import VoltarParaContas from "@/components/VoltarParaContas";
import ResumoNumeros, { periodoDaBusca } from "@/components/ResumoNumeros";
import PainelEstrategias from "./PainelEstrategias";

export const dynamic = "force-dynamic";

export default async function EstrategiasPage({ searchParams }: { searchParams: { dias?: string; cmp?: string } }) {
  const ambiente = await exigirAmbiente("franquia");
  return (
    <>
      <Cabecalho ativo="/estrategias" />
      <main className="mx-auto max-w-6xl px-4 py-6 pb-24 sm:px-6 sm:py-8 sm:pb-8">
        <VoltarParaContas />
        <h1 className="font-display text-3xl font-bold">Início</h1>
        <p className="mt-1 text-sm text-neutral-400">{ambiente.nome} · o que precisa de você hoje.</p>
        <div className="mt-6">
          <PainelEstrategias empresaId={ambiente.id} />
        </div>
        <div className="mt-8">
          <ResumoNumeros empresaId={ambiente.id} dias={periodoDaBusca(searchParams.dias)} comparar={searchParams.cmp !== "0"} base="/estrategias" />
        </div>
      </main>
    </>
  );
}
