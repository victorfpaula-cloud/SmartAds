"use client";

import { useEffect, useState, type ReactNode } from "react";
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
