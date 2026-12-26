import { criarClienteAdmin } from "@/lib/supabase/admin";
import { listarStoriesAtivosInstagram } from "@/lib/meta/api";
import { diaEmSaoPaulo } from "@/lib/tempoSaoPaulo";
import { mapearEmLotes } from "@/lib/lotes";

/** Roda às 6h20 e depois de 3 em 3 horas, das 9h às 23h50 de SP (ver /api/cron/stories e vercel.json) — a
 * Meta só expõe stories ATIVOS (postados nas últimas 24h), sem histórico nenhum, então cada rodada
 * grava em smartads_stories_vistos os que ainda estão no ar. A rodada de perto da meia-noite pega
 * praticamente tudo que foi postado no dia (cada story dura exatamente 24h); a do meio-dia existe
 * pra reduzir a janela de um story que foi postado e apagado pela própria unidade ANTES da Meta
 * conseguir contar ele numa única passada por dia; com rodadas de 3 em 3 horas o número de "stories
 * hoje" também fica no máximo 3h defasado. O dia gravado vem do timestamp de CRIAÇÃO do
 * story (não de quando o cron rodou), e o id como chave primária evita contar o mesmo story duas
 * vezes caso as duas rodadas (ou um reprocessamento) vejam o mesmo story ainda ativo. Escopado só
 * pra unidades de franquia — mesmo recorte de obterRelatorioPostagens. Processa as contas em lotes
 * (mapearEmLotes) em vez de uma por uma — corta o tempo total sem arriscar estourar rate limit da
 * Meta quando o catálogo de clientes crescer. */
export async function coletarStoriesAtivos(): Promise<{ contasVerificadas: number; storiesRegistrados: number; contasComErro: string[] }> {
  const supabase = criarClienteAdmin();
  const { data: clientes } = await supabase
    .from("smartads_clientes")
    .select("id, smartads_empresas!inner(tipo), smartads_contas_meta(*)")
    .eq("ativo", true)
    .eq("smartads_empresas.tipo", "franquia");

  // Duas contas podem apontar pro MESMO Instagram (ex.: Principal e Expansão): lê uma vez só, senão o
  // story é gravado na primeira e a segunda conta fica sem nada (o Radar junta as duas na leitura).
  const igsVistos = new Set<string>();
  const contas = (clientes ?? [])
    .flatMap((cliente: any) =>
      (cliente.smartads_contas_meta as any[]).filter((conta) => conta.ativo && conta.instagram_business_id)
    )
    .filter((conta: any) => {
      if (igsVistos.has(conta.instagram_business_id)) return false;
      igsVistos.add(conta.instagram_business_id);
      return true;
    });

  // Contas em que a Meta recusou/falhou a leitura dos stories: antes isso virava "0 stories" sem
  // aviso nenhum; agora aparece no log e na resposta do cron.
  const contasComErro: string[] = [];

  const registradosPorConta = await mapearEmLotes(contas, async (conta) => {
    let stories;
    try {
      stories = await listarStoriesAtivosInstagram(conta.instagram_business_id);
    } catch (erro) {
      const nome = conta.instagram_username || conta.nome_exibicao || conta.id;
      contasComErro.push(`${nome}: ${erro instanceof Error ? erro.message.slice(0, 160) : "erro"}`);
      console.error("[stories] falha ao ler stories de", nome, erro);
      return 0;
    }
    if (stories.length === 0) return 0;

    const linhas = stories.map((story) => ({
      id: story.id,
      conta_id: conta.id,
      dia: diaEmSaoPaulo(story.timestamp),
    }));

    // ignoreDuplicates: um story visto em rodadas anteriores não é regravado nem conta de novo —
    // o id (chave primária) já garante isso no banco, aqui só evita erro de conflito na chamada.
    const { error } = await supabase
      .from("smartads_stories_vistos")
      .upsert(linhas, { onConflict: "id", ignoreDuplicates: true });
    return error ? 0 : linhas.length;
  });

  const storiesRegistrados = registradosPorConta.reduce((soma, n) => soma + n, 0);
  return { contasVerificadas: contas.length, storiesRegistrados, contasComErro };
}
