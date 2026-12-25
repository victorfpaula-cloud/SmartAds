"use client";

import Link from "next/link";
import SeletorTema from "@/components/SeletorTema";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  House,
  Binoculars,
  Lightning,
  ChartBar,
  Megaphone,
  Plus,
  X,
  DotsThree,
  SignOut,
  type Icon,
} from "@phosphor-icons/react";

const ICONES: Record<string, Icon> = {
  inicio: House,
  radar: Binoculars,
  boost: Lightning,
  campanhas: Megaphone,
  resultados: ChartBar,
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
const EVENTO_CRIAR = "smartads:abrir-criar";

/** Botão "+" do topo (celular e computador): abre a folha de criar. */
export function BotaoCriarTopo() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(EVENTO_CRIAR))}
      aria-haspopup="dialog"
      aria-label="Criar"
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-on-accent shadow-[0_6px_18px_-6px_rgb(var(--accent)/0.6)] transition hover:bg-accent-strong sm:h-9 sm:w-9"
    >
      <Plus size={20} weight="bold" />
    </button>
  );
}

/** Botão "⋯" do topo: abre os ajustes (trocar de conta, conexões, aparência, sair). */
export function BotaoMenuMovel() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(EVENTO_MENU))}
      aria-haspopup="dialog"
      aria-label="Ajustes"
      className="botao-icone-vidro flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-neutral-200 sm:h-9 sm:w-9"
    >
      <DotsThree size={22} weight="bold" />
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

type Folha = null | "menu" | "criar";
/** Folha que estava aberta quando as barras da espera saíram, e a página esperada: só continua aberta se
 * foi essa a que chegou (quem tocou em voltar no meio não encontra os Ajustes abertos na anterior). */
let folhaDaEspera: { folha: Folha; caminho: string } | null = null;
const useEfeitoAntesDePintar = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Navegação do celular: barra de baixo com as abas fixas (1 a 5), mais as folhas "Criar" e "Ajustes"
 * (abertas pelos botões do topo, no celular e no computador). */
export default function NavegacaoMovel({
  barra,
  grupos,
  acoes,
  emEspera = false,
}: {
  barra: ItemBarra[];
  grupos: GrupoMenu[];
  acoes: ItemLista[];
  /** Barras da tela de espera: se a página chegar com uma folha aberta, ela continua aberta. */
  emEspera?: boolean;
}) {
  const caminho = usePathname() ?? "/";
  const abaAberta = useSearchParams()?.get("aba") ?? "resumo";
  const [aberta, setAberta] = useState<Folha>(null);
  const botaoFechar = useRef<HTMLButtonElement>(null);
  const folha = useRef<HTMLDivElement>(null);
  const origemDoFoco = useRef<HTMLElement | null>(null);

  // Mudou de página com a folha aberta: fecha.
  const caminhoDaFolha = useRef(caminho);
  useEffect(() => {
    if (caminhoDaFolha.current !== caminho) setAberta(null);
    caminhoDaFolha.current = caminho;
  }, [caminho]);

  const agora = useRef({ folha: aberta, caminho });
  agora.current = { folha: aberta, caminho };
  useEfeitoAntesDePintar(() => {
    if (folhaDaEspera?.folha && folhaDaEspera.caminho === agora.current.caminho) setAberta(folhaDaEspera.folha);
    folhaDaEspera = null;
    return () => {
      if (emEspera) folhaDaEspera = agora.current;
    };
  }, [emEspera]);

  useEffect(() => {
    const abrirMenu = () => setAberta("menu");
    const abrirCriar = () => setAberta("criar");
    window.addEventListener(EVENTO_MENU, abrirMenu);
    window.addEventListener(EVENTO_CRIAR, abrirCriar);
    return () => {
      window.removeEventListener(EVENTO_MENU, abrirMenu);
      window.removeEventListener(EVENTO_CRIAR, abrirCriar);
    };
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
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape") return setAberta(null);
      if (e.key !== "Tab") return;
      // Mantém o Tab dentro da folha aberta.
      const itens = Array.from(
        folha.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled]):not([tabindex="-1"])') ?? []
      );
      if (!itens.length) return;
      const primeiro = itens[0];
      const ultimo = itens[itens.length - 1];
      if (e.shiftKey && document.activeElement === primeiro) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault();
        primeiro.focus();
      }
    };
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
    // Abas de unidade (?aba=) acendem pela aba aberta; as outras, pelo caminho.
    const ligado = b.href.includes("?aba=") ? caminho.startsWith("/unidade/") && b.href.endsWith(`?aba=${abaAberta}`) : ativoBarra === b.href;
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
        className={`barra-vidro fixed inset-x-0 bottom-0 z-30 grid items-end border-t px-2 sm:hidden ${barra.length < 2 ? "hidden" : ""}`}
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 6px)", gridTemplateColumns: `repeat(${barra.length}, minmax(0, 1fr))` }}
      >
        {barra.map(botaoBarra)}
      </nav>

      {aberta && (
        <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-start sm:pt-20">
          <button type="button" aria-label="Fechar" onClick={() => setAberta(null)} tabIndex={-1} aria-hidden="true" className="absolute inset-0 bg-black/70" />
          <div
            ref={folha}
            role="dialog"
            aria-modal="true"
            aria-label={aberta === "menu" ? "Ajustes" : "Criar"}
            className="relative flex max-h-[88%] w-full flex-col gap-3 overflow-y-auto overscroll-contain rounded-t-3xl border-t border-white/10 bg-ink-900 px-4 pt-4 sm:max-h-[80vh] sm:max-w-md sm:rounded-3xl sm:border sm:pb-5"
            style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 20px)" }}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-neutral-100">{aberta === "menu" ? "Ajustes" : "Criar"}</h2>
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
            {aberta === "menu" && (
              <form action="/api/auth/logout" method="POST">
                <button
                  type="submit"
                  className="flex min-h-[48px] w-full items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 text-[15px] font-semibold text-neutral-200"
                >
                  <SignOut size={18} /> Sair
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
