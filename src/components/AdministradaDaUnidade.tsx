"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import LinhaAdministrada from "@/components/LinhaAdministrada";
import { QUEM_ADMINISTRA } from "@/lib/quemAdministra";

/** A chave nos Ajustes da unidade. */
export default function AdministradaDaUnidade({ contaId, unidade, administrada }: { contaId: string; unidade: string; administrada: boolean }) {
  const router = useRouter();
  const [ligada, setLigada] = useState(administrada);
  return (
    <div className="cartao-vidro px-5 py-4">
      <LinhaAdministrada
        contaId={contaId}
        unidade={unidade}
        titulo={`Administrada por ${QUEM_ADMINISTRA}`}
        detalhe="Separa esta unidade das outras no filtro das telas, no Raio-X e na comparação. Não mexe no boost."
        administrada={ligada}
        onMudou={(v) => {
          setLigada(v);
          router.refresh();
        }}
      />
    </div>
  );
}
