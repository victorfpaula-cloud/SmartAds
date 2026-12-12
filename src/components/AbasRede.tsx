import AbasPagina from "@/components/AbasPagina";
import { lerAmbiente } from "@/lib/ambiente";

/** Campanha oficial da rede: o molde (sequência), a campanha aplicada nas unidades e os planos. */
export function AbasCampanhaOficial() {
  return (
    <AbasPagina
      abas={[
        { href: "/estrategias/moldes", label: "1. Moldes (sequências)" },
        { href: "/estrategias/campanhas-mae", label: "2. Campanhas oficiais" },
        { href: "/estrategias/planos", label: "3. Planos aplicados" },
      ]}
    />
  );
}

/** Seção "Campanhas" da franquia: o que está no ar e o resultado das últimas 24h.
 * Só aparece dentro de uma franquia — conta única tem o próprio menu. */
export async function AbasCampanhas() {
  if ((await lerAmbiente())?.tipo !== "franquia") return null;
  return (
    <AbasPagina
      destaque
      abas={[
        { href: "/campanhas", label: "No ar", tambem: ["/campanhas/nova", "/campanhas/nova-rede", "/campanhas/conta"] },
        { href: "/campanhas/24h", label: "Últimas 24h" },
      ]}
    />
  );
}

/** Seção "Unidades" da franquia: o que se configura por unidade (boost, delivery, públicos) e o semáforo. */
export async function AbasUnidades() {
  if ((await lerAmbiente())?.tipo !== "franquia") return null;
  return (
    <AbasPagina
      destaque
      abas={[
        { href: "/boost", label: "Boost" },
        { href: "/delivery", label: "Delivery" },
        { href: "/publicos", label: "Públicos" },
        { href: "/estrategias/semaforo", label: "Semáforo" },
      ]}
    />
  );
}

/** Saúde da rede: os números somados e a análise comparativa do tráfego entre as unidades. */
export function AbasSaudeRede() {
  return (
    <AbasPagina
      destaque
      abas={[
        { href: "/estrategias/saude-rede", label: "Números da rede" },
        { href: "/estrategias/analise-trafego", label: "Análise do tráfego" },
        { href: "/estrategias/ranking", label: "Ranking das unidades" },
      ]}
    />
  );
}
