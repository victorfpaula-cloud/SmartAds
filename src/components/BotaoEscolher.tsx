"use client";

import { useState, type ReactNode } from "react";
import EscolherAdministradas from "@/components/EscolherAdministradas";
import type { UnidadeMarcada } from "@/lib/quemAdministra";

/** O botão que abre a lista de unidades com a chave de cada uma. */
export default function BotaoEscolher({ unidades, className, rotulo, children }: { unidades: UnidadeMarcada[]; className: string; rotulo?: string; children: ReactNode }) {
  const [aberta, setAberta] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAberta(true)} aria-label={rotulo} title={rotulo} className={className}>
        {children}
      </button>
      {aberta && (
        <EscolherAdministradas unidades={unidades} onFechar={() => setAberta(false)} />
      )}
    </>
  );
}
