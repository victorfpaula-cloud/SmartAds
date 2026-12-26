import type { ReactNode } from "react";
import { CaretDown } from "@phosphor-icons/react/dist/ssr";

export interface ResumoDaFicha {
  titulo: ReactNode;
  detalhe?: ReactNode;
  valor?: ReactNode;
  notaDoValor?: ReactNode;
}

export const LINHA_DA_FICHA = "flex min-h-[60px] w-full items-center gap-3 px-4 py-2 text-left active:bg-white/[0.06]";

/** O que fica à vista numa linha que abre: nome e situação de um lado, o número do outro. */
export function LinhaDaFicha({ titulo, detalhe, valor, notaDoValor, seta }: ResumoDaFicha & { seta: string }) {
  return (
    <>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold text-neutral-100">{titulo}</span>
        {detalhe && <span className="block text-[13px] text-neutral-400">{detalhe}</span>}
      </span>
      {(valor || notaDoValor) && (
        <span className="shrink-0 text-right">
          {valor && <span className="block text-[15px] font-bold tabular-nums text-neutral-100">{valor}</span>}
          {notaDoValor && <span className="block text-xs text-neutral-500">{notaDoValor}</span>}
        </span>
      )}
      <CaretDown size={14} aria-hidden="true" className={`shrink-0 text-neutral-500 transition motion-reduce:transition-none ${seta}`} />
    </>
  );
}

/** Uma linha que abre: o essencial à vista e o resto ao tocar. Vai dentro de um cartão, uma embaixo da outra. */
export default function Ficha({ children, aberta, ...resumo }: ResumoDaFicha & { aberta?: boolean; children: ReactNode }) {
  return (
    <details open={aberta} className="group/ficha border-b border-white/[0.07] last:border-b-0">
      <summary className={`${LINHA_DA_FICHA} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
        <LinhaDaFicha {...resumo} seta="group-open/ficha:rotate-180" />
      </summary>
      <div className="px-4 pb-4 pt-1">{children}</div>
    </details>
  );
}

/** Pares de nome e valor, de dois em dois. */
export function Dados({ itens }: { itens: Array<[string, ReactNode]> }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
      {itens.map(([nome, valor]) => (
        <div key={nome} className="min-w-0">
          <dt className="text-xs text-neutral-500">{nome}</dt>
          <dd className="text-sm font-semibold tabular-nums text-neutral-200">{valor}</dd>
        </div>
      ))}
    </dl>
  );
}
