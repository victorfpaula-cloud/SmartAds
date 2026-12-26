/** Banco de mentira para os testes: tabelas em memória com os filtros que o app usa. Não é um arquivo de
 * teste (não termina em .test.ts). */
type Linha = Record<string, any>;
export function bancoFalso(
  tabelas: Record<string, Linha[]>,
  aoGravar?: (tabela: string) => void | Promise<void>,
  /** Campos que não podem se repetir, por tabela: gravar repetido devolve o erro do Postgres. */
  unicos: Record<string, string[]> = {}
) {
  const gravacoes: Array<{ tabela: string; op: string; valores: unknown }> = [];
  const ler = (l: Linha, campo: string) => campo.split(".").reduce<any>((o, k) => o?.[k], l);
  function from(tabela: string) {
    const filtros: Array<(l: Linha) => boolean> = [];
    let op = "select", valores: any = null, devolve = false, um = false, limite = Infinity;
    const ordens: Array<[string, boolean]> = [];
    const executar = async () => {
      if (op !== "select") await aoGravar?.(tabela);
      const todas = (tabelas[tabela] ??= []);
      let achadas = todas.filter((l) => filtros.every((f) => f(l)));
      if (op !== "select") gravacoes.push({ tabela, op, valores });
      const campos = op === "insert" ? unicos[tabela] : undefined;
      if (campos && [].concat(valores).some((v: Linha) => todas.some((l) => campos.every((c) => l[c] === v[c])))) {
        return { data: null, error: { code: "23505", message: "linha repetida" } };
      }
      if (op === "update") achadas.forEach((l) => Object.assign(l, valores));
      if (op === "delete") tabelas[tabela] = todas.filter((l) => !achadas.includes(l));
      if (op === "insert" || op === "upsert") {
        achadas = [].concat(valores).map((v: Linha) => {
          const ja = op === "upsert" ? todas.find((l) => l.conta_id === v.conta_id) : undefined;
          return ja ? Object.assign(ja, v) : (todas.push({ ...v }), v);
        });
      }
      for (const [campo, asc] of ordens.reverse()) {
        achadas = [...achadas].sort((a, b) => String(ler(a, campo)).localeCompare(String(ler(b, campo))) * (asc ? 1 : -1));
      }
      achadas = achadas.slice(0, limite);
      const data = op === "select" || devolve ? (um ? (achadas[0] ?? null) : achadas.map((l) => ({ ...l }))) : null;
      return { data, error: null };
    };
    const filtro = (f: (l: Linha) => boolean) => (filtros.push(f), q);
    const q: any = {
      select: () => ((devolve = true), q),
      insert: (v: unknown) => ((op = "insert"), (valores = v), q),
      upsert: (v: unknown) => ((op = "upsert"), (valores = v), q),
      update: (v: unknown) => ((op = "update"), (valores = v), q),
      delete: () => ((op = "delete"), q),
      eq: (c: string, v: unknown) => filtro((l) => ler(l, c) === v),
      is: (c: string, v: unknown) => filtro((l) => (ler(l, c) ?? null) === v),
      in: (c: string, v: unknown[]) => filtro((l) => v.includes(ler(l, c))),
      gte: (c: string, v: any) => filtro((l) => ler(l, c) != null && ler(l, c) >= v),
      lt: (c: string, v: any) => filtro((l) => ler(l, c) != null && ler(l, c) < v),
      not: (c: string, _is: string, v: unknown) => filtro((l) => (ler(l, c) ?? null) !== v),
      order: (c: string, o?: { ascending?: boolean }) => (ordens.push([c, o?.ascending !== false]), q),
      limit: (n: number) => ((limite = n), q),
      maybeSingle: () => ((um = true), q),
      single: () => ((um = true), q),
      then: (ok: (v: unknown) => unknown, erro?: (e: unknown) => unknown) => executar().then(ok, erro),
    };
    return q;
  }
  return { from, gravacoes, tabelas };
}
