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
    <div className="mt-3 rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2.5">
      <p className="text-[11px] font-semibold text-neutral-400">E-mail dos relatórios da unidade (PDF semanal e mensal)</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <input
          type="text"
          inputMode="email"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          placeholder="unidade@email.com (até 3, separados por vírgula)"
          className="h-8 min-w-0 flex-1 rounded-lg border border-white/14 bg-ink-850 px-2.5 text-xs text-neutral-100"
        />
        <button
          onClick={salvar}
          disabled={!alterado || ocupado !== null}
          className="h-8 rounded-lg bg-white/[0.08] px-3 text-xs font-semibold text-neutral-100 hover:bg-white/15 disabled:opacity-40"
        >
          {ocupado === "salvar" ? "Salvando…" : "Salvar"}
        </button>
        {salvo && !alterado && (
          <>
            {(["semanal", "mensal"] as const).map((tipo) => (
              <span key={tipo} className="flex items-center gap-1.5">
                <a
                  href={`/api/relatorio-mensal?clienteId=${clienteId}&tipo=${tipo}`}
                  className="h-8 rounded-lg border border-white/14 px-3 text-xs font-medium leading-8 text-neutral-300 hover:bg-white/[0.04]"
                >
                  PDF {tipo === "semanal" ? "7 dias" : "mês passado"}
                </a>
                <button
                  onClick={() => enviarAgora(tipo)}
                  disabled={ocupado !== null}
                  className="h-8 rounded-lg border border-white/14 px-3 text-xs font-medium text-neutral-300 hover:bg-white/[0.04] disabled:opacity-40"
                >
                  {ocupado === "enviar" ? "Enviando…" : `Enviar ${tipo} agora`}
                </button>
              </span>
            ))}
          </>
        )}
      </div>
      {msg && <p className={`mt-1.5 text-[11px] ${msg.tipo === "ok" ? "text-ok" : "text-danger"}`}>{msg.texto}</p>}
      <p className="mt-1 text-[10.5px] text-neutral-600">Chega sozinho: o semanal toda segunda-feira (últimos 7 dias) e o mensal nos primeiros dias do mês (mês anterior).</p>
      {janelaDeConfirmar}
    </div>
  );
}
