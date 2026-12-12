import AbasPagina from "@/components/AbasPagina";
import { lerAmbiente } from "@/lib/ambiente";

/** Seção "Campanhas": o que está no ar, o resultado das últimas 24h, o delivery e os públicos.
 * Vale para franquia e conta única (antes era só da franquia). */
export function AbasCampanhas() {
  return (
    <AbasPagina
      destaque
      abas={[
        { href: "/campanhas", label: "No ar", tambem: ["/campanhas/nova", "/campanhas/nova-rede", "/campanhas/conta", "/campanhas/duplicar"] },
        { href: "/campanhas/24h", label: "Últimas 24h" },
        { href: "/delivery", label: "Delivery" },
        { href: "/publicos", label: "Públicos" },
      ]}
    />
  );
}

/** Seção "Resultados": análise (só franquia), dinheiro e relatórios. */
export async function AbasResultados() {
  const ambiente = await lerAmbiente();
  const franquia = ambiente?.tipo === "franquia";
  return (
    <AbasPagina
      destaque
      abas={[
        ...(franquia
          ? [{ href: "/analise", label: "Análise", tambem: ["/estrategias/saude-rede", "/estrategias/analise-trafego", "/estrategias/ranking"] }]
          : []),
        { href: "/financeiro", label: "Financeiro", tambem: ["/financeiro/investimentos", "/financeiro/ritmo"] },
        { href: "/relatorios", label: "Relatórios", tambem: ["/relatorio-ads"] },
      ]}
    />
  );
}

/** Saúde da rede: os números somados e a análise comparativa do tráfego entre as unidades. */
export function AbasSaudeRede() {
  return (
    <AbasPagina
      abas={[
        { href: "/estrategias/saude-rede", label: "Números da rede" },
        { href: "/estrategias/analise-trafego", label: "Análise do tráfego" },
        { href: "/estrategias/ranking", label: "Ranking das unidades" },
      ]}
    />
  );
}
