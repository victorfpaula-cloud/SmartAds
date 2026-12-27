"use client";

import { useOptimistic, useTransition } from "react";
import { useRouter } from "next/navigation";
import { SlidersHorizontal } from "@phosphor-icons/react";
import BotaoEscolher from "@/components/BotaoEscolher";
import { COOKIE_QUEM, QUEM_ADMINISTRA, type Quem, type UnidadeMarcada } from "@/lib/quemAdministra";

const OPCOES: Array<{ id: Quem; rotulo: string }> = [
  { id: "todos", rotulo: "Todos" },
  { id: "meus", rotulo: QUEM_ADMINISTRA },
  { id: "outros", rotulo: "Outros" },
];

/** O filtro "Administradas por": Todos, Victor ou Outros, e o botão que abre a lista para escolher quais são. A
 * escolha vale para todas as telas da franquia, até trocar. */
export default function FiltroDeQuem({ quem, unidades, className = "" }: { quem: Quem; unidades: UnidadeMarcada[]; className?: string }) {
  const router = useRouter();
  const [indo, comecar] = useTransition();
  const [mostrado, mostrar] = useOptimistic(quem);
  if (unidades.length < 2) return null;
  const marcadas = unidades.filter((u) => u.administrada).length;

  // Com todas (ou nenhuma) marcada não há o que separar: fica só o convite para marcar.
  const separa = marcadas > 0 && marcadas < unidades.length;

  function trocar(novo: Quem) {
    if (novo === mostrado) return;
    document.cookie = `${COOKIE_QUEM}=${novo}; path=/; max-age=31536000; samesite=lax`;
    comecar(() => {
      mostrar(novo);
      router.refresh();
    });
  }

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      {separa && (
        <>
          <span className="shrink-0 text-xs text-neutral-500">Administradas por</span>
          <div
            role="group"
            aria-label="Administradas por"
            aria-busy={indo || undefined}
            className="flex min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[0.03] p-1 sm:flex-none"
          >
            {OPCOES.map((o) => (
              <button
                key={o.id}
                type="button"
                aria-pressed={o.id === mostrado}
                onClick={() => trocar(o.id)}
                className={`min-h-[36px] flex-1 rounded-lg px-2.5 text-[13px] transition sm:px-4 ${
                  o.id === mostrado ? `bg-white/10 font-semibold text-neutral-100 ${indo ? "opacity-60" : ""}` : "font-medium text-neutral-400 hover:text-neutral-200"
                }`}
              >
                {o.rotulo}
              </button>
            ))}
          </div>
        </>
      )}
      <BotaoEscolher
        unidades={unidades}
        rotulo={separa ? `Escolher as unidades de ${QUEM_ADMINISTRA}` : undefined}
        className={separa ? "botao-icone-vidro h-11 w-11 shrink-0" : "flex min-h-[44px] items-center gap-2 text-left text-[13px] font-semibold text-accent-strong"}
      >
        <SlidersHorizontal size={separa ? 18 : 16} className="shrink-0" />
        {!separa && `Marcar as unidades administradas por ${QUEM_ADMINISTRA}`}
      </BotaoEscolher>
    </div>
  );
}
