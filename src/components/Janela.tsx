"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "@phosphor-icons/react";

/** Janelas abertas, da primeira para a última: só a de cima ouve o teclado, e a página de baixo volta a
 * rolar quando a última fecha. */
const abertas: object[] = [];

/** Janela por cima da tela: folha embaixo no celular, caixa no meio no computador. Fecha no X, no Esc ou
 * tocando fora. Vai direto no <body> porque um card com desfoque prende o `position: fixed` dentro dele. */
export default function Janela({
  titulo,
  onFechar,
  ocupada = false,
  mexida = false,
  larga = false,
  rodape,
  children,
}: {
  titulo: string;
  onFechar: () => void;
  /** Salvando: não fecha por engano no meio. */
  ocupada?: boolean;
  /** Já tem coisa escolhida e não salva: tocar fora sem querer não fecha. */
  mexida?: boolean;
  larga?: boolean;
  /** Fica sempre à vista embaixo, mesmo com o conteúdo rolando (o botão de salvar). */
  rodape?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  const caixa = useRef<HTMLDivElement>(null);
  const [montada, setMontada] = useState(false);
  // Altura do teclado do celular: sem isso ele cobre o botão de salvar.
  const [teclado, setTeclado] = useState(0);
  const fechar = useRef(onFechar);
  fechar.current = () => {
    if (!ocupada) onFechar();
  };

  useEffect(() => setMontada(true), []);

  useEffect(() => {
    if (!montada) return;
    const eu = {};
    const antes = document.activeElement as HTMLElement | null;
    abertas.push(eu);
    document.body.style.overflow = "hidden";
    // Quem quer o Enter pronto (ou o cursor no campo) marca com data-foco.
    (caixa.current?.querySelector<HTMLElement>("[data-foco]") ?? caixa.current)?.focus();

    const aoTeclar = (e: KeyboardEvent) => {
      if (abertas[abertas.length - 1] !== eu) return;
      if (e.key === "Escape") return fechar.current();
      if (e.key !== "Tab") return;
      const itens = Array.from(
        caixa.current?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled])'
        ) ?? []
      );
      if (!itens.length) return;
      const ultimo = itens[itens.length - 1];
      const atual = document.activeElement;
      if (e.shiftKey && (atual === itens[0] || atual === caixa.current)) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && atual === ultimo) {
        e.preventDefault();
        itens[0].focus();
      }
    };
    window.addEventListener("keydown", aoTeclar);

    const visivel = window.visualViewport;
    const medir = () => visivel && setTeclado(Math.max(0, Math.round(window.innerHeight - visivel.height - visivel.offsetTop)));
    visivel?.addEventListener("resize", medir);
    visivel?.addEventListener("scroll", medir);

    return () => {
      abertas.splice(abertas.indexOf(eu), 1);
      if (!abertas.length) document.body.style.overflow = "";
      window.removeEventListener("keydown", aoTeclar);
      visivel?.removeEventListener("resize", medir);
      visivel?.removeEventListener("scroll", medir);
      antes?.focus?.();
    };
  }, [montada]);

  if (!montada) return null;

  const respiro = { paddingBottom: teclado ? 16 : "calc(env(safe-area-inset-bottom) + 20px)" };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" style={{ paddingBottom: teclado || undefined }}>
      <div aria-hidden="true" onClick={() => !mexida && fechar.current()} className="absolute inset-0 bg-black/70" />
      <div
        ref={caixa}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        className={`relative flex max-h-[88%] w-full flex-col rounded-t-3xl border-t border-white/10 bg-ink-900 shadow-2xl outline-none sm:rounded-3xl sm:border ${
          larga ? "sm:max-w-lg" : "sm:max-w-md"
        }`}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 px-5 pt-4">
          <h2 id={id} className="font-display text-lg font-bold text-neutral-100">
            {titulo}
          </h2>
          <button
            type="button"
            onClick={() => fechar.current()}
            disabled={ocupada}
            aria-label="Fechar"
            className="botao-icone-vidro h-11 w-11 shrink-0 disabled:opacity-40"
          >
            <X size={16} weight="bold" />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-5" style={rodape ? { paddingBottom: 16 } : respiro}>
          {children}
        </div>
        {rodape && (
          <div className="shrink-0 border-t border-white/10 px-5 pt-3" style={respiro}>
            {rodape}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
