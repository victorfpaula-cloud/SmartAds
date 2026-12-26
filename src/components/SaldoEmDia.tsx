"use client";

import { startTransition, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { quandoFoi } from "@/lib/campanhasExibicao";

/** Última conferência de cada tela, com ou sem sucesso: trocar de aba não insiste. */
const ultimaVez = new Map<string, number>();

/** "Saldo lido hoje às 08:30". A tela abre com o último saldo guardado; se ele não é de agora, pergunta de
 * novo à Meta por trás e só mexe na tela quando o número mudou. Quem saiu para pagar e voltou já encontra o
 * saldo conferido. Sem `contaId` nem `empresaId`, confere todas as contas que a pessoa vê. */
export default function SaldoEmDia({
  empresaId,
  contaId,
  lidoEm,
}: {
  empresaId?: string;
  /** Uma conta só: confere mais vezes e mostra "Conferir agora". */
  contaId?: string;
  /** De quando é o saldo que está na tela. */
  lidoEm: string | null;
}) {
  const router = useRouter();
  const [estado, setEstado] = useState<"parado" | "conferindo" | "falhou">("parado");
  const [conferidoEm, setConferidoEm] = useState<string | null>(null);
  const chave = contaId ?? empresaId ?? "todas";
  const validadeMs = (contaId ? 1 : 30) * 60_000;
  const naTela = useRef(true);

  const conferir = useCallback(async () => {
    ultimaVez.set(chave, Date.now());
    setEstado("conferindo");
    try {
      const r = await fetch("/api/financeiro/atualizar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ soSaldo: true, contaId, empresaId }),
      });
      if (!r.ok) throw new Error(`resposta ${r.status}`);
      const c: { conferidas: number; mudaram: number; falharam: number; lidoEm: string | null } = await r.json();
      if (!naTela.current) return;
      setEstado(c.falharam > 0 ? "falhou" : "parado");
      setConferidoEm(c.lidoEm);
      // Nada para conferir e a hora é outra: o saldo já foi lido em outra tela, e esta ainda mostra o velho.
      const lidoEmOutraTela = c.conferidas === 0 && !!c.lidoEm && Date.parse(c.lidoEm) > Date.parse(lidoEm ?? "1970-01-01");
      if (c.mudaram > 0 || lidoEmOutraTela) startTransition(() => router.refresh());
    } catch {
      if (naTela.current) setEstado("falhou"); // fica o último saldo, com a hora dele
    }
  }, [chave, contaId, empresaId, lidoEm, router]);

  useEffect(() => {
    naTela.current = true;
    const seForHora = () => {
      if (document.visibilityState !== "visible") return;
      const ultima = Math.max(lidoEm ? Date.parse(lidoEm) : 0, ultimaVez.get(chave) ?? 0);
      if (Date.now() - ultima >= validadeMs) conferir();
    };
    seForHora();
    document.addEventListener("visibilitychange", seForHora);
    return () => {
      naTela.current = false;
      document.removeEventListener("visibilitychange", seForHora);
    };
  }, [chave, lidoEm, validadeMs, conferir]);

  const hora = conferidoEm ?? lidoEm;
  return (
    <span role="status">
      {/* "hoje"/"ontem" pode virar entre o servidor e o aparelho, perto da meia-noite. */}
      {hora ? <span suppressHydrationWarning>Saldo lido {quandoFoi(hora)}</span> : "Saldo ainda não lido"}
      {estado === "conferindo" && " · conferindo…"}
      {estado === "falhou" && <span className="text-warn"> · não consegui conferir agora</span>}
      {contaId && estado !== "conferindo" && (
        <>
          {" · "}
          <button type="button" onClick={conferir} className="font-semibold text-accent-strong hover:underline">
            Conferir agora
          </button>
        </>
      )}
    </span>
  );
}
