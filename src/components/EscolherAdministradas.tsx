"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Janela from "@/components/Janela";
import LinhaAdministrada from "@/components/LinhaAdministrada";
import { QUEM_ADMINISTRA, type UnidadeMarcada } from "@/lib/quemAdministra";

/** A lista das unidades da franquia, cada uma com a sua chave: o jeito rápido de marcar várias. Se algo mudou, a
 * tela de trás se refaz ao fechar. */
export default function EscolherAdministradas({
  unidades,
  onMudou,
  onFechar,
}: {
  unidades: UnidadeMarcada[];
  onMudou?: (contaId: string, administrada: boolean) => void;
  onFechar: () => void;
}) {
  const router = useRouter();
  const fechada = useRef(false);
  const [mudadas, setMudadas] = useState<Record<string, boolean>>({});
  const lista = unidades.map((u) => ({ ...u, administrada: mudadas[u.contaId] ?? u.administrada }));
  const quantas = lista.filter((u) => u.administrada).length;

  function mudou(contaId: string, administrada: boolean) {
    setMudadas((m) => ({ ...m, [contaId]: administrada }));
    onMudou?.(contaId, administrada);
    if (fechada.current) router.refresh(); // fechou antes de a gravação responder
  }

  function fechar() {
    fechada.current = true;
    if (Object.keys(mudadas).length > 0) router.refresh();
    onFechar();
  }

  return (
    <Janela titulo={`Administradas por ${QUEM_ADMINISTRA}`} onFechar={fechar}>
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
              onMudou={(v) => mudou(u.contaId, v)}
            />
          </li>
        ))}
      </ul>
    </Janela>
  );
}
