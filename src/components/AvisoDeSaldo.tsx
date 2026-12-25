import { linkAdicionarSaldo, linkPedirRecarga } from "@/lib/pedirRecarga";
import SaldoEmDia from "@/components/SaldoEmDia";

export interface SaldoDaConta {
  contaId: string;
  adAccountId: string;
  unidade: string;
  /** De quando é o saldo que está na tela. */
  lidoEm: string | null;
}

/** A caixa "sem saldo" de uma unidade: o que parou, os dois jeitos de resolver (pedir a recarga pelo
 * WhatsApp ou pagar agora) e a hora do saldo, que é conferido de novo enquanto a caixa está na tela. */
export default function AvisoDeSaldo({
  saldo,
  titulo,
  detalhe,
  jaAcabou = true,
}: {
  saldo: SaldoDaConta;
  titulo: string;
  detalhe: string;
  jaAcabou?: boolean;
}) {
  const botao = "rounded-full px-3.5 py-2 text-[13px] font-semibold";
  return (
    <div className="rounded-2xl border border-danger/30 bg-danger/10 px-4 py-3.5">
      <p className="text-sm font-semibold text-danger">{titulo}</p>
      <p className="mt-0.5 text-[13px] text-neutral-300">{detalhe}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <a href={linkPedirRecarga(saldo.unidade, jaAcabou)} target="_blank" rel="noreferrer" className={`${botao} bg-accent text-on-accent hover:bg-accent-strong`}>
          Pedir recarga
        </a>
        <a href={linkAdicionarSaldo(saldo.adAccountId)} target="_blank" rel="noreferrer" className={`${botao} border border-white/10 bg-white/[0.06] text-neutral-100 hover:bg-white/10`}>
          Pagar agora na Meta
        </a>
      </div>
      <p className="mt-2.5 text-xs text-neutral-400">
        <SaldoEmDia contaId={saldo.contaId} lidoEm={saldo.lidoEm} />
      </p>
    </div>
  );
}
