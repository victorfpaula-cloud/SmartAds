"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Chave from "@/components/Chave";
import { COR_DO_TEXTO } from "@/components/EstadoDoBoost";
import ModalBoostAutomatico, { type ContaBoost, type AlteracoesBoost } from "@/components/ModalBoostAutomatico";
import { ROTULO_ENTREGA } from "@/lib/boostRede";
import { estadoDoBoost, fraseDoBoost, gastoEConta, type ResumoBoostConta } from "@/lib/boostResumo";
import { reais } from "@/lib/campanhasExibicao";
import { salvarBoost } from "@/lib/salvarBoost";

export interface UnidadeBoost {
  clienteId: string;
  clienteNome: string;
  /** Abre a unidade (e, na visão geral, entra antes na empresa dela). */
  href: string;
  temInstagram: boolean;
  semSaldo: boolean;
  resumo: ResumoBoostConta;
  conta: ContaBoost;
}

const EDITAR = "shrink-0 rounded-full border border-white/10 bg-white/[0.06] font-semibold text-neutral-100 hover:bg-white/10";

/** Quem está turbinando agora e quanto gasta. As contas ligadas aparecem inteiras; as desligadas, uma linha
 * cada. Tudo o que dá para mudar (o que entrega, público, valor, duração, posts por dia, datas especiais)
 * fica na janela do "Editar". Quem tem acesso limitado vê, mas não muda. */
export default function PainelBoost({ unidades: lidas, podeMudar }: { unidades: UnidadeBoost[]; podeMudar: boolean }) {
  const router = useRouter();
  // O que a pessoa acabou de mudar vale na hora, por cima do que veio do servidor.
  const [mudancas, setMudancas] = useState<Record<string, Partial<AlteracoesBoost>>>({});
  const unidades = lidas.map((u) => ({ ...u, conta: { ...u.conta, ...mudancas[u.conta.id] } }));
  // Quem estava ligado ao abrir a tela fica no lugar: a linha não foge do dedo ao tocar na chave.
  const [ligadasAoAbrir] = useState(() => new Set(lidas.filter((u) => u.conta.boost_automatico_ativo).map((u) => u.conta.id)));
  const [editando, setEditando] = useState<{ id: string; ligar: boolean } | null>(null);
  const [trocando, setTrocando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ id: string; texto: string } | null>(null);

  function mudou(id: string, alteracoes: Partial<AlteracoesBoost>) {
    setAviso(null);
    setMudancas((atual) => ({ ...atual, [id]: { ...atual[id], ...alteracoes } }));
    router.refresh(); // as outras telas também mostram a chave
  }

  /** Liga e desliga com o que a conta já tem. Sem público ou valor, abre a janela já ligada. */
  async function alternar({ conta }: UnidadeBoost) {
    const ligar = !conta.boost_automatico_ativo;
    if (ligar && (!conta.boost_automatico_publico_id || !conta.boost_automatico_orcamento_centavos)) return setEditando({ id: conta.id, ligar: true });
    setTrocando(conta.id);
    const erro = await salvarBoost(conta.id, { ativo: ligar });
    setTrocando(null);
    if (erro) return setAviso({ id: conta.id, texto: erro });
    mudou(conta.id, { boost_automatico_ativo: ligar });
  }

  if (unidades.length === 0) {
    return <p className="cartao-vidro mt-6 px-5 py-6 text-sm text-neutral-500">Nenhuma conta ativa aqui.</p>;
  }

  const linhas = unidades
    .map((u) => {
      const c = u.conta;
      const b = { ativo: c.boost_automatico_ativo, temInstagram: u.temInstagram, noAr: u.resumo.noAr, falha: c.boost_automatico_ativo ? u.resumo.falha : null };
      const config = {
        orcamentoCentavos: c.boost_automatico_orcamento_centavos,
        duracaoDias: c.boost_automatico_duracao_dias ?? 3,
        tipoEntrega: c.boost_tipo_entrega ?? "engajamento",
      };
      const motivo = b.falha?.erroMensagem?.slice(0, 200) ?? (b.ativo && !c.boost_automatico_publico_id ? "Falta escolher o público." : null);
      return {
        u,
        ligada: b.ativo,
        mostra: b.ativo || b.noAr > 0,
        cor: COR_DO_TEXTO[estadoDoBoost(b, u.semSaldo)],
        frase: !u.temInstagram ? "Sem Instagram vinculado" : fraseDoBoost(b, u.semSaldo),
        aviso: aviso?.id === c.id ? aviso.texto : motivo,
        config,
        pronto: Boolean(c.boost_automatico_publico_id && config.orcamentoCentavos),
        ...gastoEConta(u.resumo, config),
        // Sem Instagram não há o que turbinar: só dá para desligar o que ficou ligado.
        muda: podeMudar && (u.temInstagram || b.ativo),
      };
    })
    .sort((a, b) => a.u.clienteNome.localeCompare(b.u.clienteNome, "pt-BR"));
  const ligadas = linhas.filter((l) => ligadasAoAbrir.has(l.u.conta.id));
  const desligadas = linhas.filter((l) => !ligadasAoAbrir.has(l.u.conta.id));
  const chave = (l: (typeof linhas)[number]) =>
    l.muda && <Chave ligada={l.ligada} onTrocar={() => alternar(l.u)} ocupada={trocando === l.u.conta.id} rotulo={`Boost de ${l.u.clienteNome}`} />;
  const aberta = editando && unidades.find((u) => u.conta.id === editando.id);

  return (
    <>
      <div className="sm:hidden">
        <ul className="mt-5 flex flex-col gap-3">
          {ligadas.map((l) => (
            <li key={l.u.conta.id} className="cartao-vidro p-4">
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <NomeDaConta u={l.u} className="block truncate text-base font-semibold text-neutral-100" />
                  <p className={`text-[13px] font-semibold ${l.cor}`}>{l.frase}</p>
                </div>
                {chave(l)}
              </div>
              {l.aviso && (
                <p role="alert" className="mt-1.5 text-[13px] leading-snug text-warn">
                  {l.aviso}
                </p>
              )}
              <div className="mt-3 flex items-center gap-3 border-t border-white/10 pt-3">
                <div className="min-w-0 flex-1">
                  <p className="text-lg font-semibold leading-tight text-neutral-100">{l.gasto}</p>
                  <p className="mt-0.5 text-[13px] leading-snug text-neutral-400">{l.conta}</p>
                </div>
                {l.muda && (
                  <button type="button" onClick={() => setEditando({ id: l.u.conta.id, ligar: false })} className={`h-11 px-5 text-sm ${EDITAR}`}>
                    Editar
                  </button>
                )}
              </div>
            </li>
          ))}
          {ligadas.length === 0 && <li className="cartao-vidro px-4 py-5 text-sm text-neutral-400">Nenhuma conta com o boost ligado.</li>}
        </ul>

        {desligadas.length > 0 && (
          <>
            <h2 className="mt-6 text-sm font-semibold text-neutral-400">Desligados ({desligadas.filter((l) => !l.ligada).length})</h2>
            <ul className="cartao-vidro mt-2 divide-y divide-white/10">
              {desligadas.map((l) => {
                const detalhe = l.mostra || !l.u.temInstagram ? l.frase : l.pronto ? `${reais(l.config.orcamentoCentavos!)} por dia em cada post` : l.muda ? "Toque para configurar" : "Desligado";
                const texto = (
                  <>
                    <span className="block truncate text-[15px] font-semibold text-neutral-100">{l.u.clienteNome}</span>
                    <span className={`block truncate text-[13px] ${l.mostra ? l.cor : "text-neutral-400"}`}>{detalhe}</span>
                  </>
                );
                return (
                  <li key={l.u.conta.id} className="px-4">
                    <div className="flex min-h-[60px] items-center gap-3">
                      {l.muda ? (
                        <button type="button" onClick={() => setEditando({ id: l.u.conta.id, ligar: false })} className="min-w-0 flex-1 py-2 text-left">
                          {texto}
                        </button>
                      ) : (
                        <div className="min-w-0 flex-1 py-2">{texto}</div>
                      )}
                      {chave(l)}
                    </div>
                    {l.aviso && (
                      <p role="alert" className="pb-3 text-[13px] leading-snug text-warn">
                        {l.aviso}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      <section className="cartao-vidro mt-6 hidden overflow-hidden sm:block">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-xs uppercase tracking-wide text-neutral-500">
                <th className="px-4 py-3 font-medium">Conta</th>
                <th className="px-4 py-3 font-medium">Boost</th>
                <th className="px-4 py-3 font-medium">Quanto gasta</th>
                <th className="px-4 py-3 font-medium">Entrega</th>
                <th className="px-4 py-3 font-medium">Posts</th>
                {podeMudar && <th className="px-4 py-3" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {[...ligadas, ...desligadas].map((l) => (
                <tr key={l.u.conta.id}>
                  <td className="px-4 py-2.5">
                    <NomeDaConta u={l.u} className="font-medium text-neutral-100 underline-offset-2 hover:underline" />
                    <p className="text-[11px] text-neutral-500">{l.u.conta.nome_exibicao || l.u.conta.meta_ad_account_nome || l.u.conta.meta_ad_account_id}</p>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-3">
                      {podeMudar && (chave(l) || <span className="w-14 shrink-0" />)}
                      <div className="min-w-0">
                        <span className={l.mostra ? `font-semibold ${l.cor}` : "text-neutral-500"}>{l.frase}</span>
                        {l.aviso && (
                          <p role="alert" className="text-xs text-warn">
                            {l.aviso}
                          </p>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-2.5">
                    {l.mostra || l.config.orcamentoCentavos ? (
                      <>
                        <span className={l.mostra ? "font-semibold text-neutral-100" : "text-neutral-400"}>{l.gasto}</span>
                        <p className="text-[11px] text-neutral-500">{l.conta}</p>
                      </>
                    ) : (
                      <span className="text-neutral-500">—</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-neutral-300">{l.pronto || l.mostra ? ROTULO_ENTREGA[l.config.tipoEntrega] : "—"}</td>
                  <td className="px-4 py-2.5 text-neutral-300">{l.pronto || l.mostra ? rotuloPosts(l.u.conta.boost_posts_por_dia ?? 1) : "—"}</td>
                  {podeMudar && (
                    <td className="px-4 py-2.5 text-right">
                      {l.muda && (
                        <button type="button" onClick={() => setEditando({ id: l.u.conta.id, ligar: false })} className={`px-4 py-2 text-xs ${EDITAR}`}>
                          Editar
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {aberta && (
        <ModalBoostAutomatico
          clienteId={aberta.clienteId}
          conta={aberta.conta}
          ligar={editando.ligar}
          onFechar={() => setEditando(null)}
          onSalvo={(alteracoes) => {
            setEditando(null);
            mudou(aberta.conta.id, alteracoes);
          }}
        />
      )}
    </>
  );
}

/** Na visão geral o endereço passa pela rota que abre a empresa: <Link> a chamaria antes do toque. */
function NomeDaConta({ u, className }: { u: UnidadeBoost; className: string }) {
  const Tag = u.href.startsWith("/api/") ? "a" : Link;
  return (
    <Tag href={u.href} className={className}>
      {u.clienteNome}
    </Tag>
  );
}

const rotuloPosts = (n: number) => (n >= 10 ? "Todos do dia" : n === 1 ? "1 por dia" : `Até ${n} por dia`);
