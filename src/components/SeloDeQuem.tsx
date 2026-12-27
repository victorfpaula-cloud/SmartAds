import { QUEM_ADMINISTRA } from "@/lib/quemAdministra";

/** Marca, no meio da rede inteira, a unidade administrada. */
export default function SeloDeQuem() {
  return (
    <span title={`Administrada por ${QUEM_ADMINISTRA}`} className="shrink-0 rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent-strong">
      {QUEM_ADMINISTRA}
    </span>
  );
}
