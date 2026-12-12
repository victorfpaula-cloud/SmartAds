/** @type {import('next').NextConfig} */
const nextConfig = {
  // jsPDF roda no servidor (relatório mensal por e-mail): fica fora do bundle pra usar a versão de Node.
  experimental: { serverComponentsExternalPackages: ["jspdf"] },
  // Telas que saíram do app (Planejamento): quem tinha o link salvo cai na visão geral, em vez de um 404.
  async redirects() {
    return [
      { source: "/estrategias/moldes", destination: "/estrategias", permanent: false },
      { source: "/estrategias/campanhas-mae/:path*", destination: "/estrategias", permanent: false },
      { source: "/estrategias/planos/:path*", destination: "/estrategias", permanent: false },
      { source: "/estrategias/calendario", destination: "/estrategias", permanent: false },
      { source: "/campanhas/nova-do-plano/:path*", destination: "/campanhas", permanent: false },
      // Automação e Diagnóstico por IA também saíram.
      { source: "/automacao", destination: "/", permanent: false },
      { source: "/estrategias/diagnostico/:path*", destination: "/estrategias/semaforo", permanent: false },
    ];
  },
  experimental: {
    // Importa só os ícones usados (o pacote tem milhares).
    optimizePackageImports: ["@phosphor-icons/react"],
  },
  async headers() {
    return [
      {
        // Todas as páginas do app (fora os estáticos do _next, já versionados a cada deploy) —
        // força sempre buscar a versão mais nova em vez de reaproveitar uma tela antiga em cache
        // (mesmo ajuste feito nos apps irmãos, por causa do Safari no iPhone/iPad).
        source: "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|webmanifest|woff2)$).*)",
        headers: [
          {
            key: "Cache-Control",
            value: "no-store, must-revalidate",
          },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
