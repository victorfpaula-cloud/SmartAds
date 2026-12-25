"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Buildings, Storefront } from "@phosphor-icons/react";
import MenuNavegacao from "@/components/MenuNavegacao";
import NavegacaoMovel, { BotaoCriarTopo, BotaoMenuMovel, type ItemBarra } from "@/components/NavegacaoMovel";
import {
  acoesDeCriar,
  ajustesDasBarras,
  itensDasBarras,
  lembrarBarras,
  limparAmbiente,
  retomarConta,
  type DadosDasBarras,
} from "@/lib/barras";

const CLASSE_CHIP = "flex min-w-0 items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-3 py-1.5 text-xs font-semibold text-accent-strong";

/** A etiqueta da conta aberta: toque para trocar de conta (quando a pessoa pode). */
function ChipConta({ podeVoltar, children }: { podeVoltar: boolean; children: React.ReactNode }) {
  return podeVoltar ? (
    <Link prefetch={false} href={limparAmbiente("/")} title="Trocar de conta" className={CLASSE_CHIP}>
      {children}
    </Link>
  ) : (
    <span className={CLASSE_CHIP}>{children}</span>
  );
}

/** Moldura da barra de cima: a mesma na página pronta, na espera e na primeira abertura do app. */
export function MolduraTopo({ children }: { children: React.ReactNode }) {
  return (
    <header
      className="barra-vidro sticky top-0 z-20 border-b"
      // O iPad/iPhone em tela cheia tem uma barra de status em cima: o respiro extra evita o menu
      // ficar colado nela.
      style={{ paddingTop: "calc(env(safe-area-inset-top) + 12px)" }}
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 pb-3 sm:px-6">{children}</div>
    </header>
  );
}

export function Marca() {
  return (
    <Link href="/" prefetch={false} className="font-display text-[17px] font-bold tracking-tight text-neutral-100">
      Smart<span className="text-accent-strong">Ads</span>
    </Link>
  );
}

/** Barra de cima (com o menu no computador) e barra de baixo (celular). `lembrar` = barras da página pronta:
 * guarda os dados para a tela de espera da próxima página mostrar as mesmas, sem piscar. */
export default function Barras({
  dados,
  unidadeId,
  paginaGeral = false,
  lembrar = false,
}: {
  dados: DadosDasBarras;
  unidadeId?: string;
  /** Página da visão geral (Início, Contas, Acessos): não muda a conta aberta. */
  paginaGeral?: boolean;
  lembrar?: boolean;
}) {
  useEffect(() => {
    if (lembrar) lembrarBarras(dados, paginaGeral);
  }, [lembrar, dados, paginaGeral]);

  const { ambiente, podeVoltar } = dados;
  const contaDaTela = ambiente?.id ?? null;
  useEffect(() => {
    if (!lembrar || paginaGeral) return;
    const aoVoltarParaJanela = () => {
      if (document.visibilityState === "visible") retomarConta(contaDaTela);
    };
    window.addEventListener("focus", aoVoltarParaJanela);
    document.addEventListener("visibilitychange", aoVoltarParaJanela);
    return () => {
      window.removeEventListener("focus", aoVoltarParaJanela);
      document.removeEventListener("visibilitychange", aoVoltarParaJanela);
    };
  }, [lembrar, paginaGeral, contaDaTela]);

  const itens = itensDasBarras(dados, unidadeId);
  const barra: ItemBarra[] = itens.map((i) => ({ href: i.href, label: i.label, icone: i.icone as ItemBarra["icone"], tambem: i.tambem }));
  const voltarUnidade = ambiente?.tipo === "franquia" ? "/estrategias" : `/central/${ambiente?.id}`;
  const Icone = ambiente?.tipo === "franquia" ? Buildings : Storefront;
  // Em tela de gestão geral (contas, acessos) criar campanha não faz sentido.
  const podeCriar = !!ambiente && (!dados.restrito || dados.podeEditar);

  return (
    <>
      <MolduraTopo>
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Marca />
            {unidadeId && ambiente && (
              <Link href={voltarUnidade} prefetch={false} className="flex shrink-0 items-center gap-1 text-xs font-semibold text-neutral-400 hover:text-neutral-200">
                ← <span className="max-w-[7rem] truncate">{ambiente.nome}</span>
              </Link>
            )}
            {ambiente && !unidadeId && (
              <ChipConta podeVoltar={podeVoltar}>
                <Icone size={13} weight="fill" className="shrink-0" />
                <span className="truncate">{ambiente.nome}</span>
                <span className="hidden font-normal text-neutral-400 sm:inline">
                  · {ambiente.tipo === "franquia" ? "Franquia" : "Conta única"}
                </span>
              </ChipConta>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {podeCriar && <BotaoCriarTopo />}
            <BotaoMenuMovel />
          </div>
        </div>
        {itens.length > 1 && (
          <div className="hidden sm:block">
            <MenuNavegacao itens={itens} />
          </div>
        )}
      </MolduraTopo>
      <NavegacaoMovel barra={barra} grupos={ajustesDasBarras(dados, unidadeId)} acoes={acoesDeCriar(ambiente)} emEspera={!lembrar} />
    </>
  );
}
