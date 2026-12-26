import type { EstadoBoost } from "@/lib/boostResumo";

const ROTULO: Record<EstadoBoost, string> = { rodando: "Turbinando", semsaldo: "Sem saldo", falha: "Falhou", espera: "Aguardando post", desligado: "Desligado" };
const COR: Record<EstadoBoost, string> = {
  rodando: "bg-ok/15 text-ok",
  semsaldo: "bg-danger/15 text-danger",
  falha: "bg-danger/15 text-danger",
  espera: "bg-warn/15 text-warn",
  desligado: "bg-white/10 text-neutral-400",
};
export const COR_DO_TEXTO: Record<EstadoBoost, string> = { rodando: "text-ok", semsaldo: "text-danger", falha: "text-danger", espera: "text-warn", desligado: "text-neutral-400" };
export const COR_DA_BARRA: Record<EstadoBoost, string> = { rodando: "bg-ok", semsaldo: "bg-danger", falha: "bg-danger", espera: "bg-warn", desligado: "bg-white/10" };

export default function SeloDoBoost({ estado }: { estado: EstadoBoost }) {
  return <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${COR[estado]}`}>{ROTULO[estado]}</span>;
}
