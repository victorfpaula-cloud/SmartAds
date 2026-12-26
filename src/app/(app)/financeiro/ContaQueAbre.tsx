"use client";

import { Fragment, useEffect, useState, type ReactNode } from "react";
import { LINHA_DA_FICHA, LinhaDaFicha, type ResumoDaFicha } from "@/components/Ficha";

/** No celular a conta é uma linha que abre ao tocar; no computador vem sempre aberta. */
export default function ContaQueAbre({ id, resumo, aberta, children }: { id: string; resumo: ResumoDaFicha; aberta: boolean; children: ReactNode }) {
  const [abriu, setAbriu] = useState(aberta);

  // O aviso do alto da tela leva até a conta: ela já chega aberta.
  useEffect(() => {
    const conferir = () => {
      if (window.location.hash === `#${id}`) setAbriu(true);
    };
    conferir();
    window.addEventListener("hashchange", conferir);
    return () => window.removeEventListener("hashchange", conferir);
  }, [id]);

  return (
    <div id={id} className="scroll-mt-20 max-sm:border-b max-sm:border-white/[0.07] max-sm:last:border-b-0 sm:cartao-vidro sm:overflow-hidden">
      <button type="button" aria-expanded={abriu} onClick={() => setAbriu(!abriu)} className={`${LINHA_DA_FICHA} sm:hidden`}>
        <LinhaDaFicha {...resumo} seta={abriu ? "rotate-180" : ""} />
      </button>
      <div className={abriu ? "" : "hidden sm:block"}>{children}</div>
    </div>
  );
}

/** Mantém a ordem com que a tela abriu: corrigir ou conferir um saldo não faz a conta pular de lugar. */
export function ListaDeContas({ contas }: { contas: Array<{ id: string; ficha: ReactNode }> }) {
  const [ordem] = useState(() => contas.map((c) => c.id));
  const posicao = (id: string) => (ordem.includes(id) ? ordem.indexOf(id) : ordem.length);
  return (
    <div className="mt-6 max-sm:cartao-vidro max-sm:overflow-hidden sm:flex sm:flex-col sm:gap-3">
      {[...contas]
        .sort((a, b) => posicao(a.id) - posicao(b.id))
        .map((c) => (
          <Fragment key={c.id}>{c.ficha}</Fragment>
        ))}
    </div>
  );
}
