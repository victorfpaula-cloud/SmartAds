import type { CampanhaRelatorioAds, DadosRelatorioAds, TotaisAds } from "@/lib/relatorioAds";
import { custoDeCada } from "@/lib/mensagensECliques";
import { formatarDiaExibicao } from "@/lib/tempoSaoPaulo";
import { paragrafosDoPdf, textoDoPdf } from "@/lib/textoDoPdf";

// Gera o PDF do relatório de tráfego no navegador (jsPDF carregado só na hora do clique, pra não
// pesar o resto do app). Mesma paleta escura/índigo da tela: fundo "ink", cards em vidro, acento
// índigo — e os mesmos números da tela, vindos do mesmo objeto DadosRelatorioAds.

type RGB = [number, number, number];
const COR = {
  fundo: [7, 8, 10] as RGB,
  card: [21, 23, 29] as RGB,
  borda: [43, 46, 66] as RGB,
  texto: [243, 244, 246] as RGB,
  suave: [156, 163, 175] as RGB,
  fraco: [107, 114, 128] as RGB,
  acento: [129, 140, 248] as RGB,
  ok: [52, 211, 153] as RGB,
  ruim: [248, 113, 113] as RGB,
};

export const inteiro = (n: number) => Math.round(n).toLocaleString("pt-BR");
export const reais = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2 });
export const decimal = (n: number, casas = 2) =>
  n.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });

export interface CartaoKpi {
  rotulo: string;
  valor: string;
}

/** `comMensagens`: a chave "Mostrar mensagens e cliques" da tela. Sem ela (o relatório automático por e-mail)
 * os números são os de sempre. */
export function montarKpis(
  dados: DadosRelatorioAds,
  comMensagens?: boolean
): { destaque: CartaoKpi[]; engajamento: CartaoKpi[]; mensagens: CartaoKpi[]; custos: CartaoKpi[] } {
  const t: TotaisAds = dados.totais;
  const cada = (quantos: number | undefined) => {
    const custo = custoDeCada(t.gasto, quantos);
    return custo === null ? "—" : reais(custo);
  };
  // Só o que os anúncios trouxeram (o total da conta aparece na seção do Instagram).
  const perfil = t.visitasPerfilAnuncios ?? null;
  return {
    destaque: [
      { rotulo: "Alcance", valor: inteiro(t.alcance) },
      { rotulo: "Impressões", valor: inteiro(t.impressoes) },
      { rotulo: "Engajamentos", valor: inteiro(t.engajamentos) },
      {
        rotulo: "Visitas ao perfil",
        valor: perfil === null ? "—" : inteiro(perfil),
      },
    ],
    engajamento: [
      { rotulo: "Curtidas", valor: inteiro(t.curtidas) },
      { rotulo: "Comentários", valor: inteiro(t.comentarios) },
      { rotulo: "Compartilhamentos", valor: inteiro(t.compartilhamentos) },
      { rotulo: "Salvamentos", valor: inteiro(t.salvamentos) },
    ],
    mensagens: comMensagens
      ? [
          { rotulo: "Mensagens recebidas", valor: t.conversas === undefined ? "—" : inteiro(t.conversas) },
          { rotulo: "Custo por mensagem", valor: cada(t.conversas) },
          { rotulo: "Cliques no link", valor: inteiro(t.cliquesNoLink) },
          { rotulo: "Custo por clique", valor: cada(t.cliquesNoLink) },
        ]
      : [],
    custos: [
      { rotulo: "Investido", valor: reais(t.gasto) },
      ...(comMensagens === undefined ? [{ rotulo: "Cliques no link", valor: inteiro(t.cliquesNoLink) }] : []),
      { rotulo: "CTR", valor: `${decimal(t.ctr)}%` },
      { rotulo: "CPM", valor: reais(t.cpm) },
    ],
  };
}

export interface OpcoesPdfRelatorio {
  /** Texto do período no cabeçalho (ex.: "Setembro de 2026"); padrão "Últimos N dias". */
  rotuloPeriodo?: string;
  /** Título pequeno acima do nome da unidade; padrão "SmartAds · Relatório de anúncios". */
  titulo?: string;
  /** Eventos registrados na unidade no período (data AAAA-MM-DD), saem numa seção própria. */
  eventos?: Array<{ data: string; texto: string }>;
  /** Ver montarKpis. */
  comMensagens?: boolean;
}

/** Monta o PDF (funciona no navegador e no servidor). */
/** Baixa a miniatura (poucos KB, só na memória — nada é gravado) pra embutir no PDF. Falha de rede ou
 * de CORS no navegador só deixa a linha sem foto. */
async function baixarMiniatura(url: string): Promise<{ dados: string; formato: "JPEG" | "PNG" } | null> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) return null;
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (bytes.length === 0 || bytes.length > 400_000) return null;
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const png = bytes[0] === 0x89 && bytes[1] === 0x50;
    return { dados: `data:image/${png ? "png" : "jpeg"};base64,${btoa(bin)}`, formato: png ? "PNG" : "JPEG" };
  } catch {
    return null;
  }
}

export async function montarPdfRelatorioAds(dados: DadosRelatorioAds, opcoes: OpcoesPdfRelatorio = {}) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const L = doc.internal.pageSize.getWidth();
  const A = doc.internal.pageSize.getHeight();
  const M = 36;
  const W = L - M * 2;
  let y = 0;

  const fundo = () => {
    doc.setFillColor(...COR.fundo);
    doc.rect(0, 0, L, A, "F");
  };
  const texto = (t: string, x: number, yy: number, tam: number, cor: RGB, negrito = false, alinhar: "left" | "right" | "center" = "left") => {
    doc.setFont("helvetica", negrito ? "bold" : "normal");
    doc.setFontSize(tam);
    doc.setTextColor(...cor);
    doc.text(textoDoPdf(t), x, yy, { align: alinhar });
  };
  const cartao = (x: number, yy: number, w: number, h: number) => {
    doc.setFillColor(...COR.card);
    doc.setDrawColor(...COR.borda);
    doc.setLineWidth(0.6);
    doc.roundedRect(x, yy, w, h, 8, 8, "FD");
  };
  const garantir = (h: number) => {
    if (y + h > A - 40) {
      doc.addPage();
      fundo();
      y = M;
    }
  };
  const titulo = (t: string) => {
    garantir(34);
    texto(t.toUpperCase(), M, y + 10, 8.5, COR.acento, true);
    y += 20;
  };
  const linhaKpis = (kpis: CartaoKpi[]) => {
    garantir(62);
    const gap = 10;
    const w = (W - gap * (kpis.length - 1)) / kpis.length;
    kpis.forEach((k, i) => {
      const x = M + i * (w + gap);
      cartao(x, y, w, 52);
      texto(k.rotulo, x + 12, y + 18, 8.5, COR.suave);
      texto(k.valor, x + 12, y + 38, 16, COR.texto, true);
    });
    y += 64;
  };

  fundo();
  y = M;

  // Cabeçalho
  cartao(M, y, W, 74);
  texto(opcoes.titulo ?? "SmartAds · Relatório de anúncios", M + 16, y + 20, 8.5, COR.acento, true);
  texto(dados.conta.clienteNome ? `${dados.conta.clienteNome} — ${dados.conta.contaNome}` : dados.conta.contaNome, M + 16, y + 42, 15, COR.texto, true);
  const sub = [
    dados.conta.instagramUsername ? `@${dados.conta.instagramUsername}` : null,
    dados.conta.paginaNome,
    `Conta ${dados.conta.adAccountId.replace("act_", "")}`,
  ]
    .filter(Boolean)
    .join("  ·  ");
  texto(sub, M + 16, y + 58, 8.5, COR.suave);
  texto(opcoes.rotuloPeriodo ?? `Últimos ${dados.periodo.dias} dias`, L - M - 16, y + 42, 11, COR.texto, true, "right");
  texto(`${formatarDiaExibicao(dados.periodo.desde)} a ${formatarDiaExibicao(dados.periodo.ate)}`, L - M - 16, y + 58, 8.5, COR.suave, false, "right");
  y += 90;

  const kpis = montarKpis(dados, opcoes.comMensagens);

  // "Visualizações" sai do PDF (pedido do dono: o número não era claro).
  const organicoPdf = (dados.organico ?? []).filter((i) => i.chave !== "visualizacoes");
  if (organicoPdf.length > 0) {
    titulo("Orgânico x tráfego");
    const porLinha = 4;
    const gap = 10;
    const w = (W - gap * (porLinha - 1)) / porLinha;
    for (let ini = 0; ini < organicoPdf.length; ini += porLinha) {
      garantir(100);
      organicoPdf.slice(ini, ini + porLinha).forEach((i, n) => {
        const x = M + n * (w + gap);
        cartao(x, y, w, 90);
        texto(i.rotulo, x + 12, y + 18, 8.5, COR.suave);
        texto(i.total === null ? "—" : inteiro(i.total), x + 12, y + 38, 18, COR.texto, true);
        if (i.total !== null && i.organico !== null && i.trafego !== null && i.total > 0) {
          const larg = w - 24;
          doc.setFillColor(...COR.acento);
          doc.roundedRect(x + 12, y + 47, larg, 4, 2, 2, "F");
          if (i.organico > 0) {
            doc.setFillColor(...COR.ok);
            doc.roundedRect(x + 12, y + 47, Math.max((i.organico / i.total) * larg, 3), 4, 2, 2, "F");
          }
          texto(`${inteiro(i.organico)} orgânico`, x + 12, y + 66, 7.5, COR.ok, true);
          texto(`${inteiro(i.trafego)} tráfego`, x + 12, y + 79, 7.5, COR.acento, true);
        } else {
          texto(
            i.total === null
              ? i.trafego !== null
                ? `${inteiro(i.trafego)} pelo tráfego`
                : "Meta não liberou"
              : "Total da conta (sem divisão)",
            x + 12,
            y + 64,
            7.5,
            COR.fraco
          );
        }
      });
      y += 102;
    }
  }

  titulo("Resultado do tráfego");
  linhaKpis(kpis.destaque);
  titulo("Engajamento");
  linhaKpis(kpis.engajamento);
  if (kpis.mensagens.length > 0) {
    titulo("Mensagens e cliques");
    linhaKpis(kpis.mensagens);
  }
  titulo(opcoes.comMensagens === undefined ? "Investimento e cliques" : "Investimento");
  linhaKpis(kpis.custos);

  if (dados.instagram && (dados.instagram.novosSeguidores !== null || dados.instagram.alcance !== null || dados.instagram.visitasPerfil !== null)) {
    titulo("Instagram (orgânico + pago)");
    linhaKpis([
      { rotulo: "Novos seguidores", valor: dados.instagram.novosSeguidores === null ? "—" : `${dados.instagram.novosSeguidores > 0 ? "+" : ""}${inteiro(dados.instagram.novosSeguidores)}` },
      { rotulo: "Alcance da conta", valor: dados.instagram.alcance === null ? "—" : inteiro(dados.instagram.alcance) },
      { rotulo: "Visitas ao perfil", valor: dados.instagram.visitasPerfil === null ? "—" : inteiro(dados.instagram.visitasPerfil) },
      { rotulo: "Frequência (anúncios)", valor: decimal(dados.totais.frequencia) },
    ]);
  }

  // Evolução diária — barras de alcance
  if (dados.serieDiaria.length > 1) {
    const h = 110;
    garantir(h + 28 + 24);
    titulo("Alcance por dia");
    cartao(M, y, W, h + 24);
    const serie = dados.serieDiaria;
    const max = Math.max(...serie.map((d) => d.alcance), 1);
    const areaX = M + 14;
    const areaW = W - 28;
    const passo = areaW / serie.length;
    const larg = Math.max(2, passo * 0.62);
    serie.forEach((d, i) => {
      const bh = (d.alcance / max) * (h - 22);
      doc.setFillColor(...COR.acento);
      doc.rect(areaX + i * passo + (passo - larg) / 2, y + 10 + (h - 22) - bh, larg, Math.max(bh, 0.5), "F");
    });
    const rotuloCada = Math.ceil(serie.length / 8);
    serie.forEach((d, i) => {
      if (i % rotuloCada === 0) texto(formatarDiaExibicao(d.dia), areaX + i * passo + passo / 2, y + h + 14, 7, COR.fraco, false, "center");
    });
    texto(`pico: ${inteiro(max)}`, L - M - 14, y + 16, 7.5, COR.suave, false, "right");
    y += h + 38;
  }

  // Campanhas
  if (dados.campanhas.length > 0) {
    garantir(100);
    titulo("Campanhas");
    // Com mais duas colunas de números, o nome da campanha cede espaço.
    const c = opcoes.comMensagens ? { nome: 0.34, alcance: 0.48, engaj: 0.595 } : { nome: 0.4, alcance: 0.6, engaj: 0.78 };
    const direita = "right" as const;
    const numeros: Array<{ r: string; x: number; ler: (l: CampanhaRelatorioAds) => string }> = [
      { r: "Alcance", x: M + W * c.alcance, ler: (l) => inteiro(l.alcance) },
      { r: "Engaj.", x: M + W * c.engaj, ler: (l) => inteiro(l.engajamentos) },
      ...(opcoes.comMensagens
        ? [
            { r: "Mensagens", x: M + W * 0.735, ler: (l: CampanhaRelatorioAds) => (l.conversas === undefined ? "—" : inteiro(l.conversas)) },
            { r: "Cliques", x: M + W * 0.845, ler: (l: CampanhaRelatorioAds) => inteiro(l.cliquesNoLink) },
          ]
        : []),
      { r: "Investido", x: M + W - 12, ler: (l) => reais(l.gasto) },
    ];
    const xNome = M + 12;
    const cabecalho = () => {
      texto("Campanha", xNome, y + 12, 8, COR.suave, true);
      numeros.forEach((n) => texto(n.r, n.x, y + 12, 8, COR.suave, true, direita));
      y += 20;
    };
    garantir(60);
    cabecalho();
    const listadas = dados.campanhas.slice(0, 25);
    const miniaturas = await Promise.all(listadas.map((c) => (c.thumbnailUrl ? baixarMiniatura(c.thumbnailUrl) : Promise.resolve(null))));
    for (const [idx, l] of listadas.entries()) {
      const mini = miniaturas[idx];
      const alturaLinha = mini || l.legenda ? 34 : 22;
      if (y + alturaLinha > A - 40) {
        doc.addPage();
        fundo();
        y = M;
        cabecalho();
      }
      doc.setDrawColor(...COR.borda);
      doc.line(M, y, M + W, y);
      const recuo = mini ? 32 : 0;
      if (mini) {
        try {
          doc.addImage(mini.dados, mini.formato, xNome, y + 3, 28, 28);
        } catch {
          // imagem ilegível: segue sem foto
        }
      }
      let nome = l.nome;
      doc.setFontSize(8.5);
      const maxNome = W * c.nome - recuo;
      while (nome.length > 4 && doc.getTextWidth(nome) > maxNome) nome = nome.slice(0, -2);
      if (nome !== l.nome) nome += "…";
      const base = alturaLinha === 34 ? 15 : 14;
      texto(nome, xNome + recuo, y + base, 8.5, COR.texto);
      if (l.legenda) {
        let leg = `“${l.legenda}”`;
        doc.setFontSize(7);
        while (leg.length > 6 && doc.getTextWidth(leg) > maxNome) leg = leg.slice(0, -2);
        texto(leg, xNome + recuo, y + 26, 7, COR.fraco);
      }
      numeros.forEach((n) => texto(n.ler(l), n.x, y + base, 8.5, COR.texto, false, direita));
      y += alturaLinha;
    }
    if (dados.campanhas.length > listadas.length) {
      texto(`Mostrando as ${listadas.length} campanhas com maior alcance de ${dados.campanhas.length}; os totais acima incluem todas.`, M, y + 8, 7.5, COR.fraco);
      y += 14;
    }
    y += 8;
  }

  if (dados.avisos.length > 0) {
    garantir(30 + dados.avisos.length * 11);
    dados.avisos.forEach((av) => {
      texto(`• ${av}`, M, y + 8, 7.5, COR.fraco);
      y += 11;
    });
  }

  // Eventos registrados no período
  if (opcoes.eventos && opcoes.eventos.length > 0) {
    garantir(40);
    titulo("Eventos registrados no período");
    opcoes.eventos.forEach((ev) => {
      const linhas = doc.splitTextToSize(paragrafosDoPdf(ev.texto), W - 90) as string[];
      garantir(linhas.length * 12 + 16);
      const [a, m, d] = ev.data.split("-");
      texto(`${d}/${m}/${a}`, M, y + 10, 8.5, COR.acento, true);
      linhas.forEach((l, i) => texto(l, M + 80, y + 10 + i * 12, 8.5, COR.texto));
      y += Math.max(1, linhas.length) * 12 + 8;
    });
    y += 6;
  }

  // Rodapé em todas as páginas
  const paginas = doc.getNumberOfPages();
  for (let p = 1; p <= paginas; p++) {
    doc.setPage(p);
    texto(
      `Gerado pelo SmartAds em ${new Date(dados.geradoEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`,
      M,
      A - 20,
      7,
      COR.fraco
    );
    texto(`${p}/${paginas}`, L - M, A - 20, 7, COR.fraco, false, "right");
  }

  return doc;
}

export function nomeArquivoRelatorio(dados: DadosRelatorioAds, sufixo: string): string {
  const slug = (dados.conta.clienteNome || dados.conta.contaNome).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `relatorio-ads-${slug}-${sufixo}.pdf`;
}

export async function baixarPdfRelatorioAds(dados: DadosRelatorioAds, opcoes: OpcoesPdfRelatorio): Promise<void> {
  const doc = await montarPdfRelatorioAds(dados, opcoes);
  doc.save(nomeArquivoRelatorio(dados, `${dados.periodo.dias}d`));
}
