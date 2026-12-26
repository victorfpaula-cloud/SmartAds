"use client";

import { useCallback, useEffect, useState } from "react";
import Janela from "@/components/Janela";
import { useConfirmar } from "@/components/useConfirmar";
import { pedir } from "@/lib/pedir";

interface Empresa { id: string; nome: string; tipo: string }
interface Usuario {
  id: string; email: string; nome: string; restrito: boolean; empresas: string[];
  podeEditar: boolean; bloqueado: boolean; ultimoAcesso: string | null;
}

type Metodo = "POST" | "PATCH" | "DELETE";

const campo = "w-full rounded-lg border border-white/14 bg-white/[0.04] px-3 py-2 text-sm outline-none focus:border-accent";
const botao = "rounded-lg border border-white/14 px-3 py-1.5 text-xs font-medium text-neutral-300 hover:bg-white/[0.04] disabled:opacity-50";

function SeletorEmpresas({ empresas, valor, onChange }: { empresas: Empresa[]; valor: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {empresas.map((e) => {
        const marcado = valor.includes(e.id);
        return (
          <label key={e.id} className={`flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1 text-xs ${marcado ? "border-accent/50 bg-accent/10 text-accent-strong" : "border-white/14 text-neutral-400"}`}>
            <input type="checkbox" className="sr-only" checked={marcado} onChange={() => onChange(marcado ? valor.filter((i) => i !== e.id) : [...valor, e.id])} />
            {e.nome}
          </label>
        );
      })}
    </div>
  );
}

export default function PainelUsuarios({ empresas }: { empresas: Empresa[] }) {
  const [usuarios, setUsuarios] = useState<Usuario[] | null>(null);
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [novo, setNovo] = useState({ nome: "", email: "", senha: "", empresas: [] as string[], podeEditar: false });
  const nomeEmpresa = (id: string) => empresas.find((e) => e.id === id)?.nome ?? "(empresa removida)";

  const carregar = useCallback(async () => {
    const r = await fetch("/api/admin/usuarios");
    const c = await r.json().catch(() => ({}));
    if (!r.ok) return setMsg({ tipo: "erro", texto: c.erro || "Não consegui listar os usuários." });
    setUsuarios(c.usuarios);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  async function chamar(url: string, metodo: Metodo, corpo?: unknown, ok = "Salvo.") {
    setOcupado(true);
    setMsg(null);
    const { erro } = await pedir(url, metodo, corpo);
    setOcupado(false);
    if (erro) { setMsg({ tipo: "erro", texto: erro }); return false; }
    setMsg({ tipo: "ok", texto: ok });
    await carregar();
    return true;
  }

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    if (await chamar("/api/admin/usuarios", "POST", novo, "Usuário criado. Passe o e-mail e a senha pra pessoa.")) {
      setNovo({ nome: "", email: "", senha: "", empresas: [], podeEditar: false });
    }
  }

  const restritos = (usuarios ?? []).filter((u) => u.restrito);

  return (
    <div className="mt-6 space-y-6">
      {msg && (
        <div className={`rounded-xl border px-4 py-2.5 text-sm ${msg.tipo === "ok" ? "border-emerald-500/30 bg-emerald-500/10 text-ok" : "border-danger/30 bg-danger/10 text-danger"}`}>{msg.texto}</div>
      )}

      <form onSubmit={criar} className="cartao-vidro space-y-4 p-5">
        <h2 className="font-display text-base font-bold">Novo acesso limitado</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <input className={campo} placeholder="Nome (ex.: Roberta)" value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} />
          <input className={campo} type="email" required placeholder="E-mail de login" value={novo.email} onChange={(e) => setNovo({ ...novo, email: e.target.value })} />
          <input className={campo} type="text" required minLength={8} placeholder="Senha provisória (8+)" value={novo.senha} onChange={(e) => setNovo({ ...novo, senha: e.target.value })} />
        </div>
        <div>
          <p className="mb-2 text-xs font-medium text-neutral-400">Pode ver:</p>
          <SeletorEmpresas empresas={empresas} valor={novo.empresas} onChange={(v) => setNovo({ ...novo, empresas: v })} />
        </div>
        <label className="flex items-center gap-2 text-xs text-neutral-300">
          <input type="checkbox" checked={novo.podeEditar} onChange={(e) => setNovo({ ...novo, podeEditar: e.target.checked })} />
          Pode também criar/pausar campanhas e alterar configurações (desmarcado = só consulta)
        </label>
        <button disabled={ocupado || novo.empresas.length === 0} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-strong disabled:opacity-50">
          Criar acesso
        </button>
      </form>

      <section className="space-y-3">
        <h2 className="font-display text-base font-bold">Acessos criados</h2>
        {usuarios === null ? (
          <p className="text-sm text-neutral-500">Carregando…</p>
        ) : restritos.length === 0 ? (
          <p className="text-sm text-neutral-500">Nenhum acesso limitado ainda.</p>
        ) : (
          restritos.map((u) => (
            <LinhaUsuario key={u.id} u={u} empresas={empresas} nomeEmpresa={nomeEmpresa} ocupado={ocupado} chamar={chamar} />
          ))
        )}
      </section>
    </div>
  );
}

function LinhaUsuario({ u, empresas, nomeEmpresa, ocupado, chamar }: {
  u: Usuario; empresas: Empresa[]; nomeEmpresa: (id: string) => string; ocupado: boolean;
  chamar: (url: string, metodo: Metodo, corpo?: unknown, ok?: string) => Promise<boolean>;
}) {
  const [editando, setEditando] = useState(false);
  const [sel, setSel] = useState(u.empresas);
  const [trocandoSenha, setTrocandoSenha] = useState(false);
  const { confirmar, janelaDeConfirmar } = useConfirmar();
  const url = `/api/admin/usuarios/${u.id}`;

  return (
    <div className="cartao-vidro space-y-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-sm font-semibold">{u.nome || u.email} {u.bloqueado && <span className="ml-1 rounded-full bg-danger/15 px-2 py-0.5 text-[11px] text-danger">bloqueado</span>}</div>
          <div className="text-xs text-neutral-500">{u.email} · {u.ultimoAcesso ? `último acesso ${new Date(u.ultimoAcesso).toLocaleString("pt-BR")}` : "nunca acessou"}</div>
          <div className="mt-1 text-xs text-neutral-400">Vê: {u.empresas.map(nomeEmpresa).join(", ") || "—"} · {u.podeEditar ? "pode editar" : "só consulta"}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={botao} disabled={ocupado} onClick={() => setEditando(!editando)}>Empresas</button>
          <button className={botao} disabled={ocupado} onClick={() => chamar(url, "PATCH", { podeEditar: !u.podeEditar }, u.podeEditar ? "Agora só consulta." : "Agora pode editar.")}>{u.podeEditar ? "Tirar edição" : "Liberar edição"}</button>
          <button className={botao} disabled={ocupado} onClick={() => setTrocandoSenha(true)}>Nova senha</button>
          <button className={botao} disabled={ocupado} onClick={() => chamar(url, "PATCH", { bloqueado: !u.bloqueado }, u.bloqueado ? "Desbloqueado." : "Bloqueado — não consegue mais entrar.")}>{u.bloqueado ? "Desbloquear" : "Bloquear"}</button>
          <button className={`${botao} text-danger`} disabled={ocupado} onClick={async () => {
            const sim = await confirmar({ titulo: `Apagar o acesso de ${u.nome || u.email}?`, texto: "A pessoa não entra mais no app. Para voltar, é preciso criar outro acesso.", botao: "Apagar", perigo: true });
            if (sim) chamar(url, "DELETE", undefined, "Acesso apagado.");
          }}>Apagar</button>
        </div>
      </div>
      {editando && (
        <div className="space-y-3 border-t border-white/10 pt-3">
          <SeletorEmpresas empresas={empresas} valor={sel} onChange={setSel} />
          <button className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent disabled:opacity-50" disabled={ocupado || sel.length === 0}
            onClick={async () => { if (await chamar(url, "PATCH", { empresas: sel }, "Empresas atualizadas.")) setEditando(false); }}>Salvar empresas</button>
        </div>
      )}
      {trocandoSenha && (
        <JanelaSenha
          nome={u.nome || u.email}
          onFechar={() => setTrocandoSenha(false)}
          onSalvar={(senha) => { setTrocandoSenha(false); chamar(url, "PATCH", { senha }, "Senha alterada."); }}
        />
      )}
      {janelaDeConfirmar}
    </div>
  );
}

function JanelaSenha({ nome, onFechar, onSalvar }: { nome: string; onFechar: () => void; onSalvar: (senha: string) => void }) {
  const [senha, setSenha] = useState("");
  return (
    <Janela titulo="Nova senha" onFechar={onFechar} mexida={senha !== ""}>
      <p className="mt-1 text-sm text-neutral-400">{nome}</p>
      <form className="mt-4 flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (senha.length >= 8) onSalvar(senha); }}>
        <input
          data-foco
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          aria-label="Nova senha, com 8 caracteres ou mais"
          placeholder="8 caracteres ou mais"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          className="h-12 w-full rounded-xl border border-white/14 bg-ink-850 px-3.5 text-base text-neutral-100 outline-none focus:border-accent"
        />
        <button disabled={senha.length < 8} className="h-12 rounded-xl bg-accent text-[15px] font-semibold text-on-accent hover:bg-accent-strong disabled:opacity-40">
          Trocar a senha
        </button>
      </form>
    </Janela>
  );
}
