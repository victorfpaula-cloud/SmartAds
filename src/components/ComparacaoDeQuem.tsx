import type { Comparacao, LinhaComparada } from "@/lib/compararGrupos";
import { QUEM_ADMINISTRA } from "@/lib/quemAdministra";

const FORMATO: Record<LinhaComparada["formato"], (v: number) => string> = {
  // Uma curtida custa poucos centavos: com duas casas, R$ 0,047 e R$ 0,053 pareceriam iguais.
  reais: (v) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: v < 0.1 ? 3 : 2 }),
  inteiro: (v) => Math.round(v).toLocaleString("pt-BR"),
  porcento: (v) => `${v > 0 ? "+" : ""}${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`,
};

/** Quanto as administradas estão acima ou abaixo das outras, em palavras. */
function Diferenca({ l }: { l: LinhaComparada }) {
  if (l.diferenca === null) return null;
  const cor = l.melhor === null ? "text-neutral-500" : l.melhor ? "text-ok" : "text-warn";
  const texto = l.diferenca === 0 ? "igual" : `${Math.abs(l.diferenca).toLocaleString("pt-BR")}% ${l.diferenca > 0 ? "a mais" : "a menos"}`;
  return <span className={`block text-xs font-semibold ${cor}`}>{texto}</span>;
}

/** As unidades administradas lado a lado com as outras da franquia. */
export default function ComparacaoDeQuem({ comparacao, periodo }: { comparacao: Comparacao; periodo: string }) {
  const { meus, outros, linhas } = comparacao;
  return (
    <section aria-labelledby="comparacao" className="cartao-vidro mt-5 px-4 py-4 sm:px-5">
      <h2 id="comparacao" className="font-display text-base font-bold">
        Unidades de {QUEM_ADMINISTRA} e as outras
      </h2>
      <p className="mt-0.5 text-[13px] text-neutral-400">{periodo}</p>
      <table className="mt-3 w-full text-right tabular-nums">
        <thead className="text-xs text-neutral-500">
          <tr>
            <td />
            <th scope="col" className="pb-2 pl-2 font-semibold text-neutral-200">
              {QUEM_ADMINISTRA}
            </th>
            <th scope="col" className="pb-2 pl-3 font-semibold text-neutral-200">
              Outras
            </th>
          </tr>
        </thead>
        <tbody className="align-top">
          <tr className="border-t border-white/[0.07]">
            <th scope="row" className="py-2.5 pr-2 text-left text-[13px] font-normal text-neutral-400">
              Unidades investindo
            </th>
            {[meus, outros].map((g, i) => (
              <td key={i} className={`whitespace-nowrap py-2.5 text-sm font-bold text-neutral-100 ${i ? "pl-3" : "pl-2"}`}>
                {g.investindo} de {g.unidades}
                {g.semLeitura > 0 && <span className="block text-xs font-normal text-neutral-500">{g.semLeitura} sem leitura</span>}
              </td>
            ))}
          </tr>
          {linhas.map((l) => (
            <tr key={l.rotulo} className="border-t border-white/[0.07]">
              <th scope="row" className="py-2.5 pr-2 text-left text-[13px] font-normal leading-snug text-neutral-400">
                {l.rotulo}
              </th>
              <td className="whitespace-nowrap py-2.5 pl-2 text-sm font-bold text-neutral-100">
                {l.meus === null ? "—" : FORMATO[l.formato](l.meus)}
                <Diferenca l={l} />
              </td>
              <td className="whitespace-nowrap py-2.5 pl-3 text-sm font-bold text-neutral-100">{l.outros === null ? "—" : FORMATO[l.formato](l.outros)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs leading-relaxed text-neutral-500">
        Média por unidade, só entre as que investiram. Seguidores somam orgânico e anúncios, e contam todas as que têm o histórico do período inteiro. Verde:{" "}
        {QUEM_ADMINISTRA} está melhor. A Principal e a Expansão ficam de fora, porque não são unidades.
      </p>
    </section>
  );
}
