import { describe, expect, it } from "vitest";
import { anotarMudanca, tirarVencidas } from "@/lib/mudancasLocais";

const desligado = { a: { ligado: false, valor: 1000 }, b: { ligado: false, valor: 700 } };
const comA = { ...desligado, a: { ligado: true, valor: 1000 } };

describe("mudanças locais por cima do servidor", () => {
  const ligueiA = anotarMudanca({}, desligado, "a", { ligado: true });

  it("vale enquanto o servidor repete o valor de antes", () => {
    expect(tirarVencidas(ligueiA, { ...desligado })).toBe(ligueiA);
    expect(ligueiA.a.campos).toEqual({ ligado: true });
  });

  it("sai quando o servidor responde, e não volta se outro aparelho desligar depois", () => {
    const depois = tirarVencidas(ligueiA, comA);
    expect(depois).toEqual({});
    expect(tirarVencidas(depois, desligado)).toEqual({});
  });

  it("a resposta de uma unidade não apaga a mudança de outra", () => {
    const asDuas = anotarMudanca(ligueiA, desligado, "b", { ligado: true });
    expect(Object.keys(tirarVencidas(asDuas, comA))).toEqual(["b"]);
  });

  it("junta duas mudanças seguidas na mesma unidade", () => {
    expect(anotarMudanca(ligueiA, desligado, "a", { valor: 2500 }).a.campos).toEqual({ ligado: true, valor: 2500 });
  });

  it("some junto com a unidade que saiu da lista", () => {
    expect(tirarVencidas(ligueiA, { b: desligado.b })).toEqual({});
  });
});
