"use client";

import type { ReactNode } from "react";
import Chave from "@/components/Chave";
import { usePreferencia } from "@/components/usePreferencia";
import { O_QUE_E_MENSAGEM } from "@/lib/mensagensECliques";

/** Mostrar ou não as mensagens e os cliques dos anúncios. A escolha fica no aparelho e vale na lista de
 * campanhas, no Resumo da unidade e nas Últimas 24h. */
export const useMostraMensagens = () => usePreferencia("smartads-mensagens-cliques", true);

/** O que só aparece com a chave ligada. */
export function SoComMensagens({ children }: { children: ReactNode }) {
  const [ligada] = useMostraMensagens();
  return ligada ? <>{children}</> : null;
}

export default function ChaveDeMensagens({ className = "" }: { className?: string }) {
  const [ligada, trocar] = useMostraMensagens();
  return (
    <div className={`flex items-center justify-between gap-3 ${className}`}>
      <div className="min-w-0">
        <p className="text-sm text-neutral-200">Mensagens e cliques</p>
        <p className="mt-0.5 text-xs text-neutral-500">{ligada ? O_QUE_E_MENSAGEM : "Escondidos nas campanhas, no Resumo da unidade e nas Últimas 24h."}</p>
      </div>
      <Chave ligada={ligada} rotulo="Mostrar mensagens e cliques" onTrocar={() => trocar(!ligada)} />
    </div>
  );
}
