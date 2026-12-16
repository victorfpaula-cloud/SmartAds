import { describe, expect, it } from "vitest";
import type { NextRequest } from "next/server";
import { barrarGastoDeAgente, barrarOrcamentoDeCampanhaDeAgente } from "@/lib/agente/limite";

const req = (agente: boolean) => ({ headers: { get: (n: string) => (agente && n === "x-agente-chave-id" ? "k" : null) } }) as unknown as NextRequest;
const em = (dias: number) => new Date(Date.now() + dias * 86_400_000).toISOString();
const status = (r: { status: number } | null) => r?.status ?? 0;

describe("freios de gasto do agente", () => {
  it("quem usa o app (sem agente) nunca é barrado", () => {
    expect(barrarGastoDeAgente(req(false), 999999, "diario")).toBeNull();
    expect(barrarOrcamentoDeCampanhaDeAgente(req(false), {})).toBeNull();
  });
  it("valor acima do teto, ausente, não inteiro ou de tipo desconhecido é recusado", () => {
    expect(status(barrarGastoDeAgente(req(true), 20001, "diario"))).toBe(403);
    expect(barrarGastoDeAgente(req(true), 20000, "diario")).toBeNull();
    for (const v of [undefined, null, "100", 0, -5, 10.5, Infinity]) expect(status(barrarGastoDeAgente(req(true), v, "diario")), String(v)).toBe(400);
    expect(status(barrarGastoDeAgente(req(true), 1000, undefined))).toBe(400);
    expect(status(barrarGastoDeAgente(req(true), 1000, "semanal"))).toBe(400);
  });
  it("o multiplicador do boost entra na conta", () => {
    expect(barrarGastoDeAgente(req(true), 1500, "diario", 3)).toBeNull(); // 45
    expect(status(barrarGastoDeAgente(req(true), 2000, "diario", 150))).toBe(403); // 3000
  });
  it("campanha de agente precisa de data de fim, no máximo 30 dias", () => {
    expect(status(barrarOrcamentoDeCampanhaDeAgente(req(true), { tipo: "diario", valorCentavos: 1000 }))).toBe(400);
    expect(status(barrarOrcamentoDeCampanhaDeAgente(req(true), { tipo: "diario", valorCentavos: 1000, dataFim: em(120) }))).toBe(400);
    expect(barrarOrcamentoDeCampanhaDeAgente(req(true), { tipo: "diario", valorCentavos: 1000, dataFim: em(10) })).toBeNull();
  });
  it("vitalício precisa de início e fim e o valor por dia respeita o teto", () => {
    expect(status(barrarOrcamentoDeCampanhaDeAgente(req(true), { tipo: "vitalicio", valorCentavos: 100000, dataFim: em(5) }))).toBe(400);
    expect(status(barrarOrcamentoDeCampanhaDeAgente(req(true), { tipo: "vitalicio", valorCentavos: 500000, dataInicio: em(0), dataFim: em(1) }))).toBe(403);
    expect(barrarOrcamentoDeCampanhaDeAgente(req(true), { tipo: "vitalicio", valorCentavos: 50000, dataInicio: em(0), dataFim: em(10) })).toBeNull();
  });
});
