"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Chave from "@/components/Chave";
import ModalBoostAutomatico, { type AlteracoesBoost, type ContaBoost } from "@/components/ModalBoostAutomatico";
import { ROTULO_ENTREGA } from "@/lib/boostRede";
import { estadoDoBoost, fraseDoBoost, type EstadoBoost, type ResumoBoostConta } from "@/lib/boostResumo";
import { reais } from "@/lib/campanhasExibicao";
import { salvarBoost } from "@/lib/salvarBoost";

const TOM: Record<EstadoBoost, string> = {
  rodando: "text-ok",
  semsaldo: "text-danger",
  falha: "text-danger",
  espera: "text-warn",
  desligado: "text-neutral-400",
};

/** O boost da unidade num card só: como está agora, quanto gasta, a chave de ligar e a janela com tudo o que
 * dá para mudar. Quem tem acesso limitado vê, mas não muda (a rota também recusa). */
export default function BoostDaUnidade({
  clienteId,
  clienteNome,
  conta: contaLida,
  temInstagram,
  resumo,
  semSaldo,
  podeMudar,
}: {
  clienteId: string;
  clienteNome: string;
  conta: ContaBoost;
  temInstagram: boolean;
  resumo: ResumoBoostConta;
  semSaldo: boolean;
  podeMudar: boolean;
}) {
  const router = useRouter();
  // O que a pessoa acabou de mudar vale na hora, por cima do que veio do servidor.
  const [mudancas, setMudancas] = useState<Partial<AlteracoesBoost>>({});
  const conta = { ...contaLida, ...mudancas };
  const [aberta, setAberta] = useState<"configurar" | "ligar" | null>(null);
  const [trocando, setTrocando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const ligado = conta.boost_automatico_ativo;
  const b = { ativo: ligado, temInstagram, noAr: resumo.noAr, falha: ligado ? resumo.falha : null };
  const estado = estadoDoBoost(b, semSaldo);
  const valor = conta.boost_automatico_orcamento_centavos;
  const posts = conta.boost_posts_por_dia ?? 1;

  function mudou(alteracoes: Partial<AlteracoesBoost>) {
    setAviso(null);
    setMudancas({ ...mudancas, ...alteracoes });
    router.refresh();
  }

  async function alternar() {
    if (!ligado && (!conta.boost_automatico_publico_id || !valor)) return setAberta("ligar"); // a rota exige os dois
    setTrocando(true);
    const erro = await salvarBoost(conta.id, { ativo: !ligado });
    setTrocando(false);
    if (erro) return setAviso(erro);
    mudou({ boost_automatico_ativo: !ligado });
  }

  return (
    <div className="cartao-vidro p-5">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-base font-bold">Boost automático</h2>
          <p className={`mt-0.5 text-sm font-semibold ${TOM[estado]}`}>{fraseDoBoost(b, semSaldo)}</p>
        </div>
        {podeMudar && (ligado || temInstagram) && (
          <Chave ligada={ligado} onTrocar={alternar} ocupada={trocando} rotulo={`Boost de ${clienteNome}`} />
        )}
      </div>
      {aviso && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {aviso}
        </p>
      )}
      {b.falha && <p className="mt-2 text-[13px] leading-snug text-warn">Motivo: {(b.falha.erroMensagem ?? "não informado").slice(0, 200)}</p>}
      {!temInstagram && <p className="mt-2 text-[13px] leading-snug text-neutral-400">O boost turbina os posts do Instagram, e esta conta não tem um vinculado.</p>}
      {ligado && !conta.boost_automatico_publico_id && <p className="mt-2 text-[13px] text-warn">Falta escolher o público.</p>}

      <dl className="mt-3 divide-y divide-white/5 text-sm">
        <Linha rotulo="Gasto por dia, somando todos" valor={resumo.porDiaCentavos > 0 ? `até ${reais(resumo.porDiaCentavos)}` : "—"} />
        <Linha rotulo="Cada boost" valor={valor ? `${reais(valor)} por dia, ${conta.boost_automatico_duracao_dias ?? 3} dias` : "—"} />
        <Linha rotulo="Posts turbinados" valor={posts >= 10 ? "todos do dia" : posts === 1 ? "1 por dia" : `até ${posts} por dia`} />
        <Linha rotulo="Entrega" valor={ROTULO_ENTREGA[conta.boost_tipo_entrega ?? "engajamento"]} />
      </dl>

      {podeMudar && (ligado || temInstagram) && (
        <button
          type="button"
          onClick={() => setAberta("configurar")}
          className="mt-4 h-11 w-full rounded-xl bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-strong sm:w-auto"
        >
          Configurar boost
        </button>
      )}

      {aberta && (
        <ModalBoostAutomatico
          clienteId={clienteId}
          conta={conta}
          ligar={aberta === "ligar"}
          onFechar={() => setAberta(null)}
          onSalvo={(alteracoes) => {
            setAberta(null);
            mudou(alteracoes);
          }}
        />
      )}
    </div>
  );
}

function Linha({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <dt className="text-neutral-400">{rotulo}</dt>
      <dd className="text-right font-semibold text-neutral-100">{valor}</dd>
    </div>
  );
}
