import { ehUnidadeFora } from "@/lib/saudeRede";
import { ROTINAS } from "@/lib/cronRegistro";
import { lerCiclosEmCache } from "@/lib/cicloSaldo";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { coletarFinanceiro, unicasPorContaDeAnuncio, type ContaFinanceiro } from "@/lib/financeiro/coletarFinanceiro";
import { contaSemSaldo, descreverSituacaoConta, GASTANDO_CENTAVOS, SALDO_BAIXO_CENTAVOS, saldoNoFim } from "@/lib/financeiro/situacaoConta";
import { calcularPrevisaoSaldo } from "@/lib/financeiro/previsaoSaldo";
import { adicionarDias, diaEmSaoPaulo } from "@/lib/tempoSaoPaulo";
import { juntarAvisos, type Aviso } from "@/lib/avisos";
import { ehCampanhaDeBoost } from "@/lib/boostResumo";
import { terminou } from "@/lib/listaDeCampanhas";

export type SeveridadeAlerta = "critico" | "atencao" | "info";
export type CategoriaAlerta = "saldo" | "conta" | "boost" | "dados" | "investimento" | "posts" | "campanhas" | "desempenho" | "conexao";
/** Do que se trata, sem os números do título: é por ele que o mesmo aviso em várias unidades se junta. */
export type AssuntoAlerta =
  | "sem_saldo" | "saldo_baixo" | "saldo_nao_lido" | "ritmo_falta" | "ritmo_sobra"
  | "teto_atingido" | "teto_projecao" | "sem_investir" | "sem_leitura" | "dados_velhos" | "conta_meta"
  | "boost_falhou" | "sem_postar" | "campanhas_terminando" | "campanhas_sem_gasto" | "alcance_caiu"
  | "conexao" | "rotina";

export interface Alerta {
  id: string;
  severidade: SeveridadeAlerta;
  categoria: CategoriaAlerta;
  assunto: AssuntoAlerta;
  /** null quando não é de uma unidade (conexão com a Meta, rotina automática). */
  contaId: string | null;
  unidade: string;
  titulo: string;
  detalhe: string;
  /** O número do título em duas palavras ("12 dias"), para a lista de nomes quando várias se juntam. */
  resumo?: string;
  /** Tela do app onde resolver. */
  href: string;
}

export const ROTULO_CATEGORIA: Record<CategoriaAlerta, string> = {
  saldo: "Saldo",
  conta: "Conta na Meta",
  boost: "Boost",
  dados: "Dados",
  investimento: "Investimento do mês",
  posts: "Postagens",
  campanhas: "Campanhas",
  desempenho: "Desempenho",
  conexao: "Conexão com a Meta",
};

const reais = (c: number) => `R$ ${(c / 100).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
const ORDEM: Record<SeveridadeAlerta, number> = { critico: 0, atencao: 1, info: 2 };

/** Tudo que pede atenção numa rede, a partir do que o app já guarda (cache do Financeiro, log do
 * boost, cache do Radar) — nunca chama a Meta. Cada alerta diz quem, o quê e onde resolver. */
export async function gerarAlertas(empresaId: string, agora = new Date()): Promise<Alerta[]> {
  const supabase = criarClienteAdmin();
  const hoje = diaEmSaoPaulo(agora.toISOString());
  const mes = hoje.slice(0, 7);
  const diaDoMes = Number(hoje.slice(8, 10));
  const alertas: Alerta[] = [];

  const contas = unicasPorContaDeAnuncio(await coletarFinanceiro(empresaId)).filter((c) => !ehUnidadeFora(c.clienteNome));
  const porId = new Map(contas.map((c) => [c.contaId, c]));
  const add = (a: Omit<Alerta, "id" | "contaId" | "unidade">, c: ContaFinanceiro) =>
    alertas.push({ ...a, id: `${a.categoria}:${c.contaId}:${a.titulo}`, contaId: c.contaId, unidade: c.clienteNome });
  /** Quase tudo se resolve dentro da própria unidade. */
  const naUnidade = (c: ContaFinanceiro, aba: string) => `/unidade/${c.contaId}?aba=${aba}`;

  // Tudo que os avisos usam, lido de uma vez: uma consulta esperando a outra somava segundos no Início.
  const ids = contas.map((c) => c.contaId);
  const ativas = contas.filter((c) => c.boostAutomaticoAtivo).map((c) => c.contaId);
  const tresDiasAtras = new Date(agora.getTime() - 3 * 86_400_000).toISOString();
  const [{ data: tetos }, ciclos, { data: falhas }, { data: radar }, { data: ativasCache }, { data: semanas }] = await Promise.all([
    supabase.from("smartads_contas_meta").select("id, teto_mensal_centavos").in("id", ids).not("teto_mensal_centavos", "is", null),
    // Ritmo do saldo por ciclo de recarga (calculado pelo cron diário / ao abrir a tela).
    lerCiclosEmCache(ids).catch(() => new Map()),
    // Falhas do boost nos últimos 3 dias.
    supabase
      .from("smartads_boost_automatico_log")
      .select("conta_id, erro_mensagem, created_at")
      .in("conta_id", ativas)
      .eq("sucesso", false)
      .gte("created_at", tresDiasAtras)
      .order("created_at", { ascending: false }),
    // Último post do Radar. Só leitura de hoje ou de ontem (a rotina lê várias vezes por dia): numa mais
    // velha a unidade pode ter postado depois, e "sem postar há 5 dias" sairia errado.
    supabase
      .from("smartads_relatorio_postagens_cache")
      .select("conta_id, dia_calculado, ultimo_post_dia")
      .in("conta_id", ids)
      .gte("dia_calculado", adicionarDias(hoje, -1)),
    // Campanhas ativas da última leitura (2x/dia).
    supabase.from("smartads_campanhas_rede_cache").select("conta_id, nome, fim_em").in("conta_id", ids),
    // Alcance do Instagram: última semana (7) e a semana anterior (1007), da Saúde da rede.
    supabase
      .from("smartads_saude_rede_cache")
      .select("conta_id, dias, dados, calculado_em")
      .in("conta_id", ids)
      .in("dias", [7, 1007])
      .not("dados", "is", null),
  ]);
  const tetoPorConta = new Map((tetos ?? []).map((t) => [t.id as string, t.teto_mensal_centavos as number]));
  const porContaCamp = new Map<string, Array<{ nome: string; fim_em: string | null }>>();
  for (const l of ativasCache ?? []) {
    if (!terminou(l.fim_em, agora.getTime())) porContaCamp.set(l.conta_id, [...(porContaCamp.get(l.conta_id) ?? []), l]);
  }

  for (const c of contas) {
    const ciclo = ciclos.get(c.contaId);
    // (conta já sem saldo ou com saldo baixíssimo tem o aviso urgente próprio — não repete aqui)
    const saldoBaixo = c.saldoDisponivelCentavos !== null && c.saldoDisponivelCentavos <= SALDO_BAIXO_CENTAVOS;
    if (ciclo && !saldoBaixo && (ciclo.status === "falta" || ciclo.status === "sobra")) {
      add({
        severidade: "atencao",
        categoria: "saldo",
        assunto: ciclo.status === "falta" ? "ritmo_falta" : "ritmo_sobra",
        titulo: ciclo.titulo,
        detalhe: ciclo.passos[ciclo.passos.length - 1] ?? "",
        href: naUnidade(c, "financeiro"),
      }, c);
    }

    // Teto de gasto do mês (definido por unidade): atingido, ou projeção do mês acima dele.
    const teto = tetoPorConta.get(c.contaId);
    if (teto && c.gastoMesCentavos !== null) {
      if (c.gastoMesCentavos >= teto) {
        add({ severidade: "critico", categoria: "investimento", assunto: "teto_atingido", titulo: "Teto de gasto do mês atingido", detalhe: `Gastou ${reais(c.gastoMesCentavos)} de ${reais(teto)}. Novas campanhas e boosts ficam bloqueados; pause o que estiver no ar se não quiser passar.`, href: naUnidade(c, "financeiro") }, c);
      } else if (c.projecaoMensalCentavos > teto) {
        add({ severidade: "atencao", categoria: "investimento", assunto: "teto_projecao", titulo: "Mês deve passar do teto de gasto", detalhe: `Projeção ~${reais(c.projecaoMensalCentavos)} contra o teto de ${reais(teto)} (já gastou ${reais(c.gastoMesCentavos)}).`, href: naUnidade(c, "financeiro") }, c);
      }
    }

    // Leitura do Financeiro. Uma falha de agora não apaga a leitura boa de hoje cedo: só vira aviso (e
    // cala o resto) quando o último número que se tem já passou de um dia e meio.
    const idadeMs = c.atualizadoEm ? agora.getTime() - new Date(c.atualizadoEm).getTime() : Infinity;
    if (idadeMs > 36 * 3_600_000) {
      if (c.erro || !c.atualizadoEm) {
        add({ severidade: "atencao", categoria: "dados", assunto: "sem_leitura", titulo: "Sem leitura financeira", detalhe: (c.erro ?? "Ainda não lida na Meta.").slice(0, 160), href: "/financeiro" }, c);
        continue;
      }
      add({ severidade: "atencao", categoria: "dados", assunto: "dados_velhos", titulo: "Dados financeiros desatualizados", detalhe: "A última atualização tem mais de 36 horas.", href: "/financeiro" }, c);
    }

    // Situação da conta na Meta
    const st = descreverSituacaoConta(c.statusConta, c.motivoDesativacao);
    if (st.tom === "critico" || st.tom === "atencao") {
      add({ severidade: st.tom === "critico" ? "critico" : "atencao", categoria: "conta", assunto: "conta_meta", titulo: st.texto, detalhe: st.detalhe ?? "A conta de anúncios precisa de atenção na Meta.", href: "/financeiro" }, c);
    }

    // Saldo: um aviso por conta, o que explica melhor o que parou. Só avisa que está acabando quando já
    // está bem no fim (pedido do dono: antes avisava com dias de folga).
    const noAr = porContaCamp.get(c.contaId)?.length ?? 0;
    const saldo = { categoria: "saldo", href: naUnidade(c, "financeiro") } as const;
    if (contaSemSaldo(c.saldoDisponivelCentavos, c.contaPrePaga)) {
      if (c.mediaDiariaCentavos >= GASTANDO_CENTAVOS) {
        add({ ...saldo, severidade: "critico", assunto: "sem_saldo", titulo: "Sem saldo, anúncios parados", detalhe: `A conta gastava ${reais(c.mediaDiariaCentavos)} por dia e o saldo acabou. Volta a rodar quando a recarga cair.` }, c);
      } else if (noAr > 0) {
        add({ ...saldo, severidade: "atencao", assunto: "sem_saldo", titulo: `Sem saldo, ${noAr} campanha${noAr !== 1 ? "s paradas" : " parada"}`, detalhe: "Aparece como ativa na Meta, mas não gasta nada há dias. Volta a rodar quando a recarga cair." }, c);
      } else if (c.boostAutomaticoAtivo) {
        add({ ...saldo, severidade: "atencao", assunto: "sem_saldo", titulo: "Sem saldo, boost parado", detalhe: "O boost está ligado, mas os posts novos só rodam quando a recarga cair." }, c);
      }
    } else if (saldoNoFim(c.saldoDisponivelCentavos, c.contaPrePaga, c.mediaDiariaCentavos)) {
      const { dias } = calcularPrevisaoSaldo(c.saldoDisponivelCentavos, c.mediaDiariaCentavos, agora, c.contaPrePaga);
      add({ ...saldo, severidade: "critico", assunto: "saldo_baixo", titulo: `Resta só ${reais(c.saldoDisponivelCentavos as number)}`, detalhe: `No ritmo de ${reais(c.mediaDiariaCentavos)} por dia${dias !== null ? `, acaba ${dias < 1 ? "hoje" : `em ${dias} dia${dias !== 1 ? "s" : ""}`}` : ""}.` }, c);
    }
    if (c.contaPrePaga === true && c.saldoDisponivelCentavos === null) {
      add({ severidade: "info", categoria: "saldo", assunto: "saldo_nao_lido", titulo: "Saldo não lido", detalhe: "A Meta não mostrou o saldo dessa conta pré-paga; digite o valor do Gerenciador no Financeiro.", href: "/financeiro" }, c);
    }

    // Não investiu no mês: sem recarga e sem gasto
    if ((c.recargaMesCentavos ?? 0) === 0 && c.gastoMesCentavos === 0 && diaDoMes >= 10) {
      add({
        severidade: diaDoMes >= 20 ? "atencao" : "info",
        categoria: "investimento",
        assunto: "sem_investir",
        titulo: "Ainda não investiu neste mês",
        detalhe: "Nenhuma recarga nem gasto na conta de anúncios desta unidade neste mês. Campanhas rodadas pela conta da franqueadora (ex.: Expansão) não entram aqui.",
        href: "/financeiro/investimentos",
      }, c);
    }
  }

  // Boost: falhas nos últimos 3 dias (só contas com o boost ligado), a mais recente de cada conta
  const vistas = new Set<string>();
  for (const f of falhas ?? []) {
    if (vistas.has(f.conta_id)) continue;
    vistas.add(f.conta_id);
    const c = porId.get(f.conta_id);
    if (!c) continue;
    add({ severidade: "atencao", categoria: "boost", assunto: "boost_falhou", titulo: "Boost falhou nos últimos dias", detalhe: String(f.erro_mensagem ?? "Erro ao criar a campanha.").slice(0, 160), href: naUnidade(c, "boost") }, c);
  }

  // Postagens paradas (último post do Radar)
  for (const r of radar ?? []) {
    const c = porId.get(r.conta_id);
    if (!c || !r.ultimo_post_dia) continue;
    const dias = Math.round((new Date(`${hoje}T00:00:00Z`).getTime() - new Date(`${r.ultimo_post_dia}T00:00:00Z`).getTime()) / 86_400_000);
    if (dias >= 5) {
      add({ severidade: dias >= 10 ? "atencao" : "info", categoria: "posts", assunto: "sem_postar", titulo: `Sem postar há ${dias} dias`, resumo: `${dias} dias`, detalhe: "Último post no Instagram em " + r.ultimo_post_dia.split("-").reverse().join("/") + ".", href: naUnidade(c, "posts") }, c);
    }
  }

  // Campanhas ativas: terminando em breve e ativas sem gastar
  const agoraMs = agora.getTime();
  for (const [contaId, lista] of porContaCamp) {
    const c = porId.get(contaId);
    if (!c) continue;
    const terminando = lista
      // Boost automático já nasce com a duração certa — terminar é o esperado, não vira aviso.
      .filter((x) => !ehCampanhaDeBoost(x.nome))
      .filter((x) => x.fim_em && new Date(x.fim_em).getTime() > agoraMs && new Date(x.fim_em).getTime() - agoraMs <= 2 * 86_400_000)
      .sort((a, b) => (a.fim_em ?? "").localeCompare(b.fim_em ?? ""));
    if (terminando.length > 0) {
      const quando = (iso: string) => {
        const h = (new Date(iso).getTime() - agoraMs) / 3_600_000;
        return h < 24 ? "em menos de 1 dia" : `em ${Math.round(h / 24)} dia${Math.round(h / 24) !== 1 ? "s" : ""}`;
      };
      add({
        severidade: "atencao", categoria: "campanhas", assunto: "campanhas_terminando",
        titulo: `${terminando.length} campanha${terminando.length !== 1 ? "s" : ""} terminando`,
        detalhe: terminando.slice(0, 3).map((x) => `${x.nome.replace(/^🤖\s*/, "")} (${quando(x.fim_em as string)})`).join("; "),
        href: naUnidade(c, "campanhas"),
      }, c);
    }
    if (!c.erro && !contaSemSaldo(c.saldoDisponivelCentavos, c.contaPrePaga) && c.mediaDiariaCentavos === 0 && c.gasto7diasCentavos === 0 && c.statusConta === 1) {
      add({ severidade: "atencao", categoria: "campanhas", assunto: "campanhas_sem_gasto", titulo: "Campanhas ativas, mas sem gasto há 7 dias", detalhe: `${lista.length} campanha${lista.length !== 1 ? "s" : ""} ativa${lista.length !== 1 ? "s" : ""} sem entregar — pode ser anúncio reprovado, público pequeno ou orçamento zerado.`, href: naUnidade(c, "campanhas") }, c);
    }
  }

  // Queda forte de alcance do Instagram: última semana contra a semana anterior
  const alcancePorConta = new Map<string, { atual?: number; anterior?: number; recente: boolean }>();
  for (const l of semanas ?? []) {
    const alc = (l.dados as any)?.instagram?.alcance;
    if (typeof alc !== "number") continue;
    const x = alcancePorConta.get(l.conta_id) ?? { recente: true };
    if (l.dias === 7) x.atual = alc; else x.anterior = alc;
    if (agoraMs - new Date(l.calculado_em).getTime() > 4 * 86_400_000) x.recente = false;
    alcancePorConta.set(l.conta_id, x);
  }
  for (const [contaId, x] of alcancePorConta) {
    const c = porId.get(contaId);
    if (!c || !x.recente || x.atual === undefined || x.anterior === undefined || x.anterior < 1000) continue;
    const queda = ((x.anterior - x.atual) / x.anterior) * 100;
    if (queda >= 40) {
      add({ severidade: "atencao", categoria: "desempenho", assunto: "alcance_caiu", titulo: `Alcance caiu ${Math.round(queda)}% na semana`, resumo: `${Math.round(queda)}%`, detalhe: `${x.atual.toLocaleString("pt-BR")} contra ${x.anterior.toLocaleString("pt-BR")} na semana anterior (Instagram, orgânico + tráfego).`, href: "/estrategias/saude-rede?dias=7" }, c);
    }
  }

  void mes;
  return alertas.sort((a, b) => ORDEM[a.severidade] - ORDEM[b.severidade] || a.unidade.localeCompare(b.unidade));
}

/** Nomes de unidade e mensagens de erro da Meta entram no e-mail como texto, nunca como HTML. */
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** HTML simples (e-mail) com os alertas por gravidade, um por assunto (ver juntarAvisos). `empresaId` faz o
 * link abrir a tela já na conta certa, qualquer que seja a que estava aberta no app. */
export function alertasEmHtml(alertas: Alerta[], titulo = "Alertas da rede", empresaId?: string): string {
  if (alertas.length === 0) return "";
  const cor = { critico: "#b91c1c", atencao: "#b45309", info: "#475569" } as const;
  const rotulo = { critico: "Urgente", atencao: "Atenção", info: "Para ficar de olho" } as const;
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "";
  const abrir = (href: string) => esc(base + (empresaId ? `/api/ambiente?empresa=${empresaId}&ir=${encodeURIComponent(href)}` : href));
  const link = (href: string, texto: string) => `<a href="${href}" style="color:#2563eb;white-space:nowrap">${texto}</a>`;
  const item = (a: Aviso) => {
    // Várias unidades no mesmo aviso: o detalhe só entra se for igual para todas.
    const detalhe = a.alertas.every((x) => x.detalhe === a.alertas[0].detalhe) ? a.alertas[0].detalhe : "";
    const links = [a.pedirRecarga && link(esc(a.pedirRecarga), "pedir recarga"), link(abrir(a.href), "abrir")].filter(Boolean).join(" · ");
    return `<li style="margin-bottom:6px"><strong>${esc(a.titulo)}</strong>: ${esc(a.texto)}. <span style="color:#6b7280">${esc(detalhe)}</span> ${links}</li>`;
  };
  const avisos = juntarAvisos(alertas);
  const grupos = (["critico", "atencao", "info"] as const)
    .map((sev) => {
      const itens = avisos.filter((a) => a.severidade === sev);
      if (itens.length === 0) return "";
      return `<h3 style="font-size:13px;margin:14px 0 6px;color:${cor[sev]}">${rotulo[sev]} (${itens.length})</h3><ul style="margin:0;padding-left:18px;font-size:13px;color:#1f2937">${itens.map(item).join("")}</ul>`;
    })
    .join("");
  return `<div style="margin-bottom:28px;padding:16px;border-radius:8px;background:#f8fafc;border:1px solid #e2e8f0"><h2 style="font-size:15px;margin:0 0 4px">${esc(titulo)}</h2>${grupos}</div>`;
}

/** Conexões com a Meta (login que dá acesso às contas): caída ou perto de vencer. Separado porque a
 * conexão é da agência inteira, não de uma empresa — vale mostrar/enviar uma vez só. */
export async function gerarAlertasConexao(agora = new Date()): Promise<Alerta[]> {
  const { data } = await criarClienteAdmin()
    .from("smartads_meta_conexoes")
    .select("id, meta_user_nome, conectado, token_expira_em, ultimo_erro");
  const alertas: Alerta[] = [];
  for (const c of data ?? []) {
    const nome = c.meta_user_nome ?? "Login da Meta";
    if (!c.conectado) {
      alertas.push({ id: `conexao:${c.id}:caiu`, severidade: "critico", categoria: "conexao", assunto: "conexao", contaId: null, unidade: nome, titulo: "Conexão com a Meta desconectada", detalhe: (c.ultimo_erro ?? "Reconecte em Contas e conexões pra voltar a ler e criar campanhas.").toString().slice(0, 160), href: "/contas" });
      continue;
    }
    // Sem aviso de "vence em X dias": a Meta não informa vencimento de forma confiável pra esse tipo de
    // token (antes o app inventava 60 dias). Só avisa quando a conexão realmente cai (acima).
  }
  alertas.push(...(await gerarAlertasRotinas(agora).catch(() => [])));
  return alertas;
}

/** Rotinas automáticas (crons): a última execução falhou, não terminou, ou a rotina diária parou de rodar. */
export async function gerarAlertasRotinas(agora = new Date()): Promise<Alerta[]> {
  const { data } = await criarClienteAdmin()
    .from("smartads_cron_execucoes")
    .select("nome, iniciado_em, terminado_em, ok, erro")
    // 30 dias = tudo que o registro guarda: rotina que parou continua avisando até voltar a rodar.
    .gte("iniciado_em", new Date(agora.getTime() - 30 * 86_400_000).toISOString())
    .order("iniciado_em", { ascending: false })
    .limit(2000);
  const ultima = new Map<string, { iniciado_em: string; terminado_em: string | null; ok: boolean | null; erro: string | null }>();
  for (const l of data ?? []) if (!ultima.has(l.nome as string)) ultima.set(l.nome as string, l as never);
  const alertas: Alerta[] = [];
  for (const [nome, u] of ultima) {
    const r = ROTINAS[nome] ?? { rotulo: nome, intervaloHoras: null };
    const horas = (agora.getTime() - new Date(u.iniciado_em).getTime()) / 3_600_000;
    const base = { severidade: "atencao" as const, categoria: "dados" as const, assunto: "rotina" as const, contaId: null, unidade: "Rotinas automáticas", href: "/estrategias/alertas" };
    if (u.ok === false) {
      alertas.push({ ...base, id: `rotina:${nome}:falhou`, titulo: `${r.rotulo} falhou na última execução`, detalhe: (u.erro ?? "Erro não informado.").slice(0, 160) });
    } else if (u.ok === null && horas > 0.25) {
      alertas.push({ ...base, id: `rotina:${nome}:incompleta`, titulo: `${r.rotulo} não terminou`, detalhe: "A última execução começou e não chegou ao fim (provável tempo esgotado)." });
    } else if (r.intervaloHoras && horas > r.intervaloHoras + 12) {
      alertas.push({ ...base, id: `rotina:${nome}:parada`, titulo: `${r.rotulo} parou de rodar`, detalhe: `A última execução foi há ${Math.round(horas)} horas.` });
    }
  }
  return alertas;
}
