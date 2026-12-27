"use client";

import { useEffect, useState } from "react";
import { CaretDown, ArrowsClockwise } from "@phosphor-icons/react";
import ChaveDeMensagens, { useMostraMensagens } from "@/components/campanhas/ChaveDeMensagens";
import { pedir } from "@/lib/pedir";
import type { Totais24h } from "@/app/api/resultado-24h/route";

interface Campanha {
  id: string;
  nome: string;
  horasNoAr: number | null;
  thumbnailUrl: string | null;
  legenda: string | null;
  /** null = a Meta não respondeu esta parte. */
  desdeInicio: Totais24h | null;
  /** Preenchido quando `desdeInicio` não alcança o começo da campanha. */
  soUltimosDias: number | null;
  hoje: Totais24h;
}
interface Resultado {
  hoje: Totais24h;
  ontem: Totais24h;
  campanhas: Campanha[];
}
/** O último resultado que chegou fica na tela enquanto o novo não vem; o erro aparece junto. */
type Estado = { r: Resultado | null; erro: string | null };

const R = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const I = (n: number) => Math.round(n).toLocaleString("pt-BR");
const horas = (h: number | null) => (h === null ? "—" : h < 1 ? "menos de 1h" : h < 48 ? `${Math.floor(h)}h` : `${Math.floor(h / 24)} dias`);

const vazio = (t: Totais24h) => t.gasto === 0 && t.alcance === 0;
/** Nada no ar e nada entregue desde ontem: não precisa de um quadro de zeros. */
const parada = (r: Resultado) => r.campanhas.length === 0 && vazio(r.hoje) && vazio(r.ontem);

function Quadro({ hoje, ontem }: { hoje: Totais24h; ontem: Totais24h }) {
  return (
    <table className="w-full text-right text-sm tabular-nums sm:max-w-xl">
      <thead className="text-xs text-neutral-500">
        <tr>
          <td />
          {["Gasto", "Alcance", "Curtidas", "Engaj."].map((t) => (
            <th key={t} scope="col" className="pb-1 pl-2 font-normal">
              {t}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {[
          { quando: "Hoje", t: hoje, cor: "font-bold text-neutral-100" },
          { quando: "Ontem", t: ontem, cor: "text-neutral-400" },
        ].map(({ quando, t, cor }) => (
          <tr key={quando} className={cor}>
            <th scope="row" className="py-0.5 text-left text-xs font-normal text-neutral-400">
              {quando}
            </th>
            <td className="pl-2">{R(t.gasto)}</td>
            <td className="pl-2">{I(t.alcance)}</td>
            <td className="pl-2">{I(t.curtidas)}</td>
            <td className="pl-2">{I(t.engajamentos)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Abaixo do quadro, e não em mais duas colunas dele: no celular não caberiam. */
function MensagensECliques({ hoje, ontem }: { hoje: Totais24h; ontem: Totais24h }) {
  return (
    <p className="mt-1.5 text-xs text-neutral-400">
      Mensagens: <strong className="text-neutral-200">{I(hoje.conversas)}</strong> hoje, {I(ontem.conversas)} ontem · Cliques no link:{" "}
      <strong className="text-neutral-200">{I(hoje.cliques)}</strong> hoje, {I(ontem.cliques)} ontem
    </p>
  );
}

/** Uma unidade de cada vez, buscada aos poucos (3 juntas) pra não esperar a rede inteira. */
export default function PainelUltimas24h({ unidades }: { unidades: Array<{ contaId: string; nome: string }> }) {
  const [estados, setEstados] = useState<Record<string, Estado>>({});
  const [faltam, setFaltam] = useState(unidades.length);
  const [aberta, setAberta] = useState<string | null>(null);
  const [rodada, setRodada] = useState(0);
  const [comMensagens] = useMostraMensagens();

  useEffect(() => {
    let cancelado = false;
    setFaltam(unidades.length);
    const fila = [...unidades];
    const trabalhar = async () => {
      for (;;) {
        const u = fila.shift();
        if (!u || cancelado) return;
        const { dados, erro } = await pedir<Resultado>(`/api/resultado-24h?contaId=${u.contaId}`);
        if (cancelado) return;
        setEstados((e) => ({ ...e, [u.contaId]: { r: dados ?? e[u.contaId]?.r ?? null, erro } }));
        setFaltam((n) => n - 1);
      }
    };
    Promise.all([trabalhar(), trabalhar(), trabalhar()]);
    return () => {
      cancelado = true;
    };
  }, [unidades, rodada]);

  const lidas = unidades.flatMap((u) => (estados[u.contaId] ? [{ ...u, ...estados[u.contaId] }] : []));
  const comNumeros = lidas.flatMap((u) => (u.r ? [u.r] : []));
  const soma = (k: "hoje" | "ontem") =>
    comNumeros.reduce<Totais24h>(
      (t, r) => ({
        gasto: t.gasto + r[k].gasto,
        alcance: t.alcance + r[k].alcance,
        impressoes: t.impressoes + r[k].impressoes,
        curtidas: t.curtidas + r[k].curtidas,
        engajamentos: t.engajamentos + r[k].engajamentos,
        visitas: t.visitas + r[k].visitas,
        cliques: t.cliques + r[k].cliques,
        conversas: t.conversas + r[k].conversas,
      }),
      { gasto: 0, alcance: 0, impressoes: 0, curtidas: 0, engajamentos: 0, visitas: 0, cliques: 0, conversas: 0 }
    );
  const rede = unidades.length > 1;
  const semNumeros = unidades.length - comNumeros.length;
  const paradas = rede ? lidas.filter((u) => u.r && !u.erro && parada(u.r)) : [];

  return (
    <div className="flex flex-col gap-3">
      <ChaveDeMensagens className="cartao-vidro min-h-[52px] px-4 py-2" />
      {rede && (
        <div className="cartao-vidro p-4">
          <p className="mb-2 text-[15px] font-bold text-neutral-100">Rede</p>
          <Quadro hoje={soma("hoje")} ontem={soma("ontem")} />
          {comMensagens && <MensagensECliques hoje={soma("hoje")} ontem={soma("ontem")} />}
          {faltam === 0 && semNumeros > 0 && (
            <p className="mt-2 text-sm text-warn">
              {semNumeros === 1 ? "Falta 1 unidade" : `Faltam ${semNumeros} unidades`} nesta soma: a leitura falhou.
            </p>
          )}
          <p className="mt-2 text-xs text-neutral-500">
            Alcance é a soma das campanhas: a mesma pessoa em duas campanhas conta duas vezes.
          </p>
        </div>
      )}
      <button
        type="button"
        onClick={() => setRodada((n) => n + 1)}
        disabled={faltam > 0}
        className="flex h-10 w-fit items-center gap-1.5 rounded-lg border border-white/14 px-3 text-sm text-neutral-300 hover:bg-white/[0.04] disabled:opacity-70"
      >
        <ArrowsClockwise size={15} className={faltam > 0 ? "animate-spin motion-reduce:animate-none" : ""} />
        <span>{faltam > 0 ? `Lendo ${unidades.length - faltam} de ${unidades.length}…` : "Atualizar"}</span>
      </button>
      {lidas
        .filter((u) => !paradas.includes(u))
        .map(({ contaId, nome, r, erro }) => {
          const aberto = aberta === contaId;
          const quantas = r?.campanhas.length ?? 0;
          return (
            <section key={contaId} className="cartao-vidro px-4 py-3.5">
              <button
                type="button"
                onClick={() => setAberta(aberto ? null : contaId)}
                aria-expanded={aberto}
                disabled={quantas === 0}
                className="flex min-h-[28px] w-full items-center justify-between gap-2 text-left"
              >
                <span className="text-[15px] font-bold text-neutral-100">{nome}</span>
                {r && (
                  <span className="flex shrink-0 items-center gap-1.5 text-xs text-neutral-400">
                    {quantas === 0 ? "Nada no ar" : `${quantas} ${quantas === 1 ? "campanha" : "campanhas"} no ar`}
                    {quantas > 0 && <CaretDown size={14} className={`transition motion-reduce:transition-none ${aberto ? "rotate-180" : ""}`} />}
                  </span>
                )}
              </button>
              {erro && <p className="mt-1 text-sm text-warn">{erro}</p>}
              {r && (
                <div className="mt-2">
                  <Quadro hoje={r.hoje} ontem={r.ontem} />
                  {comMensagens && <MensagensECliques hoje={r.hoje} ontem={r.ontem} />}
                </div>
              )}
              {aberto && r && quantas > 0 && (
                <div className="mt-3 border-t border-white/10 pt-1">
                  <ul className="flex flex-col divide-y divide-white/5">
                    {r.campanhas.map((c) => (
                      <li key={c.id} className="flex gap-3 py-2.5">
                        {c.thumbnailUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={c.thumbnailUrl} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-12 w-12 shrink-0 rounded-lg border border-white/10 object-cover" />
                        ) : (
                          <span className="h-12 w-12 shrink-0 rounded-lg bg-white/[0.04]" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-neutral-100">{c.nome}</p>
                          <p className="text-xs text-neutral-500">
                            No ar há <strong className="text-neutral-300">{horas(c.horasNoAr)}</strong>
                            {c.legenda ? ` · “${c.legenda}”` : ""}
                          </p>
                          <p className="mt-1 text-[13px] text-neutral-300">
                            {c.soUltimosDias ? `Nos últimos ${c.soUltimosDias} dias` : "Desde que entrou no ar"}:{" "}
                            {c.desdeInicio ? (
                              <>
                                <strong>{R(c.desdeInicio.gasto)}</strong> · {I(c.desdeInicio.alcance)} alcançados ·{" "}
                                <strong>{I(c.desdeInicio.curtidas)} curtidas</strong> · {I(c.desdeInicio.engajamentos)} engajamentos
                                {comMensagens && ` · ${I(c.desdeInicio.conversas)} mensagens · ${I(c.desdeInicio.cliques)} cliques no link`}
                              </>
                            ) : (
                              "a Meta não respondeu agora."
                            )}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          );
        })}
      {paradas.length > 0 && (
        <p className="cartao-vidro px-4 py-3.5 text-sm text-neutral-400">
          <strong className="text-neutral-200">
            {paradas.length} {paradas.length === 1 ? "unidade" : "unidades"} sem campanha no ar
          </strong>{" "}
          e sem gasto desde ontem: {paradas.map((u) => u.nome).join(", ")}.
        </p>
      )}
    </div>
  );
}
