import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { bancoFalso } from "./bancoFalso";

const banco = bancoFalso({
  smartads_empresas: [
    { id: "a", nome: "Stop Bike", tipo: "individual", ativo: true },
    { id: "b", nome: "StopBike", tipo: "individual", ativo: false },
  ],
});
vi.mock("@/lib/supabase/admin", () => ({ criarClienteAdmin: () => ({ from: (t: string) => banco.from(t) }) }));

import { obterEmpresasParaInicio } from "@/lib/inicio";

describe("empresa escondida", () => {
  it("não aparece no Início", async () => {
    expect((await obterEmpresasParaInicio()).map((e) => e.nome)).toEqual(["Stop Bike"]);
  });
  it("toda lista de empresas do app pula as escondidas", () => {
    const arquivos = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !f.includes("__tests__"));
    const listas = arquivos.flatMap((f) =>
      [...readFileSync(join("src", f), "utf8").matchAll(/from\("smartads_empresas"\)\s*\.select\("[^"]*"\)(?:\s*\.\w+\([^)]*\))*/g)]
        .map((m) => m[0])
        .filter((q) => /\.order\("nome"\)|\.eq\("tipo"/.test(q) && !q.includes('.eq("id"'))
        .map((q) => ({ f, ok: q.includes('.eq("ativo", true)') }))
    );
    expect(listas.length).toBeGreaterThan(8);
    expect(listas.filter((l) => !l.ok)).toEqual([]);
  });
});
