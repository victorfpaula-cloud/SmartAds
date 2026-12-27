import Link from "next/link";
import { lerFiltroDeQuem } from "@/lib/administradas";
import { lerAnaliseTrafego, type Metricas } from "@/lib/analiseTrafego";
import { custoPorMil, variacao } from "@/lib/analiseResumo";

const PERIODOS = [7, 15, 30] as const;
export type PeriodoResumo = (typeof PERIODOS)[number];

export const periodoDaBusca = (v?: string): PeriodoResumo => ((PERIODOS as readonly number[]).includes(Number(v)) ? (Number(v) as PeriodoResumo) : 30);

const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const inteiro = (n: number) => Math.round(n).toLocaleString("pt-BR");

function somar(unidades: { erro: string | null; atual?: { tudo?: Metricas }; anterior?: { tudo?: Metricas } }[], qual: "atual" | "anterior") {
  const t = { gasto: 0, alcance: 0, curtidas: 0, comentarios: 0, compartilhamentos: 0, interacoes: 0 };
  for (const u of unidades) {
    const m = u.erro ? undefined : u[qual]?.tudo;
    if (!m) continue;
    t.gasto += m.gasto;
    t.alcance += m.alcance;
    t.curtidas += m.curtidas;
    t.comentarios += m.comentarios;
    t.compartilhamentos += m.compartilhamentos;
    t.interacoes += m.interacoes;
  }
  return t;
}

/** Os números do período para a franquia ou conta única inteira: investiu, alcançou, curtidas,
 * comentários, compartilhamentos, engajamento e R$ a cada mil. Vem do cache da análise de tráfego
 * (nunca chama a Meta). O filtro de período e a chave de comparar são links (?dias= e ?cmp=0), para
 * esconder as variações ao tirar print. */
export default async function ResumoNumeros({ empresaId, dias, comparar, base }: { empresaId: string; dias: PeriodoResumo; comparar: boolean; base: string }) {
  const [analise, { mostra }] = await Promise.all([lerAnaliseTrafego(empresaId, dias).catch(() => null), lerFiltroDeQuem(empresaId)]);
  const unidades = analise?.unidades.filter((u) => mostra(u.contaId));
  const atual = unidades ? somar(unidades, "atual") : null;
  const anterior = unidades ? somar(unidades, "anterior") : null;
  const href = (d: number, cmp: boolean) => `${base}?dias=${d}${cmp ? "" : "&cmp=0"}`;

  const kpi = (rotulo: string, valor: string, a: number, b: number | undefined) => {
    const d = comparar && b !== undefined ? variacao(a, b) : null;
    return (
      <div className="cartao-vidro px-4 py-3.5">
        <p className="text-xs font-semibold text-neutral-400">{rotulo}</p>
        <p className="mt-1 font-display text-2xl font-bold text-neutral-100">{valor}</p>
        {d !== null && <p className={`mt-0.5 text-xs font-bold ${d >= 0 ? "text-ok" : "text-danger"}`}>{d >= 0 ? "+" : "−"}{Math.abs(d)}% vs. anterior</p>}
      </div>
    );
  };

  const engajamento = atual && atual.alcance > 0 ? (atual.interacoes / atual.alcance) * 100 : null;
  const mil = atual ? custoPorMil(atual.gasto, atual.alcance) : null;

  return (
    <section aria-labelledby="numeros" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="numeros" className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
          Números do período
        </h2>
        <nav aria-label="Período" className="flex gap-2">
          {PERIODOS.map((d) => (
            <Link
              key={d}
              href={href(d, comparar)}
              aria-current={dias === d ? "page" : undefined}
              className={`rounded-full border px-3 py-1.5 text-[13px] font-semibold ${
                dias === d ? "border-neutral-100 bg-neutral-100 text-ink-950" : "border-white/10 text-neutral-300 hover:bg-white/[0.06]"
              }`}
            >
              {d} dias
            </Link>
          ))}
        </nav>
      </div>
      <Link href={href(dias, !comparar)} role="switch" aria-checked={comparar} aria-label="Comparar com o período anterior" className="flex items-center justify-between gap-2.5 text-sm font-semibold text-neutral-200">
        <span>Comparar com o período anterior</span>
        <span className={`relative h-7 w-12 shrink-0 rounded-full transition ${comparar ? "bg-accent" : "bg-white/20"}`}>
          <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-on-accent shadow transition-all ${comparar ? "left-[22px]" : "left-0.5"}`} />
        </span>
      </Link>

      {!atual || !anterior ? (
        <p className="cartao-vidro px-5 py-5 text-sm text-neutral-400">Ainda não há números guardados deste período. Em Resultados → Análise, toque em “Atualizar agora”.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            {kpi("Investiu", reais(atual.gasto), atual.gasto, anterior.gasto)}
            {kpi("Alcançou", inteiro(atual.alcance), atual.alcance, anterior.alcance)}
            {kpi("Curtidas", inteiro(atual.curtidas), atual.curtidas, anterior.curtidas)}
            {kpi("Comentários", inteiro(atual.comentarios), atual.comentarios, anterior.comentarios)}
            {kpi("Compartilhamentos", inteiro(atual.compartilhamentos), atual.compartilhamentos, anterior.compartilhamentos)}
            <div className="cartao-vidro px-4 py-3.5">
              <p className="text-xs font-semibold text-neutral-400">Engajamento</p>
              <p className="mt-1 font-display text-2xl font-bold text-neutral-100">{engajamento === null ? "—" : `${engajamento.toFixed(1).replace(".", ",")}%`}</p>
              <p className="mt-0.5 text-xs text-neutral-500">{mil === null ? "" : `${reais(mil)} a cada mil pessoas`}</p>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
