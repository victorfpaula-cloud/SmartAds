"use client";

import { Minus, Plus } from "@phosphor-icons/react";
import { reais } from "@/lib/campanhasExibicao";
import { reaisDigitadosParaCentavos } from "@/lib/valorEmReais";

/** 1050 → "10,50" · 1000 → "10" */
export const paraCampo = (centavos: number) => (centavos / 100).toFixed(2).replace(".", ",").replace(/,00$/, "");

const botao = "flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/14 bg-white/[0.06] text-neutral-100 disabled:opacity-40";

/** Campo de dinheiro para usar com o dedo: digite, some ou tire um pouco, ou toque num valor pronto. */
export default function CampoDeValor({
  texto,
  onMudar,
  atual = null,
  passo,
  valores,
  porQuanto,
  rotulo,
  desligado = false,
}: {
  texto: string;
  onMudar: (texto: string) => void;
  /** O valor de hoje: é dele que o + e o − partem quando o campo está vazio. */
  atual?: number | null;
  passo: number;
  valores: number[];
  porQuanto: string;
  rotulo: string;
  desligado?: boolean;
}) {
  const novo = texto.trim() ? reaisDigitadosParaCentavos(texto) : null;
  const partida = novo ?? atual ?? 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onMudar(paraCampo(Math.max(passo, partida - passo)))}
          disabled={desligado || (novo ?? 0) <= passo}
          aria-label={`Tirar ${reais(passo)}`}
          className={botao}
        >
          <Minus size={18} weight="bold" />
        </button>
        <label className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-xl border border-white/14 bg-ink-850 px-4 focus-within:border-accent focus-within:ring-[3px] focus-within:ring-accent/20">
          <span className="text-base text-neutral-400">R$</span>
          <input
            value={texto}
            onChange={(e) => onMudar(e.target.value)}
            inputMode="decimal"
            enterKeyHint="done"
            autoComplete="off"
            disabled={desligado}
            aria-label={rotulo}
            className="w-full min-w-0 bg-transparent text-center text-xl font-bold text-neutral-100 outline-none"
          />
          <span className="shrink-0 text-sm text-neutral-400">{porQuanto}</span>
        </label>
        <button type="button" onClick={() => onMudar(paraCampo(partida + passo))} disabled={desligado} aria-label={`Somar ${reais(passo)}`} className={botao}>
          <Plus size={18} weight="bold" />
        </button>
      </div>

      <div className="grid grid-cols-5 gap-2" role="group" aria-label="Valores prontos">
        {valores.map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => onMudar(paraCampo(v))}
            disabled={desligado}
            aria-pressed={novo === v}
            className={`h-11 rounded-xl border text-sm font-semibold disabled:opacity-40 ${
              novo === v ? "border-accent bg-accent/15 text-accent-strong" : "border-white/14 bg-white/[0.04] text-neutral-200"
            }`}
          >
            {paraCampo(v)}
          </button>
        ))}
      </div>

      {texto.trim() !== "" && !(novo !== null && novo > 0) && (
        <p role="alert" className="text-sm text-danger">
          Digite só o número, por exemplo 25 ou 25,50.
        </p>
      )}
    </div>
  );
}
