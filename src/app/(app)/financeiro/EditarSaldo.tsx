"use client";

import { useState, type FormEvent } from "react";
import { reaisDigitadosParaCentavos } from "@/lib/valorEmReais";
import { useRouter } from "next/navigation";
import { PencilSimple } from "@phosphor-icons/react";

/** Campo pra digitar o saldo disponível real (visto no Gerenciador de Anúncios) — seed inicial ou
 * correção pontual. Depois disso o cron diário mantém sozinho (ver atualizarCacheFinanceiro.ts). */
export default function EditarSaldo({
  contaId,
  saldoAtualCentavos,
}: {
  contaId: string;
  saldoAtualCentavos: number | null;
}) {
  const router = useRouter();
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    const centavos = reaisDigitadosParaCentavos(valor);
    if (centavos === null || centavos < 0) {
      setErro("Valor inválido.");
      return;
    }
    setSalvando(true);
    setErro(null);
    const resposta = await fetch("/api/financeiro/saldo", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contaId, saldoCentavos: centavos }),
    });
    setSalvando(false);
    if (!resposta.ok) {
      setErro("Falha ao salvar.");
      return;
    }
    setEditando(false);
    router.refresh();
  }

  if (!editando) {
    return (
      <button
        onClick={() => {
          setValor(saldoAtualCentavos !== null ? (saldoAtualCentavos / 100).toFixed(2).replace(".", ",") : "");
          setEditando(true);
        }}
        className="flex min-h-[44px] items-center gap-1 self-start text-sm font-medium text-accent-strong hover:underline sm:min-h-0 sm:text-[10.5px]"
      >
        <PencilSimple size={11} />
        {saldoAtualCentavos === null ? "Configurar saldo inicial" : "Corrigir"}
      </button>
    );
  }

  return (
    <form onSubmit={salvar} className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-neutral-500">R$</span>
      <input
        type="text"
        inputMode="decimal"
        value={valor}
        onChange={(e) => setValor(e.target.value)}
        placeholder="0,00"
        autoFocus
        className="h-11 w-28 rounded-lg border border-white/14 bg-ink-850 px-2 text-base sm:h-8 sm:w-24 sm:text-sm text-neutral-100 outline-none focus:border-accent focus:ring-[3px] focus:ring-accent/20"
      />
      <button
        type="submit"
        disabled={salvando}
        className="h-11 rounded-lg bg-accent px-3 text-sm sm:h-8 sm:text-xs font-semibold text-on-accent hover:bg-accent-strong disabled:opacity-40"
      >
        {salvando ? "Salvando…" : "Salvar"}
      </button>
      <button
        type="button"
        onClick={() => setEditando(false)}
        className="h-11 rounded-lg px-2 text-sm sm:h-8 sm:text-xs font-medium text-neutral-500 hover:text-neutral-300"
      >
        Cancelar
      </button>
      {erro && <span className="w-full text-sm text-danger sm:text-[10.5px]">{erro}</span>}
    </form>
  );
}
