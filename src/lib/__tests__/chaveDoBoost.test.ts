import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { bancoFalso } from "./bancoFalso";

let banco = bancoFalso({});
vi.mock("@/lib/supabase/admin", () => ({ criarClienteAdmin: () => ({ from: (t: string) => banco.from(t) }) }));

import { GET, PATCH } from "@/app/api/contas-meta/[id]/boost-automatico/route";
import { FERRAMENTAS } from "@/lib/agente/ferramentas";

const ID = "0013a0e3-0000-4000-8000-000000000000";
const gravada = {
  id: ID, boost_automatico_ativo: true, boost_automatico_publico_id: "pub", boost_automatico_orcamento_centavos: 1500, boost_automatico_duracao_dias: 7,
  boost_tipo_entrega: "ambos", boost_posts_por_dia: 2, boost_posicionamento: "feed", boost_todos_os_posts: true,
};
const salvar = async (corpo: unknown, agente = false) => {
  const r = await PATCH(
    new NextRequest(`http://app.test/api/contas-meta/${ID}/boost-automatico`, { method: "PATCH", body: JSON.stringify(corpo), headers: agente ? { "x-agente-chave-id": "k1" } : {} }),
    { params: Promise.resolve({ id: ID }) }
  );
  return { status: r.status, corpo: await r.json() };
};
const conta = () => banco.tabelas.smartads_contas_meta[0];

describe("chave do boost", () => {
  beforeEach(() => {
    banco = bancoFalso({ smartads_contas_meta: [{ ...gravada }] });
  });
  it("desligar e ligar de novo não mexe em mais nada", async () => {
    expect((await salvar({ ativo: false })).status).toBe(200);
    expect(conta()).toEqual({ ...gravada, boost_automatico_ativo: false });
    expect((await salvar({ ativo: true })).status).toBe(200);
    expect(conta()).toEqual(gravada);
  });
  it("ver o boost mostra tudo o que está gravado", async () => {
    const r = await GET(new NextRequest(`http://app.test/api/contas-meta/${ID}/boost-automatico`), { params: Promise.resolve({ id: ID }) });
    expect(await r.json()).toEqual({
      ativo: true, publicoId: "pub", orcamentoCentavos: 1500, duracaoDias: 7, tipoEntrega: "ambos", postsPorDia: 2, soFeed: true, todosOsPosts: true,
    });
  });
  it("a janela de configurar muda o que foi mandado", async () => {
    await salvar({ ativo: true, publicoId: "outro", orcamentoCentavos: 2000, duracaoDias: 3, tipoEntrega: "alcance", postsPorDia: 1, soFeed: false, todosOsPosts: false });
    expect(conta()).toEqual({
      ...gravada, boost_automatico_publico_id: "outro", boost_automatico_orcamento_centavos: 2000, boost_automatico_duracao_dias: 3,
      boost_tipo_entrega: "alcance", boost_posts_por_dia: 1, boost_posicionamento: null, boost_todos_os_posts: false,
    });
  });
  it("valor inválido fica como estava; ligar sem público ou valor é recusado", async () => {
    await salvar({ ativo: true, duracaoDias: 99, tipoEntrega: "x", postsPorDia: 40 });
    expect(conta()).toEqual(gravada);
    for (const falta of [{ publicoId: null }, { orcamentoCentavos: 0 }, { orcamentoCentavos: "abc" }]) expect((await salvar({ ativo: true, ...falta })).status).toBe(400);
    expect(conta()).toEqual(gravada);
  });
  it("sem dizer se fica ligado ou desligado, ou em conta que não existe, não faz nada", async () => {
    for (const corpo of [{}, { ativo: "false" }, null]) expect((await salvar(corpo)).status).toBe(400);
    expect(conta()).toEqual(gravada);
    banco = bancoFalso({ smartads_contas_meta: [] });
    expect((await salvar({ ativo: false })).status).toBe(404);
  });
  it("agente só pode ligar dentro do teto dele, contando o que já estava gravado", async () => {
    // R$ 15 × 2 campanhas × 2 posts × 7 dias = R$ 420 por dia, acima dos R$ 200 do agente.
    conta().boost_automatico_ativo = false;
    const r = await salvar({ ativo: true }, true);
    expect(r.status).toBe(403);
    expect(conta().boost_automatico_ativo).toBe(false);
    expect((await salvar({ ativo: true, tipoEntrega: "alcance", postsPorDia: 1 }, true)).status).toBe(200); // R$ 105 por dia
    expect((await salvar({ ativo: false }, true)).status).toBe(200); // desligar pode sempre
    expect((await salvar({ ativo: false, orcamentoCentavos: 50000 }, true)).status).toBe(403); // deixar um valor alto pronto, não
  });
  it("a ferramenta do agente só manda o que ele informou", () => {
    const { montar } = FERRAMENTAS.find((f) => f.nome === "configurar_boost")!;
    const corpo = (a: object) => JSON.parse(JSON.stringify(montar({ empresa_id: ID, conta_id: ID, ...a }).corpo));
    expect(corpo({ ativo: false })).toEqual({ ativo: false });
    expect(corpo({ ativo: true, orcamento_centavos: 1200, so_feed: true })).toEqual({ ativo: true, orcamentoCentavos: 1200, soFeed: true });
    expect(corpo({ ativo: "true" })).toEqual({ ativo: "true" }); // a rota recusa, em vez de desligar
  });
});
