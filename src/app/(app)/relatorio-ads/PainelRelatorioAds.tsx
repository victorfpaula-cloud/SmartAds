"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { FilePdf } from "@phosphor-icons/react";
import type { CampanhaRelatorioAds, DadosRelatorioAds, ItemOrganico } from "@/lib/relatorioAds";
import { usePreferencia } from "@/components/usePreferencia";
import { O_QUE_E_MENSAGEM } from "@/lib/mensagensECliques";
import { baixarPdfRelatorioAds, montarKpis, inteiro, reais, type CartaoKpi } from "@/lib/relatorioAdsPdf";
import { formatarDiaExibicao } from "@/lib/tempoSaoPaulo";
import type { DadosGeraisRede } from "@/lib/dadosGeraisRede";
import { baixarPdfDadosGerais, montarCardsDadosGerais, quaisUnidades } from "@/lib/dadosGeraisPdf";

export interface OpcaoConta {
  id: string;
  clienteNome: string;
  contaNome: string;
  instagram: string | null;
}

const PERIODOS = [15, 30, 45, 60, 90];
type Visao = "completo" | "curtidas" | "gerais";

const ROTULO_VISAO: Record<Visao, string> = { completo: "Relatório completo", curtidas: "Relatório de curtidas", gerais: "Dados gerais" };

const GraficoAlcancePorDia = dynamic(() => import("./GraficoAlcancePorDia"), {
  ssr: false,
  loading: () => <div className="h-full animate-pulse rounded-xl bg-white/[0.04]" />,
});

export default function PainelRelatorioAds({ contas, contaInicial, ehFranquia = false }: { contas: OpcaoConta[]; contaInicial?: string; ehFranquia?: boolean }) {
  const [contaId, setContaId] = useState(contaInicial ?? contas[0]?.id ?? "");
  const [dias, setDias] = useState(30);
  const [organico, setOrganico] = useState(false);
  // Escolha à parte da lista de campanhas: o que se vê no app nem sempre é o que vai para a unidade.
  const [comMensagens, setComMensagens] = usePreferencia("smartads-mensagens-cliques-relatorio", true);
  const [visao, setVisao] = useState<Visao>("completo");
  const [dadosGerais, setDadosGerais] = useState<DadosGeraisRede | null>(null);
  const [dados, setDados] = useState<DadosRelatorioAds | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [gerandoPdf, setGerandoPdf] = useState(false);

  // Dados gerais: a franquia inteira no período (não depende da conta escolhida).
  useEffect(() => {
    if (visao !== "gerais") return;
    let cancelado = false;
    setCarregando(true);
    setErro(null);
    fetch(`/api/relatorio-ads/geral?dias=${dias}`)
      .then(async (r) => {
        const corpo = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(corpo.erro || "Falha ao calcular os dados gerais.");
        if (!cancelado) setDadosGerais(corpo.dados);
      })
      .catch((e) => {
        if (!cancelado) {
          setDadosGerais(null);
          setErro(e.message);
        }
      })
      .finally(() => {
        if (!cancelado) setCarregando(false);
      });
    return () => {
      cancelado = true;
    };
  }, [visao, dias]);

  useEffect(() => {
    if (!contaId || visao === "gerais") return;
    let cancelado = false;
    setCarregando(true);
    setErro(null);
    fetch(`/api/relatorio-ads?contaId=${encodeURIComponent(contaId)}&dias=${dias}${organico ? "&organico=1" : ""}`)
      .then(async (r) => {
        const corpo = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(corpo.erro || "Falha ao gerar o relatório.");
        if (!cancelado) setDados(corpo.relatorio);
      })
      .catch((e) => {
        if (!cancelado) {
          setDados(null);
          setErro(e.message);
        }
      })
      .finally(() => {
        if (!cancelado) setCarregando(false);
      });
    return () => {
      cancelado = true;
    };
  }, [contaId, dias, organico, visao]);

  async function baixarPdfGerais() {
    if (!dadosGerais) return;
    setGerandoPdf(true);
    try {
      await baixarPdfDadosGerais(dadosGerais);
    } catch {
      setErro("Não consegui gerar o PDF. Tente de novo.");
    } finally {
      setGerandoPdf(false);
    }
  }

  async function baixarPdf() {
    if (!dados) return;
    setGerandoPdf(true);
    try {
      // Eventos registrados na unidade no período (ficam no PDF).
      const r = await fetch(`/api/unidade-eventos?contaId=${encodeURIComponent(dados.conta.contaId)}&desde=${dados.periodo.desde}&ate=${dados.periodo.ate}`);
      const corpo = await r.json().catch(() => ({}));
      await baixarPdfRelatorioAds(dados, { eventos: r.ok ? (corpo.eventos ?? []) : [], comMensagens });
    } catch {
      setErro("Não consegui gerar o PDF. Tente de novo.");
    } finally {
      setGerandoPdf(false);
    }
  }

  if (contas.length === 0) {
    return <p className="cartao-vidro px-5 py-6 text-sm text-neutral-400">Nenhuma conta conectada ainda.</p>;
  }

  const clientes = Array.from(new Set(contas.map((c) => c.clienteNome)));

  return (
    <div className="flex flex-col gap-5">
      <div className="cartao-vidro flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        {visao !== "gerais" ? <select
          value={contaId}
          onChange={(e) => setContaId(e.target.value)}
          aria-label="Conta"
          className="w-full rounded-lg border border-white/10 bg-ink-900 px-3 py-2.5 text-sm text-neutral-100 sm:max-w-sm"
        >
          {clientes.map((cliente) => (
            <optgroup key={cliente} label={cliente}>
              {contas
                .filter((c) => c.clienteNome === cliente)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.contaNome}
                    {c.instagram ? ` · @${c.instagram}` : ""}
                  </option>
                ))}
            </optgroup>
          ))}
        </select> : <p className="text-sm text-neutral-400">Franquia inteira · todas as unidades somadas</p>}

        <div className="flex flex-wrap items-center gap-2">
          {PERIODOS.map((p) => (
            <button
              key={p}
              onClick={() => setDias(p)}
              className={
                dias === p
                  ? "pilula-ativa rounded-lg px-3.5 py-2 text-[13px] font-semibold text-neutral-100"
                  : "rounded-lg px-3.5 py-2 text-[13px] font-medium text-neutral-400 hover:text-neutral-200"
              }
            >
              {p} dias
            </button>
          ))}
          {visao !== "gerais" && <button
            onClick={baixarPdf}
            disabled={!dados || carregando || gerandoPdf}
            className="ml-1 flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-[13px] font-semibold text-on-accent transition hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-40"
          >
            <FilePdf size={16} weight="fill" />
            {gerandoPdf ? "Gerando…" : "Baixar PDF"}
          </button>}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(ehFranquia ? (["completo", "curtidas", "gerais"] as const) : (["completo", "curtidas"] as const)).map((v) => (
          <button
            key={v}
            onClick={() => setVisao(v)}
            className={
              visao === v
                ? "pilula-ativa rounded-lg px-3.5 py-2 text-[13px] font-semibold text-neutral-100"
                : "rounded-lg px-3.5 py-2 text-[13px] font-medium text-neutral-400 hover:text-neutral-200"
            }
          >
            {ROTULO_VISAO[v]}
          </button>
        ))}
      </div>

      {visao !== "gerais" && (
        <div className="cartao-vidro divide-y divide-white/[0.07]">
          <Mostrar
            titulo="Mostrar dados orgânicos"
            detalhe="Separa o que veio sozinho (orgânico) do que veio pelo tráfego pago."
            ligado={organico}
            onTrocar={setOrganico}
          />
          {visao === "completo" && (
            <Mostrar
              titulo="Mostrar mensagens e cliques"
              detalhe={`No total e em cada campanha, na tela e no PDF. ${O_QUE_E_MENSAGEM}`}
              ligado={comMensagens}
              onTrocar={setComMensagens}
            />
          )}
        </div>
      )}

      {erro && <div className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">{erro}</div>}

      {carregando && !dados && <p className="text-sm text-neutral-500">Buscando os números na Meta…</p>}

      {visao === "gerais" && dadosGerais && (
        <div className={carregando ? "flex flex-col gap-5 opacity-50 transition" : "flex flex-col gap-5 transition"}>
          <div className="flex flex-col gap-5">
            <DadosGeraisCards dados={dadosGerais} />
          </div>
          <div className="flex justify-end">
            <button
              onClick={baixarPdfGerais}
              disabled={gerandoPdf}
              className="flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-[13px] font-semibold text-on-accent transition hover:bg-accent-strong disabled:opacity-50"
            >
              <FilePdf size={16} weight="fill" />
              {gerandoPdf ? "Gerando…" : "Baixar PDF"}
            </button>
          </div>
        </div>
      )}

      {visao !== "gerais" && dados && (
        <div className={carregando ? "flex flex-col gap-5 opacity-50 transition" : "flex flex-col gap-5 transition"}>
          {visao === "curtidas" ? <RelatorioCurtidas dados={dados} /> : <Relatorio dados={dados} comMensagens={comMensagens} />}
        </div>
      )}
    </div>
  );
}

function Mostrar({ titulo, detalhe, ligado, onTrocar }: { titulo: string; detalhe: string; ligado: boolean; onTrocar: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 px-4 py-3.5">
      <span>
        <span className="block text-sm font-semibold text-neutral-200">{titulo}</span>
        <span className="block text-xs text-neutral-500">{detalhe}</span>
      </span>
      <input type="checkbox" role="switch" checked={ligado} onChange={(e) => onTrocar(e.target.checked)} className="peer sr-only" />
      <span
        aria-hidden
        className={`relative h-6 w-11 shrink-0 rounded-full border transition ${ligado ? "border-accent bg-accent" : "border-white/15 bg-white/10"}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-on-accent shadow transition-all ${ligado ? "left-[22px]" : "left-0.5"}`} />
      </span>
    </label>
  );
}

function Relatorio({ dados, comMensagens }: { dados: DadosRelatorioAds; comMensagens: boolean }) {
  const kpis = montarKpis(dados, comMensagens);
  const serie = dados.serieDiaria.map((d) => ({ ...d, rotulo: formatarDiaExibicao(d.dia) }));
  const colunas: Array<{ nome: string; curto?: string; ler: (c: CampanhaRelatorioAds) => string }> = [
    { nome: "Alcance", ler: (c) => inteiro(c.alcance) },
    { nome: "Engajamentos", curto: "Engaj.", ler: (c) => inteiro(c.engajamentos) },
    ...(comMensagens
      ? [
          { nome: "Mensagens", ler: (c: CampanhaRelatorioAds) => (c.conversas === undefined ? "—" : inteiro(c.conversas)) },
          { nome: "Cliques no link", curto: "Cliques", ler: (c: CampanhaRelatorioAds) => inteiro(c.cliquesNoLink) },
        ]
      : []),
    { nome: "Investido", ler: (c) => reais(c.gasto) },
  ];

  return (
    <>
      <div className="cartao-vidro p-5">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-accent-strong">
          Últimos {dados.periodo.dias} dias · {formatarDiaExibicao(dados.periodo.desde)} a {formatarDiaExibicao(dados.periodo.ate)}
        </p>
        <h2 className="mt-1 font-display text-lg font-bold">
          {dados.conta.clienteNome ? `${dados.conta.clienteNome} — ` : ""}
          {dados.conta.contaNome}
        </h2>
        <p className="mt-0.5 text-xs text-neutral-500">
          {[dados.conta.instagramUsername ? `@${dados.conta.instagramUsername}` : null, dados.conta.paginaNome]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>

      {dados.avisos.length > 0 && (
        <ul className="flex flex-col gap-1 rounded-lg border border-warn/30 bg-warn/10 px-4 py-3 text-[12px] text-warn">
          {dados.avisos.map((a) => (
            <li key={a}>• {a}</li>
          ))}
        </ul>
      )}

      {dados.organico && dados.organico.length > 0 && <BlocoOrganico itens={dados.organico} />}
      {dados.postsDestaque && dados.postsDestaque.length > 0 && (
        <section className="mt-6">
          <h3 className="mb-2 text-sm font-semibold">Posts que mais alcançaram no período</h3>
          <div className="space-y-2">
            {dados.postsDestaque.map((p, i) => (
              <div key={i} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm">
                <span className="font-medium">
                  {p.data.split("-").reverse().slice(0, 2).join("/")} · {p.tipo}
                </span>
                <span className="tabular-nums text-accent">Alcance {p.alcance === null ? "—" : inteiro(p.alcance)}</span>
                <span className="tabular-nums text-white/60">Views {p.visualizacoes === null ? "—" : inteiro(p.visualizacoes)}</span>
                <span className="tabular-nums text-white/60">{inteiro(p.curtidas)} curtidas · {inteiro(p.comentarios)} coment.</span>
                {p.link && (
                  <a href={p.link} target="_blank" rel="noreferrer" className="text-accent underline">
                    Abrir post
                  </a>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <Bloco titulo="Resultado do tráfego" kpis={kpis.destaque} />
      <Bloco titulo="Engajamento" kpis={kpis.engajamento} />
      {kpis.mensagens.length > 0 && <Bloco titulo="Mensagens e cliques" kpis={kpis.mensagens} />}
      <Bloco titulo="Investimento" kpis={kpis.custos} />

      {dados.instagram && (
        <Bloco
          titulo="Instagram"
          kpis={[
            { rotulo: "Novos seguidores", valor: dados.instagram.novosSeguidores === null ? "—" : `${dados.instagram.novosSeguidores > 0 ? "+" : ""}${inteiro(dados.instagram.novosSeguidores)}` },
            { rotulo: "Alcance da conta", valor: dados.instagram.alcance === null ? "—" : inteiro(dados.instagram.alcance) },
            { rotulo: "Visitas ao perfil", valor: dados.instagram.visitasPerfil === null ? "—" : inteiro(dados.instagram.visitasPerfil) },
          ]}
        />
      )}

      {serie.length > 1 && (
        <div className="cartao-vidro p-5">
          <h3 className="text-sm font-semibold text-neutral-200">Alcance por dia</h3>
          <div className="mt-4 h-52">
            <GraficoAlcancePorDia serie={serie} />
          </div>
        </div>
      )}

      {dados.campanhas.length > 0 && (
        <div className="cartao-vidro p-5 sm:overflow-x-auto">
          <h3 className="text-sm font-semibold text-neutral-200">Campanhas</h3>
          {/* Celular: os números embaixo do nome, sem rolar de lado. */}
          <ul className="mt-1 divide-y divide-white/[0.07] sm:hidden">
            {dados.campanhas.map((c, i) => (
              <li key={i} className="py-3 last:pb-0">
                <NomeDaCampanha c={c} />
                <dl className="mt-2 grid grid-cols-3 gap-x-3 gap-y-2">
                  {colunas.map((col) => (
                    <div key={col.nome}>
                      <dt className="text-xs text-neutral-500">{col.nome}</dt>
                      <dd className="text-sm font-semibold tabular-nums text-neutral-200">{col.ler(c)}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
          <table className="mt-3 hidden w-full text-left text-[13px] sm:table">
            <thead className="text-[11px] uppercase tracking-wide text-neutral-500">
              <tr>
                <th className="py-2 font-medium">Campanha</th>
                {colunas.map((col) => (
                  <th key={col.nome} className="py-2 pl-3 text-right font-medium">
                    {col.curto ?? col.nome}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {dados.campanhas.map((c, i) => (
                <tr key={i} className="border-t border-white/5 text-neutral-300">
                  <td className="py-2.5 pr-3">
                    <NomeDaCampanha c={c} />
                  </td>
                  {colunas.map((col) => (
                    <td key={col.nome} className="whitespace-nowrap py-2.5 pl-3 text-right tabular-nums">
                      {col.ler(c)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {dados.campanhas.length === 0 && dados.totais.gasto === 0 && (
        <p className="cartao-vidro px-5 py-5 text-sm text-neutral-400">
          Essa conta não teve anúncios rodando nos últimos {dados.periodo.dias} dias.
        </p>
      )}

    </>
  );
}

/** Foto, nome e legenda de uma campanha do relatório. */
function NomeDaCampanha({ c }: { c: CampanhaRelatorioAds }) {
  return (
    <div className="flex items-center gap-2.5">
      {c.thumbnailUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={c.thumbnailUrl} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-10 w-10 shrink-0 rounded-md border border-white/10 object-cover" />
      )}
      <div className="min-w-0 sm:max-w-[240px]">
        <p className="truncate text-[13px] text-neutral-200">{c.nome}</p>
        {c.legenda && <p className="truncate text-[11px] text-neutral-500">“{c.legenda}”</p>}
      </div>
    </div>
  );
}

function BlocoOrganico({ itens }: { itens: ItemOrganico[] }) {
  return (
    <section>
      <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
        Orgânico x tráfego
      </h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {itens.map((i) => {
          const dividido = i.total !== null && i.organico !== null && i.trafego !== null && i.total > 0;
          const pctOrganico = dividido ? ((i.organico as number) / (i.total as number)) * 100 : 0;
          return (
            <div key={i.chave} className="selo-vidro px-4 py-3.5">
              <p className="text-[11.5px] text-neutral-400">{i.rotulo}</p>
              <p className="mt-1 font-display text-2xl font-bold tabular-nums text-neutral-100">{i.total === null ? "—" : inteiro(i.total)}</p>
              {dividido ? (
                <>
                  <div className="mt-2.5 flex h-1.5 overflow-hidden rounded-full bg-accent/60">
                    <div className="bg-ok" style={{ width: `${pctOrganico}%` }} />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[11.5px]">
                    <span className="text-ok">
                      <span className="font-semibold tabular-nums">{inteiro(i.organico as number)}</span> orgânico
                    </span>
                    <span className="text-accent-strong">
                      <span className="font-semibold tabular-nums">{inteiro(i.trafego as number)}</span> tráfego
                    </span>
                  </div>
                  {i.origem === "posts" && (
                    <p className="mt-1 text-[10.5px] text-neutral-500">Soma dos posts do período</p>
                  )}
                </>
              ) : (
                <p className="mt-2 text-[11.5px] text-neutral-500">
                  {i.total === null
                    ? i.trafego !== null
                      ? `${inteiro(i.trafego)} pelo tráfego · total da conta indisponível`
                      : "A Meta não liberou esse número"
                    : "Total da conta (sem divisão)"}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Bloco({ titulo, kpis }: { titulo: string; kpis: CartaoKpi[] }) {
  return (
    <section>
      <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">{titulo}</h3>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.rotulo} className="selo-vidro px-4 py-3.5">
            <p className="text-[11.5px] text-neutral-400">{k.rotulo}</p>
            <p className="mt-1 font-display text-xl font-bold tabular-nums text-neutral-100">{k.valor}</p>
          </div>
        ))}
      </div>
    </section>
  );
}


/** Relatório de curtidas: cada campanha com a miniatura do post, um trecho da legenda e quantas
 * curtidas ela trouxe no período, da mais curtida para a menos. */
function RelatorioCurtidas({ dados }: { dados: DadosRelatorioAds }) {
  const campanhas = dados.campanhas.filter((c) => c.gasto > 0 || c.curtidas > 0).sort((a, b) => b.curtidas - a.curtidas);
  const total = campanhas.reduce((soma, c) => soma + c.curtidas, 0);
  const maior = Math.max(1, ...campanhas.map((c) => c.curtidas));
  const trecho = (texto: string | null | undefined) => {
    if (!texto) return null;
    const limpo = texto.replace(/\s+/g, " ").trim();
    return limpo.length > 110 ? `${limpo.slice(0, 110).trimEnd()}…` : limpo;
  };

  return (
    <>
      <div className="cartao-vidro p-5">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-accent-strong">
          Últimos {dados.periodo.dias} dias · {formatarDiaExibicao(dados.periodo.desde)} a {formatarDiaExibicao(dados.periodo.ate)}
        </p>
        <h2 className="mt-1 font-display text-lg font-bold">Curtidas por campanha</h2>
        <div className="mt-3 flex items-end gap-6">
          <div>
            <p className="font-display text-3xl font-bold tabular-nums">{inteiro(total)}</p>
            <p className="text-xs text-neutral-500">curtidas trazidas pelos anúncios</p>
          </div>
          <div>
            <p className="font-display text-xl font-bold tabular-nums">{campanhas.length}</p>
            <p className="text-xs text-neutral-500">campanhas no período</p>
          </div>
        </div>
      </div>

      {campanhas.length === 0 ? (
        <p className="cartao-vidro px-5 py-5 text-sm text-neutral-400">Nenhuma campanha com curtidas no período.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {campanhas.map((c, i) => (
            <li key={i} className="cartao-vidro flex gap-4 p-4">
              {c.thumbnailUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={c.thumbnailUrl} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-20 w-20 shrink-0 rounded-lg border border-white/10 object-cover" />
              ) : (
                <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-[11px] text-neutral-600">sem imagem</div>
              )}
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <p className="truncate text-sm font-semibold text-neutral-200">{c.nome}</p>
                {c.legenda ? (
                  <p className="text-[12.5px] leading-snug text-neutral-400">“{trecho(c.legenda)}”</p>
                ) : (
                  <p className="text-[12.5px] text-neutral-600">Sem legenda registrada.</p>
                )}
                <div className="mt-auto flex items-end justify-between gap-3">
                  <div>
                    <p className="font-display text-2xl font-bold leading-none tabular-nums">{inteiro(c.curtidas)}</p>
                    <p className="text-[11px] text-neutral-500">curtidas</p>
                  </div>
                  <div className="h-1.5 w-24 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${Math.round((c.curtidas / maior) * 100)}%` }} />
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="text-[11px] text-neutral-600">
        Curtidas são as reações de curtida atribuídas a cada campanha pela Meta. Campanhas sem gasto e sem curtidas não aparecem.
      </p>
    </>
  );
}

/** Dados gerais da franquia: o volume de trabalho feito no período, somado entre as unidades. */
function DadosGeraisCards({ dados }: { dados: DadosGeraisRede }) {
  const periodo = `${formatarDiaExibicao(dados.periodo.desde)} a ${formatarDiaExibicao(dados.periodo.ate)}`;
  const [campanhas, paginas] = quaisUnidades(dados);
  return (
    <>
      <div className="cartao-vidro p-5">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-accent-strong">Últimos {dados.periodo.dias} dias · {periodo}</p>
        <h2 className="mt-1 font-display text-lg font-bold">Dados gerais da franquia</h2>
        <p className="mt-1 text-xs text-neutral-500">
          {campanhas} {paginas}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <div className="cartao-vidro col-span-2 flex items-center justify-between gap-4 px-5 py-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">Campanhas criadas</p>
            <p className="text-[11.5px] text-neutral-500">criadas no período</p>
          </div>
          <p className="font-display text-xl font-bold tabular-nums text-neutral-200">
            {inteiro(dados.campanhasPorUnidade.reduce((soma, u) => soma + u.campanhas, 0))}
          </p>
        </div>
        {montarCardsDadosGerais(dados).map((c) => (
          <div key={c.rotulo} className="cartao-vidro flex flex-col gap-1.5 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">{c.rotulo}</p>
            <p className="font-display text-2xl font-bold tabular-nums">{c.valor}</p>
            <p className="text-[11.5px] text-neutral-500">{c.sub}</p>
          </div>
        ))}
      </div>
      <div className="cartao-vidro overflow-x-auto p-5">
        <h3 className="text-sm font-semibold text-neutral-200">Campanhas criadas por unidade</h3>
        <p className="mt-1 text-xs text-neutral-500">Criadas no período, incluindo as unidades sem nenhuma.</p>
        <table className="mt-3 w-full min-w-[260px] text-left text-[13px]">
          <thead className="text-[11px] uppercase tracking-wide text-neutral-500">
            <tr>
              <th className="py-2 font-medium">Unidade</th>
              <th className="py-2 text-right font-medium">Campanhas</th>
            </tr>
          </thead>
          <tbody>
            {dados.campanhasPorUnidade.map((u) => (
              <tr key={u.unidade} className="border-t border-white/5 text-neutral-300">
                <td className="py-2">{u.unidade}</td>
                <td className="py-2 text-right tabular-nums">{inteiro(u.campanhas)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {dados.eventos.length > 0 && (
        <div className="cartao-vidro p-5">
          <h3 className="text-sm font-semibold text-neutral-200">Eventos registrados no período</h3>
          <ul className="mt-3 flex flex-col divide-y divide-white/5">
            {dados.eventos.map((e, i) => (
              <li key={i} className="flex flex-wrap items-start gap-x-3 gap-y-1 py-2.5 text-[13px]">
                <span className="w-24 shrink-0 font-semibold tabular-nums text-accent-strong">{`${e.data.slice(8, 10)}/${e.data.slice(5, 7)}/${e.data.slice(0, 4)}`}</span>
                <span className="w-32 shrink-0 text-neutral-500">{e.unidade}</span>
                <span className="min-w-0 flex-1 text-neutral-300">{e.texto}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-[11px] text-neutral-600">
        Só entram as campanhas criadas pelo SmartAds. Alcance soma as campanhas, então a mesma pessoa vista em duas campanhas conta duas vezes. Visualizações são as vezes que os anúncios apareceram.
      </p>
    </>
  );
}
