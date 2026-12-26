import { describe, expect, it } from "vitest";
import { avisoDePostRepetido, codigoDoPost, usosDoPost, type UsoDoPost } from "@/lib/postRepetido";

const uso = (o: Partial<UsoDoPost>): UsoDoPost => ({ midias: ["1"], codigo: null, campanha: "Boost 24/12", noAr: true, fim: "2026-12-28T02:59:00+0000", ...o });

describe("post repetido", () => {
  it("lê o código do post em qualquer formato de endereço", () => {
    expect(["https://www.instagram.com/p/DAbc_1-x/", "https://instagram.com/reel/DAbc_1-x/?igsh=1", "https://www.instagram.com/loja.x/reel/DAbc_1-x", "https://www.instagram.com/loja/", undefined].map(codigoDoPost)).toEqual(["DAbc_1-x", "DAbc_1-x", "DAbc_1-x", null, null]);
  });

  it("acha o post pelo id ou pelo endereço, e campanha com vários anúncios conta uma vez", () => {
    const usos = [uso({ noAr: false }), uso({}), uso({ midias: ["9"], codigo: "XYZ", campanha: "Reel", noAr: false }), uso({ midias: ["7"], campanha: "Outra" })];
    expect(usosDoPost(usos, { id: "1" }).map((u) => [u.campanha, u.noAr])).toEqual([["Boost 24/12", true]]);
    expect(usosDoPost(usos, { id: "2", permalink: "https://www.instagram.com/p/XYZ/" }).map((u) => u.campanha)).toEqual(["Reel"]);
    expect(usosDoPost(usos, { id: "2", permalink: "https://www.instagram.com/p/OUTRO/" })).toEqual([]);
    expect(usosDoPost(usos, { id: "2" })).toEqual([]);
  });

  it("diz o que está acontecendo com o post", () => {
    expect(avisoDePostRepetido([])).toBeNull();
    expect(avisoDePostRepetido([uso({})])).toBe("Este post já está no ar na campanha “Boost 24/12”, até 27/12. Dá para criar outra, mas elas vão disputar o mesmo público.");
    expect(avisoDePostRepetido([uso({}), uso({ campanha: "B" }), uso({ campanha: "C", noAr: false })])).toMatch(/no ar em 2 campanhas/);
    expect(avisoDePostRepetido([uso({ noAr: false })])).toBe("Este post já foi usado na campanha “Boost 24/12”, que foi até 27/12.");
    expect(avisoDePostRepetido([uso({ noAr: false, fim: null })])).toBe("Este post já foi usado na campanha “Boost 24/12”.");
  });
});
