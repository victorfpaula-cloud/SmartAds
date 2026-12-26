"use client";

import { useEffect, useId, useRef, useState } from "react";
import CampoDeValor, { paraCampo } from "@/components/CampoDeValor";
import Chave from "@/components/Chave";
import DatasEspeciaisConta from "@/components/DatasEspeciaisConta";
import Janela from "@/components/Janela";
import { reais } from "@/lib/campanhasExibicao";
import { salvarBoost } from "@/lib/salvarBoost";
import { reaisDigitadosParaCentavos } from "@/lib/valorEmReais";
import { ROTULO_ENTREGA, DESCRICAO_ENTREGA, custoPorBoostCentavos, gastoPostandoTodoDia, type TipoEntregaBoost } from "@/lib/boostRede";

const TIPOS: TipoEntregaBoost[] = ["engajamento", "alcance", "ambos"];
const DURACOES = [3, 5, 7];
const TODOS_DO_DIA = 10;
const POSTS_POR_DIA = [
  { valor: 1, rotulo: "1 por dia" },
  { valor: 2, rotulo: "Até 2 por dia" },
  { valor: 3, rotulo: "Até 3 por dia" },
  { valor: TODOS_DO_DIA, rotulo: "Todos os posts do dia" },
];
const VALORES_PRONTOS = [700, 1000, 1500, 2000, 3000];
/** Acima disto por dia o botão pede um segundo toque: pega o "500" digitado no lugar de "50". */
const PEDE_CONFIRMACAO = 10000;
const TOQUE_DUPLO_MS = 600;

const rotulo = "text-sm font-semibold text-neutral-200";
const campo = "mt-1.5 h-11 w-full rounded-xl border border-white/14 bg-ink-850 px-3 text-base text-neutral-100 disabled:opacity-60";

export interface ContaBoost {
  id: string;
  nome_exibicao: string | null;
  meta_ad_account_nome: string | null;
  meta_ad_account_id: string;
  boost_automatico_ativo: boolean;
  boost_automatico_publico_id: string | null;
  boost_automatico_orcamento_centavos: number | null;
  boost_automatico_duracao_dias: number;
  boost_tipo_entrega?: TipoEntregaBoost;
  boost_posts_por_dia?: number;
}

export interface AlteracoesBoost {
  boost_automatico_ativo: boolean;
  boost_automatico_publico_id: string | null;
  boost_automatico_orcamento_centavos: number | null;
  boost_automatico_duracao_dias: number;
  boost_tipo_entrega?: TipoEntregaBoost;
  boost_posts_por_dia?: number;
}

interface PublicoSalvo {
  id: string;
  nome: string;
  origem: "smartads" | "meta";
}

/** Tudo do boost automático de uma conta. Todo dia, depois da janela de postagem, o cron confere o post de
 * hoje do Instagram e, se ainda não foi turbinado, dispara a campanha (ver
 * src/lib/automacao/boostAutomatico.ts). Só aceita público salvo "nativo" do SmartAds (origem smartads): um
 * público reaproveitado direto da Meta usa outro caminho de montagem que essa automação ainda não cobre. A
 * mesma janela abre em Boost, na unidade, em Contas e na lista da rede. */
export default function ModalBoostAutomatico({
  clienteId,
  conta,
  ligar = false,
  onFechar,
  onSalvo,
}: {
  clienteId: string;
  conta: ContaBoost;
  /** Aberta pela chave de ligar de uma conta que ainda não tem público ou valor: já vem ligada. */
  ligar?: boolean;
  onFechar: () => void;
  onSalvo: (alteracoes: AlteracoesBoost) => void;
}) {
  const formulario = useId();
  const [ativo, setAtivo] = useState(conta.boost_automatico_ativo || ligar);
  const [publicoId, setPublicoId] = useState(conta.boost_automatico_publico_id ?? "");
  const [orcamento, setOrcamento] = useState(
    conta.boost_automatico_orcamento_centavos != null ? paraCampo(conta.boost_automatico_orcamento_centavos) : ""
  );
  const [duracaoDias, setDuracaoDias] = useState(conta.boost_automatico_duracao_dias ?? 3);
  const [publicos, setPublicos] = useState<PublicoSalvo[] | "falhou" | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [mexida, setMexida] = useState(false);
  const [conferindo, setConferindo] = useState<number | null>(null);
  const primeiroToque = useRef(0);
  const [tipoEntrega, setTipoEntrega] = useState<TipoEntregaBoost>(conta.boost_tipo_entrega ?? "engajamento");
  // Começa pelo que já está salvo na conta: salvar rápido (antes da leitura extra voltar) não troca a config pelos padrões.
  const [postsPorDia, setPostsPorDia] = useState(conta.boost_posts_por_dia ?? 1);
  const [configCarregada, setConfigCarregada] = useState(false);
  const [configFalhou, setConfigFalhou] = useState(false);
  const [soFeed, setSoFeed] = useState(false);
  const [todosOsPosts, setTodosOsPosts] = useState(false);

  useEffect(() => {
    fetch(`/api/publicos?clienteId=${clienteId}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`resposta ${r.status}`))))
      .then((corpo) => setPublicos(((corpo.publicos ?? []) as PublicoSalvo[]).filter((p) => p.origem === "smartads")))
      .catch(() => setPublicos("falhou"));
  }, [clienteId]);

  useEffect(() => {
    fetch(`/api/contas-meta/${conta.id}/boost-automatico`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`resposta ${r.status}`))))
      .then((c) => {
        setTipoEntrega((c.tipoEntrega as TipoEntregaBoost) ?? "engajamento");
        setPostsPorDia(Number(c.postsPorDia) || 1);
        setSoFeed(Boolean(c.soFeed));
        setTodosOsPosts(Boolean(c.todosOsPosts));
        setConfigCarregada(true);
      })
      // Sem saber o que está gravado, estes campos ficam travados e não vão no "Salvar".
      .catch(() => setConfigFalhou(true));
  }, [conta.id]);

  const centavos = orcamento.trim() ? reaisDigitadosParaCentavos(orcamento) : null;
  const valorBom = centavos !== null && centavos > 0;
  // Vale também com o boost desligado: depois ele liga na chave, sem passar por aqui.
  const alto = valorBom && centavos > PEDE_CONFIRMACAO;

  async function salvar(evento: React.FormEvent) {
    evento.preventDefault();
    setErro(null);
    if (ativo && !publicoId) return setErro("Escolha o público para ligar o boost.");
    if (ativo && !valorBom) return setErro("Diga quanto cada boost pode gastar por dia.");
    if (orcamento.trim() && !valorBom) return setErro("Confira o valor por dia: digite só o número, por exemplo 10 ou 12,50.");
    if (alto && conferindo !== centavos) {
      primeiroToque.current = Date.now();
      return setConferindo(centavos);
    }
    if (alto && Date.now() - primeiroToque.current < TOQUE_DUPLO_MS) return; // toque duplo não é resposta

    setSalvando(true);
    const falha = await salvarBoost(conta.id, {
      ativo,
      publicoId: publicoId || null,
      orcamentoCentavos: centavos,
      duracaoDias,
      ...(configCarregada ? { tipoEntrega, postsPorDia, soFeed, todosOsPosts } : {}),
    });
    setSalvando(false);
    if (falha) return setErro(falha);
    onSalvo({
      boost_automatico_ativo: ativo,
      boost_automatico_publico_id: publicoId || null,
      boost_automatico_orcamento_centavos: centavos,
      boost_automatico_duracao_dias: duracaoDias,
      boost_tipo_entrega: tipoEntrega,
      boost_posts_por_dia: postsPorDia,
    });
  }

  // Só com a configuração lida: antes disso, entrega e posts por dia podem ser os padrões.
  const gasto = valorBom && configCarregada ? gastoPostandoTodoDia(centavos, duracaoDias, tipoEntrega, postsPorDia) : null;

  return (
    <Janela
      titulo="Boost automático"
      onFechar={onFechar}
      ocupada={salvando}
      mexida={mexida}
      larga
      rodape={
        <div className="flex flex-col gap-2.5">
          {erro && (
            <p role="alert" className="text-sm text-danger">
              {erro}
            </p>
          )}
          {alto && !erro && <p className="text-sm text-warn">São {reais(centavos)} por dia em cada boost. Confira antes de salvar.</p>}
          <button
            type="submit"
            form={formulario}
            disabled={salvando}
            className="h-12 w-full rounded-xl bg-accent text-[15px] font-semibold text-on-accent hover:bg-accent-strong disabled:opacity-40"
          >
            {salvando ? "Salvando…" : alto && conferindo === centavos ? `Sim, são ${reais(centavos)} por dia` : "Salvar"}
          </button>
        </div>
      }
    >
      <p className="text-sm text-neutral-400">{conta.nome_exibicao || conta.meta_ad_account_nome || conta.meta_ad_account_id}</p>

      {/* Qualquer toque num campo conta como mexida: aí tocar fora da janela sem querer não joga fora. */}
      <form id={formulario} onSubmit={salvar} onChange={() => setMexida(true)} onClick={() => setMexida(true)} className="mt-4 flex flex-col gap-6">
        <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.02] px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold text-neutral-100">{ativo ? "Ligado" : "Desligado"}</p>
            <p className="text-[13px] leading-snug text-neutral-400">
              Todo dia, das 10h às 20h, os posts novos desta conta são turbinados sozinhos, do jeito que você escolher aqui.
            </p>
          </div>
          <Chave ligada={ativo} onTrocar={() => setAtivo(!ativo)} rotulo="Boost automático" />
        </div>

        {configFalhou && (
          <p role="alert" className="text-sm text-warn">
            Não consegui ler os posts por dia, a entrega e as opções do fim da lista. Elas ficam como estão. Para mudar, atualize a
            página e tente de novo.
          </p>
        )}

        <div>
          <p className={rotulo}>Quanto gasta em cada post</p>
          <div className="mt-1.5">
            <CampoDeValor
              texto={orcamento}
              onMudar={(texto) => {
                setErro(null);
                setOrcamento(texto);
              }}
              atual={conta.boost_automatico_orcamento_centavos}
              passo={100}
              valores={VALORES_PRONTOS}
              porQuanto="por dia"
              rotulo="Quanto gasta em cada post por dia, em reais"
              desligado={salvando}
            />
          </div>
          <p className="mt-2 text-[13px] leading-snug text-neutral-500">Vale para os próximos boosts. Os que já estão no ar seguem com o valor deles.</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div role="group" aria-label="Quanto tempo cada boost fica no ar">
            <p className={rotulo}>Fica no ar por</p>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {DURACOES.map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={duracaoDias === d}
                  onClick={() => setDuracaoDias(d)}
                  className={`h-11 rounded-xl border text-sm font-semibold ${
                    duracaoDias === d ? "border-accent bg-accent/15 text-accent-strong" : "border-white/14 bg-white/[0.04] text-neutral-200"
                  }`}
                >
                  {d} dias
                </button>
              ))}
            </div>
          </div>
          <label className="block">
            <span className={`block ${rotulo}`}>Posts turbinados</span>
            <select value={postsPorDia} disabled={!configCarregada} onChange={(e) => setPostsPorDia(Number(e.target.value))} className={campo}>
              {POSTS_POR_DIA.map((p) => (
                <option key={p.valor} value={p.valor}>
                  {p.rotulo}
                </option>
              ))}
            </select>
          </label>
        </div>

        {gasto && (
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] px-4 py-3 text-sm leading-relaxed text-neutral-300">
            <p>
              Cada post custa até <strong className="text-neutral-100">{reais(custoPorBoostCentavos(centavos!, duracaoDias, tipoEntrega))}</strong>.
            </p>
            <p>
              {postsPorDia >= TODOS_DO_DIA ? "Com 1 post por dia" : gasto.postsPorDia === 1 ? "Postando todo dia" : `Com ${gasto.postsPorDia} posts por dia`},{" "}
              {gasto.juntos} rodam juntos: {postsPorDia < TODOS_DO_DIA && "até "}
              <strong className="text-neutral-100">{reais(gasto.porDiaCentavos)} por dia</strong>, perto de {reais(gasto.porMesCentavos)} por mês.
              {postsPorDia >= TODOS_DO_DIA && " Cada post a mais por dia soma outro tanto."}
            </p>
          </div>
        )}

        <div>
          <p className={rotulo}>Público</p>
          {publicos === null ? (
            <p className="mt-1.5 text-sm text-neutral-500">Carregando os públicos…</p>
          ) : publicos === "falhou" ? (
            <p className="mt-1.5 text-sm text-warn">Não consegui carregar os públicos. O que está escolhido continua valendo.</p>
          ) : publicos.length === 0 ? (
            <p className="mt-1.5 text-sm text-neutral-400">
              Esta conta ainda não tem público salvo.{" "}
              <a href="/publicos" className="font-semibold text-accent-strong underline underline-offset-2">
                Crie um em Públicos
              </a>{" "}
              antes de ligar.
            </p>
          ) : (
            <select aria-label="Público" value={publicoId} onChange={(e) => setPublicoId(e.target.value)} className={campo}>
              <option value="">Escolha…</option>
              {publicos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </select>
          )}
        </div>

        <div role="group" aria-label="O que o boost entrega">
          <p className={rotulo}>O que o boost entrega</p>
          <div className="mt-1.5 grid gap-2 sm:grid-cols-3">
            {TIPOS.map((t) => (
              <button
                key={t}
                type="button"
                disabled={!configCarregada}
                aria-pressed={tipoEntrega === t}
                onClick={() => setTipoEntrega(t)}
                className={`rounded-xl border p-3 text-left transition disabled:opacity-60 ${
                  tipoEntrega === t ? "border-accent bg-accent/10" : "border-white/14 bg-white/[0.02] hover:border-white/25"
                }`}
              >
                <p className="text-sm font-semibold text-neutral-100">{ROTULO_ENTREGA[t]}</p>
                <p className="mt-0.5 text-[13px] leading-snug text-neutral-400">{DESCRICAO_ENTREGA[t]}</p>
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-white/[0.02]">
          <Opcao
            marcada={todosOsPosts}
            onMudar={setTodosOsPosts}
            travada={!configCarregada}
            titulo="Turbinar todos os posts da unidade"
            detalhe="Sem isso, na franquia só entram os posts iguais aos da rede. Com isso, qualquer post da unidade entra, até o limite escolhido em Posts turbinados."
          />
          <Opcao
            marcada={soFeed}
            onMudar={setSoFeed}
            travada={!configCarregada}
            titulo="Só no feed (sem Reels)"
            detalhe="Os vídeos também rodam só no feed, onde as pessoas curtem mais. Os boosts no ar passam a rodar assim na próxima rodada (das 10h às 20h). Se a Meta recusar o vídeo no feed, volta para a regra normal."
          />
        </div>

        <div className="border-t border-white/10 pt-5">
          <DatasEspeciaisConta contaId={conta.id} />
        </div>
      </form>
    </Janela>
  );
}

function Opcao({
  marcada,
  onMudar,
  travada,
  titulo,
  detalhe,
}: {
  marcada: boolean;
  onMudar: (marcada: boolean) => void;
  travada: boolean;
  titulo: string;
  detalhe: string;
}) {
  return (
    <label className={`flex items-start gap-3 px-4 py-3 ${travada ? "opacity-60" : "cursor-pointer"}`}>
      <input type="checkbox" checked={marcada} disabled={travada} onChange={(e) => onMudar(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-accent" />
      <span>
        <span className="block text-sm font-semibold text-neutral-100">{titulo}</span>
        <span className="mt-0.5 block text-[13px] leading-snug text-neutral-400">{detalhe}</span>
      </span>
    </label>
  );
}
