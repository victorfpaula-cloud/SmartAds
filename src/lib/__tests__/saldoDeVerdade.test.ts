import { beforeEach, describe, expect, it, vi } from "vitest";
import { bancoFalso } from "./bancoFalso";

let banco = bancoFalso({});
vi.mock("@/lib/supabase/admin", () => ({ criarClienteAdmin: () => ({ from: (t: string) => banco.from(t) }) }));
vi.mock("react", () => ({ cache: (f: unknown) => f }));

import { calcularCiclo } from "@/lib/cicloSaldo";
import { alertasEmHtml, gerarAlertas, type Alerta } from "@/lib/alertas";
import { juntarAvisos } from "@/lib/avisos";
import { estadoDoBoost, gastoDoBoostPorDia, resumirBoost } from "@/lib/boostResumo";
import { unicasPorContaDeAnuncio } from "@/lib/financeiro/coletarFinanceiro";
import { calcularPrevisaoSaldo } from "@/lib/financeiro/previsaoSaldo";
import { cobradaDepois, contaSemSaldo, saldoNoFim, textoDoSaldo } from "@/lib/financeiro/situacaoConta";
import { linkPedirRecarga } from "@/lib/pedirRecarga";
import { maisAntigo } from "@/lib/tempoSaoPaulo";
import { reaisCurto } from "@/lib/valorEmReais";

const semEspacoDuro = (t: string) => t.replace(/\u00a0/g, " ");

describe("saldo: uma regra só para o app inteiro", () => {
  it("com centavos a Meta não entrega: é sem saldo", () => {
    expect([0, 2, 99, 100].map((s) => contaSemSaldo(s, true))).toEqual([true, true, true, false]);
    expect(contaSemSaldo(7, null)).toBe(true); // a Meta não disse o tipo da conta
  });
  it("cartão e saldo desconhecido nunca são 'sem saldo'", () => {
    expect(contaSemSaldo(-1213, false)).toBe(false);
    expect(contaSemSaldo(null, true)).toBe(false);
    expect(textoDoSaldo(-1213, false)).toBe("Cartão");
    expect(textoDoSaldo(null, false)).toBe("Cartão");
    expect(cobradaDepois(5000, false)).toBe(false); // cartão com crédito guardado: mostra o crédito
    expect(semEspacoDuro(textoDoSaldo(5000, false))).toBe("R$ 50,00");
    expect(textoDoSaldo(null, true)).toBe("—");
    expect(semEspacoDuro(textoDoSaldo(-40, true))).toBe("R$ 0,00");
  });
  it("no fim: até R$ 20 e gastando", () => {
    expect(saldoNoFim(2000, true, 5000)).toBe(true);
    expect(saldoNoFim(2001, true, 5000)).toBe(false);
    expect(saldoNoFim(99, true, 5000)).toBe(false); // já é sem saldo
    expect(saldoNoFim(1500, true, 40)).toBe(false); // praticamente parada
    expect(saldoNoFim(1500, false, 5000)).toBe(false);
  });
  it("previsão: sete centavos já é 'sem saldo', cartão não tem previsão", () => {
    expect(calcularPrevisaoSaldo(7, 6346, new Date(), true)).toMatchObject({ texto: "Sem saldo", dias: 0, nivel: "critico" });
    expect(calcularPrevisaoSaldo(-1213, 800, new Date(), false)).toMatchObject({ texto: "Cartão", dias: null });
  });
  it("ritmo do saldo com a conta zerada diz que acabou, sem orçamento de centavos", () => {
    const r = calcularCiclo({
      ciclo: "mensal", ultimaRecarga: "2026-12-10", valorRecargaCentavos: 50000, saldoRealCentavos: 7, gastoDesdeCentavos: 49993,
      ritmoDiarioCentavos: 3000, intervaloMedioDias: 30, boost: null, agora: new Date("2026-12-25T15:00:00Z"),
    });
    expect(r.status).toBe("falta");
    expect(r.titulo).toBe("Saldo acabou antes da próxima recarga");
    expect(r.passos.join(" ")).not.toContain("Orçamento diário que fecha");
  });
  it("valores curtos e a hora mais antiga", () => {
    expect([1000, 750, 7000].map((c) => semEspacoDuro(reaisCurto(c)))).toEqual(["R$ 10", "R$ 7,50", "R$ 70"]);
    expect(maisAntigo(["2026-12-25T11:00:05.123+00:00", null, "2026-12-25T08:00:00Z"])).toBe("2026-12-25T08:00:00Z");
    expect(maisAntigo([null])).toBeNull();
  });
});

const alerta = (p: Partial<Alerta>): Alerta => ({
  id: `${p.unidade}:${p.assunto}`, severidade: "atencao", categoria: "saldo", assunto: "sem_investir", contaId: "c", unidade: "DB - Bauru",
  titulo: "Ainda não investiu neste mês", detalhe: "Nenhuma recarga.", href: "/unidade/c?aba=financeiro", ...p,
});

describe("um aviso por assunto", () => {
  it("nove unidades sem investir viram uma linha, com os nomes curtos", () => {
    const nomes = ["Araraquara", "Atibaia", "Barretos", "Bauru", "Campinas", "Jundiaí", "Olímpia", "Piracicaba", "Ribeirão"];
    const [a, ...resto] = juntarAvisos(nomes.map((n) => alerta({ unidade: `DB - ${n}` })));
    expect(resto).toHaveLength(0);
    expect(a).toMatchObject({ titulo: "9 unidades sem investir no mês", texto: "Araraquara, Atibaia, Barretos e mais 6", href: "/financeiro/investimentos", pedirRecarga: null });
    expect(a.alertas).toHaveLength(9);
  });
  it("com até quatro, todos os nomes; uma só, o nome dela e a tela dela", () => {
    expect(juntarAvisos([alerta({}), alerta({ unidade: "DB - Matão" })])[0].texto).toBe("Bauru e Matão");
    expect(juntarAvisos([alerta({})])[0]).toMatchObject({ titulo: "DB - Bauru", href: "/unidade/c?aba=financeiro" });
    const dias = [5, 12].map((d) => alerta({ unidade: `DB - U${d}`, assunto: "sem_postar", resumo: `${d} dias` }));
    expect(juntarAvisos(dias)[0].texto).toBe("U5 (5 dias) e U12 (12 dias)");
  });
  it("dinheiro é uma linha por unidade, com o pedido pronto, e vem primeiro", () => {
    const avisos = juntarAvisos([
      alerta({ severidade: "critico", unidade: "DB - Sorocaba", assunto: "conta_meta", titulo: "Pagamento pendente" }),
      alerta({ severidade: "critico", unidade: "DB - Rio Preto", assunto: "sem_saldo", titulo: "Sem saldo, anúncios parados" }),
      alerta({ severidade: "critico", unidade: "DB - Uberlândia", assunto: "saldo_baixo", titulo: "Resta só R$ 12,00" }),
    ]);
    expect(avisos.map((a) => a.titulo)).toEqual(["DB - Rio Preto", "DB - Uberlândia", "DB - Sorocaba"]);
    expect(decodeURIComponent(avisos[0].pedirRecarga!)).toContain("anúncios de Rio Preto acabou");
    expect(decodeURIComponent(avisos[1].pedirRecarga!)).toContain("anúncios de Uberlândia está acabando");
    expect(avisos[2].pedirRecarga).toBeNull();
  });
  it("unidade com duas contas de anúncio aparece uma vez, com o caso mais grave", () => {
    const avisos = juntarAvisos([
      alerta({ unidade: "DB - Matão", assunto: "sem_saldo", titulo: "Sem saldo, 4 campanhas paradas" }),
      alerta({ unidade: "DB - Matão", assunto: "sem_saldo", titulo: "Sem saldo, anúncios parados", severidade: "critico" }),
    ]);
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({ severidade: "critico", texto: "Sem saldo, anúncios parados" });
  });
  it("o link do WhatsApp não leva número: quem toca escolhe para quem mandar", () => {
    expect(linkPedirRecarga("DB - Rio Preto", true)).toMatch(/^https:\/\/wa\.me\/\?text=/);
  });
  it("e-mail: junta igual, abre na conta certa e nunca vira HTML", () => {
    const html = alertasEmHtml([alerta({ unidade: "DB - <b>X</b>", assunto: "sem_saldo", titulo: "Sem saldo", severidade: "critico" }), alerta({}), alerta({ unidade: "DB - Matão" })], "Alertas · Rede", "emp-1");
    expect(html).toContain("DB - &lt;b&gt;X&lt;/b&gt;");
    expect(html).toContain("pedir recarga");
    expect(html).toContain("2 unidades sem investir no mês");
    expect(html).toContain("/api/ambiente?empresa=emp-1&amp;ir=%2Ffinanceiro%2Finvestimentos");
    expect(alertasEmHtml([])).toBe("");
  });
});

describe("o que o boost gasta de verdade", () => {
  const agora = Date.parse("2026-12-25T15:00:00Z");
  const conta = (p = {}) => ({ id: "c", boost_automatico_ativo: true, boost_automatico_orcamento_centavos: 1000, ...p });
  const boost = (p = {}) => ({ conta_id: "c", nome: "🤖 (RP) Boost engajamento 24/12/2026", orcamento_diario_centavos: 1000, fim_em: "2026-12-30T15:00:00Z", ...p });
  const resumo = (c: any, linhas: any[], tentativas: any[] = []) => resumirBoost({ contas: [c], linhas, tentativas }, agora).get("c")!;

  it("sete boosts de R$ 10 são R$ 70 por dia, não R$ 10", () => {
    const r = resumo(conta(), Array.from({ length: 7 }, () => boost()));
    expect(r).toEqual({ noAr: 7, porDiaCentavos: 7000, cadaUmCentavos: 1000, diasCada: 6, falha: null });
    expect(semEspacoDuro(gastoDoBoostPorDia({ ...r, ativo: true, orcamentoCentavos: 1000 }))).toBe("7 × R$ 10/dia");
  });
  it("não conta o que terminou, nem campanha que não é boost, nem de outra conta", () => {
    const r = resumo(conta(), [boost(), boost({ fim_em: "2026-12-25T14:59:00Z" }), boost({ nome: "🤖 DB - Uberlândia - Alcance" }), boost({ conta_id: "outra" })]);
    expect(r).toMatchObject({ noAr: 1, porDiaCentavos: 1000 });
  });
  it("valores diferentes: soma certa, sem inventar um valor único; sem valor guardado usa o configurado", () => {
    const r = resumo(conta(), [boost(), boost({ orcamento_diario_centavos: 1500, nome: "🤖 Boost alcance 24/12/2026" }), boost({ orcamento_diario_centavos: null })]);
    expect(r).toMatchObject({ noAr: 3, porDiaCentavos: 3500, cadaUmCentavos: null });
    expect(semEspacoDuro(gastoDoBoostPorDia({ ...r, ativo: true, orcamentoCentavos: 1000 }))).toBe("R$ 35/dia");
  });
  it("falha só vale se foi a última tentativa e o boost está ligado", () => {
    const t = (sucesso: boolean, created_at: string) => ({ conta_id: "c", sucesso, erro_mensagem: sucesso ? null : "vídeo recusado", created_at });
    expect(resumo(conta(), [], [t(true, "2026-12-25"), t(false, "2026-12-24")]).falha).toBeNull();
    expect(resumo(conta(), [], [t(false, "2026-12-25"), t(true, "2026-12-24")]).falha?.erroMensagem).toBe("vídeo recusado");
    expect(resumo(conta({ boost_automatico_ativo: false }), [], [t(false, "2026-12-25")]).falha).toBeNull();
  });
  it("sem saldo vem antes de tudo: nada de verde em unidade parada", () => {
    const b = { ativo: true, temInstagram: true, falha: null, noAr: 7 };
    expect(estadoDoBoost(b, true)).toBe("semsaldo");
    expect(estadoDoBoost(b, false)).toBe("rodando");
    expect(estadoDoBoost({ ...b, noAr: 0 }, false)).toBe("espera");
    expect(estadoDoBoost({ ...b, temInstagram: false }, false)).toBe("falha");
    expect(estadoDoBoost({ ...b, ativo: false }, true)).toBe("desligado");
  });
});

describe("alertas da rede, com os números guardados", () => {
  const agora = new Date("2026-12-25T15:00:00Z");
  const conta = (id: string, cliente: string, p = {}) => ({
    cliente: { id: `cl-${cliente}`, nome: cliente, ativo: true, empresa_id: "emp", smartads_empresas: { id: "emp", nome: "Rede", tipo: "franquia" } },
    conta: { id, ativo: true, meta_ad_account_id: `act_${id}`, boost_automatico_ativo: false, ...p },
  });
  const fin = (conta_id: string, p = {}) => ({
    conta_id, saldo_disponivel_centavos: 50000, saldo_calculado_em: "2026-12-25T11:00:00Z", conta_pre_paga: true, media_diaria_centavos: 0, gasto_7d_centavos: 0,
    gasto_mes_centavos: 1000, gasto_mes_ref: "2026-12", recarga_mes_centavos: 0, recarga_mes_ref: "2026-12", status_conta: 1, calculado_em: "2026-12-25T11:00:00Z", erro: null, ...p,
  });
  const campanha = (conta_id: string, p = {}) => ({ conta_id, nome: "🤖 DB - Alcance", fim_em: null, ...p });
  const montar = (contas: ReturnType<typeof conta>[], finan: any[], campanhas: any[] = [], ciclos: any[] = []) => {
    const clientes = new Map<string, any>();
    for (const c of contas) clientes.set(c.cliente.id, { ...c.cliente, smartads_contas_meta: [...(clientes.get(c.cliente.id)?.smartads_contas_meta ?? []), c.conta] });
    banco = bancoFalso({
      smartads_clientes: [...clientes.values()], smartads_financeiro_cache: finan, smartads_campanhas_rede_cache: campanhas,
      smartads_ciclo_saldo_cache: ciclos, smartads_contas_meta: contas.map((c) => c.conta),
    });
  };
  const alertas = async () => (await gerarAlertas("emp", agora)).map((a) => [a.unidade, a.severidade, a.assunto, semEspacoDuro(a.titulo)]);
  beforeEach(() => {
    vi.useFakeTimers({ now: agora });
    return () => vi.useRealTimers();
  });

  it("um aviso por conta sem saldo, com o que parou", async () => {
    montar(
      [conta("rp", "DB - Rio Preto", { boost_automatico_ativo: true }), conta("ub", "DB - Uberlândia"), conta("ro", "DB - Rondonópolis"), conta("qe", "Quatro Estações", { boost_automatico_ativo: true }), conta("at", "DB - Atibaia"), conta("ca", "Rodi"), conta("bb", "DB - Bebedouro")],
      [
        fin("rp", { saldo_disponivel_centavos: 0, media_diaria_centavos: 3180 }),
        fin("ub", { saldo_disponivel_centavos: 1200, media_diaria_centavos: 6275 }),
        fin("ro", { saldo_disponivel_centavos: 2 }),
        fin("qe", { saldo_disponivel_centavos: 0 }),
        fin("at", { saldo_disponivel_centavos: 0 }),
        fin("ca", { saldo_disponivel_centavos: -1213, conta_pre_paga: false, media_diaria_centavos: 800 }),
        fin("bb", { saldo_disponivel_centavos: 0, media_diaria_centavos: 1627 }),
      ],
      [campanha("ro"), campanha("ro"), campanha("ro", { fim_em: "2026-12-20T00:00:00Z" })]
    );
    expect(await alertas()).toEqual([
      ["DB - Rio Preto", "critico", "sem_saldo", "Sem saldo, anúncios parados"],
      ["DB - Uberlândia", "critico", "saldo_baixo", "Resta só R$ 12,00"],
      ["DB - Rondonópolis", "atencao", "sem_saldo", "Sem saldo, 2 campanhas paradas"], // a que terminou não conta
      ["Quatro Estações", "atencao", "sem_saldo", "Sem saldo, boost parado"],
      // Atibaia: zerada e sem nada ligado, não pede nada. Rodi: cartão. Bebedouro: fora dos avisos, a pedido do dono.
    ]);
  });
  it("sem investir no mês: nem recarga nem gasto, e com o número lido", async () => {
    montar(
      ["ca", "gastou", "recarregou", "nao-lida"].map((id) => conta(id, `DB - ${id}`)),
      [fin("ca", { gasto_mes_centavos: 0 }), fin("gastou"), fin("recarregou", { gasto_mes_centavos: 0, recarga_mes_centavos: 30000 }), fin("nao-lida", { gasto_mes_centavos: null })]
    );
    expect((await alertas()).map((a) => [a[0], a[2]])).toEqual([["DB - ca", "sem_investir"]]);
  });
  it("uma falha de agora não apaga a leitura boa de hoje cedo", async () => {
    montar([conta("so", "DB - Sorocaba"), conta("vv", "DB - Velha")], [fin("so", { erro: "Meta fora do ar" }), fin("vv", { erro: "Meta fora do ar", calculado_em: "2026-12-23T11:00:00Z" })]);
    expect((await alertas()).map((a) => [a[0], a[2]])).toEqual([["DB - Velha", "sem_leitura"]]);
  });
});

describe("duas unidades na mesma conta de anúncio", () => {
  it("o aviso é da que tem o boost ligado, em qualquer ordem", () => {
    const c = (contaId: string, extra = {}) => ({ contaId, metaAdAccountId: "act_1", saldoDisponivelCentavos: 0, erro: null, atualizadoEm: "2026-12-25T09:00:00Z", boostAutomaticoAtivo: false, ...extra }) as any;
    const principal = c("principal", { boostAutomaticoAtivo: true }), expansao = c("expansao");
    for (const lista of [[principal, expansao], [expansao, principal]]) expect(unicasPorContaDeAnuncio(lista).map((x) => x.contaId)).toEqual(["principal"]);
    // Saber o saldo continua valendo mais do que ter o boost ligado.
    expect(unicasPorContaDeAnuncio([{ ...principal, saldoDisponivelCentavos: null }, expansao]).map((x) => x.contaId)).toEqual(["expansao"]);
  });
});
