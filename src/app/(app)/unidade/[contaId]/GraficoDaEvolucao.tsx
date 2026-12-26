"use client";

import { useMemo, useState } from "react";
import { MEDIDAS, medidasComDados, montarPontos, tetoRedondo, type Medida, type Ponto } from "@/lib/evolucao";
import type { MetricaDiaria } from "@/lib/historicoDiario";

const SEMANAS = 13;
const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const diaDaSemana = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" });
const reais = (v: number, casas = 2) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: casas, maximumFractionDigits: casas });
const curto = (v: number) => v.toLocaleString("pt-BR", { notation: v >= 10_000 ? "compact" : "standard", maximumFractionDigits: 1 });

function escrever(medida: Medida, valor: number | null): string {
  if (valor === null) return "Sem leitura";
  return medida === "gasto" ? reais(valor) : `${valor.toLocaleString("pt-BR")} ${MEDIDAS[medida].unidade}`;
}
function quando(p: Ponto, medida: Medida): string {
  if (p.inicio === p.fim) return `${diaDaSemana.format(new Date(`${p.fim}T00:00:00Z`))}, ${diaMes(p.fim)}`;
  const faltou = p.valor !== null && p.diasLidos < 7 ? ` (${p.diasLidos} de 7 dias lidos)` : "";
  return `${MEDIDAS[medida].soma ? "" : "por dia, em média, "}de ${diaMes(p.inicio)} a ${diaMes(p.fim)}${faltou}`;
}

/** Como a unidade vem andando: uma coluna por dia do período ou por semana. Passar o dedo ou o mouse mostra o
 * valor; no teclado, as setas andam de coluna em coluna. */
export default function GraficoDaEvolucao({ porDia, ate, dias }: { porDia: MetricaDiaria[]; ate: string; dias: number }) {
  const [medida, setMedida] = useState<Medida>("gasto");
  const [porSemana, setPorSemana] = useState(false);
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const medidas = useMemo(() => medidasComDados(porDia), [porDia]);
  const pontos = useMemo(
    () => (porSemana ? montarPontos(porDia, medida, ate, SEMANAS, 7) : montarPontos(porDia, medida, ate, dias, 1)),
    [porDia, medida, ate, dias, porSemana]
  );

  const maior = Math.max(0, ...pontos.map((p) => p.valor ?? 0));
  const teto = tetoRedondo(maior);
  const marcado = pontos.findIndex((p) => p.fim === escolhido);
  const atual = marcado === -1 ? pontos.length - 1 : marcado;
  const ponto = pontos[atual];
  const marcar = (i: number) => setEscolhido(pontos[Math.min(pontos.length - 1, Math.max(0, i))].fim);

  function seguir(evento: React.PointerEvent<HTMLDivElement>) {
    const caixa = evento.currentTarget.getBoundingClientRect();
    marcar(Math.floor(((evento.clientX - caixa.left) / caixa.width) * pontos.length));
  }
  function andar(evento: React.KeyboardEvent) {
    const para = { ArrowLeft: atual - 1, ArrowDown: atual - 1, ArrowRight: atual + 1, ArrowUp: atual + 1, Home: 0, End: pontos.length - 1 }[evento.key];
    if (para === undefined) return;
    evento.preventDefault();
    marcar(para);
  }
  const pilula = (ligada: boolean) =>
    `min-h-[40px] shrink-0 whitespace-nowrap rounded-lg px-3 text-[13px] ${ligada ? "pilula-ativa font-semibold text-neutral-100" : "font-medium text-neutral-400 hover:text-neutral-200"}`;

  return (
    <section className="cartao-vidro p-4 sm:p-5" aria-labelledby="evolucao">
      <div className="flex items-center justify-between gap-3">
        <h2 id="evolucao" className="font-display text-base font-bold">
          Evolução
        </h2>
        <div className="flex gap-1" role="group" aria-label="Agrupar por">
          {[false, true].map((semana) => (
            <button key={String(semana)} type="button" aria-pressed={porSemana === semana} onClick={() => setPorSemana(semana)} className={pilula(porSemana === semana)}>
              {semana ? "Por semana" : "Por dia"}
            </button>
          ))}
        </div>
      </div>
      {medidas.length > 1 && (
        <div className="scrollbar-none -mx-4 mt-1 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="group" aria-label="O que mostrar">
          {medidas.map((m) => (
            <button key={m} type="button" aria-pressed={medida === m} onClick={() => setMedida(m)} className={pilula(medida === m)}>
              {MEDIDAS[m].nome}
            </button>
          ))}
        </div>
      )}

      <p className="mt-3 font-display text-xl font-bold text-neutral-100">{escrever(medida, ponto.valor)}</p>
      <p className="text-[13px] text-neutral-400">{quando(ponto, medida)}</p>

      <div className="mt-4 flex gap-2">
        <div className="min-w-0 flex-1">
          <div
            role="slider"
            tabIndex={0}
            aria-label={`${MEDIDAS[medida].nome} ${porSemana ? "por semana" : "por dia"}`}
            aria-valuemin={1}
            aria-valuemax={pontos.length}
            aria-valuenow={atual + 1}
            aria-valuetext={`${escrever(medida, ponto.valor)}, ${quando(ponto, medida)}`}
            onPointerMove={seguir}
            onPointerDown={seguir}
            onPointerLeave={(e) => e.pointerType === "mouse" && setEscolhido(null)}
            onKeyDown={andar}
            className="relative flex h-36 cursor-crosshair touch-pan-y select-none items-end border-b border-white/20 sm:h-44"
          >
            <span aria-hidden="true" className="absolute inset-x-0 top-0 h-px bg-white/10" />
            <span aria-hidden="true" className="absolute inset-x-0 top-1/2 h-px bg-white/10" />
            {pontos.map((p, i) => (
              <span key={p.fim} aria-hidden="true" className={`relative flex h-full min-w-0 flex-1 items-end justify-center ${i === atual ? "bg-white/10" : ""}`}>
                <span
                  className={`w-[calc(100%-2px)] max-w-[24px] rounded-t ${i === atual ? "bg-accent-strong" : "bg-accent"}`}
                  style={{ height: `${((p.valor ?? 0) / teto) * 100}%`, minHeight: p.valor ? 2 : 0 }}
                />
              </span>
            ))}
          </div>
          <div className="mt-1.5 flex justify-between text-xs tabular-nums text-neutral-500">
            <span>{diaMes(pontos[0].inicio)}</span>
            {pontos.length > 6 && <span>{diaMes(pontos[Math.floor((pontos.length - 1) / 2)].inicio)}</span>}
            <span>{diaMes(pontos[pontos.length - 1].fim)}</span>
          </div>
        </div>
        <div aria-hidden="true" className="flex h-36 shrink-0 flex-col justify-between text-right text-xs leading-none tabular-nums text-neutral-500 sm:h-44">
          {[teto, teto / 2, 0].map((v) => (
            <span key={v}>{medida === "gasto" ? `R$ ${curto(v)}` : curto(v)}</span>
          ))}
        </div>
      </div>
      {maior === 0 && <p className="mt-2 text-[13px] text-neutral-400">Nada neste período.</p>}

      <details className="mt-3">
        <summary className="flex min-h-[40px] w-fit cursor-pointer list-none items-center text-[13px] font-semibold text-accent-strong [&::-webkit-details-marker]:hidden">
          Ver em números
        </summary>
        <div className="max-h-72 overflow-y-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="text-xs text-neutral-500">
              <tr>
                <th className="py-1.5 pr-2 font-medium">{porSemana ? "Semana" : "Dia"}</th>
                <th className="py-1.5 text-right font-medium">{MEDIDAS[medida].nome}{porSemana && !MEDIDAS[medida].soma ? " por dia" : ""}</th>
              </tr>
            </thead>
            <tbody>
              {[...pontos].reverse().map((p) => (
                <tr key={p.fim} className="border-t border-white/5 text-neutral-300">
                  <td className="py-1.5 pr-2 tabular-nums">{p.inicio === p.fim ? diaMes(p.fim) : `${diaMes(p.inicio)} a ${diaMes(p.fim)}`}</td>
                  <td className="py-1.5 text-right tabular-nums text-neutral-100">
                    {p.valor === null ? "Sem leitura" : medida === "gasto" ? reais(p.valor) : p.valor.toLocaleString("pt-BR")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
