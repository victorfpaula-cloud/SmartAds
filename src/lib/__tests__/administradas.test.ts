import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { bancoFalso } from "./bancoFalso";

let banco = bancoFalso({});
let cookie: string | undefined;
let restrito = false;
vi.mock("react", () => ({ cache: (f: unknown) => f }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (cookie ? { value: cookie } : undefined) }) }));
vi.mock("@/lib/acesso", () => ({ lerAcesso: async () => ({ restrito, empresas: [], podeEditar: true, email: null }) }));
vi.mock("@/lib/supabase/admin", () => ({ criarClienteAdmin: () => ({ from: (t: string) => banco.from(t) }) }));

import { PATCH } from "@/app/api/contas-meta/[id]/administrada/route";
import { lerFiltroDeQuem, lerMarcadas } from "@/lib/administradas";
import { decidirAcesso } from "@/lib/agente/politica";
import { FERRAMENTAS } from "@/lib/agente/ferramentas";
import { carregarSaudeRede } from "@/lib/saudeRede";

const id = (n: number) => `0013a0e${n}-0000-4000-8000-000000000000`;
const unidade = (n: number, nome: string, conta: object = {}, tipo = "franquia") => ({
  nome, ativo: true, empresa_id: tipo, smartads_empresas: { tipo },
  smartads_contas_meta: [{ id: id(n), ativo: true, administrada: false, meta_ad_account_id: `act_${n}`, instagram_business_id: `ig${n}`, ...conta }],
});
const abrir = (clientes: object[]) => {
  banco = bancoFalso({
    smartads_clientes: clientes as never,
    smartads_contas_meta: (clientes as any[]).flatMap((c) => c.smartads_contas_meta.map((x: object) => ({ ...x, smartads_clientes: { smartads_empresas: c.smartads_empresas } }))),
  });
};
const nomes = (f: Awaited<ReturnType<typeof lerFiltroDeQuem>>) => f.unidades.filter((u) => f.mostra(u.contaId)).map((u) => u.nome);

beforeEach(() => {
  cookie = undefined;
  restrito = false;
  abrir([unidade(1, "Matão", { administrada: true }), unidade(2, "Sorocaba"), unidade(3, "Bauru", { administrada: null }), unidade(4, "Única", { administrada: true }, "individual")]);
});

describe("filtro 'Administradas por'", () => {
  it("sem escolha mostra todas; escolhido, separa as marcadas das outras", async () => {
    expect(nomes(await lerFiltroDeQuem("franquia"))).toEqual(["Bauru", "Matão", "Sorocaba"]);
    cookie = "meus";
    expect(nomes(await lerFiltroDeQuem("franquia"))).toEqual(["Matão"]);
    cookie = "outros";
    expect(nomes(await lerFiltroDeQuem("franquia"))).toEqual(["Bauru", "Sorocaba"]);
    cookie = "qualquer coisa";
    expect((await lerFiltroDeQuem("franquia")).quem).toBe("todos");
  });

  it("não existe em conta única, na visão geral nem para quem tem acesso limitado", async () => {
    cookie = "outros";
    for (const [empresa, limitado] of [["individual", false], [undefined, false], ["franquia", true]] as const) {
      restrito = limitado;
      const f = await lerFiltroDeQuem(empresa);
      expect(f.unidades).toEqual([]);
      expect([f.quem, f.mostra(id(1)), f.mostra("qualquer")]).toEqual(["todos", true, true]);
      expect(f.administrada(id(1))).toBe(false);
    }
  });

  it("com todas ou nenhuma marcada, a escolha guardada não esvazia a tela", async () => {
    for (const administrada of [true, false]) {
      abrir([unidade(1, "Matão", { administrada }), unidade(2, "Sorocaba", { administrada })]);
      for (const c of ["meus", "outros"]) {
        cookie = c;
        expect(nomes(await lerFiltroDeQuem("franquia"))).toEqual(["Matão", "Sorocaba"]);
      }
    }
  });

  it("conta escondida não entra, e a unidade com duas contas diz qual é qual", async () => {
    const dupla = unidade(1, "Bebedouro", { nome_exibicao: "Nova" }) as any;
    dupla.smartads_contas_meta.push({ id: id(5), ativo: true, administrada: true, meta_ad_account_nome: "Antiga" }, { id: id(6), ativo: false });
    abrir([dupla]);
    expect(await lerMarcadas("franquia")).toEqual([
      { contaId: id(1), nome: "Bebedouro · Nova", administrada: false },
      { contaId: id(5), nome: "Bebedouro · Antiga", administrada: true },
    ]);
  });
});

describe("a chave", () => {
  const salvar = async (n: number, corpo: unknown) =>
    (await PATCH(new NextRequest("http://app.test/x", { method: "PATCH", body: JSON.stringify(corpo) }), { params: Promise.resolve({ id: id(n) }) })).status;
  const conta = (n: number) => banco.tabelas.smartads_contas_meta.find((c) => c.id === id(n))!;

  it("liga e desliga sem mexer em mais nada", async () => {
    const antes = { ...conta(2) };
    expect(await salvar(2, { administrada: true })).toBe(200);
    expect(conta(2)).toEqual({ ...antes, administrada: true });
    expect(await salvar(2, { administrada: false })).toBe(200);
    expect(conta(2)).toEqual(antes);
  });

  it("recusa valor torto, conta que não existe e conta única", async () => {
    for (const corpo of [{}, null, { administrada: "true" }, { administrada: 1 }]) expect(await salvar(2, corpo)).toBe(400);
    expect(await salvar(9, { administrada: true })).toBe(404);
    expect(await salvar(4, { administrada: false })).toBe(400);
    expect(banco.gravacoes).toEqual([]);
  });

  it("o agente com chave total usa; o de leitura não", () => {
    const f = FERRAMENTAS.find((x) => x.nome === "marcar_administrada")!;
    const { metodo, caminho, corpo } = f.montar({ empresa_id: id(7), conta_id: id(2), administrada: true });
    expect(corpo).toEqual({ administrada: true });
    expect(f.somenteLeitura).toBe(false);
    expect(decidirAcesso("total", metodo, caminho).ok).toBe(true);
    expect(decidirAcesso("leitura", metodo, caminho).ok).toBe(false);
  });
});

it("o Raio-X soma as administradas, com ou sem boost, e nunca a Expansão", async () => {
  abrir([
    unidade(1, "Matão", { administrada: true, boost_automatico_ativo: false }),
    unidade(2, "Sorocaba", { boost_automatico_ativo: true }),
    unidade(3, "Dona Baunilha - Expansão", { administrada: true }),
    unidade(4, "Dona Baunilha - Principal", { administrada: true }),
  ]);
  expect((await carregarSaudeRede("franquia", 30)).linhas.map((l) => l.unidade)).toEqual(["Dona Baunilha - Principal", "Matão"]);
});
