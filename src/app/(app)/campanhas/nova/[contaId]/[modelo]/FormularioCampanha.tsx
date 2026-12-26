"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { reaisDigitadosParaCentavos } from "@/lib/valorEmReais";
import { useRouter } from "next/navigation";
import ConstrutorDePublico from "@/components/ConstrutorDePublico";
import { pedir } from "@/lib/pedir";
import { avisoDePostRepetido, usosDoPost, type UsoDoPost } from "@/lib/postRepetido";
import type { ModeloCampanha } from "@/lib/meta/modelos";
import type { Publico } from "@/lib/meta/tipos";

const PUBLICO_VAZIO: Publico = { localizacoes: [], interesses: [], idadeMin: 18, idadeMax: 65, genero: "todos" };

interface PublicoSalvo {
  id: string;
  nome: string;
  targeting: Publico;
}

interface PostInstagram {
  id: string;
  timestamp?: string;
  caption?: string;
  media_type: string;
  media_url?: string;
  thumbnail_url?: string;
  permalink: string;
}

const ETAPAS = ["Público", "Orçamento", "Criativo", "Revisão"];

/** Preenchidos quando o formulário abre a partir de "Duplicar" (ver /campanhas/duplicar/[id]) —
 * reaproveita público, plataforma e orçamento da campanha original, e pula direto pro passo do
 * criativo (que nasce em branco, de propósito: é sempre um conteúdo novo). */
export interface ValoresIniciaisCampanha {
  publico: Publico;
  publicoId?: string;
  orcamento: { tipo: "diario" | "vitalicio"; valorCentavos: number; dataInicio?: string; dataFim?: string };
  nomeCampanha?: string;
}

export default function FormularioCampanha({
  contaId,
  clienteId,
  clienteNome,
  instagramBusinessId,
  modelo,
  valoresIniciais,
  etapaInicial = 1,
  delivery,
  postInicialId,
  whatsappSalvo,
}: {
  contaId: string;
  clienteId?: string;
  clienteNome: string;
  instagramBusinessId?: string | null;
  modelo: ModeloCampanha;
  valoresIniciais?: ValoresIniciaisCampanha;
  etapaInicial?: number;
  /** Campanha de delivery (iFood/WhatsApp): link já vem salvo da conta, entrega só em Stories. */
  delivery?: { canal: "ifood" | "whatsapp"; link: string; cta: string };
  /** WhatsApp já cadastrado na unidade (link wa.me), usado pela campanha de Mensagens no WhatsApp. */
  whatsappSalvo?: string | null;
  /** Post já escolhido ao chegar (atalho "Impulsionar" dos melhores posts da unidade). */
  postInicialId?: string;
}) {
  const router = useRouter();
  const [etapa, setEtapa] = useState(etapaInicial);

  // Passo 1 — público
  const [publicosSalvos, setPublicosSalvos] = useState<PublicoSalvo[]>([]);
  const [publicoSalvoId, setPublicoSalvoId] = useState<string>(valoresIniciais?.publicoId ?? "");
  const [modoPublico, setModoPublico] = useState<"salvo" | "novo">(
    valoresIniciais && !valoresIniciais.publicoId ? "novo" : "salvo"
  );
  const [publicoNovo, setPublicoNovo] = useState<Publico>(valoresIniciais?.publico ?? PUBLICO_VAZIO);
  const [nomePublicoParaSalvar, setNomePublicoParaSalvar] = useState("");
  const [salvandoPublico, setSalvandoPublico] = useState(false);
  const [publicoSalvoFeedback, setPublicoSalvoFeedback] = useState<string | null>(null);

  // Passo 2 — orçamento
  const [tipoOrcamento, setTipoOrcamento] = useState<"diario" | "vitalicio">(
    valoresIniciais?.orcamento.tipo ?? "diario"
  );
  const [valorReais, setValorReais] = useState(
    valoresIniciais?.orcamento.valorCentavos ? String(valoresIniciais.orcamento.valorCentavos / 100).replace(".", ",") : ""
  );
  const [dataInicio, setDataInicio] = useState(valoresIniciais?.orcamento.dataInicio ?? "");
  const [dataFim, setDataFim] = useState(valoresIniciais?.orcamento.dataFim ?? "");

  // Passo 3 — criativo
  const [usarPostExistente, setUsarPostExistente] = useState(modelo.permiteUsarPostExistente);
  // Campanhas de link (delivery) também aceitam um post/Reel que já existe, com o botão levando ao link.
  const [posts, setPosts] = useState<PostInstagram[]>([]);
  const [carregandoPosts, setCarregandoPosts] = useState(false);
  const [postSelecionadoId, setPostSelecionadoId] = useState(postInicialId ?? "");
  const [mensagem, setMensagem] = useState("");
  const [titulo, setTitulo] = useState("");
  // Uma imagem = um Anúncio depois (ver hierarquia explicada na tela) — todas as variações
  // entram no MESMO Conjunto de Anúncios, nunca um conjunto por imagem.
  const [imagens, setImagens] = useState<string[]>([]);
  const [link, setLink] = useState(delivery?.link ?? "");
  const [callToAction, setCallToAction] = useState(delivery?.cta ?? "LEARN_MORE");
  const [leadGenFormId, setLeadGenFormId] = useState("");

  // Passo 4 — revisão
  // Nasce preenchido com a sugestão (cliente + objetivo), editável — antes era só "placeholder"
  // (texto fantasma do campo vazio), e alguém que não reparasse a cor mais apagada achava que já
  // tinha um nome ali e ficava sem entender por que o botão de publicar continuava desabilitado
  // (achado em 12/09/2026 testando em produção).
  const [nomeCampanha, setNomeCampanha] = useState(
    valoresIniciais?.nomeCampanha
      ? `${valoresIniciais.nomeCampanha} (cópia)`
      : delivery
        ? `${clienteNome} - Delivery ${delivery.canal === "ifood" ? "iFood" : "WhatsApp"}`
        : `${clienteNome} - ${modelo.nomeExibicao}`
  );
  const [tambemNoFacebook, setTambemNoFacebook] = useState(false);
  const [publicando, setPublicando] = useState(false);
  const publicandoRef = useRef(false);
  const [erro, setErro] = useState<string | null>(null);
  // WhatsApp da unidade (campanha de Mensagens no WhatsApp): dá pra cadastrar sem sair da tela.
  const [whatsLink, setWhatsLink] = useState<string>(whatsappSalvo ?? "");
  const [whatsDigitado, setWhatsDigitado] = useState("");
  const [editandoWhats, setEditandoWhats] = useState(false);
  const [salvandoWhats, setSalvandoWhats] = useState(false);
  const [erroWhats, setErroWhats] = useState<string | null>(null);
  const precisaWhats = modelo.tipo === "mensagens_whatsapp";

  async function salvarWhats() {
    setSalvandoWhats(true);
    setErroWhats(null);
    try {
      const r = await fetch("/api/delivery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contaId, linkWhatsapp: whatsDigitado }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.linkWhatsapp) {
        setErroWhats(j.erro ?? "Número inválido. Digite com DDD, por exemplo (16) 99739-7939.");
      } else {
        setWhatsLink(j.linkWhatsapp);
        setWhatsDigitado("");
        setEditandoWhats(false);
        setErro(null);
      }
    } catch {
      setErroWhats("Sem conexão. Tente de novo.");
    } finally {
      setSalvandoWhats(false);
    }
  }

  useEffect(() => {
    if (!clienteId) return;
    fetch(`/api/publicos?clienteId=${clienteId}`)
      .then((r) => r.json())
      .then((corpo) => setPublicosSalvos(corpo.publicos ?? []));
  }, [clienteId]);

  // Salva o público que está sendo montado nesse instante (sem precisar sair da tela nem terminar
  // de publicar a campanha) — pra próxima vez dar pra escolher ele pronto em "Usar público salvo"
  // em vez de remontar tudo de novo (achado em 13/09/2026: cada teste de campanha real exigia
  // redigitar localização/interesse/idade do zero).
  async function salvarPublicoAtual() {
    if (!clienteId || !nomePublicoParaSalvar.trim()) return;
    setSalvandoPublico(true);
    setPublicoSalvoFeedback(null);
    try {
      const resposta = await fetch("/api/publicos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clienteId, nome: nomePublicoParaSalvar.trim(), publico: publicoNovo }),
      });
      const corpo = await resposta.json();
      if (!resposta.ok) throw new Error(corpo.erro ?? "Falha ao salvar público.");
      setPublicosSalvos((atual) => [...atual, corpo.publico].sort((a, b) => a.nome.localeCompare(b.nome)));
      setPublicoSalvoFeedback(`Público "${corpo.publico.nome}" salvo — já aparece em "Usar público salvo".`);
      setNomePublicoParaSalvar("");
    } catch (erroSalvar) {
      setPublicoSalvoFeedback(erroSalvar instanceof Error ? erroSalvar.message : "Falha ao salvar público.");
    } finally {
      setSalvandoPublico(false);
    }
  }

  // Publicações: as mais recentes, ou as de um mês, ou uma colada pelo link do Instagram.
  const [mesPosts, setMesPosts] = useState("");
  const [linkPost, setLinkPost] = useState("");
  const [proximoPosts, setProximoPosts] = useState<string | null>(null);
  const [erroPosts, setErroPosts] = useState<string | null>(null);
  const [postsCarregados, setPostsCarregados] = useState(false);
  const [usos, setUsos] = useState<UsoDoPost[]>([]);
  const opcoesMes = useMemo(() => {
    const hoje = new Date();
    return Array.from({ length: 12 }, (_, i) => {
      const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
      const valor = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const nome = d.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
      return { valor, nome: nome.charAt(0).toUpperCase() + nome.slice(1) };
    });
  }, []);

  async function carregarPosts(opcoes: { mes?: string; link?: string; depois?: string }, acrescentar = false) {
    if (!instagramBusinessId) return;
    setCarregandoPosts(true);
    setErroPosts(null);
    const q = new URLSearchParams({ instagramBusinessId });
    if (opcoes.mes) q.set("mes", opcoes.mes);
    if (opcoes.link) q.set("link", opcoes.link);
    if (opcoes.depois) q.set("depois", opcoes.depois);
    try {
      const r = await fetch(`/api/meta/posts-instagram?${q}`);
      const corpo = await r.json().catch(() => ({}));
      if (!r.ok) {
        setErroPosts(corpo.erro ?? "Não consegui buscar as publicações.");
        if (!acrescentar) setPosts([]);
      } else {
        setPosts((atual) => (acrescentar ? [...atual, ...(corpo.posts ?? [])] : corpo.posts ?? []));
        setProximoPosts(corpo.proximo ?? null);
        // Post achado pelo link já fica selecionado.
        if (opcoes.link && corpo.posts?.[0]) setPostSelecionadoId(corpo.posts[0].id);
      }
    } finally {
      setCarregandoPosts(false);
      setPostsCarregados(true);
    }
  }

  useEffect(() => {
    if (etapa !== 3 || !usarPostExistente || !instagramBusinessId || postsCarregados) return;
    carregarPosts({});
    // Só um aviso: se a leitura falhar, a escolha do post segue normal.
    pedir<{ usos: UsoDoPost[] }>(`/api/campanhas/posts-usados?contaId=${contaId}`).then(({ dados }) => dados && setUsos(dados.usos));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etapa, usarPostExistente, instagramBusinessId, postsCarregados]);

  // O post pode ter vindo do atalho "Impulsionar", sem estar na lista carregada: aí vale o id dele.
  const avisoDoPost = usarPostExistente && postSelecionadoId ? avisoDePostRepetido(usosDoPost(usos, posts.find((p) => p.id === postSelecionadoId) ?? { id: postSelecionadoId })) : null;

  const publicoEfetivo: Publico =
    modoPublico === "salvo"
      ? publicosSalvos.find((p) => p.id === publicoSalvoId)?.targeting ?? PUBLICO_VAZIO
      : publicoNovo;

  const valorCentavos = Math.max(0, reaisDigitadosParaCentavos(valorReais || "0") ?? 0);

  // Teto de gasto do mês da unidade: projeção (gasto + campanhas no ar + esta) com a Meta, só quando há teto.
  const [teto, setTeto] = useState<{
    tetoCentavos: number | null; gastoMesCentavos: number | null; comprometidoCentavos: number;
    novoCentavos: number; projetadoCentavos: number; estoura: boolean;
  } | null>(null);
  const [ignorarTeto, setIgnorarTeto] = useState(false);
  useEffect(() => {
    if (etapa < 2 || !valorCentavos) return;
    const t = setTimeout(() => {
      const q = new URLSearchParams({ contaId, tipo: tipoOrcamento, valor: String(valorCentavos) });
      if (dataInicio) q.set("inicio", dataInicio);
      if (dataFim) q.set("fim", dataFim);
      fetch(`/api/teto-mensal?${q}`)
        .then((r) => r.json())
        .then((c) => setTeto(c.situacao?.tetoCentavos ? c.situacao : null))
        .catch(() => setTeto(null));
    }, 500);
    return () => clearTimeout(t);
  }, [etapa, contaId, tipoOrcamento, valorCentavos, dataInicio, dataFim]);
  const realTeto = (c: number) => `R$ ${(c / 100).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
  const avisoTeto = teto?.tetoCentavos ? (
    <div className={`rounded-lg border px-4 py-3 text-xs leading-relaxed ${teto.estoura ? "border-danger/40 bg-danger/10 text-danger" : "border-white/10 bg-white/[0.02] text-neutral-300"}`}>
      <p className="font-semibold">
        {teto.estoura ? "Passa do teto de gasto do mês desta unidade" : "Dentro do teto de gasto do mês desta unidade"} ({realTeto(teto.tetoCentavos)})
      </p>
      <p className="mt-0.5">
        Já gastou {realTeto(teto.gastoMesCentavos ?? 0)} · campanhas no ar ainda devem gastar ~{realTeto(teto.comprometidoCentavos)} ·
        esta nova ~{realTeto(teto.novoCentavos)} → projeção <strong>{realTeto(teto.projetadoCentavos)}</strong>
      </p>
      {teto.estoura && (
        <label className="mt-2 flex items-start gap-2 text-neutral-200">
          <input type="checkbox" checked={ignorarTeto} onChange={(e) => setIgnorarTeto(e.target.checked)} className="mt-0.5 h-4 w-4 accent-accent" />
          Criar mesmo assim, passando do teto
        </label>
      )}
    </div>
  ) : null;

  function orcamentoPrevisto(): string {
    if (!valorCentavos) return "-";
    const reais = (centavos: number) => `R$ ${(centavos / 100).toFixed(2).replace(".", ",")}`;
    if (tipoOrcamento === "vitalicio") return reais(valorCentavos);
    // Diário com data de término: gasto previsto = valor diário × dias do período REAL da campanha
    // (do início informado — ou de hoje, quando a campanha começa agora — até o término), nunca o mês.
    if (dataFim) {
      const inicio = dataInicio ? new Date(`${dataInicio}T00:00:00`) : new Date(new Date().toDateString());
      const fim = new Date(`${dataFim}T00:00:00`);
      const dias = Math.max(1, Math.round((fim.getTime() - inicio.getTime()) / 86_400_000) + 1);
      return `${reais(valorCentavos * dias)} em ${dias} dia${dias !== 1 ? "s" : ""} (${reais(valorCentavos)}/dia)`;
    }
    return `${reais(valorCentavos)}/dia, sem data de término (~${reais(valorCentavos * 30)} a cada 30 dias)`;
  }

  function podeAvancarDe(passo: number): boolean {
    if (passo === 1) return publicoEfetivo.localizacoes.length > 0;
    if (passo === 2) {
      if (!valorCentavos) return false;
      if (tipoOrcamento === "vitalicio") return !!dataInicio && !!dataFim && dataFim >= dataInicio;
      return true;
    }
    if (passo === 3) {
      if (usarPostExistente) return !!postSelecionadoId && (!modelo.exigeLink || !!link.trim());
      if (imagens.length === 0) return false;
      if (!mensagem.trim()) return false;
      if (modelo.exigeLink && !link.trim()) return false;
      if (modelo.exigeFormulario && !leadGenFormId.trim()) return false;
      return true;
    }
    return true;
  }

  async function publicar() {
    // Trava contra clique duplo: uma segunda chamada criaria a campanha duas vezes na Meta.
    if (!nomeCampanha.trim() || publicandoRef.current) return;
    publicandoRef.current = true;
    setPublicando(true);
    setErro(null);

    let resposta: Response;
    let corpo: { erro?: string } = {};
    try {
      resposta = await enviarCampanha();
      corpo = await resposta.json().catch(() => ({}));
    } catch {
      publicandoRef.current = false;
      setPublicando(false);
      setErro("Sem resposta do servidor. Antes de tentar de novo, confira em Campanhas se ela já foi criada.");
      return;
    }
    if (resposta.ok) {
      // Mantém o botão travado até a navegação acontecer.
      router.push(`/campanhas/conta/${contaId}`);
      return;
    }
    publicandoRef.current = false;
    setPublicando(false);
    setErro(
      corpo.erro ||
        (resposta.status === 413
          ? "As imagens são grandes demais. Use arquivos menores (até ~1 MB cada)."
          : resposta.status === 504
            ? "A Meta demorou demais pra responder. Confira em Campanhas se ela foi criada antes de tentar de novo."
            : "Falha ao publicar a campanha.")
    );
  }

  function enviarCampanha() {
    return fetch("/api/campanhas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contaId,
        tipoModelo: modelo.tipo,
        nomeCampanha: nomeCampanha.trim(),
        publico: publicoEfetivo,
        publicoId: modoPublico === "salvo" ? publicoSalvoId : undefined,
        posicionamento: delivery ? "stories" : undefined,
        tambemNoFacebook: tambemNoFacebook || undefined,
        ignorarTeto: ignorarTeto || undefined,
        orcamento: {
          tipo: tipoOrcamento,
          valorCentavos,
          dataInicio: dataInicio || undefined,
          dataFim: dataFim || undefined,
        },
        criativo: {
          usarPostExistente,
          postSelecionadoId: usarPostExistente ? postSelecionadoId : undefined,
          mensagem,
          titulo: titulo || undefined,
          imagensBase64: usarPostExistente ? undefined : imagens,
          link: modelo.exigeLink ? link : undefined,
          callToAction: modelo.exigeLink ? callToAction : undefined,
          leadGenFormId: modelo.exigeFormulario ? leadGenFormId : undefined,
        },
      }),
    });
  }

  function adicionarImagens(arquivos: FileList) {
    Array.from(arquivos).forEach((arquivo) => {
      const leitor = new FileReader();
      leitor.onload = () => {
        const resultado = leitor.result as string;
        setImagens((atual) => [...atual, resultado.split(",")[1]]); // remove o prefixo "data:image/...;base64,"
      };
      leitor.readAsDataURL(arquivo);
    });
  }

  function removerImagem(indice: number) {
    setImagens((atual) => atual.filter((_, i) => i !== indice));
  }

  return (
    <div className="mt-6">
      {valoresIniciais && (
        <div className="mb-4 rounded-lg border border-accent/30 bg-accent/10 px-4 py-2.5 text-xs text-accent-strong">
          Duplicando campanha: público e orçamento reaproveitados. Falta só o criativo novo.
        </div>
      )}

      {/* Desktop: os 4 passos lado a lado. No celular isso não cabe (nomes longos + 4 pílulas) —
          vira uma barra de progresso compacta com só o passo atual escrito por extenso. */}
      <div className="mb-6 hidden items-center gap-2 sm:flex">
        {ETAPAS.map((nome, indice) => (
          <div key={nome} className="flex items-center gap-2">
            <span
              className={
                etapa === indice + 1
                  ? "rounded-full bg-accent px-3 py-1 text-xs font-semibold text-on-accent"
                  : etapa > indice + 1
                    ? "rounded-full bg-ok/20 px-3 py-1 text-xs font-semibold text-ok"
                    : "rounded-full bg-white/[0.05] px-3 py-1 text-xs font-medium text-neutral-500"
              }
            >
              {indice + 1}. {nome}
            </span>
            {indice < ETAPAS.length - 1 && <span className="text-neutral-700">-</span>}
          </div>
        ))}
      </div>

      <div className="mb-6 sm:hidden">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-neutral-200">
            Passo {etapa} de {ETAPAS.length}: {ETAPAS[etapa - 1]}
          </span>
        </div>
        <div className="mt-2 flex gap-1.5">
          {ETAPAS.map((nome, indice) => (
            <div
              key={nome}
              className={
                indice + 1 <= etapa ? "h-1.5 flex-1 rounded-full bg-accent" : "h-1.5 flex-1 rounded-full bg-white/10"
              }
            />
          ))}
        </div>
      </div>

      <div className="cartao-vidro p-6">
        {etapa === 1 && (
          <div className="flex flex-col gap-4">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setModoPublico("salvo")}
                className={`flex-1 rounded-lg border px-3 py-2 text-xs font-semibold ${modoPublico === "salvo" ? "border-accent bg-accent/10 text-accent-strong" : "border-white/10 text-neutral-400"}`}
              >
                Usar público salvo
              </button>
              <button
                type="button"
                onClick={() => setModoPublico("novo")}
                className={`flex-1 rounded-lg border px-3 py-2 text-xs font-semibold ${modoPublico === "novo" ? "border-accent bg-accent/10 text-accent-strong" : "border-white/10 text-neutral-400"}`}
              >
                Montar novo agora
              </button>
            </div>

            {modoPublico === "salvo" ? (
              publicosSalvos.length === 0 ? (
                <p className="text-xs text-neutral-500">
                  Nenhum público salvo pra {clienteNome} ainda. Monte um novo abaixo.
                </p>
              ) : (
                <select
                  value={publicoSalvoId}
                  onChange={(e) => setPublicoSalvoId(e.target.value)}
                  className="h-10 w-full rounded-lg border border-white/14 bg-ink-850 px-3 text-sm text-neutral-100"
                >
                  <option value="">Selecione…</option>
                  {publicosSalvos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
                </select>
              )
            ) : (
              <div className="flex flex-col gap-4">
                <ConstrutorDePublico valor={publicoNovo} onChange={setPublicoNovo} />
                {clienteId && (
                  <div className="flex flex-col gap-2 rounded-lg border border-white/10 bg-white/[0.02] p-4">
                    <p className="text-sm font-medium text-neutral-200">Salvar esse público pra reaproveitar depois</p>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        type="text"
                        value={nomePublicoParaSalvar}
                        onChange={(e) => setNomePublicoParaSalvar(e.target.value)}
                        placeholder="Nome do público (ex: Mulheres 25-40 Araçatuba)"
                        className="h-10 flex-1 rounded-lg border border-white/14 bg-ink-850 px-3 text-sm text-neutral-100"
                      />
                      <button
                        type="button"
                        onClick={salvarPublicoAtual}
                        disabled={!nomePublicoParaSalvar.trim() || salvandoPublico}
                        className="h-10 rounded-lg border border-accent bg-accent/10 px-4 text-xs font-semibold text-accent-strong disabled:opacity-40"
                      >
                        {salvandoPublico ? "Salvando…" : "Salvar público"}
                      </button>
                    </div>
                    {publicoSalvoFeedback && <p className="text-xs text-neutral-400">{publicoSalvoFeedback}</p>}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {etapa === 2 && (
          <div className="flex flex-col gap-4">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setTipoOrcamento("diario")}
                className={`flex-1 rounded-lg border px-3 py-2 text-xs font-semibold ${tipoOrcamento === "diario" ? "border-accent bg-accent/10 text-accent-strong" : "border-white/10 text-neutral-400"}`}
              >
                Diário
              </button>
              <button
                type="button"
                onClick={() => setTipoOrcamento("vitalicio")}
                className={`flex-1 rounded-lg border px-3 py-2 text-xs font-semibold ${tipoOrcamento === "vitalicio" ? "border-accent bg-accent/10 text-accent-strong" : "border-white/10 text-neutral-400"}`}
              >
                Vitalício
              </button>
            </div>

            <div>
              <label className="text-xs font-semibold text-neutral-400">
                Valor {tipoOrcamento === "diario" ? "por dia" : "total"} (R$)
              </label>
              <input
                value={valorReais}
                onChange={(e) => setValorReais(e.target.value)}
                placeholder="50,00"
                className="mt-1 h-10 w-full rounded-lg border border-white/14 bg-ink-850 px-3 text-sm text-neutral-100"
              />
            </div>

            {tipoOrcamento === "vitalicio" ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-neutral-400">Início</label>
                  <input
                    type="date"
                    value={dataInicio}
                    onChange={(e) => setDataInicio(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-white/14 bg-ink-850 px-3 text-sm text-neutral-100"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-neutral-400">Fim</label>
                  <input
                    type="date"
                    value={dataFim}
                    onChange={(e) => setDataFim(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-white/14 bg-ink-850 px-3 text-sm text-neutral-100"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="text-xs font-semibold text-neutral-400">Data de término (opcional)</label>
                <input
                  type="date"
                  value={dataFim}
                  onChange={(e) => setDataFim(e.target.value)}
                  placeholder="Sem data = contínuo até eu pausar"
                  className="mt-1 h-10 w-full rounded-lg border border-white/14 bg-ink-850 px-3 text-sm text-neutral-100"
                />
              </div>
            )}

            <div className="rounded-lg border border-white/10 bg-white/[0.02] px-4 py-3 text-sm">
              <span className="text-neutral-400">Orçamento previsto: </span>
              <span className="font-semibold text-neutral-100">{orcamentoPrevisto()}</span>
            </div>
            {avisoTeto}
          </div>
        )}

        {etapa === 3 && (
          <div className="flex flex-col gap-4">
            {(modelo.permiteUsarPostExistente || modelo.exigeLink) && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setUsarPostExistente(true)}
                  className={`flex-1 rounded-lg border px-3 py-2 text-xs font-semibold ${usarPostExistente ? "border-accent bg-accent/10 text-accent-strong" : "border-white/10 text-neutral-400"}`}
                >
                  {modelo.exigeLink ? "Usar post/Reel que já existe" : "Usar publicação existente"}
                </button>
                <button
                  type="button"
                  onClick={() => setUsarPostExistente(false)}
                  className={`flex-1 rounded-lg border px-3 py-2 text-xs font-semibold ${!usarPostExistente ? "border-accent bg-accent/10 text-accent-strong" : "border-white/10 text-neutral-400"}`}
                >
                  {modelo.exigeLink ? "Subir arte nova" : "Criar novo"}
                </button>
              </div>
            )}

            <label className="flex items-start gap-2.5 rounded-lg border border-white/10 bg-white/[0.02] px-3.5 py-3">
              <input
                type="checkbox"
                checked={tambemNoFacebook}
                onChange={(e) => setTambemNoFacebook(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-accent"
              />
              <span>
                <span className="block text-sm font-medium text-neutral-200">Também publicar no Facebook</span>
                <span className="block text-[11.5px] leading-snug text-neutral-500">
                  Foto e carrossel: só no feed. Vídeo (Reels): feed e Reels, no Facebook e no Instagram.
                  {usarPostExistente && " Para publicação existente, ela precisa ter sido replicada na Página (cross-post)."}
                </span>
              </span>
            </label>

            {usarPostExistente ? (
              <div className="flex flex-col gap-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <label className="text-xs font-semibold text-neutral-400">Buscar por mês</label>
                    <select
                      value={mesPosts}
                      onChange={(e) => {
                        setMesPosts(e.target.value);
                        setLinkPost("");
                        carregarPosts({ mes: e.target.value || undefined });
                      }}
                      className="mt-1 h-9 w-full rounded-lg border border-white/14 bg-ink-850 px-2.5 text-sm text-neutral-100"
                    >
                      <option value="">Mais recentes</option>
                      {opcoesMes.map((o) => (
                        <option key={o.valor} value={o.valor}>
                          {o.nome}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-neutral-400">Ou cole o link da publicação</label>
                    <div className="mt-1 flex gap-2">
                      <input
                        value={linkPost}
                        onChange={(e) => setLinkPost(e.target.value)}
                        placeholder="https://www.instagram.com/p/…"
                        className="h-9 min-w-0 flex-1 rounded-lg border border-white/14 bg-ink-850 px-2.5 text-sm text-neutral-100"
                      />
                      <button
                        type="button"
                        disabled={!linkPost.trim() || carregandoPosts}
                        onClick={() => {
                          setMesPosts("");
                          carregarPosts({ link: linkPost.trim() });
                        }}
                        className="h-9 shrink-0 rounded-lg bg-white/[0.08] px-3 text-xs font-semibold text-neutral-100 hover:bg-white/15 disabled:opacity-40"
                      >
                        Buscar
                      </button>
                    </div>
                  </div>
                </div>
                {erroPosts && <p className="text-xs text-danger">{erroPosts}</p>}
                {carregandoPosts && posts.length === 0 ? (
                  <p className="text-xs text-neutral-500">Carregando publicações…</p>
                ) : posts.length === 0 ? (
                  <p className="text-xs text-neutral-500">Nenhuma publicação encontrada {mesPosts ? "nesse mês" : "nessa conta"}.</p>
                ) : (
                  <>
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {posts.map((post) => {
                        const [uso] = usosDoPost(usos, post);
                        return (
                        <button
                          key={post.id}
                          type="button"
                          onClick={() => setPostSelecionadoId(post.id)}
                          title={post.caption?.slice(0, 120)}
                          className={`relative aspect-square overflow-hidden rounded-lg border-2 ${postSelecionadoId === post.id ? "border-accent" : "border-transparent"}`}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={post.thumbnail_url || post.media_url} alt="" className="h-full w-full object-cover" />
                          {post.timestamp && (
                            <span className="absolute bottom-0 left-0 right-0 bg-black/60 px-1 py-0.5 text-center text-[10px] font-semibold text-on-accent">
                              {new Date(post.timestamp).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" })}
                            </span>
                          )}
                          {uso && (
                            <span className="absolute left-1 top-1 rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-semibold text-on-accent">
                              {uso.noAr ? "No ar" : "Já usado"}
                            </span>
                          )}
                        </button>
                        );
                      })}
                    </div>
                    {avisoDoPost && (
                      // Acompanha a rolagem: a lista de posts é comprida e o aviso precisa ser visto na hora da escolha.
                      <p role="status" className="sticky bottom-24 z-10 rounded-lg border border-amber-500/40 bg-ink-900 px-3 py-2.5 text-[13px] text-warn shadow-lg sm:bottom-4">
                        {avisoDoPost}
                      </p>
                    )}
                    {proximoPosts && (
                      <button
                        type="button"
                        disabled={carregandoPosts}
                        onClick={() => carregarPosts({ mes: mesPosts || undefined, depois: proximoPosts }, true)}
                        className="self-start rounded-lg border border-white/14 px-3 py-1.5 text-xs font-medium text-neutral-300 hover:bg-white/[0.04] disabled:opacity-40"
                      >
                        {carregandoPosts ? "Carregando…" : "Carregar mais publicações"}
                      </button>
                    )}
                  </>
                )}
                {modelo.exigeLink && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="text-xs font-semibold text-neutral-400">URL de destino</label>
                      <input
                        value={link}
                        onChange={(e) => setLink(e.target.value)}
                        placeholder="https://…"
                        className="mt-1 h-10 w-full rounded-lg border border-white/14 bg-ink-850 px-3 text-sm text-neutral-100"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-neutral-400">Botão</label>
                      <select
                        value={callToAction}
                        onChange={(e) => setCallToAction(e.target.value)}
                        className="mt-1 h-10 w-full rounded-lg border border-white/14 bg-ink-850 px-3 text-sm text-neutral-100"
                      >
                        <option value="LEARN_MORE">Saiba mais</option>
                        <option value="ORDER_NOW">Peça agora</option>
                        <option value="SHOP_NOW">Comprar agora</option>
                        <option value="SIGN_UP">Cadastre-se</option>
                        <option value="CONTACT_US">Fale conosco</option>
                      </select>
                    </div>
                    <p className="text-[11.5px] leading-snug text-neutral-500 sm:col-span-2">
                      Dica: escolha um Reel ou post vertical (9:16) — nos Stories, post quadrado fica cortado. A Meta
                      pode recusar o botão em alguns posts; se recusar, aparece o motivo e nada é criado.
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <>
                {(
                  <>
                    <div className="cartao-vidro-interno px-4 py-3.5 text-xs leading-relaxed text-neutral-400">
                      <p className="font-semibold text-neutral-300">
                        Campanha → Conjunto de Anúncios → Anúncio
                      </p>
                      <p className="mt-1.5">
                        Cada imagem que você adicionar aqui vira um <strong className="text-neutral-300">Anúncio</strong> separado,
                        mas todos dentro do <strong className="text-neutral-300">mesmo Conjunto de Anúncios</strong> desta
                        campanha — nunca um conjunto novo por imagem. É assim que a Meta testa sozinha
                        qual variação funciona melhor e direciona mais verba pra ela. Separar em
                        conjuntos diferentes divide o público/orçamento à toa e atrapalha esse teste.
                      </p>
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-neutral-400">
                        Imagens {imagens.length > 0 && `(${imagens.length} ${imagens.length > 1 ? "variações" : "variação"} = ${imagens.length} anúncio${imagens.length > 1 ? "s" : ""})`}
                      </label>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        onChange={(e) => e.target.files && adicionarImagens(e.target.files)}
                        className="mt-1 block w-full text-xs text-neutral-400"
                      />
                      <p className="mt-1 text-xs text-neutral-500">
                        Pode selecionar várias de uma vez — inclusive as variações que o Meta AI sugere.
                      </p>

                      {imagens.length > 0 && (
                        <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6">
                          {imagens.map((imagem, indice) => (
                            <div key={indice} className="group relative aspect-square overflow-hidden rounded-lg border border-white/10">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={`data:image/jpeg;base64,${imagem}`}
                                alt=""
                                className="h-full w-full object-cover"
                              />
                              <button
                                type="button"
                                onClick={() => removerImagem(indice)}
                                aria-label="Remover imagem"
                                className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-[11px] font-bold text-on-accent"
                              >
                                ×
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-neutral-400">Texto do anúncio</label>
                      <textarea
                        value={mensagem}
                        onChange={(e) => setMensagem(e.target.value)}
                        rows={3}
                        className="mt-1 w-full rounded-lg border border-white/14 bg-ink-850 px-3 py-2 text-sm text-neutral-100"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-neutral-400">Título (opcional)</label>
                      <input
                        value={titulo}
                        onChange={(e) => setTitulo(e.target.value)}
                        className="mt-1 h-10 w-full rounded-lg border border-white/14 bg-ink-850 px-3 text-sm text-neutral-100"
                      />
                    </div>
                  </>
                )}

                {delivery && (
                  <p className="rounded-lg border border-white/10 bg-white/[0.03] p-3 text-xs text-neutral-300">
                    Campanha de delivery: aparece só nos <strong>Stories</strong> do Instagram. Use imagem vertical
                    (9:16, ex.: 1080×1920) pra não cortar.
                  </p>
                )}

                {modelo.exigeLink && (
                  <>
                    <div>
                      <label className="text-xs font-semibold text-neutral-400">URL de destino</label>
                      <input
                        value={link}
                        onChange={(e) => setLink(e.target.value)}
                        placeholder="https://…"
                        className="mt-1 h-10 w-full rounded-lg border border-white/14 bg-ink-850 px-3 text-sm text-neutral-100"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-neutral-400">Botão</label>
                        <select
                          value={callToAction}
                          onChange={(e) => setCallToAction(e.target.value)}
                          className="mt-1 h-10 w-full rounded-lg border border-white/14 bg-ink-850 px-3 text-sm text-neutral-100"
                        >
                          <option value="LEARN_MORE">Saiba mais</option>
                          <option value="ORDER_NOW">Peça agora</option>
                          <option value="SHOP_NOW">Comprar agora</option>
                          <option value="SIGN_UP">Cadastre-se</option>
                          <option value="CONTACT_US">Fale conosco</option>
                        </select>

                    </div>
                  </>
                )}

                {modelo.exigeFormulario && (
                  <div>
                    <label className="text-xs font-semibold text-neutral-400">
                      ID do formulário de Leads (já criado no Meta Business Suite)
                    </label>
                    <input
                      value={leadGenFormId}
                      onChange={(e) => setLeadGenFormId(e.target.value)}
                      className="mt-1 h-10 w-full rounded-lg border border-white/14 bg-ink-850 px-3 text-sm text-neutral-100"
                    />
                    <p className="mt-1 text-xs text-neutral-500">
                      Pega em Meta Business Suite → Biblioteca de Formulários.
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {etapa === 4 && (
          <div className="flex flex-col gap-4">
            {avisoDoPost && <p className="rounded-lg bg-amber-500/10 px-3 py-2.5 text-[13px] text-warn">{avisoDoPost}</p>}
            <div>
              <label className="text-xs font-semibold text-neutral-400">Nome da campanha</label>
              <input
                value={nomeCampanha}
                onChange={(e) => setNomeCampanha(e.target.value)}
                placeholder={`${clienteNome} - ${modelo.nomeExibicao}`}
                className="mt-1 h-10 w-full rounded-lg border border-white/14 bg-ink-850 px-3 text-sm text-neutral-100"
              />
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border border-white/10 bg-white/[0.02] px-4 py-3 text-xs">
              <dt className="text-neutral-500">Objetivo</dt>
              <dd className="text-neutral-200">{modelo.nomeExibicao}</dd>
              <dt className="text-neutral-500">Localizações</dt>
              <dd className="text-neutral-200">{publicoEfetivo.localizacoes.length}</dd>
              <dt className="text-neutral-500">Plataforma</dt>
              <dd className="text-neutral-200">{tambemNoFacebook ? "Instagram + Facebook" : "Instagram"}</dd>
              <dt className="text-neutral-500">Criativo</dt>
              <dd className="text-neutral-200">
                {usarPostExistente
                  ? "1 anúncio (publicação existente)"
                  : `${imagens.length} anúncio${imagens.length > 1 ? "s" : ""} (${imagens.length} ${imagens.length > 1 ? "variações" : "variação"} de imagem), mesmo conjunto`}
              </dd>
              <dt className="text-neutral-500">Orçamento</dt>
              <dd className="text-neutral-200">
                {tipoOrcamento === "diario" ? "Diário" : "Vitalício"}: {orcamentoPrevisto()}
              </dd>
            </dl>

            <p className="text-xs text-neutral-500">
              A campanha entra <strong className="text-neutral-300">ativa</strong> ao publicar.
              Acompanhe e pause a qualquer momento no painel de Campanhas.
            </p>

            {avisoTeto}
            {precisaWhats && (
              <div className="rounded-lg border border-white/10 bg-white/[0.03] px-4 py-3">
                <p className="text-sm font-semibold text-neutral-100">WhatsApp da unidade</p>
                <p className="mt-0.5 text-xs text-neutral-400">
                  É o número que abre quando a pessoa toca no botão do anúncio: a conversa chega nele.
                </p>
                {whatsLink && !editandoWhats ? (
                  <div className="mt-2 flex items-center justify-between gap-3">
                    <span className="truncate text-sm font-semibold text-ok">{whatsLink.replace(/^https?:\/\/wa\.me\/\+?/, "+")}</span>
                    <button type="button" onClick={() => setEditandoWhats(true)} className="shrink-0 text-xs font-semibold text-accent-strong">
                      Alterar
                    </button>
                  </div>
                ) : (
                  <div className="mt-2 flex gap-2">
                    <input
                      type="tel"
                      inputMode="tel"
                      value={whatsDigitado}
                      onChange={(e) => setWhatsDigitado(e.target.value)}
                      placeholder="(16) 99739-7939"
                      aria-label="Número do WhatsApp da unidade, com DDD"
                      className="h-10 min-w-0 flex-1 rounded-lg border border-white/14 bg-ink-850 px-3 text-sm text-neutral-100"
                    />
                    <button
                      type="button"
                      onClick={salvarWhats}
                      disabled={salvandoWhats || whatsDigitado.replace(/\D/g, "").length < 10}
                      className="h-10 shrink-0 rounded-lg bg-accent px-4 text-sm font-semibold text-on-accent disabled:opacity-50"
                    >
                      {salvandoWhats ? "Salvando…" : "Salvar"}
                    </button>
                  </div>
                )}
                {erroWhats && <p className="mt-1.5 text-xs text-danger">{erroWhats}</p>}
              </div>
            )}
            {erro && (
              <div className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-2.5 text-sm text-danger">
                {erro}
              </div>
            )}

            <button
              onClick={publicar}
              disabled={publicando || !nomeCampanha.trim() || (!!teto?.estoura && !ignorarTeto) || (precisaWhats && !whatsLink)}
              className="h-11 rounded-lg bg-accent text-sm font-bold text-on-accent hover:bg-accent-strong disabled:opacity-50"
            >
              {publicando ? "Publicando…" : "Publicar campanha"}
            </button>
          </div>
        )}
      </div>

      <div className="mt-4 flex justify-between">
        <button
          onClick={() => setEtapa((e) => Math.max(1, e - 1))}
          disabled={etapa === 1}
          className="rounded-lg border border-white/10 px-4 py-2 text-sm font-medium text-neutral-400 hover:text-neutral-200 disabled:opacity-30"
        >
          Voltar
        </button>
        {etapa < 4 && (
          <button
            onClick={() => setEtapa((e) => Math.min(4, e + 1))}
            disabled={!podeAvancarDe(etapa)}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-strong disabled:opacity-40"
          >
            Continuar
          </button>
        )}
      </div>
    </div>
  );
}
