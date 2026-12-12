"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export interface AbaPagina {
  href: string;
  label: string;
  /** Prefixos extras que também acendem essa aba. */
  tambem?: string[];
}

/** Abas dentro de uma tela (ex.: No ar | Últimas 24h). Só mudam a seção; o menu de cima
 * continua o mesmo. */
export default function AbasPagina({ abas, destaque = false }: { abas: AbaPagina[]; destaque?: boolean }) {
  const caminho = usePathname() ?? "";
  const casa = (a: AbaPagina) =>
    Math.max(-1, ...[a.href, ...(a.tambem ?? [])].filter((h) => caminho === h || caminho.startsWith(`${h}/`)).map((h) => h.length));
  // Quando duas abas casam (ex.: "/campanhas" e "/campanhas/24h"), acende só a mais específica.
  const melhor = Math.max(-1, ...abas.map(casa));
  const bate = (a: AbaPagina) => melhor >= 0 && casa(a) === melhor;
  if (destaque) {
    // Controle segmentado: uma linha só, cada aba com a mesma largura (rola de lado se não couber).
    return (
      <nav aria-label="Seções" className="scrollbar-none mb-5 flex gap-1 overflow-x-auto rounded-2xl border border-white/10 bg-white/[0.04] p-1">
        {abas.map((a) => (
          <Link
            key={a.href}
            href={a.href}
            aria-current={bate(a) ? "page" : undefined}
            className={`flex-1 whitespace-nowrap rounded-xl px-4 py-2.5 text-center text-sm ${
              bate(a) ? "pilula-ativa font-semibold text-neutral-100" : "font-medium text-neutral-400 hover:text-neutral-200"
            }`}
          >
            {a.label}
          </Link>
        ))}
      </nav>
    );
  }
  return (
    <div className="mb-5 flex flex-wrap gap-2">
      {abas.map((a) => (
        <Link
          key={a.href}
          href={a.href}
          aria-current={bate(a) ? "page" : undefined}
          className={
            bate(a)
              ? "pilula-ativa rounded-lg px-3.5 py-2 text-[13px] font-semibold text-neutral-100"
              : "rounded-lg bg-white/[0.04] px-3.5 py-2 text-[13px] font-medium text-neutral-400 hover:bg-white/[0.08] hover:text-neutral-200"
          }
        >
          {a.label}
        </Link>
      ))}
    </div>
  );
}
