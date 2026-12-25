import { NextRequest, type NextFetchEvent } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = { getSession: vi.fn(), getUser: vi.fn() };
vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({ auth }) }));
vi.mock("@/lib/supabase/admin", () => ({ criarClienteAdmin: () => ({}) }));

import { middleware } from "@/middleware";

const NAVEGADOR = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";
const pedir = (caminho: string, accept: string, method = "GET") =>
  middleware(new NextRequest(`https://app.test${caminho}`, { method, headers: { accept } }), { waitUntil: () => undefined } as unknown as NextFetchEvent);

describe("login expirado com o app aberto", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://banco.test");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "x");
    auth.getSession.mockResolvedValue({ data: { session: null } });
    return () => vi.unstubAllEnvs();
  });
  it("a chamada de uma tela aberta recebe o motivo, não a página de login", async () => {
    for (const metodo of ["GET", "POST", "PATCH", "DELETE"]) {
      const r = await pedir("/api/unidade-eventos", "*/*", metodo);
      expect(r.status).toBe(401);
      expect((await r.json()).erro).toContain("Seu login expirou");
    }
  });
  it("página, arquivo para baixar e botão de sair vão para o login", async () => {
    for (const [caminho, metodo] of [["/estrategias?dias=7", "GET"], ["/api/relatorio-rede?mes=2026-12", "GET"], ["/api/auth/logout", "POST"]]) {
      const r = await pedir(caminho, NAVEGADOR, metodo);
      expect(r.status).toBe(307);
      expect(new URL(r.headers.get("location")!).pathname).toBe("/login");
    }
  });
  it("a troca de tela dentro do app também", async () => {
    const r = await pedir("/estrategias?_rsc=abc", "*/*");
    expect(new URL(r.headers.get("location")!).pathname).toBe("/login");
  });
  it("sessão que o servidor de login não confirma: igual; e a tela de login sempre abre", async () => {
    const user = { id: "u", app_metadata: {} };
    auth.getSession.mockResolvedValue({ data: { session: { user } } });
    auth.getUser.mockResolvedValue({ data: { user: null } });
    expect((await pedir("/api/unidade-eventos", "*/*")).status).toBe(401);
    expect((await pedir("/boost", NAVEGADOR)).status).toBe(307);
    expect((await pedir("/login", NAVEGADOR)).status).toBe(200);
  });
});
