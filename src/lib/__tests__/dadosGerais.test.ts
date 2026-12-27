import { describe, expect, it } from "vitest";
import { quaisUnidades } from "@/lib/dadosGeraisPdf";
import type { DadosGeraisRede } from "@/lib/dadosGeraisRede";

const dados = (unidades: number, administradasPor: string | null, unidadesSemLeitura = 0) => ({ unidades, administradasPor, unidadesSemLeitura }) as DadosGeraisRede;

describe("de quais unidades é cada número dos Dados gerais", () => {
  it("campanhas são da franquia; engajamento e seguidores, só das administradas", () => {
    expect(quaisUnidades(dados(4, "Victor", 2))).toEqual([
      "As campanhas são de toda a franquia, menos a conta Expansão (2 sem leitura agora).",
      "Engajamento e seguidores são de 4 unidades administradas por Victor.",
    ]);
    expect(quaisUnidades(dados(1, "Victor"))[1]).toBe("Engajamento e seguidores são de 1 unidade administrada por Victor.");
  });

  it("quem tem acesso limitado não lê de quem são", () => {
    expect(quaisUnidades(dados(4, null)).join(" ")).toBe("As campanhas são de toda a franquia, menos a conta Expansão. Engajamento e seguidores são de 4 unidades.");
  });
});
