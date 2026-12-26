"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowsClockwise } from "@phosphor-icons/react";
import { atualizarRadar } from "./atualizarRadar";

/** Atualiza posts e stories na hora, sem esperar a rotina automática. */
export default function BotaoAtualizarRadar() {
  const router = useRouter();
  const [atualizando, setAtualizando] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  async function atualizar() {
    setAtualizando(true);
    setMsg(null);
    const r = await atualizarRadar();
    setAtualizando(false);
    if (!r.ok) return setMsg({ tipo: "erro", texto: "Não consegui ler o Instagram agora. Tente de novo daqui a pouco." });
    const falhas = [
      r.naoLidas.length > 0 ? `sem leitura de posts agora: ${lista(r.naoLidas)} (mostrando a última)` : "",
      r.storiesComErro.length > 0 ? `erro nos stories: ${lista(r.storiesComErro)}` : "",
    ].filter(Boolean);
    setMsg(
      falhas.length > 0
        ? { tipo: "erro", texto: `Atualizado, mas ${falhas.join("; ")}.` }
        : { tipo: "ok", texto: `Atualizado (${r.lidas} ${r.lidas === 1 ? "unidade verificada" : "unidades verificadas"}).` }
    );
    router.refresh();
  }

  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <button
        onClick={atualizar}
        disabled={atualizando}
        className="flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-60"
      >
        <ArrowsClockwise size={14} className={atualizando ? "animate-spin" : ""} />
        {atualizando ? "Atualizando…" : "Atualizar agora"}
      </button>
      {msg && (
        <p role="status" className={`max-w-xs text-xs sm:text-right ${msg.tipo === "ok" ? "text-ok" : "text-warn"}`}>
          {msg.texto}
        </p>
      )}
    </div>
  );
}

/** "Matão e Bauru", "Matão, Bauru e mais 3". */
function lista(nomes: string[]): string {
  if (nomes.length <= 2) return nomes.join(" e ");
  return `${nomes.slice(0, 2).join(", ")} e mais ${nomes.length - 2}`;
}
