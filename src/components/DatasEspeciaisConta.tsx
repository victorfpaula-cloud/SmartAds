"use client";

import { useEffect, useMemo, useState } from "react";
import { Trash } from "@phosphor-icons/react";
import { useConfirmar } from "@/components/useConfirmar";
import { pedir } from "@/lib/pedir";
import { ROTULO_ENTREGA, type RegraBoostRede, type TipoEntregaBoost } from "@/lib/boostRede";

const TIPOS: TipoEntregaBoost[] = ["engajamento", "alcance", "ambos"];
const dataBR = (iso: string) => iso.split("-").reverse().join("/");
const campo = "mt-1.5 h-11 w-full rounded-xl border border-white/14 bg-ink-850 px-3 text-base text-neutral-100";

/** Datas especiais do boost de UMA conta (ex.: 01/12 a 25/12 entrega engajamento + alcance). Salva
 * na hora, separado do botão Salvar do modal. */
export default function DatasEspeciaisConta({ contaId }: { contaId: string }) {
  const [regras, setRegras] = useState<RegraBoostRede[] | null>(null);
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState("");
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const [tipo, setTipo] = useState<TipoEntregaBoost>("ambos");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const valido = useMemo(() => nome.trim() && inicio && fim && fim >= inicio, [nome, inicio, fim]);
  const { confirmar, janelaDeConfirmar } = useConfirmar();

  useEffect(() => {
    pedir<{ regras?: RegraBoostRede[] }>(`/api/boost-rede/regras?contaId=${contaId}`).then(({ dados, erro }) => {
      setRegras(dados?.regras ?? []);
      if (erro) setErro(`Não consegui ler as datas especiais. ${erro}`);
    });
  }, [contaId]);

  async function criar() {
    setSalvando(true);
    setErro(null);
    const { dados, erro } = await pedir<{ id: string }>("/api/boost-rede/regras", "POST", { contaId, nome, dataInicio: inicio, dataFim: fim, tipoEntrega: tipo });
    setSalvando(false);
    if (erro !== null) return setErro(erro);
    setRegras((a) =>
      [...(a ?? []), { id: dados.id, nome: nome.trim(), dataInicio: inicio, dataFim: fim, tipoEntrega: tipo, boostsPorDia: null }].sort((x, y) =>
        x.dataInicio.localeCompare(y.dataInicio)
      )
    );
    setNome("");
    setInicio("");
    setFim("");
    setAberto(false);
  }

  async function apagar(r: RegraBoostRede) {
    if (!(await confirmar({ titulo: `Apagar “${r.nome}”?`, texto: "O boost volta a entregar o de sempre nessas datas.", botao: "Apagar", perigo: true }))) return;
    setErro(null);
    const { erro } = await pedir(`/api/boost-rede/regras?id=${r.id}`, "DELETE");
    if (erro) return setErro(erro);
    setRegras((a) => (a ?? []).filter((x) => x.id !== r.id));
  }

  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

  return (
    <div>
      <p className="text-sm font-semibold text-neutral-200">Datas especiais</p>
      <p className="mt-0.5 text-[13px] leading-snug text-neutral-400">
        Num período, esta conta troca o que o boost entrega (ex.: Natal com engajamento + alcance). Depois volta ao normal.
      </p>
      {regras === null ? (
        <p className="mt-2 text-sm text-neutral-500">Carregando…</p>
      ) : (
        regras.length > 0 && (
          <ul className="mt-3 flex flex-col gap-2">
            {regras.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.02] py-1.5 pl-3.5 pr-1.5">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-neutral-100">
                    {r.nome}
                    {r.dataInicio <= hoje && hoje <= r.dataFim && (
                      <span className="ml-2 rounded-full bg-ok/15 px-2 py-0.5 text-[11px] font-semibold text-ok">em vigor</span>
                    )}
                  </p>
                  <p className="text-[13px] text-neutral-400">
                    {dataBR(r.dataInicio)} a {dataBR(r.dataFim)} · {ROTULO_ENTREGA[r.tipoEntrega]}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Apagar a data especial ${r.nome}`}
                  className="flex h-11 w-11 shrink-0 items-center justify-center text-neutral-500 hover:text-danger"
                  onClick={() => apagar(r)}
                >
                  <Trash size={16} />
                </button>
              </li>
            ))}
          </ul>
        )
      )}
      {erro && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {erro}
        </p>
      )}

      {!aberto ? (
        <button
          type="button"
          onClick={() => setAberto(true)}
          className="mt-3 h-11 rounded-xl border border-white/14 bg-white/[0.06] px-4 text-sm font-semibold text-neutral-200"
        >
          + Nova data especial
        </button>
      ) : (
        <div
          className="mt-3 grid grid-cols-2 gap-3 rounded-2xl border border-white/10 bg-white/[0.02] p-4"
          onKeyDown={(e) => {
            // Este pedaço fica dentro do formulário do boost: Enter aqui adiciona a data, não salva o boost.
            if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement)) return;
            e.preventDefault();
            if (valido && !salvando) criar();
          }}
        >
          <label className="col-span-2 block text-sm font-semibold text-neutral-300">
            Nome
            <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Natal" className={campo} />
          </label>
          <label className="block min-w-0 text-sm font-semibold text-neutral-300">
            De
            <input type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} className={campo} />
          </label>
          <label className="block min-w-0 text-sm font-semibold text-neutral-300">
            Até
            <input type="date" value={fim} onChange={(e) => setFim(e.target.value)} className={campo} />
          </label>
          <label className="col-span-2 block text-sm font-semibold text-neutral-300">
            Nesse período o boost entrega
            <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoEntregaBoost)} className={campo}>
              {TIPOS.map((t) => (
                <option key={t} value={t}>
                  {ROTULO_ENTREGA[t]}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={criar}
            disabled={!valido || salvando}
            className="h-11 rounded-xl bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-strong disabled:opacity-40"
          >
            {salvando ? "Salvando…" : "Adicionar"}
          </button>
          <button type="button" onClick={() => setAberto(false)} className="h-11 rounded-xl border border-white/14 px-4 text-sm font-semibold text-neutral-300">
            Cancelar
          </button>
        </div>
      )}
      {janelaDeConfirmar}
    </div>
  );
}
