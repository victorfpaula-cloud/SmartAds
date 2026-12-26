"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "@phosphor-icons/react";

/** Janela por cima da tela: folha embaixo no celular, caixa no meio no computador. Fecha no X, no Esc ou
 * tocando fora. Vai direto no <body> porque um card com desfoque prende o `position: fixed` dentro dele. */
export default function Janela({
  titulo,
  onFechar,
  ocupada = false,
  children,
}: {
  titulo: string;
  onFechar: () => void;
  /** Salvando: não fecha por engano no meio. */
  ocupada?: boolean;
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
    const antes = document.activeElement as HTMLElement | null;
    const rolagem = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    caixa.current?.focus();

    const aoTeclar = (e: KeyboardEvent) => {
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
      document.body.style.overflow = rolagem;
      window.removeEventListener("keydown", aoTeclar);
      visivel?.removeEventListener("resize", medir);
      visivel?.removeEventListener("scroll", medir);
      antes?.focus?.();
    };
  }, [montada]);

  if (!montada) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" style={{ paddingBottom: teclado || undefined }}>
      <div aria-hidden="true" onClick={() => fechar.current()} className="absolute inset-0 bg-black/70" />
      <div
        ref={caixa}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        className="relative flex max-h-[88%] w-full flex-col overflow-y-auto overscroll-contain rounded-t-3xl border-t border-white/10 bg-ink-900 px-5 pt-4 shadow-2xl outline-none sm:max-w-md sm:rounded-3xl sm:border sm:pb-5"
        style={{ paddingBottom: teclado ? 16 : "calc(env(safe-area-inset-bottom) + 20px)" }}
      >
        <div className="flex items-center justify-between gap-3">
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
        {children}
      </div>
    </div>,
    document.body
  );
}
