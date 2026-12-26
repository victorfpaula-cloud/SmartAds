import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { bancoFalso } from "./bancoFalso";

const publicoA = { localizacoes: [{ tipo: "cidade", chave: "1", nome: "Matão", raioKm: 10 }] };
const banco = bancoFalso({
  smartads_contas_meta: [{ id: "conta-a", cliente_id: "a" }],
  smartads_publicos_salvos: [
    { id: "pub-a", cliente_id: "a", targeting: publicoA },
    { id: "pub-b", cliente_id: "b", targeting: { localizacoes: [{ tipo: "cidade", chave: "2", nome: "Franca", raioKm: 10 }] } },
    { id: "pub-vazio", cliente_id: "a", targeting: null },
  ],
});
let bancoFora = false;
vi.mock("@/lib/supabase/admin", () => ({
  criarClienteAdmin: () => ({
    from: (t: string) => {
      if (bancoFora) throw new Error("fora do ar");
      return banco.from(t);
    },
  }),
}));
const criar = vi.hoisted(() => vi.fn());
vi.mock("@/lib/meta/criarCampanhaCompleta", () => ({ criarCampanhaCompleta: criar }));

import { POST } from "@/app/api/campanhas/route";

const base = {
  contaId: "conta-a",
  tipoModelo: "engajamento",
  nomeCampanha: "Teste",
  orcamento: { tipo: "diario", valorCentavos: 1000 },
  criativo: { usarPostExistente: true, postSelecionadoId: "1", mensagem: "" },
};
const manda = async (corpo: object) => {
  const r = await POST({ headers: new Headers(), json: async () => corpo } as unknown as NextRequest);
  return { status: r.status, erro: (await r.json()).erro as string | undefined };
};

describe("criar campanha com um público salvo", () => {
  beforeEach(() => {
    bancoFora = false;
    criar.mockReset().mockResolvedValue({ ok: true, campanhaSalva: { id: "c1" } });
  });
  it("só o número do público da unidade basta", async () => {
    expect((await manda({ ...base, publicoId: "pub-a" })).status).toBe(201);
    expect(criar.mock.calls[0][0]).toMatchObject({ publico: publicoA, publicoId: "pub-a" });
  });
  it("público de outra unidade, que não existe ou sem local é recusado antes de criar", async () => {
    for (const publicoId of ["pub-b", "nao-existe", "pub-vazio"]) expect((await manda({ ...base, publicoId })).status, publicoId).toBe(400);
    expect(criar).not.toHaveBeenCalled();
  });
  it("público inteiro segue como veio, sem consultar o banco", async () => {
    bancoFora = true;
    const outro = { localizacoes: [{ tipo: "pais", codigo: "BR", nome: "Brasil" }] };
    expect((await manda({ ...base, publico: outro, publicoId: "pub-a" })).status).toBe(201);
    expect(criar.mock.calls[0][0].publico).toEqual(outro);
  });
  it("sem público nenhum ou sem nome, diz o que falta", async () => {
    expect(await manda(base)).toMatchObject({ status: 400, erro: expect.stringContaining("publicoId") });
    expect((await manda({ ...base, nomeCampanha: "", publicoId: "pub-a" })).status).toBe(400);
    expect(criar).not.toHaveBeenCalled();
  });
  it("usar publicação sem dizer qual é recusado antes de criar", async () => {
    const criativo = { usarPostExistente: true, mensagem: "" };
    expect(await manda({ ...base, criativo, publicoId: "pub-a" })).toMatchObject({ status: 400, erro: expect.stringContaining("postSelecionadoId") });
    expect(criar).not.toHaveBeenCalled();
  });
  it("banco fora do ar não vira 'público não existe'", async () => {
    bancoFora = true;
    expect((await manda({ ...base, publicoId: "pub-a" })).status).toBe(503);
    expect(criar).not.toHaveBeenCalled();
  });
});
