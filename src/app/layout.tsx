import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { lerAcesso } from "@/lib/acesso";
import { Suspense } from "react";
import FeedbackDeNavegacao from "@/components/FeedbackDeNavegacao";
import ModoConsulta from "@/components/ModoConsulta";

export const metadata: Metadata = {
  title: "SmartAds",
  description: "Gerenciador de anúncios Meta Ads simplificado, pra agência com múltiplos clientes",
  // Mesmo padrão dos apps irmãos (ver chatbot-direct): ícones (src/app/icon.png e apple-icon.png,
  // servidos automaticamente pelo Next) + manifest, pra aparecer como app de verdade — com ícone
  // próprio, sem a barra do navegador — ao "Adicionar à Tela de Início" no iPhone/iPad.
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "SmartAds",
  },
  // O Next 16 só escreve "mobile-web-app-capable". O iPhone lê o nome da Apple para abrir sem as barras do
  // navegador e aplicar o estilo da barra de status acima.
  other: { "apple-mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = {
  // Barra de status do iPhone acompanha o tema do aparelho (claro de dia, escuro à noite).
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f6ff" },
    { media: "(prefers-color-scheme: dark)", color: "#0d1228" },
  ],
  // Sem isso, o iPhone/iPad ignora `env(safe-area-inset-bottom)` no CSS (a variável some a 0) e a
  // barra de abas fixa some por baixo da barra de gestos assim que o app roda "Adicionado à Tela
  // de Início" (modo standalone, sem a barra do Safari que antes empurrava o conteúdo pra cima).
  viewportFit: "cover",
};

// Mesmo par de fontes dos apps irmãos: Space Grotesk pros títulos/números (classe font-display,
// ver tailwind.config.ts), Manrope pro corpo. Arquivos (variáveis, subconjunto latin) guardados em
// src/app/fonts — antes vinham do Google Fonts na hora do build e o deploy falhava de vez em
// quando quando o Google não respondia direito.
const fonteDisplay = localFont({
  src: "./fonts/SpaceGrotesk-latin.woff2",
  weight: "500 700",
  display: "swap",
  variable: "--font-display",
});
const fonteCorpo = localFont({
  src: "./fonts/Manrope-latin.woff2",
  weight: "400 800",
  display: "swap",
  variable: "--font-body",
});

// Aplica o tema escolhido à mão (Claro/Escuro) antes da primeira pintura, para não piscar. Sem
// escolha guardada, vale o tema do aparelho (ver globals.css).
const SCRIPT_TEMA =
  "try{var t=localStorage.getItem('smartads-tema');if(t==='claro'||t==='escuro')document.documentElement.setAttribute('data-tema',t)}catch(e){}";

/** O aviso de "acesso só de consulta" busca o acesso por conta própria, fora do caminho da página:
 * o layout não espera mais o login ser validado para começar a mostrar a tela. */
async function AvisoModoConsulta() {
  const acesso = await lerAcesso().catch(() => null);
  return acesso?.restrito && !acesso.podeEditar ? <ModoConsulta /> : null;
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className={`${fonteDisplay.variable} ${fonteCorpo.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_TEMA }} />
      </head>
      <body className="bg-ink-950 font-sans text-neutral-100 antialiased">
        {/* Fundo de luz suave (índigo e azul-céu) atrás do vidro fosco. Sem blur nem position:fixed:
            um gradiente radial já é suave até "transparent" sozinho. As cores vêm do tema. */}
        <div className="fundo-app min-h-dvh">
          {children}
          <Suspense fallback={null}>
            <FeedbackDeNavegacao />
          </Suspense>
          <Suspense fallback={null}>
            <AvisoModoConsulta />
          </Suspense>
        </div>
      </body>
    </html>
  );
}
