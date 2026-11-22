'use client'
import { useEffect, useMemo, useState } from 'react'
import { fecharFora } from '@/lib/fecharModal'
import { formatarEntradaMoeda, parseMoeda, moedaParaCampo } from '@/lib/moeda'
import { toast } from '@/lib/toast'
import {
  MetaAno, metaVazia, distribuirAnual, totalAno, metaIntervalo,
  intervaloMes, intervaloTrimestre, intervaloAno, intervaloSemana,
  realizadoNoIntervalo, progresso, dataDoGanho, NegocioMeta, Progresso,
  CORES_SITUACAO, MESES_CURTO, MESES_LONGO,
} from '@/lib/metas'
import { normalizaMetasSemana, type MetasSemana } from '@/lib/painelClinica'
import { useT } from './Idioma'

// META DE VENDAS — o painel que responde "quanto falta para bater o mês?".
//
// A meta é definida pelo admin (12 meses, ver lib/metas) e o REALIZADO vem
// sozinho: toda oportunidade marcada como ganha no CRM entra aqui, no mês em que
// foi fechada. Ninguém digita realizado — número derivado que vira registro é
// número que dessincroniza.

const brl = (v: number) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
const brlExato = (v: number) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dataCurta = (iso: string) => { const d = new Date(iso); return isNaN(d.getTime()) ? '' : `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}` }

// METAS DA SEMANA (quantidade): consultas novas, retornos e comparecimentos.
// Moram aqui porque é aqui que o admin define meta; o acompanhamento fica no
// Painel do CRM (lib/painelClinica). Plano aprovado pelo dono em 13/11/2026.
const CAMPOS_SEMANA = [['consultasNovas', 'pc.consultas-novas'], ['retornos', 'pc.retornos'], ['comparecimentos', 'pc.comparecimentos']] as const
// Desde 22/11/2026 o cartão também guarda a meta de consultas por semana de
// CADA profissional (pedido do dono); o acompanhamento é a tabela "Agenda por
// profissional" do Painel do CRM.
type ProfissionalMeta = { email: string; nome: string }
const campoNumero: React.CSSProperties = { padding: '9px 11px', borderRadius: 9, border: '1.5px solid var(--v2-rule)', fontSize: 14, fontFamily: 'inherit', fontWeight: 700, color: 'var(--v2-ink)', background: 'var(--v2-surface)' }
function MetasSemanaCard({ podeEditar }: { podeEditar: boolean }) {
  const tr = useT()
  const [metas, setMetas] = useState<MetasSemana | null>(null)
  // Quem atende na Agenda (e quem já tem meta): a rota devolve junto com as metas.
  const [profissionais, setProfissionais] = useState<ProfissionalMeta[]>([])
  const [editando, setEditando] = useState(false)
  const [form, setForm] = useState({ consultasNovas: '', retornos: '', comparecimentos: '' })
  const [formProf, setFormProf] = useState<Record<string, string>>({})
  const [salvando, setSalvando] = useState(false)
  useEffect(() => {
    fetch('/api/metas/semana').then(r => r.json()).then(d => {
      setMetas(normalizaMetasSemana(d?.metas))
      setProfissionais(Array.isArray(d?.profissionais) ? d.profissionais.filter((p: any) => p?.email) : [])
    }).catch(() => setMetas(normalizaMetasSemana(null)))
  }, [])
  // A lista junta quem a rota mandou com quem já tem meta gravada: se a lista da
  // equipe não vier, salvar não apaga a meta de ninguém.
  const listaProf = useMemo(() => {
    const m = new Map(profissionais.map(p => [p.email.toLowerCase(), p.nome || p.email]))
    for (const e of Object.keys(metas?.porProfissional || {})) if (!m.has(e)) m.set(e, e)
    return Array.from(m.entries()).map(([email, nome]) => ({ email, nome })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt'))
  }, [profissionais, metas])
  const metaProf = (email: string) => metas?.porProfissional?.[email] || 0
  function abrir() {
    if (!metas) return
    setForm({ consultasNovas: metas.consultasNovas ? String(metas.consultasNovas) : '', retornos: metas.retornos ? String(metas.retornos) : '', comparecimentos: metas.comparecimentos ? String(metas.comparecimentos) : '' })
    setFormProf(Object.fromEntries(listaProf.map(p => [p.email, metaProf(p.email) ? String(metaProf(p.email)) : ''])))
    setEditando(true)
  }
  async function salvar() {
    setSalvando(true)
    const r = await fetch('/api/metas/semana', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, porProfissional: formProf }) }).then(x => x.json()).catch(() => null)
    setSalvando(false)
    if (!r?.ok) { toast(r?.error || tr('pc.falha-metas'), 'erro'); return }
    setMetas(normalizaMetasSemana(r.metas)); setEditando(false); toast(tr('pc.salvo-metas'), 'sucesso')
  }
  const temMetaProf = listaProf.some(p => metaProf(p.email) > 0)
  const vazio = !!metas && !metas.consultasNovas && !metas.retornos && !metas.comparecimentos && !temMetaProf
  const botao: React.CSSProperties = { padding: '7px 14px', borderRadius: 9, border: '1px solid var(--v2-rule)', background: 'var(--v2-surface)', color: 'var(--v2-ink)', fontWeight: 700, fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit' }
  const rotuloNome: React.CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
  return (
    <div style={{ background: 'var(--v2-surface)', borderRadius: 14, padding: 18, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', marginBottom: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 4 }}>
        <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--v2-ink)' }}>{tr('pc.metas-semana')}</span>
        <span style={{ flex: 1 }} />
        {podeEditar && !editando && metas && <button onClick={abrir} style={botao}>{vazio ? tr('pc.definir') : tr('comum.editar')}</button>}
      </div>
      <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--v2-ink3)', lineHeight: 1.5 }}>{tr('pc.metas-semana-ajuda')}</p>
      {!metas ? <p style={{ margin: 0, fontSize: 13, color: 'var(--v2-ink3)' }}>{tr('conta.carregando')}</p> : editando ? (
        <div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
            {CAMPOS_SEMANA.map(([k, rot]) => (
              <label key={k} style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)' }}>
                {tr(rot)}
                <input type="number" min={0} step={1} inputMode="numeric" value={form[k]} onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} placeholder="0" style={campoNumero} />
              </label>
            ))}
          </div>
          {listaProf.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <p style={{ margin: 0, fontSize: 12.5, fontWeight: 800, color: 'var(--v2-ink2)' }}>{tr('pc.agenda-prof')}</p>
              <p style={{ margin: '2px 0 8px', fontSize: 11.5, color: 'var(--v2-ink3)', lineHeight: 1.5 }}>{tr('pc.agenda-prof-meta-ajuda')}</p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
                {listaProf.map(p => (
                  <label key={p.email} style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', minWidth: 0 }}>
                    <span style={rotuloNome} title={p.nome}>{p.nome}</span>
                    <input type="number" min={0} step={1} inputMode="numeric" value={formProf[p.email] ?? ''} onChange={e => setFormProf(f => ({ ...f, [p.email]: e.target.value }))} placeholder="0" aria-label={`${tr('pc.agenda-prof')}: ${p.nome}`} style={campoNumero} />
                  </label>
                ))}
              </div>
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
            <button onClick={() => setEditando(false)} style={botao}>{tr('comum.cancelar')}</button>
            <button onClick={salvar} disabled={salvando} style={{ ...botao, background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', cursor: salvando ? 'wait' : 'pointer' }}>{salvando ? tr('crm.salvando') : tr('comum.salvar')}</button>
          </div>
        </div>
      ) : vazio ? (
        <p style={{ margin: 0, fontSize: 13, color: 'var(--v2-ink3)' }}>{tr('pc.sem-metas-semana')}{podeEditar ? '' : ` ${tr('pc.so-admin')}`}</p>
      ) : (
        <div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
            {CAMPOS_SEMANA.map(([k, rot]) => (
              <div key={k} style={{ background: 'var(--v2-surface1)', borderRadius: 10, padding: '10px 12px' }}>
                <p style={{ margin: 0, fontSize: 11.5, fontWeight: 700, color: 'var(--v2-ink3)' }}>{tr(rot)}</p>
                <p style={{ margin: '3px 0 0', fontSize: 22, fontWeight: 800, color: 'var(--v2-ink)' }}>{metas[k] || '—'}</p>
              </div>
            ))}
          </div>
          {temMetaProf && (
            <div style={{ marginTop: 14 }}>
              <p style={{ margin: '0 0 8px', fontSize: 12.5, fontWeight: 800, color: 'var(--v2-ink2)' }}>{tr('pc.agenda-prof')}</p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
                {listaProf.map(p => (
                  <div key={p.email} style={{ background: 'var(--v2-surface1)', borderRadius: 10, padding: '8px 12px', minWidth: 0 }}>
                    <p style={{ margin: 0, fontSize: 11.5, fontWeight: 700, color: 'var(--v2-ink3)', ...rotuloNome }} title={p.nome}>{p.nome}</p>
                    <p style={{ margin: '2px 0 0', fontSize: 16, fontWeight: 800, color: 'var(--v2-ink)' }}>{metaProf(p.email) ? tr('pc.por-semana', { n: metaProf(p.email) }) : '—'}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// Anel de progresso. Vai além de 100% sem estourar o desenho: o excedente
// pinta o anel inteiro e o número segue crescendo (bater 140% da meta é
// notícia boa, e a tela não pode esconder).
function Anel({ pct, cor, tamanho = 132, espessura = 13, children }: { pct: number; cor: string; tamanho?: number; espessura?: number; children?: React.ReactNode }) {
  const r = (tamanho - espessura) / 2
  const circ = 2 * Math.PI * r
  const preenchido = Math.max(0, Math.min(100, pct)) / 100
  return (
    <div style={{ position: 'relative', width: tamanho, height: tamanho, flexShrink: 0 }}>
      <svg width={tamanho} height={tamanho} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={tamanho / 2} cy={tamanho / 2} r={r} fill="none" stroke="#f1f1f1" strokeWidth={espessura} />
        <circle cx={tamanho / 2} cy={tamanho / 2} r={r} fill="none" stroke={cor} strokeWidth={espessura} strokeLinecap="round"
          strokeDasharray={`${circ * preenchido} ${circ}`} style={{ transition: 'stroke-dasharray .5s ease' }} />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
        {children}
      </div>
    </div>
  )
}

// Barra com a marca do "onde a régua deveria estar hoje". É esse traço que
// transforma "faturei 12 mil" em "estou atrasado" — sem ele, só no fim do mês
// se descobre.
function BarraRitmo({ p, cor }: { p: Progresso; cor: string }) {
  const pctReal = p.semMeta ? 0 : Math.max(0, Math.min(100, p.pct))
  const pctHoje = p.semMeta || !p.meta ? 0 : Math.max(0, Math.min(100, (p.esperadoAteHoje / p.meta) * 100))
  return (
    <div style={{ position: 'relative', height: 12, background: '#f1f1f1', borderRadius: 8, overflow: 'visible' }}>
      <div style={{ width: `${pctReal}%`, height: '100%', background: cor, borderRadius: 8, transition: 'width .5s ease' }} />
      {pctHoje > 0 && pctHoje < 100 && (
        <div title="Onde a meta deveria estar hoje" style={{ position: 'absolute', left: `${pctHoje}%`, top: -3, width: 2, height: 18, background: 'var(--v2-ink)', opacity: 0.55, borderRadius: 2 }} />
      )}
    </div>
  )
}

// "R$" fixo dentro do campo: o valor é dinheiro o tempo todo, não um número que
// vira dinheiro depois de salvar. Fica no MÓDULO de propósito — declarado dentro
// do componente pai, o React remontaria o input a cada tecla e o cursor sairia
// do campo no meio da digitação.
const campoMoeda: React.CSSProperties = { width: '100%', padding: '8px 10px 8px 30px', borderRadius: 9, border: '1.5px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box', textAlign: 'right' }
function CampoMoeda({ valor, onMuda, placeholder }: { valor: string; onMuda: (v: string) => void; placeholder?: string }) {
  return (
    <div style={{ position: 'relative' }}>
      <span style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', pointerEvents: 'none' }}>R$</span>
      <input value={valor} onChange={e => onMuda(formatarEntradaMoeda(e.target.value))} inputMode="decimal" placeholder={placeholder || '0'} style={campoMoeda} />
    </div>
  )
}

export default function Metas({ podeEditar = false, clinica = false }: { podeEditar?: boolean; clinica?: boolean }) {
  const hoje = new Date()
  const [ano, setAno] = useState(hoje.getFullYear())
  const [meta, setMeta] = useState<MetaAno>(metaVazia(hoje.getFullYear()))
  const [negocios, setNegocios] = useState<NegocioMeta[]>([])
  const [pipelines, setPipelines] = useState<{ id: string; nome: string }[]>([])
  const [funil, setFunil] = useState('')            // '' = todos os funis
  const [mesFoco, setMesFoco] = useState(hoje.getMonth())
  const [editar, setEditar] = useState(false)
  const [carregando, setCarregando] = useState(true)

  useEffect(() => {
    setCarregando(true)
    Promise.all([
      fetch(`/api/metas?ano=${ano}`).then(r => r.json()).catch(() => null),
      fetch('/api/crm/negocios').then(r => r.json()).catch(() => []),
      fetch('/api/crm/pipelines').then(r => r.json()).catch(() => []),
    ]).then(([m, n, p]) => {
      setMeta(m?.meta || metaVazia(ano))
      setNegocios(Array.isArray(n) ? n : [])
      setPipelines(Array.isArray(p) ? p : [])
      setCarregando(false)
    })
  }, [ano])

  // Foco volta para o mês corrente quando o ano é o de hoje; em outro ano, começa em janeiro.
  useEffect(() => { setMesFoco(ano === hoje.getFullYear() ? hoje.getMonth() : 0) }, [ano]) // eslint-disable-line react-hooks/exhaustive-deps

  const calc = (de: Date, ate: Date) => {
    const m = metaIntervalo(meta, de, ate)
    const r = realizadoNoIntervalo(negocios, de, ate, funil)
    return { ...progresso(m, r.valor, de, ate, hoje), qtd: r.qtd, lista: r.negocios }
  }

  const anoP = useMemo(() => calc(...intervaloAno(ano)), [meta, negocios, funil, ano])
  const trimestres = useMemo(() => [0, 1, 2, 3].map(t => ({ t, ...calc(...intervaloTrimestre(ano, t)) })), [meta, negocios, funil, ano])
  const meses = useMemo(() => Array.from({ length: 12 }, (_, m) => ({ m, ...calc(...intervaloMes(ano, m)) })), [meta, negocios, funil, ano])
  const foco = meses[mesFoco]
  const semanaAtual = useMemo(() => {
    const [de, ate] = intervaloSemana(hoje)
    return calc(de, ate)
  }, [meta, negocios, funil, ano])
  const ehAnoCorrente = ano === hoje.getFullYear()
  const maiorBarra = Math.max(1, ...meses.map(x => Math.max(x.meta, x.realizado)))

  const cardStyle: React.CSSProperties = { background: 'var(--v2-surface)', borderRadius: 14, padding: 18, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }
  const Selo = ({ p }: { p: Progresso }) => {
    const c = CORES_SITUACAO[p.situacao]
    return <span style={{ fontSize: 11, fontWeight: 800, color: c.cor, background: c.fundo, padding: '3px 9px', borderRadius: 999 }}>{c.label}</span>
  }

  return (
    <div style={{ maxWidth: 980 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
        <h2 style={{ margin: 0, fontSize: 20, color: 'var(--v2-ink)' }}>Metas</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: 2, background: 'var(--v2-surface)', borderRadius: 999, padding: 3, boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }}>
          <button onClick={() => setAno(a => a - 1)} title="Ano anterior" style={{ border: 'none', background: 'none', cursor: 'pointer', padding: '4px 9px', fontSize: 14, color: 'var(--v2-ink3)' }}>‹</button>
          <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--v2-ink)', minWidth: 42, textAlign: 'center' }}>{ano}</span>
          <button onClick={() => setAno(a => a + 1)} title="Próximo ano" style={{ border: 'none', background: 'none', cursor: 'pointer', padding: '4px 9px', fontSize: 14, color: 'var(--v2-ink3)' }}>›</button>
        </div>
        <span style={{ flex: 1 }} />
        {podeEditar && (
          <button onClick={() => setEditar(true)} style={{ padding: '9px 16px', background: 'var(--marca, var(--v2-amber-on))', color: 'var(--marca-texto, var(--v2-ink))', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>
            {totalAno(meta) > 0 ? 'Editar meta' : 'Definir meta'}
          </button>
        )}
      </div>

      {/* Metas da semana (consultas, retornos, comparecimentos e a agenda de cada
          profissional) são coisa da clínica: nos outros perfis o cartão some. */}
      {clinica && <MetasSemanaCard podeEditar={podeEditar} />}

      {/* Funil: a clínica tem mais de um (Agendamentos e Tratamentos). A meta em
          R$ costuma viver no de tratamento — mas quem escolhe é quem olha. */}
      {pipelines.length > 1 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
          {[{ id: '', nome: 'Todos os funis' }, ...pipelines].map(p => (
            <button key={p.id} onClick={() => setFunil(p.id)}
              style={{ padding: '6px 12px', borderRadius: 999, border: '1px solid ' + (funil === p.id ? 'var(--v2-ink)' : 'var(--v2-surface2)'), background: funil === p.id ? 'var(--v2-ink)' : 'var(--v2-surface)', color: funil === p.id ? 'var(--v2-surface)' : 'var(--v2-ink2)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
              {p.nome}
            </button>
          ))}
        </div>
      )}

      {carregando ? <p style={{ fontSize: 13, color: 'var(--v2-ink3)' }}>Carregando…</p> : (<>
        {totalAno(meta) === 0 && (
          <div style={{ ...cardStyle, marginBottom: 14, background: 'var(--v2-amber-bg)', boxShadow: 'none', border: '1px solid var(--v2-amber-bg)' }}>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--v2-amber)', fontWeight: 700 }}>Nenhuma meta definida para {ano}.</p>
            <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--v2-amber)' }}>
              {podeEditar ? 'Clique em "Definir meta" para lançar o valor do ano — ele é distribuído entre os 12 meses e você ajusta mês a mês.' : 'O administrador precisa definir a meta do ano. O realizado abaixo continua sendo contado.'}
            </p>
          </div>
        )}

        {/* ANO */}
        <div style={{ ...cardStyle, marginBottom: 14 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 24 }}>
            <Anel pct={anoP.pct} cor={CORES_SITUACAO[anoP.situacao].cor === 'var(--v2-ink3)' ? '#d4d4d4' : CORES_SITUACAO[anoP.situacao].cor} tamanho={140}>
              <span style={{ fontSize: 28, fontWeight: 800, color: 'var(--v2-ink)', lineHeight: 1 }}>{Math.round(anoP.pct)}%</span>
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)' }}>do ano</span>
            </Anel>
            <div style={{ flex: 1, minWidth: 260 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--v2-ink)' }}>Meta anual {ano}</span>
                <Selo p={anoP} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 12, marginBottom: 12 }}>
                <div><p style={{ margin: 0, fontSize: 11, color: 'var(--v2-ink3)', fontWeight: 600 }}>Meta</p><p style={{ margin: '2px 0 0', fontSize: 17, fontWeight: 800, color: 'var(--v2-ink)' }}>{brl(anoP.meta)}</p></div>
                <div><p style={{ margin: 0, fontSize: 11, color: 'var(--v2-ink3)', fontWeight: 600 }}>Realizado</p><p style={{ margin: '2px 0 0', fontSize: 17, fontWeight: 800, color: 'var(--v2-ok)' }}>{brl(anoP.realizado)}</p></div>
                <div><p style={{ margin: 0, fontSize: 11, color: 'var(--v2-ink3)', fontWeight: 600 }}>{anoP.excedente > 0 ? 'Excedente' : 'Falta'}</p><p style={{ margin: '2px 0 0', fontSize: 17, fontWeight: 800, color: anoP.excedente > 0 ? 'var(--v2-ok)' : 'var(--v2-hot)' }}>{brl(anoP.excedente > 0 ? anoP.excedente : anoP.falta)}</p></div>
                <div><p style={{ margin: 0, fontSize: 11, color: 'var(--v2-ink3)', fontWeight: 600 }}>Vendas ganhas</p><p style={{ margin: '2px 0 0', fontSize: 17, fontWeight: 800, color: 'var(--v2-ink)' }}>{anoP.qtd}</p></div>
              </div>
              <BarraRitmo p={anoP} cor={anoP.situacao === 'atrasado' ? 'var(--v2-hot)' : 'var(--v2-ok)'} />
            </div>
          </div>
        </div>

        {/* TRIMESTRES */}
        <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--v2-ink)', display: 'block', marginBottom: 10 }}>Trimestres</span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 18 }}>
          {trimestres.map(t => {
            const corrente = ehAnoCorrente && Math.floor(hoje.getMonth() / 3) === t.t
            const c = CORES_SITUACAO[t.situacao]
            return (
              <button key={t.t} onClick={() => setMesFoco(t.t * 3)} title={`Ver ${MESES_LONGO[t.t * 3]}`}
                style={{ ...cardStyle, textAlign: 'left', cursor: 'pointer', border: corrente ? '1.5px solid var(--v2-ink)' : '1.5px solid transparent', font: 'inherit' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--v2-ink)' }}>T{t.t + 1}</span>
                  <span style={{ fontSize: 11, fontWeight: 800, color: t.semMeta ? 'var(--v2-ink3)' : c.cor }}>{t.semMeta ? '—' : `${Math.round(t.pct)}%`}</span>
                </div>
                <p style={{ margin: '8px 0 2px', fontSize: 15, fontWeight: 800, color: 'var(--v2-ink)' }}>{brl(t.realizado)}</p>
                <p style={{ margin: 0, fontSize: 11.5, color: 'var(--v2-ink3)' }}>de {brl(t.meta)}</p>
                <div style={{ height: 7, background: '#f1f1f1', borderRadius: 6, overflow: 'hidden', marginTop: 8 }}>
                  <div style={{ width: `${Math.min(100, t.pct)}%`, height: '100%', background: t.semMeta ? 'var(--v2-surface2)' : c.cor, transition: 'width .4s ease' }} />
                </div>
              </button>
            )
          })}
        </div>

        {/* MESES — clicar troca o foco de baixo */}
        <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--v2-ink)', display: 'block', marginBottom: 10 }}>Meses</span>
        <div style={{ ...cardStyle, marginBottom: 18 }}>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 150, overflowX: 'auto' }}>
            {meses.map(x => {
              const selecionado = x.m === mesFoco
              const corrente = ehAnoCorrente && x.m === hoje.getMonth()
              const hMeta = Math.round((x.meta / maiorBarra) * 108)
              const hReal = Math.round((x.realizado / maiorBarra) * 108)
              const c = CORES_SITUACAO[x.situacao]
              return (
                <button key={x.m} onClick={() => setMesFoco(x.m)} title={`${MESES_LONGO[x.m]}: ${brl(x.realizado)} de ${brl(x.meta)}`}
                  style={{ flex: 1, minWidth: 44, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, background: selecionado ? 'var(--v2-surface1)' : 'none', border: 'none', borderRadius: 10, padding: '6px 2px', cursor: 'pointer', font: 'inherit' }}>
                  <span style={{ fontSize: 10, fontWeight: 800, color: x.realizado > 0 ? 'var(--v2-ink)' : 'var(--v2-rule2)' }}>{x.realizado > 0 ? Math.round(x.realizado / 1000) + 'k' : ''}</span>
                  {/* meta = coluna cinza atrás; realizado = coluna colorida na frente */}
                  <div style={{ position: 'relative', width: 26, height: 110, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
                    <div style={{ position: 'absolute', bottom: 0, width: 26, height: Math.max(2, hMeta), background: '#f1f1f1', borderRadius: 6 }} />
                    <div style={{ position: 'absolute', bottom: 0, width: 26, height: hReal, background: x.semMeta ? 'var(--v2-rule)' : c.cor, borderRadius: 6, transition: 'height .4s ease' }} />
                  </div>
                  <span style={{ fontSize: 10.5, fontWeight: selecionado || corrente ? 800 : 600, color: corrente ? 'var(--v2-ink)' : 'var(--v2-ink3)', borderBottom: corrente ? '2px solid var(--v2-ink)' : '2px solid transparent', paddingBottom: 1 }}>{MESES_CURTO[x.m]}</span>
                </button>
              )
            })}
          </div>
          <p style={{ margin: '10px 0 0', fontSize: 11, color: 'var(--v2-ink3)' }}>Coluna cinza = meta do mês · coluna colorida = ganho no mês. Clique num mês para abrir o detalhe.</p>
        </div>

        {/* FOCO DO MÊS — geral, parcial e quanto falta */}
        <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--v2-ink)', display: 'block', marginBottom: 10 }}>{MESES_LONGO[mesFoco]} de {ano}</span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14, marginBottom: 18 }}>
          <div style={cardStyle}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
              <Anel pct={foco.pct} cor={foco.semMeta ? '#d4d4d4' : CORES_SITUACAO[foco.situacao].cor}>
                <span style={{ fontSize: 24, fontWeight: 800, color: 'var(--v2-ink)', lineHeight: 1 }}>{foco.semMeta ? '—' : `${Math.round(foco.pct)}%`}</span>
                <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--v2-ink3)' }}>da meta</span>
              </Anel>
              <div style={{ flex: 1, minWidth: 0 }}>
                <Selo p={foco} />
                <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--v2-ink3)', fontWeight: 600 }}>{foco.excedente > 0 ? 'Passou da meta em' : 'Falta para bater'}</p>
                <p style={{ margin: '2px 0 0', fontSize: 24, fontWeight: 800, color: foco.excedente > 0 ? 'var(--v2-ok)' : 'var(--v2-hot)', lineHeight: 1.1 }}>{brl(foco.excedente > 0 ? foco.excedente : foco.falta)}</p>
                <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--v2-ink3)' }}>{brl(foco.realizado)} de {brl(foco.meta)} · {foco.qtd} venda(s)</p>
              </div>
            </div>
            <div style={{ marginTop: 14 }}><BarraRitmo p={foco} cor={foco.situacao === 'atrasado' ? 'var(--v2-hot)' : 'var(--v2-ok)'} /></div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 14 }}>
              <div>
                <p style={{ margin: 0, fontSize: 11, color: 'var(--v2-ink3)', fontWeight: 600 }}>Deveria estar hoje</p>
                <p style={{ margin: '2px 0 0', fontSize: 14, fontWeight: 800, color: 'var(--v2-ink)' }}>{brl(foco.esperadoAteHoje)}</p>
                <p style={{ margin: 0, fontSize: 10.5, color: 'var(--v2-ink3)' }}>dia {foco.diasDecorridos} de {foco.diasTotais}</p>
              </div>
              <div>
                <p style={{ margin: 0, fontSize: 11, color: 'var(--v2-ink3)', fontWeight: 600 }}>Projeção no ritmo atual</p>
                <p style={{ margin: '2px 0 0', fontSize: 14, fontWeight: 800, color: foco.projecao >= foco.meta && foco.meta > 0 ? 'var(--v2-ok)' : 'var(--v2-amber)' }}>{brl(foco.projecao)}</p>
                <p style={{ margin: 0, fontSize: 10.5, color: 'var(--v2-ink3)' }}>fechamento estimado</p>
              </div>
            </div>
          </div>

          <div style={cardStyle}>
            {/* SEMANA — só faz sentido no mês corrente: semana de mês passado é história. */}
            {ehAnoCorrente && mesFoco === hoje.getMonth() ? (<>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--v2-ink)' }}>Esta semana</span>
                <Selo p={semanaAtual} />
              </div>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--v2-ink3)' }}>
                {dataCurta(intervaloSemana(hoje)[0].toISOString())} a {dataCurta(intervaloSemana(hoje)[1].toISOString())} · meta proporcional aos dias
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, margin: '12px 0' }}>
                <div><p style={{ margin: 0, fontSize: 11, color: 'var(--v2-ink3)', fontWeight: 600 }}>Meta</p><p style={{ margin: '2px 0 0', fontSize: 15, fontWeight: 800, color: 'var(--v2-ink)' }}>{brl(semanaAtual.meta)}</p></div>
                <div><p style={{ margin: 0, fontSize: 11, color: 'var(--v2-ink3)', fontWeight: 600 }}>Realizado</p><p style={{ margin: '2px 0 0', fontSize: 15, fontWeight: 800, color: 'var(--v2-ok)' }}>{brl(semanaAtual.realizado)}</p></div>
                <div><p style={{ margin: 0, fontSize: 11, color: 'var(--v2-ink3)', fontWeight: 600 }}>Falta</p><p style={{ margin: '2px 0 0', fontSize: 15, fontWeight: 800, color: semanaAtual.falta > 0 ? 'var(--v2-hot)' : 'var(--v2-ok)' }}>{brl(semanaAtual.falta)}</p></div>
              </div>
              <BarraRitmo p={semanaAtual} cor={semanaAtual.situacao === 'atrasado' ? 'var(--v2-hot)' : 'var(--v2-ok)'} />
            </>) : (
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--v2-ink3)' }}>A visão da semana aparece quando o mês em foco é o mês corrente.</p>
            )}

            {/* O parcial que dá para conferir: as vendas que formaram o número. */}
            <div style={{ borderTop: '1px solid var(--v2-rule)', marginTop: 16, paddingTop: 12 }}>
              <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--v2-ink)' }}>Vendas ganhas em {MESES_LONGO[mesFoco]}</span>
              {foco.lista.length === 0 && <p style={{ margin: '8px 0 0', fontSize: 12.5, color: 'var(--v2-ink3)' }}>Nenhuma oportunidade ganha neste mês ainda.</p>}
              <div style={{ maxHeight: 190, overflowY: 'auto', marginTop: 6 }}>
                {foco.lista.map(n => (
                  <div key={n.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderTop: '1px solid var(--v2-surface1)' }}>
                    <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--v2-ink3)', flexShrink: 0, minWidth: 34 }}>{dataCurta(dataDoGanho(n))}</span>
                    <span style={{ flex: 1, minWidth: 0, fontSize: 12.5, color: 'var(--v2-ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.titulo || 'Oportunidade'}{n.donoNome ? ` · ${n.donoNome}` : ''}</span>
                    <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--v2-ok)', flexShrink: 0 }}>{brl(Number(n.valor) || 0)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </>)}

      {editar && podeEditar && (
        <EditarMetaModal meta={meta} ano={ano} onClose={() => setEditar(false)} onSalvo={m => { setMeta(m); setEditar(false) }} />
      )}
    </div>
  )
}

// Definição da meta — admin. Dois caminhos: o valor do ano (dividido igual) ou
// mês a mês. O total aparece o tempo todo, porque é o número que o dono tem na
// cabeça e ele precisa ver a conta fechando enquanto ajusta.
function EditarMetaModal({ meta, ano, onClose, onSalvo }: { meta: MetaAno; ano: number; onClose: () => void; onSalvo: (m: MetaAno) => void }) {
  // Os campos guardam TEXTO já mascarado (R$ 1.200.000,50) — ver lib/moeda.
  const [meses, setMeses] = useState<string[]>(meta.meses.map(moedaParaCampo))
  const [anual, setAnual] = useState('')
  const [salvando, setSalvando] = useState(false)
  const total = meses.reduce((s, v) => s + parseMoeda(v), 0)

  async function salvar() {
    setSalvando(true)
    const r = await fetch('/api/metas', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ano, meses: meses.map(parseMoeda) }),
    }).then(x => x.json()).catch(() => null)
    setSalvando(false)
    if (!r?.ok) { toast(r?.error || 'Não foi possível salvar a meta.', 'erro'); return }
    toast(`Meta de ${ano} salva.`, 'sucesso')
    onSalvo(r.meta)
  }


  return (
    <div onClick={fecharFora(onClose)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
      <div onClick={e => e.stopPropagation()} className="soma10-no-invert" style={{ background: 'var(--v2-surface)', borderRadius: 16, maxWidth: 560, width: '100%', maxHeight: '88vh', overflowY: 'auto', padding: 22 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <h3 style={{ margin: 0, fontSize: 16, color: 'var(--v2-ink)' }}>Meta de vendas — {ano}</h3>
          <span style={{ flex: 1 }} />
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: 'var(--v2-ink3)', lineHeight: 1 }}>×</button>
        </div>
        <p style={{ margin: '0 0 16px', fontSize: 12.5, color: 'var(--v2-ink3)' }}>Valores em R$. O realizado vem sozinho das oportunidades ganhas no CRM.</p>

        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', marginBottom: 16 }}>
          <div style={{ flex: 1 }}>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 6 }}>Meta do ano inteiro</label>
            <CampoMoeda valor={anual} onMuda={setAnual} placeholder="600.000" />
          </div>
          <button onClick={() => { const m = distribuirAnual(parseMoeda(anual)); setMeses(m.map(moedaParaCampo)) }}
            style={{ padding: '9px 14px', background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 12.5, cursor: 'pointer', whiteSpace: 'nowrap' }}>
            Dividir em 12
          </button>
        </div>

        <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 8 }}>Mês a mês (ajuste o que for sazonal)</label>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 8 }}>
          {MESES_CURTO.map((nome, i) => (
            <div key={nome}>
              <span style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 3 }}>{nome}</span>
              <CampoMoeda valor={meses[i]} onMuda={v => { const c = [...meses]; c[i] = v; setMeses(c) }} />
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 16, padding: '12px 14px', background: 'var(--v2-surface1)', borderRadius: 12 }}>
          <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--v2-ink2)' }}>Total do ano</span>
          <span style={{ fontSize: 17, fontWeight: 800, color: 'var(--v2-ink)' }}>{brlExato(total)}</span>
        </div>

        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 16 }}>
          <button onClick={onClose} style={{ padding: '10px 16px', background: 'var(--v2-surface)', border: '1.5px solid var(--v2-rule)', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer', color: 'var(--v2-ink2)' }}>Cancelar</button>
          <button onClick={salvar} disabled={salvando} style={{ padding: '10px 18px', background: 'var(--marca, var(--v2-amber-on))', color: 'var(--marca-texto, var(--v2-ink))', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 13, cursor: salvando ? 'default' : 'pointer', opacity: salvando ? 0.6 : 1 }}>
            {salvando ? 'Salvando…' : 'Salvar meta'}
          </button>
        </div>
      </div>
    </div>
  )
}
