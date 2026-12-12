"use client";

import Link from "next/link";
import SeletorTema from "@/components/SeletorTema";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  House,
  Binoculars,
  Lightning,
  ChartBar,
  Megaphone,
  CurrencyCircleDollar,
  Plus,
  X,
  List,
  type Icon,
} from "@phosphor-icons/react";

const ICONES: Record<string, Icon> = {
  inicio: House,
  radar: Binoculars,
  boost: Lightning,
  analise: ChartBar,
  campanhas: Megaphone,
  financeiro: CurrencyCircleDollar,
};

export interface ItemBarra {
  href: string;
  label: string;
  icone: keyof typeof ICONES;
  /** Prefixos extras de caminho que também acendem o botão. */
  tambem?: string[];
}

export interface ItemLista {
  href: string;
  label: string;
  descricao?: string;
  tambem?: string[];
}

export interface GrupoMenu {
  titulo: string;
  itens: ItemLista[];
}

const EVENTO_MENU = "smartads:abrir-menu";

/** Botão "Menu" do topo (só celular): abre a folha com a lista completa. */
export function BotaoMenuMovel() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(EVENTO_MENU))}
      aria-haspopup="dialog"
      className="botao-icone-vidro flex h-10 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-neutral-200 sm:hidden"
    >
      <List size={16} />
      Menu
    </button>
  );
}

function melhorMatch(caminho: string, hrefs: Array<{ chave: string; prefixos: string[] }>): string {
  let ativo = "";
  let melhor = -1;
  for (const { chave, prefixos } of hrefs) {
    for (const h of prefixos) {
      const bate = h === "/" ? caminho === "/" : caminho === h || caminho.startsWith(`${h}/`);
      if (bate && h.length > melhor) {
        melhor = h.length;
        ativo = chave;
      }
    }
  }
  return ativo;
}

/** Navegação do celular: barra de baixo com 4 destinos e o botão "+" (criar) no meio, mais a folha do
 * menu completo (aberta pelo botão "Menu" do topo). No computador nada disso aparece. */
export default function NavegacaoMovel({
  barra,
  grupos,
  acoes,
}: {
  barra: ItemBarra[];
  grupos: GrupoMenu[];
  acoes: ItemLista[];
}) {
  const caminho = usePathname() ?? "/";
  const [aberta, setAberta] = useState<null | "menu" | "criar">(null);
  const botaoFechar = useRef<HTMLButtonElement>(null);
  const origemDoFoco = useRef<HTMLElement | null>(null);

  useEffect(() => setAberta(null), [caminho]);

  useEffect(() => {
    const abrir = () => setAberta("menu");
    window.addEventListener(EVENTO_MENU, abrir);
    return () => window.removeEventListener(EVENTO_MENU, abrir);
  }, []);

  // Ao abrir, o foco vai para o botão Fechar; ao fechar, volta ao botão que abriu.
  useEffect(() => {
    if (aberta) {
      origemDoFoco.current = document.activeElement as HTMLElement | null;
      botaoFechar.current?.focus();
    } else if (origemDoFoco.current) {
      origemDoFoco.current.focus?.();
      origemDoFoco.current = null;
    }
  }, [aberta]);

  useEffect(() => {
    if (!aberta) return;
    const aoTeclar = (e: KeyboardEvent) => e.key === "Escape" && setAberta(null);
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", aoTeclar);
    return () => {
      document.body.style.overflow = antes;
      window.removeEventListener("keydown", aoTeclar);
    };
  }, [aberta]);

  const ativoBarra = melhorMatch(
    caminho,
    barra.map((b) => ({ chave: b.href, prefixos: [b.href.split("?")[0], ...(b.tambem ?? [])] }))
  );
  const ativoLista = melhorMatch(
    caminho,
    grupos.flatMap((g) => g.itens).map((i) => ({ chave: i.href, prefixos: [i.href.split("?")[0], ...(i.tambem ?? [])] }))
  );

  const botaoBarra = (b: ItemBarra) => {
    const Ico = ICONES[b.icone];
    const ligado = ativoBarra === b.href;
    return (
      <Link
        key={b.href}
        href={b.href}
        prefetch={b.href.startsWith("/api/") ? false : undefined}
        aria-current={ligado ? "page" : undefined}
        className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
          ligado ? "text-accent-strong" : "text-neutral-400"
        }`}
      >
        <Ico size={24} weight={ligado ? "fill" : "regular"} />
        {b.label}
      </Link>
    );
  };

  return (
    <>
      <nav
        aria-label="Principal"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 items-end border-t border-white/10 bg-ink-950/90 px-2 backdrop-blur-xl sm:hidden"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 6px)" }}
      >
        {barra.slice(0, 2).map(botaoBarra)}
        <div className="flex justify-center pb-1.5">
          <button
            type="button"
            aria-label="Criar"
            aria-haspopup="dialog"
            onClick={() => setAberta("criar")}
            className="-mt-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-on-accent shadow-lg shadow-accent/40"
          >
            <Plus size={28} weight="bold" />
          </button>
        </div>
        {barra.slice(2, 4).map(botaoBarra)}
      </nav>

      {aberta && (
        <div className="fixed inset-0 z-40 sm:hidden">
          <button type="button" aria-label="Fechar" onClick={() => setAberta(null)} className="absolute inset-0 bg-black/70" />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={aberta === "menu" ? "Menu" : "Criar"}
            className="absolute inset-x-0 bottom-0 flex max-h-[88%] flex-col gap-3 overflow-y-auto overscroll-contain rounded-t-3xl border-t border-white/10 bg-ink-900 px-4 pt-4"
            style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 20px)" }}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-neutral-100">{aberta === "menu" ? "Menu" : "Criar"}</h2>
              <button
                ref={botaoFechar}
                type="button"
                onClick={() => setAberta(null)}
                className="botao-icone-vidro flex h-11 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-neutral-200"
              >
                <X size={14} /> Fechar
              </button>
            </div>

            {aberta === "criar" ? (
              <ul className="flex flex-col gap-2">
                {acoes.map((a) => (
                  <li key={a.href}>
                    <Link
                      href={a.href}
                      onClick={() => setAberta(null)}
                      prefetch={a.href.startsWith("/api/") ? false : undefined}
                      className="flex flex-col rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3.5"
                    >
                      <span className="text-[15px] font-semibold text-neutral-100">{a.label}</span>
                      {a.descricao && <span className="mt-0.5 text-xs text-neutral-400">{a.descricao}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              grupos.map((g) => (
                <section key={g.titulo} className="flex flex-col gap-1.5">
                  <h3 className="px-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-neutral-500">{g.titulo}</h3>
                  {g.itens.map((i) => {
                    const ligado = ativoLista === i.href;
                    return (
                      <Link
                        key={i.href + i.label}
                        href={i.href}
                        onClick={() => setAberta(null)}
                        prefetch={i.href.startsWith("/api/") ? false : undefined}
                        aria-current={ligado ? "page" : undefined}
                        className={`flex min-h-[48px] flex-col justify-center rounded-xl border px-4 py-2.5 ${
                          ligado ? "border-accent/40 bg-accent/10" : "border-white/10 bg-white/[0.03]"
                        }`}
                      >
                        <span className={`text-[15px] font-semibold ${ligado ? "text-accent-strong" : "text-neutral-100"}`}>{i.label}</span>
                        {i.descricao && <span className="text-xs text-neutral-400">{i.descricao}</span>}
                      </Link>
                    );
                  })}
                </section>
              ))
            )}
            {aberta === "menu" && (
              <section className="flex flex-col gap-1.5">
                <h3 className="px-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-neutral-500">Aparência</h3>
                <SeletorTema />
              </section>
            )}
          </div>
        </div>
      )}
    </>
  );
}
