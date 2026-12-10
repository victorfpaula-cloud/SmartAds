import { describe, expect, it } from "vitest";
import { MODELOS_CAMPANHA } from "@/lib/meta/modelos";

describe("Mensagens no WhatsApp (Click-to-WhatsApp)", () => {
  const m = MODELOS_CAMPANHA.mensagens_whatsapp;

  it("otimiza para conversas e destino WhatsApp, sem link nem formulário", () => {
    expect(m.optimizationGoal).toBe("CONVERSATIONS");
    expect(m.destinationType).toBe("WHATSAPP");
    expect(m.exigeLink).toBe(false);
    expect(m.exigeFormulario).toBe(false);
  });

  it("aceita arte nova (dark post) e publicação existente", () => {
    expect(m.permiteUsarPostExistente).toBe(true);
  });
});
