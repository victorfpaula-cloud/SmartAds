"use client";

import { useState } from "react";
import Link from "next/link";
import ModalBoostAutomatico, { type ContaBoost, type AlteracoesBoost } from "@/components/ModalBoostAutomatico";
import { ROTULO_ENTREGA, custoPorBoostCentavos, type TipoEntregaBoost } from "@/lib/boostRede";

export interface UnidadeBoost {
  clienteId: string;
  clienteNome: string;
  conta: ContaBoost & { ativo?: boolean };
}

const formatoReal = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const reais = (centavos: number) => formatoReal.format(centavos / 100);
const rotuloPosts = (n: number) => (n >= 10 ? "Todos do dia" : n === 1 ? "1 por dia" : `Até ${n} por dia`);

/** Uma linha por conta — tudo do boost (liga/desliga, o que entrega, público, orçamento, duração, posts
 * por dia e datas especiais) é configurado dentro do "Configurar" dela. */
export default function PainelBoost({ unidades: unidadesIniciais }: { unidades: UnidadeBoost[] }) {
  const [unidades, setUnidades] = useState(unidadesIniciais);
  // Sempre: contas com o boost ligado em cima, desligadas embaixo (e por nome dentro de cada grupo).
  const ordenadas = [...unidades].sort(
    (a, b) =>
      Number(Boolean(b.conta.boost_automatico_ativo)) - Number(Boolean(a.conta.boost_automatico_ativo)) ||
      a.clienteNome.localeCompare(b.clienteNome, "pt-BR")
  );
  const [editando, setEditando] = useState<UnidadeBoost | null>(null);
  const [trocando, setTrocando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  /** Chave rápida (celular): liga/desliga com a configuração que a conta já tem. Se faltar público
   * ou orçamento para ligar, abre o "Configurar" em vez de tentar. */
  async function alternar(u: UnidadeBoost) {
    const c = u.conta;
    const ligar = !c.boost_automatico_ativo;
    if (ligar && (!c.boost_automatico_publico_id || !c.boost_automatico_orcamento_centavos)) {
      setEditando(u);
      return;
    }
    const pergunta = ligar
      ? `Ligar o boost automático de ${u.clienteNome}? Os posts novos passam a ser impulsionados com o orçamento já configurado.`
      : `Desligar o boost automático de ${u.clienteNome}? Os posts novos deixam de ser impulsionados.`;
    if (!window.confirm(pergunta)) return;
    setAviso(null);
    setTrocando(c.id);
    try {
      const r = await fetch(`/api/contas-meta/${c.id}/boost-automatico`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ativo: ligar,
          publicoId: c.boost_automatico_publico_id,
          orcamentoCentavos: c.boost_automatico_orcamento_centavos,
          duracaoDias: c.boost_automatico_duracao_dias ?? 3,
          tipoEntrega: c.boost_tipo_entrega ?? "engajamento",
          postsPorDia: c.boost_posts_por_dia ?? 1,
        }),
      });
      if (!r.ok) {
        const corpo = await r.json().catch(() => ({}));
        setAviso(corpo.erro || "Não consegui salvar. Tente de novo.");
      } else {
        setUnidades((atual) => atual.map((x) => (x.conta.id === c.id ? { ...x, conta: { ...x.conta, boost_automatico_ativo: ligar } } : x)));
      }
    } catch {
      setAviso("Sem conexão. Tente de novo.");
    } finally {
      setTrocando(null);
    }
  }

  if (unidades.length === 0) {
    return <p className="cartao-vidro mt-6 px-5 py-6 text-sm text-neutral-500">Nenhuma conta ativa neste ambiente.</p>;
  }

  return (
    <>
      {aviso && <p className="mt-4 rounded-lg border border-warn/30 bg-warn/10 px-3 py-2 text-xs text-warn">{aviso}</p>}

      {/* Celular: uma ficha por conta, sem rolagem lateral. */}
      <ul className="mt-6 flex flex-col gap-3 sm:hidden">
        {ordenadas.map((u) => {
          const c = u.conta;
          const tipo = (c.boost_tipo_entrega ?? "engajamento") as TipoEntregaBoost;
          const orc = c.boost_automatico_orcamento_centavos;
          const dur = c.boost_automatico_duracao_dias ?? 3;
          const custo = orc ? custoPorBoostCentavos(orc, dur, tipo) : null;
          const semPublico = c.boost_automatico_ativo && !c.boost_automatico_publico_id;
          return (
            <li key={c.id} className="cartao-vidro p-4">
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <Link href={`/unidade/${c.id}`} className="block truncate text-base font-semibold text-neutral-100">{u.clienteNome}</Link>
                  <p className={`text-xs font-semibold ${c.boost_automatico_ativo ? "text-ok" : "text-neutral-500"}`}>
                    {c.boost_automatico_ativo ? "Boost ligado" : "Boost desligado"}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(c.boost_automatico_ativo)}
                  aria-label={`Boost de ${u.clienteNome}`}
                  disabled={trocando === c.id}
                  onClick={() => alternar(u)}
                  className={`relative h-8 w-14 shrink-0 rounded-full transition disabled:opacity-50 ${c.boost_automatico_ativo ? "bg-accent" : "bg-white/20"}`}
                >
                  <span className={`absolute top-1 h-6 w-6 rounded-full bg-on-accent shadow transition-all ${c.boost_automatico_ativo ? "left-[28px]" : "left-1"}`} />
                </button>
              </div>
              {semPublico && <p className="mt-2 text-xs text-warn">Falta escolher o público.</p>}
              <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-white/10 pt-3 text-sm">
                <div>
                  <dt className="text-[11px] text-neutral-500">Por dia</dt>
                  <dd className="font-semibold text-neutral-100">{orc ? reais(orc) : "—"}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-neutral-500">Entrega</dt>
                  <dd className="font-semibold text-neutral-100">{ROTULO_ENTREGA[tipo]}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-neutral-500">Posts</dt>
                  <dd className="font-semibold text-neutral-100">{rotuloPosts(c.boost_posts_por_dia ?? 1)}</dd>
                </div>
              </dl>
              <div className="mt-3 flex items-center justify-between gap-3">
                <p className="text-xs text-neutral-500">{custo ? `Custo por boost: ${reais(custo)} (${dur} dias)` : "Sem valor definido"}</p>
                <button
                  type="button"
                  onClick={() => setEditando(u)}
                  className="shrink-0 rounded-full border border-white/10 bg-white/[0.06] px-4 py-2 text-[13px] font-semibold text-neutral-100"
                >
                  Editar
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      <section className="cartao-vidro mt-6 hidden overflow-hidden sm:block">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-xs uppercase tracking-wide text-neutral-500">
                <th className="px-4 py-3 font-medium">Conta</th>
                <th className="px-4 py-3 font-medium">Boost</th>
                <th className="px-4 py-3 font-medium">Entrega</th>
                <th className="px-4 py-3 font-medium">Orçamento/dia</th>
                <th className="px-4 py-3 font-medium">Posts</th>
                <th className="px-4 py-3 font-medium">Custo por boost</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {ordenadas.map((u) => {
                const c = u.conta;
                const tipo = (c.boost_tipo_entrega ?? "engajamento") as TipoEntregaBoost;
                const orc = c.boost_automatico_orcamento_centavos;
                const dur = c.boost_automatico_duracao_dias ?? 3;
                const custo = orc ? custoPorBoostCentavos(orc, dur, tipo) : null;
                const semPublico = c.boost_automatico_ativo && !c.boost_automatico_publico_id;
                return (
                  <tr key={c.id}>
                    <td className="px-4 py-3">
                      <Link href={`/unidade/${c.id}`} className="font-medium text-neutral-100 underline-offset-2 hover:underline">{u.clienteNome}</Link>
                      <p className="text-[10.5px] text-neutral-600">{c.nome_exibicao || c.meta_ad_account_nome || c.meta_ad_account_id}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span className={c.boost_automatico_ativo ? "font-semibold text-ok" : "text-neutral-500"}>
                        {c.boost_automatico_ativo ? "Ligado" : "Desligado"}
                      </span>
                      {semPublico && <p className="text-[10.5px] text-warn">falta escolher o público</p>}
                    </td>
                    <td className="px-4 py-3 text-neutral-300">{ROTULO_ENTREGA[tipo]}</td>
                    <td className="px-4 py-3 text-neutral-300">{orc ? reais(orc) : "—"}</td>
                    <td className="px-4 py-3 text-neutral-300">{rotuloPosts(c.boost_posts_por_dia ?? 1)}</td>
                    <td className="px-4 py-3 text-neutral-300">{custo ? `${reais(custo)} (${dur} dias)` : "—"}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => setEditando(u)}
                        className="rounded-lg bg-white/[0.06] px-3 py-1.5 text-xs font-semibold text-neutral-200 hover:bg-white/10"
                      >
                        Configurar
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {editando && (
        <ModalBoostAutomatico
          clienteId={editando.clienteId}
          conta={editando.conta}
          onFechar={() => setEditando(null)}
          onSalvo={(alt: AlteracoesBoost) => {
            setUnidades((atual) => atual.map((u) => (u.conta.id === editando.conta.id ? { ...u, conta: { ...u.conta, ...alt } } : u)));
            setEditando(null);
          }}
        />
      )}
    </>
  );
}
