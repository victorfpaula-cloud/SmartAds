import { Suspense } from "react";
import Cabecalho from "@/components/Cabecalho";
import Esqueleto from "@/components/Esqueleto";
import FiltroDaTela from "@/components/FiltroDaTela";
import { exigirAmbiente } from "@/lib/ambiente";
import VoltarParaContas from "@/components/VoltarParaContas";
import ResumoNumeros, { periodoDaBusca } from "@/components/ResumoNumeros";
import PainelEstrategias from "./PainelEstrategias";

export const dynamic = "force-dynamic";

export default async function EstrategiasPage(props: { searchParams: Promise<{ dias?: string; cmp?: string }> }) {
  const searchParams = await props.searchParams;
  const ambiente = await exigirAmbiente("franquia");
  return (
    <>
      <Cabecalho ativo="/estrategias" />
      <main className="mx-auto max-w-6xl px-4 py-6 pb-24 sm:px-6 sm:py-8 sm:pb-8">
        <VoltarParaContas />
        <h1 className="font-display text-3xl font-bold">Início</h1>
        <p className="mt-1 text-sm text-neutral-400">{ambiente.nome} · o que precisa de você hoje.</p>
        <FiltroDaTela empresaId={ambiente.id} className="mt-4" />
        <div className="mt-6">
          <Suspense fallback={<Esqueleto alturas={[220, 96, 116, 116]} telaCheia />}>
            <PainelEstrategias empresaId={ambiente.id} />
          </Suspense>
        </div>
        <div className="mt-8">
          <Suspense fallback={<Esqueleto alturas={[96, 96]} />}>
            <ResumoNumeros empresaId={ambiente.id} dias={periodoDaBusca(searchParams.dias)} comparar={searchParams.cmp !== "0"} base="/estrategias" />
          </Suspense>
        </div>
      </main>
    </>
  );
}
