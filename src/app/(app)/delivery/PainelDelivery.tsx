"use client";

import { useState } from "react";
import Link from "next/link";
import { useMudancasLocais } from "@/components/useMudancasLocais";
import Janela from "@/components/Janela";
import { pedir } from "@/lib/pedir";

interface Links {
  linkIfood: string;
  linkWhatsapp: string;
}
export interface ContaDelivery extends Links {
  id: string;
  nome: string;
  unidade: string;
}

const campo = "mt-1 h-11 w-full rounded-lg border border-white/14 bg-ink-850 px-3 text-base text-neutral-100 sm:text-sm";
const botao = "flex min-h-[44px] items-center rounded-lg px-3 text-sm font-semibold";

function CamposDosLinks({ conta, aoSalvar }: { conta: ContaDelivery; aoSalvar: (links: Links) => void }) {
  const [ifood, setIfood] = useState(conta.linkIfood);
  const [whats, setWhats] = useState(conta.linkWhatsapp);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const alterado = ifood !== conta.linkIfood || whats !== conta.linkWhatsapp;

  async function salvar(evento: React.FormEvent) {
    evento.preventDefault();
    if (!alterado || salvando) return;
    setSalvando(true);
    setMsg(null);
    const { dados, erro } = await pedir<Partial<Links>>("/api/delivery", "POST", { contaId: conta.id, linkIfood: ifood, linkWhatsapp: whats });
    setSalvando(false);
    if (erro !== null) return setMsg(erro);
    // Volta como ficou guardado: o número digitado vira o link do WhatsApp.
    const novo = { linkIfood: dados.linkIfood ?? "", linkWhatsapp: dados.linkWhatsapp ?? "" };
    setIfood(novo.linkIfood);
    setWhats(novo.linkWhatsapp);
    setMsg("Salvo.");
    aoSalvar(novo);
  }

  return (
    <form onSubmit={salvar}>
      <label className="mt-3 block text-xs font-semibold text-neutral-400">
        Link do iFood
        <input value={ifood} onChange={(e) => setIfood(e.target.value)} placeholder="https://www.ifood.com.br/…" autoComplete="off" className={campo} />
      </label>
      <label className="mt-3 block text-xs font-semibold text-neutral-400">
        Link ou número do WhatsApp
        <input value={whats} onChange={(e) => setWhats(e.target.value)} placeholder="https://wa.me/55… ou (19) 99999-9999" autoComplete="off" className={campo} />
      </label>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="submit" disabled={!alterado || salvando} className={`${botao} border border-white/14 text-neutral-100 disabled:opacity-40`}>
          {salvando ? "Salvando…" : "Salvar links"}
        </button>
        {msg && (
          <span role="status" className="text-sm text-neutral-400">
            {msg}
          </span>
        )}
      </div>
    </form>
  );
}

function BotoesDeCampanha({ id, links }: { id: string; links: Links }) {
  const canais = [
    { canal: "ifood", nome: "Campanha iFood", tem: links.linkIfood },
    { canal: "whatsapp", nome: "Campanha WhatsApp", tem: links.linkWhatsapp },
  ].filter((c) => c.tem);
  return canais.length === 0 ? null : (
    <div className="mt-3 flex flex-wrap gap-2">
      {canais.map((c) => (
        <Link key={c.canal} href={`/campanhas/nova/${id}/cliques_link?canal=${c.canal}`} className={`${botao} bg-accent text-on-accent hover:bg-accent-strong`}>
          {c.nome}
        </Link>
      ))}
    </div>
  );
}

/** Os links de uma conta, com os campos à vista: é o que aparece dentro da unidade. */
export function CartaoDelivery({ conta }: { conta: ContaDelivery }) {
  const { atual, mudar } = useMudancasLocais({ [conta.id]: conta });
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
      <p className="font-semibold">{conta.nome}</p>
      {conta.unidade !== conta.nome && <p className="text-xs text-neutral-500">{conta.unidade}</p>}
      <CamposDosLinks conta={atual(conta.id)} aoSalvar={(links) => mudar(conta.id, links)} />
      <BotoesDeCampanha id={conta.id} links={atual(conta.id)} />
    </div>
  );
}

const semProtocolo = (link: string) => link.replace(/^https?:\/\/(www\.)?/, "");

/** Quem já tem link vem primeiro, com o botão da campanha. Quem não tem fica numa linha só. */
export default function PainelDelivery({ contas }: { contas: ContaDelivery[] }) {
  const { atual, mudar } = useMudancasLocais(Object.fromEntries(contas.map((c) => [c.id, c])));
  const [editando, setEditando] = useState<string | null>(null);
  if (!contas.length) return <p className="mt-6 text-sm text-neutral-400">Nenhuma conta ativa neste ambiente.</p>;

  const repetida = (c: ContaDelivery) => contas.filter((o) => o.unidade === c.unidade).length > 1;
  const lista = contas.map((c) => ({ ...atual(c.id), detalhe: repetida(c) ? c.nome : null }));
  const comLink = lista.filter((c) => c.linkIfood || c.linkWhatsapp);
  const semLink = lista.filter((c) => !comLink.includes(c));
  const aberta = lista.find((c) => c.id === editando);
  const nome = (c: (typeof lista)[number]) => (
    <span className="min-w-0">
      <span className="block truncate font-semibold text-neutral-100">{c.unidade}</span>
      {c.detalhe && <span className="block truncate text-xs text-neutral-500">{c.detalhe}</span>}
    </span>
  );

  return (
    <div className="mt-6 flex flex-col gap-6">
      {comLink.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {comLink.map((c) => (
            <div key={c.id} className="cartao-vidro p-4">
              <div className="flex items-center justify-between gap-3">
                {nome(c)}
                <button type="button" onClick={() => setEditando(c.id)} className="-my-2 -mr-2 flex min-h-[44px] shrink-0 items-center px-2 text-sm font-semibold text-accent-strong">
                  Editar links
                </button>
              </div>
              {[c.linkIfood, c.linkWhatsapp].filter(Boolean).map((l) => (
                <p key={l} className="mt-0.5 truncate text-xs text-neutral-400">
                  {semProtocolo(l)}
                </p>
              ))}
              <BotoesDeCampanha id={c.id} links={c} />
            </div>
          ))}
        </div>
      )}
      {semLink.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold text-neutral-300">Sem link salvo ({semLink.length})</h2>
          <ul className="cartao-vidro grid px-4 sm:grid-cols-2 sm:gap-x-8 lg:grid-cols-3">
            {semLink.map((c) => (
              <li key={c.id} className="flex min-h-[52px] items-center justify-between gap-3 border-b border-white/[0.07] py-1 last:border-b-0">
                {nome(c)}
                <button type="button" onClick={() => setEditando(c.id)} aria-label={`Adicionar link: ${c.unidade}`} className="-mr-2 flex min-h-[44px] shrink-0 items-center px-2 text-sm font-semibold text-accent-strong">
                  Adicionar link
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {aberta && (
        <Janela titulo={`Links de ${aberta.unidade}`} onFechar={() => setEditando(null)}>
          {aberta.detalhe && <p className="mt-1 text-sm text-neutral-400">{aberta.detalhe}</p>}
          <CamposDosLinks
            conta={aberta}
            aoSalvar={(links) => {
              mudar(aberta.id, links);
              setEditando(null);
            }}
          />
        </Janela>
      )}
    </div>
  );
}
