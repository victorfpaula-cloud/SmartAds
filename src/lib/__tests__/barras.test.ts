import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  acoesDeCriar,
  ajustesDasBarras,
  aoTrocarDeConta,
  barrasLembradas,
  esquecerBarras,
  itensDasBarras,
  lembrarBarras,
  lembrarContas,
  permissoesDasBarras,
  retomarConta,
  unidadeDoCaminho,
  type DadosDasBarras,
} from "@/lib/barras";

const rede = { id: "aaaaaaaa-0000-4000-8000-000000000001", nome: "Rede A", tipo: "franquia" as const };
const loja = { id: "bbbbbbbb-0000-4000-8000-000000000002", nome: "Loja B", tipo: "individual" as const };
const dono = { restrito: false, podeEditar: true, podeVoltar: true };
const naRede: DadosDasBarras = { ambiente: rede, ...dono };
const naLoja: DadosDasBarras = { ambiente: loja, ...dono };
const naVisaoGeral: DadosDasBarras = { ambiente: null, ...dono };
const rotulos = (d: DadosDasBarras, unidade?: string) => itensDasBarras(d, unidade).map((i) => i.label);

describe("abas das barras", () => {
  it("muda conforme a visão geral, a franquia, a conta única e a unidade", () => {
    expect(rotulos(naVisaoGeral)).toEqual(["Início", "Boost", "Resultados"]);
    expect(rotulos(naRede)).toEqual(["Início", "Radar", "Boost", "Campanhas", "Resultados"]);
    expect(rotulos(naLoja)).toEqual(["Início", "Boost", "Campanhas", "Resultados"]);
    expect(rotulos(naRede, "u1")).toEqual(["Resumo", "Boost", "Campanhas", "Posts", "Financeiro"]);
    expect(itensDasBarras(naRede, "u1")[1].href).toBe("/unidade/u1?aba=boost");
  });

  it("usuário restrito só vê o Início na visão geral, e não vê contas, acessos nem agentes", () => {
    const restrito = { restrito: true, podeEditar: false, podeVoltar: false };
    expect(rotulos({ ambiente: null, ...restrito })).toEqual(["Início"]);
    const itens = ajustesDasBarras({ ambiente: rede, ...restrito })[0].itens.map((i) => i.label);
    expect(itens).toEqual(["Financeiro"]);
  });

  it("os ajustes do dono incluem trocar de conta e, na unidade, as configurações dela", () => {
    expect(ajustesDasBarras(naRede)[0].itens.map((i) => i.label)).toEqual([
      "Financeiro", "Trocar de conta", "Contas e conexões", "Acessos", "Acesso para agentes",
    ]);
    expect(ajustesDasBarras(naRede, "u1")[0].itens[1]).toMatchObject({ label: "Configurações da unidade", href: "/unidade/u1?aba=ajustes" });
    expect(ajustesDasBarras(naVisaoGeral)[0].itens[0].href).toBe("/api/ambiente?limpar=1&ir=%2Ffinanceiro");
  });

  it("criar em várias unidades só aparece na franquia", () => {
    expect(acoesDeCriar(rede).map((a) => a.href)).toContain("/campanhas/nova-rede");
    expect(acoesDeCriar(loja).map((a) => a.href)).not.toContain("/campanhas/nova-rede");
  });

  it("restrito com mais de uma empresa pode voltar; com uma só, não", () => {
    const base = { restrito: true, podeEditar: false, email: null };
    expect(permissoesDasBarras({ ...base, empresas: ["a"] }).podeVoltar).toBe(false);
    expect(permissoesDasBarras({ ...base, empresas: ["a", "b"] }).podeVoltar).toBe(true);
  });
});

describe("barras na tela de espera", () => {
  beforeEach(esquecerBarras);

  it("sem nada lembrado não inventa barra", () => {
    expect(barrasLembradas("/boost")).toBeNull();
    expect(barrasLembradas("/")).toBeNull();
  });

  it("mostra as da conta aberta, e a visão geral nas páginas gerais", () => {
    lembrarBarras(naVisaoGeral, true);
    lembrarBarras(naRede, false);
    expect(barrasLembradas("/boost")?.ambiente?.nome).toBe("Rede A");
    expect(barrasLembradas("/contas")?.ambiente).toBeNull();
  });

  it("abrir Contas no meio do caminho não troca a conta aberta", () => {
    lembrarBarras(naRede, false);
    lembrarBarras(naVisaoGeral, true);
    expect(barrasLembradas("/campanhas")?.ambiente?.nome).toBe("Rede A");
  });

  it("ao trocar de conta nunca mostra o nome da anterior", () => {
    lembrarBarras(naRede, false);
    aoTrocarDeConta(new URLSearchParams(`empresa=${loja.id}`));
    expect(barrasLembradas("/boost")).toBeNull();
    lembrarContas([rede, loja], dono);
    expect(barrasLembradas("/boost")?.ambiente?.nome).toBe("Loja B");
  });

  it("ao voltar para a visão geral, Boost abre sem conta (mesmo sem ter passado por ela)", () => {
    lembrarBarras(naRede, false);
    expect(barrasLembradas("/contas")).toEqual(naVisaoGeral);
    aoTrocarDeConta(new URLSearchParams("limpar=1&ir=%2Fboost"));
    expect(barrasLembradas("/boost")?.ambiente).toBeNull();
  });

  it("só avisa que está saindo quando outra conta já estava aberta", () => {
    const tocar = (busca: string) => aoTrocarDeConta(new URLSearchParams(busca));
    expect(tocar(`empresa=${rede.id}`)).toBe(false); // o app acabou de abrir
    expect(tocar(`empresa=${rede.id}&ir=%2Fboost`)).toBe(false); // a mesma conta
    expect(tocar("limpar=1&ir=%2F")).toBe(true);
    expect(tocar(`empresa=${loja.id}`)).toBe(true); // da visão geral, que também guarda telas
    expect(tocar(`empresa=${rede.id}`)).toBe(true); // direto de uma conta para outra
    expect(tocar("ir=%2F")).toBe(false);
  });

  it("Resultados da visão geral não sobra na memória de quem entra numa conta", () => {
    const abrir = (id: string) => aoTrocarDeConta(new URLSearchParams(`empresa=${id}`));
    lembrarBarras(naVisaoGeral, true); // Início: ainda não abriu nada que dependa da conta
    expect(abrir(rede.id)).toBe(false);
    esquecerBarras();
    lembrarBarras(naVisaoGeral, true);
    lembrarBarras(naVisaoGeral, false); // abriu Boost ou Resultados sem conta
    lembrarBarras(naVisaoGeral, true);
    expect(abrir(rede.id)).toBe(true);
  });

  it("ao voltar para a janela, a conta que está na tela volta a ser a aberta", () => {
    const gravados: string[] = [];
    vi.stubGlobal("document", {
      get cookie() {
        return `outro=1; smartads_ambiente=${loja.id}`;
      },
      set cookie(v: string) {
        gravados.push(v);
      },
    });
    retomarConta(loja.id);
    expect(gravados).toEqual([]);
    retomarConta(rede.id);
    retomarConta(null);
    vi.unstubAllGlobals();
    expect(gravados).toEqual([
      `smartads_ambiente=${rede.id}; path=/; max-age=31536000; samesite=lax`,
      "smartads_ambiente=; path=/; max-age=0; samesite=lax",
    ]);
  });

  it("acha a unidade pelo caminho", () => {
    expect(unidadeDoCaminho("/unidade/u1")).toBe("u1");
    expect(unidadeDoCaminho("/unidade/u1/x")).toBe("u1");
    expect(unidadeDoCaminho("/boost")).toBeUndefined();
  });
});
