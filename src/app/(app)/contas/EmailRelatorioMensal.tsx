"use client";

import { useState } from "react";
import { useConfirmar } from "@/components/useConfirmar";
import { pedir } from "@/lib/pedir";

/** E-mail que recebe o relatório mensal em PDF da unidade (até 3, separados por vírgula). O envio é
 * automático nos primeiros dias do mês; aqui dá pra baixar o PDF do mês passado ou mandar agora pra testar. */
export default function EmailRelatorioMensal({ clienteId, inicial }: { clienteId: string; inicial: string | null }) {
  const [valor, setValor] = useState(inicial ?? "");
  const [salvo, setSalvo] = useState(inicial ?? "");
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState<null | "salvar" | "enviar">(null);
  const { confirmar, janelaDeConfirmar } = useConfirmar();

  async function salvar() {
    setOcupado("salvar");
    setMsg(null);
    const { dados, erro } = await pedir<{ emailRelatorio: string | null }>(`/api/clientes/${clienteId}`, "PATCH", { emailRelatorio: valor });
    setOcupado(null);
    if (erro !== null) return setMsg({ tipo: "erro", texto: erro });
    setSalvo(dados.emailRelatorio ?? "");
    setValor(dados.emailRelatorio ?? "");
    setMsg({ tipo: "ok", texto: dados.emailRelatorio ? "Salvo. Os relatórios vão para esse e-mail." : "E-mail removido." });
  }

  async function enviarAgora(tipo: "mensal" | "semanal") {
    const qual = tipo === "semanal" ? "O relatório dos últimos 7 dias" : "O relatório do mês passado";
    if (!(await confirmar({ titulo: "Enviar agora?", texto: `${qual} vai para ${salvo}.`, botao: "Enviar" }))) return;
    setOcupado("enviar");
    setMsg(null);
    const { erro } = await pedir("/api/relatorio-mensal", "POST", { clienteId, tipo });
    setOcupado(null);
    setMsg(erro ? { tipo: "erro", texto: erro } : { tipo: "ok", texto: "Enviado." });
  }

  const alterado = valor.trim() !== salvo.trim();
  return (
    <div>
      <p className="text-[13px] font-semibold text-neutral-400">E-mail dos relatórios (PDF da semana e do mês)</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <input
          type="text"
          inputMode="email"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          placeholder="unidade@email.com (até 3, com vírgula)"
          aria-label="E-mail dos relatórios"
          className="h-11 w-full min-w-0 rounded-lg border border-white/14 bg-ink-850 px-3 text-base text-neutral-100 sm:h-9 sm:w-auto sm:flex-1 sm:text-sm"
        />
        <button
          onClick={salvar}
          disabled={!alterado || ocupado !== null}
          className="h-11 rounded-lg bg-white/[0.08] px-3 text-sm font-semibold text-neutral-100 hover:bg-white/15 disabled:opacity-40 sm:h-9 sm:text-[13px]"
        >
          {ocupado === "salvar" ? "Salvando…" : "Salvar"}
        </button>
        {salvo && !alterado && (
          <>
            {(["semanal", "mensal"] as const).map((tipo) => (
              <span key={tipo} className="flex items-center gap-1.5">
                <a
                  href={`/api/relatorio-mensal?clienteId=${clienteId}&tipo=${tipo}`}
                  className="flex h-11 items-center rounded-lg border border-white/14 px-3 text-sm font-medium text-neutral-300 hover:bg-white/[0.04] sm:h-9 sm:text-[13px]"
                >
                  PDF {tipo === "semanal" ? "7 dias" : "mês passado"}
                </a>
                <button
                  onClick={() => enviarAgora(tipo)}
                  disabled={ocupado !== null}
                  className="h-11 rounded-lg border border-white/14 px-3 text-sm font-medium text-neutral-300 hover:bg-white/[0.04] disabled:opacity-40 sm:h-9 sm:text-[13px]"
                >
                  {ocupado === "enviar" ? "Enviando…" : `Enviar ${tipo} agora`}
                </button>
              </span>
            ))}
          </>
        )}
      </div>
      {msg && <p className={`mt-1.5 text-[13px] ${msg.tipo === "ok" ? "text-ok" : "text-danger"}`}>{msg.texto}</p>}
      <p className="mt-1.5 text-xs text-neutral-500">Chega sozinho: o da semana toda segunda-feira e o do mês nos primeiros dias do mês seguinte.</p>
      {janelaDeConfirmar}
    </div>
  );
}
