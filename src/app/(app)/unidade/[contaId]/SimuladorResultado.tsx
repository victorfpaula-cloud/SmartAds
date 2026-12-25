"use client";

import { useState } from "react";
import { estimarResultado } from "@/lib/analiseResumo";

export interface ItemSimulador {
  rotulo: string;
  /** O que o app já mediu no período: resultado e quanto custou. */
  resultadoBase: number;
  gastoBase: number;
  /** "unidade" = custo desta unidade; "rede" = média da rede (a unidade ainda não rodou esse tipo). */
  fonte: "unidade" | "rede";
}

const inteiro = (n: number) => Math.round(n).toLocaleString("pt-BR");
const reais = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Calculadora: quanto daria de resultado se a unidade investisse tal valor. É uma estimativa: o
 * custo vem do período escolhido e muda um pouco com a escala (investir mais costuma custar mais por
 * resultado). */
export default function SimuladorResultado({ itens, expoente }: { itens: ItemSimulador[]; expoente: number }) {
  const [texto, setTexto] = useState("100");
  // Aceita "1.000,50", "1000,5" e "1000.5": com vírgula, os pontos são separador de milhar.
  const limpo = texto.includes(",") ? texto.replace(/\./g, "").replace(",", ".") : /^\d{1,3}(\.\d{3})+$/.test(texto) ? texto.replace(/\./g, "") : texto;
  const valor = Math.max(0, parseFloat(limpo) || 0);

  return (
    <section className="cartao-vidro p-5" aria-labelledby="simulador">
      <h2 id="simulador" className="font-display text-base font-bold text-neutral-100">
        Simulador
      </h2>
      <p className="mt-0.5 text-xs text-neutral-400">Quanto daria de resultado se esta unidade investisse só em um tipo de campanha. É uma estimativa.</p>
      <label className="mt-3 flex items-center gap-2 rounded-xl border border-white/10 bg-ink-850 px-4 py-2.5 focus-within:border-accent">
        <span className="text-sm font-semibold text-neutral-400">Investir</span>
        <span className="ml-auto text-sm font-semibold text-neutral-400">R$</span>
        <input
          type="text"
          inputMode="decimal"
          value={texto}
          onChange={(e) => setTexto(e.target.value.replace(/[^\d.,]/g, ""))}
          aria-label="Valor a investir, em reais"
          className="w-28 bg-transparent text-right font-display text-xl font-bold text-neutral-100 outline-none"
        />
      </label>
      <dl className="mt-2 divide-y divide-white/5">
        {itens.map((i) => {
          const custo = i.resultadoBase > 0 ? i.gastoBase / i.resultadoBase : null;
          return (
            <div key={i.rotulo} className="flex items-start justify-between gap-3 py-2.5">
              <dt className="text-sm text-neutral-200">
                {i.rotulo}
                <span className="block text-[11px] text-neutral-500">
                  {custo === null ? "sem dados no período" : `${i.fonte === "unidade" ? "custo desta unidade" : "média da rede"}: ${reais(custo)} cada`}
                </span>
              </dt>
              <dd className="shrink-0 whitespace-nowrap text-right font-display text-lg font-bold text-neutral-100">
                {custo === null || valor <= 0 ? "—" : `≈ ${inteiro(estimarResultado(i.resultadoBase, i.gastoBase, valor, expoente))}`}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
