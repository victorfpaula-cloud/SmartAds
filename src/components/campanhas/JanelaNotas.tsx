"use client";

import { useEffect, useState } from "react";
import { X } from "@phosphor-icons/react";
import Janela from "@/components/Janela";

interface Anotacao {
  id: string;
  texto: string;
  created_at: string;
}

/** Anotações livres por campanha — "cliente pediu pra pausar dia 20", esse tipo de coisa que não
 * cabe em nenhum campo estruturado do app. Ficam salvas pelo ID da campanha na Meta, então
 * funcionam pra qualquer campanha da lista, mesmo uma que já existia antes do SmartAds. */
export default function JanelaNotas({ campanha, onFechar }: { campanha: { id: string; name: string }; onFechar: () => void }) {
  const [anotacoes, setAnotacoes] = useState<Anotacao[] | null>(null);
  const [texto, setTexto] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vale = true;
    fetch(`/api/anotacoes?campaignId=${campanha.id}`)
      .then(async (r) => {
        const corpo = await r.json();
        if (!r.ok) throw new Error();
        if (vale) setAnotacoes(corpo.anotacoes ?? []);
      })
      .catch(() => {
        if (!vale) return;
        setAnotacoes([]);
        setErro("Não consegui carregar as anotações agora.");
      });
    return () => {
      vale = false;
    };
  }, [campanha.id]);

  async function salvar(evento: React.FormEvent) {
    evento.preventDefault();
    if (!texto.trim()) return;
    setSalvando(true);
    setErro(null);
    try {
      const resposta = await fetch("/api/anotacoes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ campaignId: campanha.id, texto }),
      });
      const corpo = await resposta.json().catch(() => ({}));
      if (!resposta.ok) throw new Error(corpo.erro);
      setTexto("");
      if (corpo.anotacao) setAnotacoes((atual) => [corpo.anotacao as Anotacao, ...(atual ?? [])]);
    } catch (e) {
      const motivo = e instanceof TypeError ? "Sem conexão com a internet." : e instanceof Error && e.message;
      setErro(motivo || "Não consegui salvar a anotação. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  }

  async function excluir(id: string) {
    const antes = anotacoes;
    setErro(null);
    setAnotacoes((atual) => atual?.filter((a) => a.id !== id) ?? null);
    const deuCerto = await fetch(`/api/anotacoes/${id}`, { method: "DELETE" }).then((r) => r.ok, () => false);
    if (!deuCerto) {
      setAnotacoes(antes);
      setErro("Não consegui apagar a anotação. Tente de novo.");
    }
  }

  return (
    <Janela titulo="Notas da campanha" onFechar={onFechar} ocupada={salvando}>
      <p className="mt-1 text-sm text-neutral-400">{campanha.name}</p>
      <form onSubmit={salvar} className="mt-4 flex flex-col gap-2.5">
        <textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Ex: cliente pediu pra pausar dia 20"
          aria-label="Nova anotação"
          rows={2}
          className="w-full resize-none rounded-xl border border-white/14 bg-ink-850 px-3.5 py-2.5 text-base text-neutral-100 outline-none focus:border-accent focus:ring-[3px] focus:ring-accent/20"
        />
        <button
          type="submit"
          disabled={salvando || !texto.trim()}
          className="h-11 rounded-xl bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-strong disabled:opacity-40"
        >
          {salvando ? "Salvando…" : "Adicionar anotação"}
        </button>
      </form>
      {erro && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {erro}
        </p>
      )}
      <div className="mt-4 flex flex-col gap-2">
        {anotacoes === null ? (
          <p className="text-sm text-neutral-500">Carregando…</p>
        ) : anotacoes.length === 0 ? (
          !erro && <p className="text-sm text-neutral-500">Nenhuma anotação ainda nessa campanha.</p>
        ) : (
          anotacoes.map((anotacao) => (
            <div key={anotacao.id} className="cartao-vidro-interno flex items-start justify-between gap-2 px-3.5 py-3">
              <div className="min-w-0">
                <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-neutral-200">{anotacao.texto}</p>
                <p className="mt-1 text-xs text-neutral-500">
                  {new Date(anotacao.created_at).toLocaleString("pt-BR", {
                    day: "2-digit",
                    month: "2-digit",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => excluir(anotacao.id)}
                aria-label="Excluir anotação"
                className="-mr-2 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center text-neutral-500 hover:text-danger"
              >
                <X size={15} />
              </button>
            </div>
          ))
        )}
      </div>
    </Janela>
  );
}
