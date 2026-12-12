import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      // Sem isso, "/8", "/12" e "/14" (bordas e fundos bem sutis, tipo border-white/8) não geram
      // nenhum CSS — o Tailwind só aceita opacidade "/N" se N estiver nessa escala. Mesmo ajuste
      // já usado no ShoppingHub, pelo mesmo motivo.
      opacity: {
        8: "0.08",
        12: "0.12",
        14: "0.14",
      },
      // Cores vêm de variáveis CSS (src/app/globals.css) para o app ter tema claro (de dia) e
      // escuro (à noite) sem trocar nenhuma classe nas telas. O formato "rgb(var(--x) / <alpha>)"
      // mantém funcionando as opacidades do Tailwind (border-white/10, bg-accent/15 etc.).
      colors: {
        white: "rgb(var(--branco) / <alpha-value>)",
        neutral: {
          50: "rgb(var(--n-50) / <alpha-value>)",
          100: "rgb(var(--n-100) / <alpha-value>)",
          200: "rgb(var(--n-200) / <alpha-value>)",
          300: "rgb(var(--n-300) / <alpha-value>)",
          400: "rgb(var(--n-400) / <alpha-value>)",
          500: "rgb(var(--n-500) / <alpha-value>)",
          600: "rgb(var(--n-600) / <alpha-value>)",
          700: "rgb(var(--n-700) / <alpha-value>)",
          800: "rgb(var(--n-800) / <alpha-value>)",
          900: "rgb(var(--n-900) / <alpha-value>)",
        },
        ink: {
          950: "rgb(var(--ink-950) / <alpha-value>)",
          900: "rgb(var(--ink-900) / <alpha-value>)",
          850: "rgb(var(--ink-850) / <alpha-value>)",
          800: "rgb(var(--ink-800) / <alpha-value>)",
        },
        accent: {
          DEFAULT: "rgb(var(--accent) / <alpha-value>)",
          strong: "rgb(var(--accent-strong) / <alpha-value>)",
        },
        // Texto sobre botão de acento: branco nos dois temas (o "white" acima inverte no claro).
        "on-accent": "#ffffff",
        warn: "rgb(var(--warn) / <alpha-value>)",
        danger: "rgb(var(--danger) / <alpha-value>)",
        ok: "rgb(var(--ok) / <alpha-value>)",
      },
      fontFamily: {
        display: ["var(--font-display)", "sans-serif"],
        sans: ["var(--font-body)", "sans-serif"],
      },
      keyframes: {
        "pop-in": {
          "0%": { opacity: "0", transform: "scale(0.85)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
        // "none" (não "translateY(0)") de propósito — mesmo cuidado documentado no chatbot-direct:
        // "translateY(0)" ainda conta como "tem transform" pro CSS pra sempre (fill-mode "both"),
        // criando um contexto de empilhamento que prende z-index internos e esconde dropdown atrás
        // de outros cards. "none" de verdade não cria contexto nenhum.
        entrada: {
          "0%": { opacity: "0", transform: "translateY(14px)" },
          "100%": { opacity: "1", transform: "none" },
        },
      },
      animation: {
        "pop-in": "pop-in 0.45s ease-out",
        entrada: "entrada 0.65s cubic-bezier(0.16,1,0.3,1) both",
      },
    },
  },
  plugins: [],
};

export default config;
