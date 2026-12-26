"use client";

import { useCallback, useEffect, useState } from "react";
import { useConfirmar } from "@/components/useConfirmar";
import { pedir } from "@/lib/pedir";

interface Chave {
  id: string;
  nome: string;
  prefixo: string;
  escopo: "leitura" | "total";
  criada_em: string;
  ultimo_uso: string | null;
  revogada_em: string | null;
}
interface Registro {
  id: number;
  chave_nome: string;
  metodo: string;
  caminho: string;
  criada_em: string;
}

const quando = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : "nunca";

export default function PainelAgentes() {
  const [chaves, setChaves] = useState<Chave[]>([]);
  const [log, setLog] = useState<Registro[]>([]);
  const [nome, setNome] = useState("");
  const [escopo, setEscopo] = useState<"leitura" | "total">("leitura");
  const [criando, setCriando] = useState(false);
  const [novaChave, setNovaChave] = useState<string | null>(null);
  const [copiou, setCopiou] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [origem, setOrigem] = useState("");
  const { confirmar, janelaDeConfirmar } = useConfirmar();

  const carregar = useCallback(async () => {
    const r = await fetch("/api/admin/agentes").catch(() => null);
    if (!r?.ok) return setErro("Não consegui carregar as chaves.");
    const j = await r.json();
    setChaves(j.chaves);
    setLog(j.log);
  }, []);

  useEffect(() => {
    setOrigem(window.location.origin);
    carregar();
  }, [carregar]);

  async function criar() {
    setCriando(true);
    setErro(null);
    const r = await fetch("/api/admin/agentes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nome, escopo }),
    }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    setCriando(false);
    if (!r?.ok) return setErro(j?.erro ?? "Não consegui criar a chave.");
    setNovaChave(j.chave);
    setNome("");
    setCopiou(false);
    carregar();
  }

  async function revogar(c: Chave) {
    if (!(await confirmar({ titulo: `Revogar a chave “${c.nome}”?`, texto: "Ela para de funcionar na hora, e não dá para voltar atrás.", botao: "Revogar", perigo: true }))) return;
    const { erro } = await pedir(`/api/admin/agentes/${c.id}`, "DELETE");
    if (erro) return setErro(erro);
    carregar();
  }

  async function copiar(texto: string) {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiou(true);
    } catch {
      setErro("Não consegui copiar. Selecione e copie à mão.");
    }
  }

  const ativas = chaves.filter((c) => !c.revogada_em);
  const campo = "h-11 w-full rounded-xl border border-white/14 bg-ink-850 px-3 text-sm text-neutral-100";

  return (
    <div className="mt-6 flex flex-col gap-6">
      <section className="cartao-vidro p-5">
        <h2 className="font-display text-base font-bold">Nova chave</h2>
        <label className="mt-3 block text-xs font-semibold text-neutral-400">Nome (para você lembrar quem usa)</label>
        <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Muse" maxLength={60} className={`${campo} mt-1`} />
        <fieldset className="mt-3 flex flex-col gap-2">
          <legend className="text-xs font-semibold text-neutral-400">Tipo</legend>
          {(
            [
              ["leitura", "Só leitura", "Consulta tudo, não muda nada."],
              ["total", "Controle total", "Faz o que você faz no app: ligar boost, pausar e criar campanhas (gasta dinheiro de verdade, com teto de R$ 200 por dia por campanha), alterar valores. Não gerencia acessos, não conecta a Meta e não apaga contas."],
            ] as const
          ).map(([v, t, d]) => (
            <label key={v} className={`flex cursor-pointer gap-3 rounded-xl border px-3.5 py-3 ${escopo === v ? "border-accent/50 bg-accent/10" : "border-white/10"}`}>
              <input type="radio" name="escopo" checked={escopo === v} onChange={() => setEscopo(v)} className="mt-1" />
              <span>
                <span className={`block text-sm font-semibold ${v === "total" ? "text-warn" : "text-neutral-100"}`}>{t}</span>
                <span className="block text-xs text-neutral-400">{d}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <button
          type="button"
          onClick={criar}
          disabled={criando || !nome.trim()}
          className="mt-4 h-11 w-full rounded-xl bg-accent text-sm font-semibold text-on-accent hover:bg-accent-strong disabled:opacity-50"
        >
          {criando ? "Criando…" : "Criar chave"}
        </button>
        {erro && <p className="mt-2 text-xs text-danger">{erro}</p>}
        {novaChave && (
          <div className="mt-4 rounded-xl border border-warn/40 bg-warn/10 p-3">
            <p className="text-xs font-semibold text-warn">Copie agora: esta chave não aparece de novo.</p>
            <p className="mt-2 break-all rounded-lg bg-ink-850 px-3 py-2 font-mono text-xs text-neutral-100">{novaChave}</p>
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={() => copiar(novaChave)} className="rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-on-accent">
                {copiou ? "Copiada" : "Copiar"}
              </button>
              <button type="button" onClick={() => setNovaChave(null)} className="rounded-lg border border-white/14 px-3.5 py-2 text-xs font-semibold text-neutral-200">
                Já guardei
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="cartao-vidro p-5">
        <h2 className="font-display text-base font-bold">Chaves ({ativas.length} de 10)</h2>
        {chaves.length === 0 ? (
          <p className="mt-2 text-sm text-neutral-400">Nenhuma chave ainda.</p>
        ) : (
          <ul className="mt-2 divide-y divide-white/5">
            {chaves.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className={`truncate text-sm font-semibold ${c.revogada_em ? "text-neutral-500 line-through" : "text-neutral-100"}`}>{c.nome}</p>
                  <p className="text-xs text-neutral-400">
                    <span className={c.escopo === "total" ? "font-semibold text-warn" : ""}>{c.escopo === "total" ? "Controle total" : "Só leitura"}</span> · {c.prefixo}… · último uso: {quando(c.ultimo_uso)}
                    {c.revogada_em ? " · revogada" : ""}
                  </p>
                </div>
                {!c.revogada_em && (
                  <button type="button" onClick={() => revogar(c)} className="shrink-0 rounded-full border border-danger/30 px-3.5 py-1.5 text-xs font-semibold text-danger">
                    Revogar
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="cartao-vidro p-5">
        <h2 className="font-display text-base font-bold">Endereços</h2>
        <dl className="mt-2 flex flex-col gap-2 text-xs">
          {[
            ["MCP", `${origem}/api/mcp`],
            ["API de consulta", `${origem}/api/agente/`],
            ["OpenAPI", `${origem}/api/agente/openapi.json`],
          ].map(([r, v]) => (
            <div key={r}>
              <dt className="font-semibold text-neutral-400">{r}</dt>
              <dd className="break-all font-mono text-neutral-200">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs text-neutral-500">
          Envie a chave no cabeçalho <span className="font-mono">Authorization: Bearer &lt;chave&gt;</span> (ou <span className="font-mono">x-api-key</span>).
        </p>
      </section>

      <section className="cartao-vidro p-5">
        <h2 className="font-display text-base font-bold">Ações recentes dos agentes</h2>
        {log.length === 0 ? (
          <p className="mt-2 text-sm text-neutral-400">Nenhuma alteração feita por agentes até agora.</p>
        ) : (
          <ul className="mt-2 divide-y divide-white/5 text-xs">
            {log.map((l) => (
              <li key={l.id} className="py-2">
                <span className="font-semibold text-neutral-200">{l.chave_nome}</span> · <span className="font-mono text-accent-strong">{l.metodo}</span>{" "}
                <span className="break-all font-mono text-neutral-300">{l.caminho}</span>
                <span className="block text-neutral-500">{quando(l.criada_em)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {janelaDeConfirmar}
    </div>
  );
}
