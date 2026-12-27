"use client";

import { useState } from "react";
import Janela from "@/components/Janela";
import LinhaAdministrada from "@/components/LinhaAdministrada";
import { QUEM_ADMINISTRA, type UnidadeMarcada } from "@/lib/quemAdministra";

/** A lista das unidades da franquia, cada uma com a sua chave: o jeito rápido de marcar várias. */
export default function EscolherAdministradas({
  unidades,
  onMudou,
  onFechar,
}: {
  unidades: UnidadeMarcada[];
  onMudou?: (contaId: string, administrada: boolean) => void;
  /** Recebe se alguma chave mudou: quem abriu decide se relê a tela. */
  onFechar: (mudou: boolean) => void;
}) {
  const [mudadas, setMudadas] = useState<Record<string, boolean>>({});
  const lista = unidades.map((u) => ({ ...u, administrada: mudadas[u.contaId] ?? u.administrada }));
  const quantas = lista.filter((u) => u.administrada).length;
  return (
    <Janela titulo={`Administradas por ${QUEM_ADMINISTRA}`} onFechar={() => onFechar(Object.keys(mudadas).length > 0)}>
      <p className="mt-1 text-[13px] leading-relaxed text-neutral-400">
        {quantas} de {lista.length}. Ligue a chave nas unidades que {QUEM_ADMINISTRA} administra: é ela que separa as duas listas no filtro, no Raio-X
        e na comparação.
      </p>
      <ul className="mt-2 divide-y divide-white/[0.07]">
        {lista.map((u) => (
          <li key={u.contaId}>
            <LinhaAdministrada
              contaId={u.contaId}
              unidade={u.nome}
              titulo={u.nome}
              administrada={u.administrada}
              onMudou={(v) => {
                setMudadas((m) => ({ ...m, [u.contaId]: v }));
                onMudou?.(u.contaId, v);
              }}
            />
          </li>
        ))}
      </ul>
    </Janela>
  );
}
