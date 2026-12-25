import { describe, expect, it, vi } from "vitest";

const id = "2b1f7a52-5a1c-4b7e-9d1f-0c2a5f3e8d11";
let resposta: { data: unknown; error: { message: string } | null } = { data: null, error: null };
let cookie: string | undefined = id;
vi.mock("react", () => ({ cache: (f: unknown) => f }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (cookie ? { value: cookie } : undefined) }) }));
vi.mock("@/lib/supabase/admin", () => ({
  criarClienteAdmin: () => {
    const q = { from: () => q, select: () => q, eq: () => q, maybeSingle: async () => resposta };
    return q;
  },
}));

import { lerAmbiente } from "@/lib/ambiente";

describe("conta aberta", () => {
  it("lê a conta do cookie", async () => {
    resposta = { data: { id, nome: "Rede A", tipo: "franquia" }, error: null };
    expect(await lerAmbiente()).toEqual({ id, nome: "Rede A", tipo: "franquia" });
  });

  it("sem cookie, ou com a empresa apagada, é a visão geral", async () => {
    resposta = { data: null, error: null };
    expect(await lerAmbiente()).toBeNull();
    cookie = undefined;
    expect(await lerAmbiente()).toBeNull();
    cookie = id;
  });

  it("banco fora do ar dá erro, em vez de abrir os números de todas as empresas", async () => {
    resposta = { data: null, error: { message: "fetch failed" } };
    await expect(lerAmbiente()).rejects.toThrow("conta aberta");
  });
});
