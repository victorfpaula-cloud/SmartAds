"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  House,
  Megaphone,
  Binoculars,
  Heartbeat,
  BellRinging,
  UsersThree,
  CurrencyCircleDollar,
  ChartBar,
  Robot,
  Lightning,
  Motorcycle,
  Target,
  Plugs,
  type Icon,
} from "@phosphor-icons/react";

const ICONES: Record<string, Icon> = {
  inicio: House,
  campanhas: Megaphone,
  radar: Binoculars,
  saude: Heartbeat,
  alertas: BellRinging,
  unidades: UsersThree,
  financeiro: CurrencyCircleDollar,
  relatorios: ChartBar,
  resultados: ChartBar,
  automacao: Robot,
  boost: Lightning,
  delivery: Motorcycle,
  publicos: Target,
  contas: Plugs,
};

export interface ItemMenu {
  href: string;
  label: string;
  /** Nome do ícone (ver ICONES). */
  icone?: keyof typeof ICONES;
  /** Prefixos extras de caminho que também acendem esse botão. */
  tambem?: string[];
}

const COLUNAS: Record<number, string> = {
  2: "grid-cols-2",
  3: "grid-cols-3",
  4: "grid-cols-4",
  5: "grid-cols-5",
  6: "grid-cols-6",
  7: "grid-cols-7",
  8: "grid-cols-8",
  9: "grid-cols-9",
};

/** Botões do menu — ícone + nome, em grade (quebra em duas linhas quando falta espaço). O ativo é o
 * de caminho mais específico que bate com a página aberta. */
export default function MenuNavegacao({ itens }: { itens: ItemMenu[] }) {
  const caminho = usePathname() ?? "/";
  const busca = useSearchParams();
  // Itens com "?aba=" (abas de uma unidade) acendem pela aba aberta, não só pelo caminho.
  const abaAberta = busca?.get("aba") ?? "resumo";
  const comAba = itens.filter((i) => i.href.includes("?aba="));
  if (comAba.length > 0 && caminho.startsWith("/unidade/")) {
    return (
      <nav aria-label="Seções da unidade" className={`grid gap-1.5 ${COLUNAS[itens.length] ?? "grid-cols-6"}`}>
        {itens.map((i) => {
          const Ico = i.icone ? ICONES[i.icone] : null;
          const ligado = i.href.endsWith(`?aba=${abaAberta}`);
          return (
            <Link
              key={i.href}
              href={i.href}
              aria-current={ligado ? "page" : undefined}
              className={`flex flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-center text-[12px] leading-tight ${
                ligado ? "pilula-ativa font-semibold text-neutral-100" : "bg-white/[0.04] font-medium text-neutral-400 hover:bg-white/[0.08] hover:text-neutral-200"
              }`}
            >
              {Ico && <Ico size={20} weight={ligado ? "fill" : "regular"} />}
              <span>{i.label}</span>
            </Link>
          );
        })}
      </nav>
    );
  }
  const bate = (i: ItemMenu) =>
    [i.href.split("?")[0], ...(i.tambem ?? [])].filter((h) => (h === "/" ? caminho === "/" : caminho === h || caminho.startsWith(`${h}/`)));
  let ativo = "";
  let melhor = -1;
  for (const i of itens) {
    for (const h of bate(i)) {
      if (h.length > melhor) {
        melhor = h.length;
        ativo = i.href;
      }
    }
  }

  return (
    <nav aria-label="Seções principais" className={`grid gap-1.5 ${COLUNAS[itens.length] ?? "grid-cols-6"}`}>
      {itens.map((i) => {
        const Ico = i.icone ? ICONES[i.icone] : null;
        const ligado = ativo === i.href;
        return (
          <Link
            key={i.href + i.label}
            href={i.href}
            aria-current={ligado ? "page" : undefined}
            prefetch={i.href.startsWith("/api/") ? false : undefined}
            className={`flex flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-center text-[12px] leading-tight ${
              ligado
                ? "pilula-ativa font-semibold text-neutral-100"
                : "bg-white/[0.04] font-medium text-neutral-400 hover:bg-white/[0.08] hover:text-neutral-200"
            }`}
          >
            {Ico && <Ico size={20} weight={ligado ? "fill" : "regular"} />}
            <span>{i.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
