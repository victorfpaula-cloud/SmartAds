"use client";

import { useState, type ReactNode } from "react";
import Chave from "@/components/Chave";
import { pedir } from "@/lib/pedir";
import { QUEM_ADMINISTRA } from "@/lib/quemAdministra";

/** Uma unidade com a chave "administrada por". Grava ao tocar; se não der certo, a chave volta e o motivo
 * aparece embaixo. */
export default function LinhaAdministrada({
  contaId,
  unidade,
  titulo,
  detalhe,
  administrada,
  onMudou,
}: {
  contaId: string;
  unidade: string;
  titulo: ReactNode;
  detalhe?: ReactNode;
  administrada: boolean;
  onMudou: (administrada: boolean) => void;
}) {
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function trocar() {
    setSalvando(true);
    const r = await pedir(`/api/contas-meta/${contaId}/administrada`, "PATCH", { administrada: !administrada });
    setSalvando(false);
    setErro(r.erro);
    if (r.erro === null) onMudou(!administrada);
  }

  return (
    <div>
      <div className="flex min-h-[52px] items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[15px] font-medium text-neutral-100">{titulo}</p>
          {detalhe && <p className="mt-0.5 text-[13px] leading-snug text-neutral-400">{detalhe}</p>}
        </div>
        <Chave ligada={administrada} ocupada={salvando} onTrocar={trocar} rotulo={`${unidade} administrada por ${QUEM_ADMINISTRA}`} />
      </div>
      {erro && (
        <p role="alert" className="pb-2 text-[13px] text-danger">
          {erro}
        </p>
      )}
    </div>
  );
}
