'use client'
// SAÚDE DOS CLIENTES (Mudança 4, dono 22/11/2026). Layout desenhado no Lovable e aprovado pelo
// dono ("Approve the layout"), portado para cá ligado aos dados reais (/api/saude). Uma pergunta:
// "quem está em risco, por quê, e o que estamos fazendo?". Ação principal: criar/acompanhar o
// plano de ação (vira uma tarefa do cliente). Interno: admin e gerente.
// Regras em lib/saudeCliente; dados em lib/saudeDados.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useCountUp } from '@/lib/useCountUp'
import { useIsMobile } from '@/lib/useIsMobile'
import { fecharFora } from '@/lib/fecharModal'
import { toast } from '@/lib/toast'
import { CRITERIOS, type Cor, type ChaveCriterio, type ConfigSaude } from '@/lib/saudeCliente'
import type { SaudeCliente, ReuniaoCliente } from '@/lib/saudeDados'
import { OBJETIVOS } from '@/lib/metricasAds'
import LimiteDeErro from './LimiteDeErro'
import Folha from './Folha'

type Resumo = { verde: number; amarelo: number; vermelho: number; semNota: number; mrrTotal: number; mrrEmRisco: number }
type Painel = { mes: string; resumo: Resumo; clientes: SaudeCliente[] }

const COR: Record<Cor, string> = { verde: 'var(--v2-ok)', amarelo: 'var(--v2-amber)', vermelho: 'var(--v2-hot)' }
const FUNDO: Record<Cor, string> = { verde: 'var(--v2-ok-bg)', amarelo: 'var(--v2-amber-bg)', vermelho: 'var(--v2-hot-bg)' }
const ROTULO: Record<Cor, string> = { verde: 'Saudável', amarelo: 'Em atenção', vermelho: 'Em risco' }
const PLURAL: Record<Cor, string> = { verde: 'saudáveis', amarelo: 'em atenção', vermelho: 'em risco' }
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const MES_CURTO = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
const nomeMes = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]} de ${m.slice(0, 4)}`
const moeda = (v: number) => `R$ ${Math.round(v).toLocaleString('pt-BR')}`
const ddmm = (d?: string) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '')
const corDoValor = (v: number, cfg?: ConfigSaude): Cor => (v >= (cfg?.verdeMin ?? 75) ? 'verde' : v >= (cfg?.amareloMin ?? 50) ? 'amarelo' : 'vermelho')
const moverMes = (m: string, d: number) => { const x = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + d, 1); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}` }
const hojeMes = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }

function Ponto({ cor, tam = 10 }: { cor: Cor | null; tam?: number }) {
  return <span aria-label={cor ? ROTULO[cor] : 'Sem nota'} style={{ width: tam, height: tam, borderRadius: '50%', background: cor ? COR[cor] : 'var(--v2-rule2)', flexShrink: 0, display: 'inline-block' }} />
}
function Conta({ valor, formatar = (n: number) => String(n) }: { valor: number; formatar?: (n: number) => string }) {
  const n = useCountUp(valor, 700, true)
  return <>{formatar(n)}</>
}

/** Mini gráfico da tendência (6 meses). Grande = com as faixas do semáforo ao fundo. */
function Tendencia({ c, grande = false, cfg }: { c: SaudeCliente; grande?: boolean; cfg?: ConfigSaude }) {
  const pontos = c.tendencia.slice(-6)
  const w = grande ? 540 : 112, h = grande ? 150 : 36, pad = grande ? 14 : 4
  const x = (i: number) => pad + (pontos.length <= 1 ? (w - 2 * pad) : (i * (w - 2 * pad)) / (pontos.length - 1))
  const y = (n: number) => pad + ((100 - n) / 100) * (h - pad * 2)
  const cor = c.cor ? COR[c.cor] : 'var(--v2-ink3)'
  const seta = c.variacao == null || c.variacao === 0 ? '→' : c.variacao > 0 ? '↗' : '↘'
  const corSeta = c.variacao == null || c.variacao === 0 ? 'var(--v2-ink3)' : c.variacao > 0 ? 'var(--v2-ok)' : 'var(--v2-hot)'
  if (!pontos.length) return <span style={{ fontSize: 12, color: 'var(--v2-ink3)' }}>sem histórico</span>
  return (
    <div style={grande ? { width: '100%' } : { display: 'flex', alignItems: 'center', gap: 6 }}>
      <svg viewBox={`0 0 ${w} ${h}`} style={grande ? { width: '100%', height: 'auto', display: 'block' } : { width: 112, height: 36, flexShrink: 0 }} role="img"
        aria-label={`Tendência: ${pontos.map(p => `${MES_CURTO[Number(p.mes.slice(5, 7)) - 1]} ${p.nota}`).join(', ')}`}>
        {grande && <>
          <rect x={0} y={y(100)} width={w} height={y(cfg?.verdeMin ?? 75) - y(100)} fill="var(--v2-ok-bg)" />
          <rect x={0} y={y(cfg?.verdeMin ?? 75)} width={w} height={y(cfg?.amareloMin ?? 50) - y(cfg?.verdeMin ?? 75)} fill="var(--v2-amber-bg)" />
          <rect x={0} y={y(cfg?.amareloMin ?? 50)} width={w} height={y(0) - y(cfg?.amareloMin ?? 50)} fill="var(--v2-hot-bg)" />
        </>}
        <polyline points={pontos.map((p, i) => `${x(i)},${y(p.nota)}`).join(' ')} fill="none" stroke={cor} strokeWidth={grande ? 2.5 : 1.8} strokeLinejoin="round" strokeLinecap="round" />
        {pontos.map((p, i) => <circle key={p.mes} cx={x(i)} cy={y(p.nota)} r={grande ? 4 : 2} fill={cor} />)}
      </svg>
      {grande
        ? <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6, fontSize: 12, color: 'var(--v2-ink3)' }}>{pontos.map(p => <span key={p.mes}>{MES_CURTO[Number(p.mes.slice(5, 7)) - 1]}</span>)}</div>
        : <span aria-label={seta === '↗' ? 'Subindo' : seta === '↘' ? 'Caindo' : 'Estável'} style={{ color: corSeta, fontWeight: 800, fontSize: 15 }}>{seta}</span>}
    </div>
  )
}

export default function SaudeClientes({ onAbrirTarefa }: { onAbrirTarefa?: (id: string) => void }) {
  const mobile = useIsMobile()
  const [mes, setMes] = useState(hojeMes())
  const [dados, setDados] = useState<Painel | null>(null)
  const [erro, setErro] = useState(false)
  const [cfg, setCfg] = useState<ConfigSaude | undefined>()
  const [filtro, setFiltro] = useState<Cor | null>(null)
  const [verVerdes, setVerVerdes] = useState(false)
  const [aberto, setAberto] = useState<{ id: string; criar: boolean } | null>(null)
  const [ajustes, setAjustes] = useState(false)
  const [menu, setMenu] = useState(false)

  const carregar = useCallback(() => {
    setErro(false)
    fetch(`/api/saude?mes=${mes}`).then(r => (r.ok ? r.json() : Promise.reject())).then(setDados).catch(() => setErro(true))
  }, [mes])
  useEffect(() => { setDados(null); carregar() }, [carregar])
  useEffect(() => { fetch('/api/saude/config').then(r => (r.ok ? r.json() : null)).then(d => d && setCfg(d)).catch(() => {}) }, [])

  const clientes = dados?.clientes || []
  const comNota = clientes.filter(c => c.cor)
  const visiveis = filtro ? comNota.filter(c => c.cor === filtro) : comNota.filter(c => c.cor !== 'verde' || verVerdes)
  const semNota = clientes.filter(c => !c.cor)
  const selecionado = clientes.find(c => c.clienteId === aberto?.id)
  const r = dados?.resumo

  return (
    <div style={{ maxWidth: 1180, display: 'flex', flexDirection: 'column', gap: 28, paddingBottom: 30 }}>
      <header style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
            <button type="button" aria-label="Mês anterior" onClick={() => setMes(m => moverMes(m, -1))} style={btnMini}>&#8249;</button>
            <span style={{ fontSize: 12.5, color: 'var(--v2-ink3)' }}>Gestão · {nomeMes(mes)}</span>
            {mes < hojeMes() && <button type="button" aria-label="Próximo mês" onClick={() => setMes(m => moverMes(m, 1))} style={btnMini}>&#8250;</button>}
          </div>
          <h2 style={{ margin: 0, fontSize: 24, fontWeight: 800, color: 'var(--v2-ink)' }}>Saúde dos clientes</h2>
        </div>
        <div style={{ position: 'relative' }}>
          <button type="button" onClick={() => setMenu(v => !v)} aria-expanded={menu} style={{ ...btnMini, width: 'auto', padding: '0 14px', minHeight: 44, fontWeight: 700 }}>··· Mais</button>
          {menu && (
            <div style={{ position: 'absolute', right: 0, top: 48, zIndex: 20, background: 'var(--v2-surface)', border: '1px solid var(--v2-rule)', borderRadius: 12, boxShadow: '0 10px 30px rgba(0,0,0,0.12)', padding: 6, minWidth: 190 }}>
              <button type="button" onClick={() => { setMenu(false); setAjustes(true) }} style={itemMenu}>Pesos e cortes</button>
            </div>
          )}
        </div>
      </header>

      {erro && <p style={{ margin: 0, color: 'var(--v2-hot)', fontSize: 14 }}>Não foi possível carregar a saúde dos clientes. <button type="button" onClick={carregar} style={linkBtn}>Tentar de novo</button></p>}
      {!dados && !erro && <div className="anim-shimmer" style={{ height: 120, borderRadius: 14, background: 'var(--v2-surface2)' }} />}

      {r && (
        <section aria-label="Resumo da saúde dos clientes" style={{ display: 'grid', gridTemplateColumns: mobile ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) auto', gap: 20, alignItems: 'center', borderBottom: '1px solid var(--v2-rule)', paddingBottom: 26 }}>
          <div style={{ display: 'flex', gap: mobile ? 18 : 44, justifyContent: mobile ? 'space-between' : 'flex-start' }}>
            {(['verde', 'amarelo', 'vermelho'] as Cor[]).map(cor => (
              <button key={cor} type="button" aria-pressed={filtro === cor} onClick={() => setFiltro(f => (f === cor ? null : cor))}
                style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', opacity: filtro && filtro !== cor ? 0.45 : 1, minHeight: 44 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Ponto cor={cor} /><span style={{ fontSize: 32, fontWeight: 800, color: 'var(--v2-ink)', fontVariantNumeric: 'tabular-nums', lineHeight: 1.1 }}><Conta valor={r[cor]} /></span></span>
                <span style={{ fontSize: 13.5, color: filtro === cor ? 'var(--v2-ink)' : 'var(--v2-ink2)', textDecoration: filtro === cor ? 'underline' : 'none', textUnderlineOffset: 4 }}>{PLURAL[cor]}</span>
              </button>
            ))}
          </div>
          <div style={{ textAlign: mobile ? 'left' : 'right', display: mobile ? 'flex' : 'block', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <span style={{ fontSize: 13, color: 'var(--v2-ink2)' }}>MRR em risco</span>
            <div>
              <p style={{ margin: 0, fontSize: 24, fontWeight: 800, color: 'var(--v2-hot)', fontVariantNumeric: 'tabular-nums' }}><Conta valor={r.mrrEmRisco} formatar={moeda} /></p>
              <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--v2-ink3)' }}>de {moeda(r.mrrTotal)}</p>
            </div>
          </div>
        </section>
      )}

      {r && (
        <section aria-label="Clientes por risco">
          <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: 'var(--v2-ink)' }}>{filtro ? `Clientes ${PLURAL[filtro]}` : 'Precisam de atenção'}</h3>
            <span style={{ fontSize: 12.5, color: 'var(--v2-ink3)' }}>{filtro ? visiveis.length : r.amarelo + r.vermelho} clientes</span>
          </header>
          <div style={{ display: 'flex', flexDirection: 'column', gap: mobile ? 10 : 0 }}>
            {visiveis.map((c, i) => <Linha key={c.clienteId} c={c} i={i} mobile={mobile} onAbrir={criar => setAberto({ id: c.clienteId, criar })} />)}
          </div>
          {!visiveis.length && <p style={{ padding: '30px 0', textAlign: 'center', fontSize: 15, color: 'var(--v2-ink2)' }}>{filtro ? 'Nenhum cliente nesta faixa.' : 'Nenhum cliente em risco ou atenção.'}</p>}
          {!filtro && r.verde > 0 && (
            <button type="button" onClick={() => setVerVerdes(v => !v)} style={{ ...linkBtn, marginTop: 16, display: 'inline-flex', alignItems: 'center', gap: 10, minHeight: 44, color: 'var(--v2-ink2)', textDecoration: 'none' }}>
              <Ponto cor="verde" /> {r.verde} {r.verde === 1 ? 'cliente saudável' : 'clientes saudáveis'} · {verVerdes ? 'recolher' : 'ver'}
            </button>
          )}
          {!filtro && semNota.length > 0 && (
            <details style={{ marginTop: 10 }}>
              <summary style={{ cursor: 'pointer', fontSize: 13, color: 'var(--v2-ink3)', minHeight: 32 }}>{semNota.length} {semNota.length === 1 ? 'cliente' : 'clientes'} ainda sem dados no mês</summary>
              <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--v2-ink2)', lineHeight: 1.7 }}>
                {semNota.map((c, k) => <span key={c.clienteId}>{k ? ' · ' : ''}<button type="button" onClick={() => setAberto({ id: c.clienteId, criar: false })} style={linkBtn}>{c.nome}</button></span>)}
              </p>
            </details>
          )}
        </section>
      )}

      {selecionado && aberto && (
        <PainelCliente key={selecionado.clienteId} c={selecionado} mes={mes} cfg={cfg} criar={aberto.criar} mobile={mobile}
          onClose={() => setAberto(null)} onMudou={carregar} onAbrirTarefa={onAbrirTarefa} />
      )}
      {ajustes && <AjustesSaude cfg={cfg} onClose={() => setAjustes(false)} onSalvo={c => { setCfg(c); carregar() }} />}
    </div>
  )
}

const btnMini: React.CSSProperties = { width: 30, height: 30, border: '1px solid var(--v2-rule)', background: 'var(--v2-surface)', borderRadius: 8, cursor: 'pointer', color: 'var(--v2-ink2)', fontFamily: 'inherit', fontSize: 14 }
const itemMenu: React.CSSProperties = { display: 'block', width: '100%', textAlign: 'left', padding: '10px 12px', minHeight: 40, background: 'none', border: 0, borderRadius: 8, cursor: 'pointer', fontFamily: 'inherit', fontSize: 14, color: 'var(--v2-ink)' }
const linkBtn: React.CSSProperties = { background: 'none', border: 0, padding: 0, cursor: 'pointer', fontFamily: 'inherit', fontSize: 'inherit', color: 'var(--v2-info)', textDecoration: 'underline' }
const btnPrim: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, padding: '0 18px', borderRadius: 11, border: 0, background: 'var(--v2-amber-on)', color: '#17150E', fontWeight: 800, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }
const btnSec: React.CSSProperties = { minHeight: 40, padding: '0 14px', borderRadius: 10, border: '1px solid var(--v2-rule)', background: 'var(--v2-surface)', color: 'var(--v2-ink)', fontWeight: 700, fontSize: 13.5, cursor: 'pointer', fontFamily: 'inherit' }
const campo: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', background: 'var(--v2-surface)', color: 'var(--v2-ink)', fontFamily: 'inherit', fontSize: 14 }
const rotuloCampo: React.CSSProperties = { display: 'block', fontSize: 12.5, fontWeight: 700, color: 'var(--v2-ink2)', marginBottom: 5 }

function Linha({ c, i, mobile, onAbrir }: { c: SaudeCliente; i: number; mobile: boolean; onAbrir: (criar: boolean) => void }) {
  const plano = c.acao && c.acao.status !== 'concluido' ? c.acao : undefined
  const verde = c.cor === 'verde'
  const nota = <span style={{ fontSize: 24, fontWeight: 800, color: c.cor ? COR[c.cor] : 'var(--v2-ink3)', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{c.nota ?? '—'}</span>
  const acao = plano
    ? <button type="button" onClick={() => onAbrir(false)} style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, width: '100%', minHeight: 44 }}>
        <span><span style={{ display: 'block', fontSize: 14, fontWeight: 700, color: 'var(--v2-ink)' }}>{plano.titulo}</span><span style={{ display: 'block', fontSize: 12, color: 'var(--v2-ink3)', marginTop: 2 }}>{plano.responsavel.split(' ')[0]} · até {ddmm(plano.prazo)}</span></span>
        <span aria-hidden style={{ color: 'var(--v2-ink3)' }}>›</span>
      </button>
    : !verde
      ? <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--v2-hot)', background: 'var(--v2-hot-bg)', borderRadius: 6, padding: '3px 8px' }}>Sem plano</span>
          <button type="button" onClick={() => onAbrir(true)} style={btnPrim}>+ Criar plano</button>
        </div>
      : <button type="button" onClick={() => onAbrir(false)} style={{ ...linkBtn, color: 'var(--v2-ink3)', textDecoration: 'none', minHeight: 44 }}>Em dia ›</button>

  if (mobile) {
    return (
      <article className="anim-item" style={{ ['--i' as any]: i, background: 'var(--v2-surface)', border: '1px solid var(--v2-rule)', borderRadius: 14, padding: 14, display: 'flex', flexDirection: 'column', gap: 10, opacity: verde ? 0.85 : 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Ponto cor={c.cor} />
          <button type="button" onClick={() => onAbrir(false)} style={{ flex: 1, minWidth: 0, background: 'none', border: 0, padding: 0, textAlign: 'left', fontFamily: 'inherit', fontSize: 15.5, fontWeight: 700, color: 'var(--v2-ink)', cursor: 'pointer', minHeight: 40 }}>{c.nome}</button>
          {nota}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--v2-ink2)' }}>{c.motivo}</p>
          <Tendencia c={c} />
        </div>
        {acao}
      </article>
    )
  }
  return (
    <article className="anim-item" style={{ ['--i' as any]: i, display: 'grid', gridTemplateColumns: 'minmax(220px, 1.1fr) 150px minmax(140px, 1fr) minmax(220px, 1fr)', gap: 20, alignItems: 'center', padding: '18px 0', borderTop: i ? '1px solid var(--v2-rule)' : 0, opacity: verde ? 0.8 : 1 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
        <Ponto cor={c.cor} />
        <button type="button" onClick={() => onAbrir(false)} title={`${c.nome} · ${moeda(c.fee)}/mês`} style={{ flex: 1, minWidth: 0, background: 'none', border: 0, padding: 0, textAlign: 'left', fontFamily: 'inherit', fontSize: 15, fontWeight: 700, color: 'var(--v2-ink)', cursor: 'pointer', lineHeight: 1.3, minHeight: 40 }}>{c.nome}</button>
        {nota}
      </div>
      <button type="button" onClick={() => onAbrir(false)} aria-label={`Ver tendência de ${c.nome}`} style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer' }}><Tendencia c={c} /></button>
      <p style={{ margin: 0, fontSize: 14, color: 'var(--v2-ink2)', lineHeight: 1.5 }}>{c.motivo}</p>
      <div>{acao}</div>
    </article>
  )
}

// ---------------------------------------------------------------- detalhe do cliente
type Pessoa = { email: string; nome?: string }

function PainelCliente(props: { c: SaudeCliente; mes: string; cfg?: ConfigSaude; criar: boolean; mobile: boolean; onClose: () => void; onMudou: () => void; onAbrirTarefa?: (id: string) => void }) {
  if (typeof document === 'undefined') return null
  return createPortal(<LimiteDeErro onFechar={props.onClose} titulo="Não foi possível abrir o cliente"><PainelInterno {...props} /></LimiteDeErro>, document.body)
}

function PainelInterno({ c, mes, cfg, criar, mobile, onClose, onMudou, onAbrirTarefa }: { c: SaudeCliente; mes: string; cfg?: ConfigSaude; criar: boolean; mobile: boolean; onClose: () => void; onMudou: () => void; onAbrirTarefa?: (id: string) => void }) {
  const [form, setForm] = useState(criar)
  const [equipe, setEquipe] = useState<Pessoa[]>([])
  const daqui7 = useMemo(() => { const d = new Date(Date.now() + 7 * 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }, [])
  const [titulo, setTitulo] = useState('')
  const [resp, setResp] = useState(c.responsavelEmail || '')
  const [prazo, setPrazo] = useState(daqui7)
  const [salvando, setSalvando] = useState(false)
  const [lancando, setLancando] = useState<ChaveCriterio | null>(null)
  const [trocandoResp, setTrocandoResp] = useState(false)
  const ativo = c.acao && c.acao.status !== 'concluido' ? c.acao : undefined

  useEffect(() => {
    fetch('/api/equipe').then(r => r.json()).then(d => setEquipe(Array.isArray(d) ? d : [])).catch(() => {})
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', esc)
    const antes = document.body.style.overflow; document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', esc); document.body.style.overflow = antes }
  }, [onClose])

  async function criarPlano() {
    if (!titulo.trim() || !resp || !prazo) { toast('Preencha o que fazer, o responsável e o prazo.', 'erro'); return }
    setSalvando(true)
    const r = await fetch('/api/saude/acao', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clienteId: c.clienteId, titulo, responsavelEmail: resp, prazo, motivo: c.motivo }) }).then(x => x.json().then(j => ({ ok: x.ok, j }))).catch(() => ({ ok: false, j: {} as any }))
    setSalvando(false)
    if (!r.ok) { toast(r.j?.error || 'Não foi possível criar o plano.', 'erro'); return }
    toast('Plano criado. A ação virou uma tarefa do cliente.', 'sucesso')
    setForm(false); setTitulo(''); onMudou()
  }
  async function concluir() {
    if (!ativo) return
    setSalvando(true)
    const ok = await fetch('/api/tarefas', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: ativo.id, status: 'concluido' }) }).then(x => x.ok).catch(() => false)
    setSalvando(false)
    if (!ok) { toast('Não foi possível concluir.', 'erro'); return }
    toast('Plano de ação concluído.', 'sucesso'); onMudou()
  }

  const delta = c.variacao
  const rodapeBotao = form
    ? <button type="button" onClick={criarPlano} disabled={salvando} style={{ ...btnPrim, width: '100%' }}>{salvando ? 'Criando…' : '+ Criar plano'}</button>
    : ativo
      ? <button type="button" onClick={concluir} disabled={salvando} style={{ ...btnPrim, width: '100%' }}>{salvando ? 'Concluindo…' : '✓ Concluir'}</button>
      : <button type="button" onClick={() => setForm(true)} style={{ ...btnPrim, width: '100%' }}>+ Criar plano</button>

  return (
    <div onClick={fecharFora(onClose)} className="anim-overlay" style={{ position: 'fixed', inset: 0, zIndex: 1500, background: 'rgba(0,0,0,0.4)' }}>
      <aside role="dialog" aria-modal="true" aria-label={`Saúde de ${c.nome}`} onClick={e => e.stopPropagation()} className={mobile ? 'anim-folha' : 'anim-in'}
        style={{ position: 'fixed', top: 0, right: 0, bottom: 0, width: mobile ? '100%' : 'min(640px, 100%)', background: 'var(--v2-surface)', display: 'flex', flexDirection: 'column', boxShadow: '-10px 0 40px rgba(0,0,0,0.18)', paddingTop: mobile ? 'var(--safe-top)' : 0 }}>
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: mobile ? '16px 16px 24px' : '28px 32px 30px' }}>
          <header style={{ position: 'relative', paddingRight: 48 }}>
            <button type="button" onClick={onClose} aria-label="Fechar" style={{ position: 'absolute', right: 0, top: 0, width: 40, height: 40, borderRadius: 10, border: '1px solid var(--v2-rule)', background: 'var(--v2-surface)', fontSize: 18, cursor: 'pointer', color: 'var(--v2-ink2)' }}>×</button>
            <h2 style={{ margin: 0, fontSize: 24, fontWeight: 800, color: 'var(--v2-ink)', lineHeight: 1.2 }}>{c.nome}</h2>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--v2-ink3)' }}>Saúde da conta · {nomeMes(mes)}</p>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 16 }}>
              <span style={{ fontSize: 34, fontWeight: 800, color: c.cor ? COR[c.cor] : 'var(--v2-ink3)', fontVariantNumeric: 'tabular-nums' }}>{c.nota ?? '—'}</span>
              <div>
                <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: 'var(--v2-ink)' }}><Ponto cor={c.cor} />{c.cor ? ROTULO[c.cor] : 'Sem nota no mês'}</span>
                {delta != null && <span style={{ fontSize: 12.5, color: 'var(--v2-ink2)' }}>{delta === 0 ? 'Mesma nota do mês passado' : `${delta > 0 ? 'Subiu' : 'Caiu'} ${Math.abs(delta)} ${Math.abs(delta) === 1 ? 'ponto' : 'pontos'} desde o mês passado`}</span>}
              </div>
            </div>
            {c.tendencia.length > 1 && <div style={{ marginTop: 16 }}><Tendencia c={c} grande cfg={cfg} /></div>}
          </header>

          <section style={{ padding: '26px 0' }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 19, fontWeight: 800, color: 'var(--v2-ink)' }}>Plano de ação</h3>
            {form ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <p style={{ margin: 0, fontSize: 13.5, color: 'var(--v2-ink2)' }}>A ação vira uma tarefa do cliente.</p>
                <div><label style={rotuloCampo} htmlFor="sc-o-que">O que fazer</label><textarea id="sc-o-que" autoFocus rows={3} value={titulo} onChange={e => setTitulo(e.target.value)} placeholder={`Ex.: reunião de alinhamento sobre ${c.motivo.split(':')[0].toLowerCase()}`} style={{ ...campo, resize: 'vertical' }} /></div>
                <div><label style={rotuloCampo} htmlFor="sc-resp">Responsável</label>
                  <select id="sc-resp" value={resp} onChange={e => setResp(e.target.value)} style={campo}>
                    <option value="">Escolha…</option>
                    {equipe.map(p => <option key={p.email} value={p.email}>{p.nome || p.email}</option>)}
                  </select></div>
                <div><label style={rotuloCampo} htmlFor="sc-prazo">Prazo</label><input id="sc-prazo" type="date" value={prazo} onChange={e => setPrazo(e.target.value)} style={campo} /></div>
                <button type="button" onClick={() => setForm(false)} style={{ ...linkBtn, alignSelf: 'flex-start', color: 'var(--v2-ink2)' }}>Cancelar</button>
              </div>
            ) : ativo ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <p style={{ margin: 0, fontSize: 16, color: 'var(--v2-ink)' }}>{ativo.titulo}</p>
                <p style={{ margin: 0, fontSize: 13.5, color: 'var(--v2-ink2)' }}>{ativo.responsavel} · até {ddmm(ativo.prazo)} · {ativo.status === 'a_fazer' ? 'a fazer' : 'em andamento'}</p>
                {onAbrirTarefa && <button type="button" onClick={() => { onClose(); onAbrirTarefa(ativo.id) }} style={{ ...linkBtn, alignSelf: 'flex-start', marginTop: 6 }}>Abrir a tarefa</button>}
              </div>
            ) : (
              <div>
                <p style={{ margin: 0, fontSize: 14, color: 'var(--v2-ink2)' }}>{c.acao ? `${c.acao.titulo} · concluído` : c.cor === 'verde' ? 'Conta saudável, sem ação pendente.' : 'Este cliente ainda está sem plano de ação.'}</p>
                {c.cor && c.cor !== 'verde' && <p style={{ margin: '6px 0 0', fontSize: 14, color: 'var(--v2-ink2)' }}>{c.motivo}</p>}
              </div>
            )}
          </section>

          <section style={{ borderTop: '1px solid var(--v2-rule)', padding: '22px 0' }}>
            <h3 style={{ margin: '0 0 16px', fontSize: 16, fontWeight: 800, color: 'var(--v2-ink)' }}>O que compõe a nota</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              {c.criterios.map(cr => (
                <div key={cr.chave}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--v2-ink)' }}>{cr.nome}</span>
                    <span style={{ fontSize: 12, color: 'var(--v2-ink3)' }}>Peso {cr.peso}%</span>
                    <span style={{ marginLeft: 'auto', fontSize: 14, fontVariantNumeric: 'tabular-nums', color: 'var(--v2-ink)' }}>{cr.valor == null ? '—' : `${cr.valor}%`}</span>
                  </div>
                  <div style={{ height: 6, borderRadius: 999, background: 'var(--v2-surface2)', overflow: 'hidden', margin: '7px 0' }}>
                    {cr.valor != null && <div className="anim-barra" style={{ width: `${cr.valor}%`, height: '100%', borderRadius: 999, background: COR[corDoValor(cr.valor, cfg)] }} />}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <p style={{ flex: 1, margin: 0, fontSize: 12.5, color: 'var(--v2-ink2)' }}>{cr.detalhe}</p>
                    <span style={{ fontSize: 11.5, color: 'var(--v2-ink3)', background: 'var(--v2-surface2)', borderRadius: 6, padding: '3px 8px' }}>{cr.origem === 'automatico' ? 'Automático' : cr.origem === 'manual' ? 'Manual' : 'Sem dado'}</span>
                    {(cr.chave === 'pagamento' || cr.chave === 'resultado') && (
                      <button type="button" onClick={() => setLancando(l => (l === cr.chave ? null : cr.chave))} style={{ ...linkBtn, minHeight: 36, fontSize: 13.5 }}>Lançar</button>
                    )}
                  </div>
                  {lancando === cr.chave && (cr.chave === 'pagamento'
                    ? <LancarPagamento c={c} mes={mes} onPronto={() => { setLancando(null); onMudou() }} />
                    : <LancarResultado c={c} mes={mes} onPronto={() => { setLancando(null); onMudou() }} />)}
                </div>
              ))}
            </div>
          </section>

          <Reunioes c={c} mes={mes} onMudou={onMudou} />
          <details style={{ borderTop: '1px solid var(--v2-rule)', padding: '16px 0' }}>
            <summary style={{ cursor: 'pointer', fontSize: 15, fontWeight: 700, color: 'var(--v2-ink)', minHeight: 32 }}>Metas do cliente ({c.metas.length})</summary>
            <EditarMetas c={c} onPronto={onMudou} />
          </details>
          <details style={{ borderTop: '1px solid var(--v2-rule)', padding: '16px 0' }}>
            <summary style={{ cursor: 'pointer', fontSize: 15, fontWeight: 700, color: 'var(--v2-ink)', minHeight: 32 }}>NPS</summary>
            <p style={{ margin: '10px 0 0', fontSize: 14, color: 'var(--v2-ink2)' }}>
              {c.ultimoNps ? <>Última nota <strong style={{ color: 'var(--v2-ink)' }}>{c.ultimoNps.nota}</strong> em {ddmm(c.ultimoNps.em.slice(0, 10))}{c.ultimoNps.comentario ? ` · "${c.ultimoNps.comentario}"` : ''}</> : 'Ainda não respondeu. O convite sai sozinho por e-mail na primeira semana de janeiro, abril, julho e outubro.'}
            </p>
          </details>

          <footer style={{ marginTop: 8, paddingTop: 16, borderTop: '1px solid var(--v2-rule)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, fontSize: 12.5, color: 'var(--v2-ink3)' }}>
            {trocandoResp ? (
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
                <label htmlFor="sc-conta" style={{ whiteSpace: 'nowrap' }}>Conta com</label>
                <select id="sc-conta" autoFocus defaultValue={c.responsavelEmail || ''} style={{ ...campo, minHeight: 40, flex: 1, minWidth: 0 }}
                  onChange={async e => { if (await salvarCliente({ clienteId: c.clienteId, responsavelConta: e.target.value })) { setTrocandoResp(false); toast('Responsável pela conta salvo.', 'sucesso'); onMudou() } }}>
                  <option value="">Padrão (gestor de projetos do squad)</option>
                  {equipe.map(p => <option key={p.email} value={p.email}>{p.nome || p.email}</option>)}
                </select>
              </span>
            ) : (
              <span>Conta com {c.responsavelConta} <button type="button" onClick={() => setTrocandoResp(true)} style={{ ...linkBtn, fontSize: 12.5, minHeight: 32, padding: '0 4px' }}>Trocar</button></span>
            )}
            <span>{moeda(c.fee)}/mês</span>
          </footer>
        </div>
        <div style={{ flexShrink: 0, borderTop: '1px solid var(--v2-rule)', padding: mobile ? '12px 16px calc(12px + var(--safe-bottom))' : '14px 32px' }}>{rodapeBotao}</div>
      </aside>
    </div>
  )
}

async function salvarCliente(corpo: object): Promise<boolean> {
  const r = await fetch('/api/saude/cliente', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }).catch(() => null)
  if (!r?.ok) toast('Não foi possível salvar.', 'erro')
  return !!r?.ok
}

function LancarPagamento({ c, mes, onPronto }: { c: SaudeCliente; mes: string; onPronto: () => void }) {
  const [v, setV] = useState(c.lancamento.pagamento || 'em_dia')
  return (
    <div style={{ marginTop: 10, padding: 14, borderRadius: 12, background: 'var(--v2-surface1, var(--v2-surface2))', display: 'flex', flexDirection: 'column', gap: 10 }}>
      <label style={rotuloCampo} htmlFor="sc-pag">Pagamento de {nomeMes(mes)}</label>
      <select id="sc-pag" value={v} onChange={e => setV(e.target.value as any)} style={campo}>
        <option value="em_dia">Em dia · 100%</option><option value="atrasou">Atrasou · 50%</option><option value="nao_pagou">Não pagou · 0%</option>
      </select>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" style={btnSec} onClick={async () => { if (await salvarCliente({ clienteId: c.clienteId, mes, lancamento: { pagamento: v } })) onPronto() }}>Salvar lançamento</button>
        {c.lancamento.pagamento && <button type="button" style={{ ...linkBtn, color: 'var(--v2-ink2)' }} onClick={async () => { if (await salvarCliente({ clienteId: c.clienteId, mes, lancamento: { pagamento: '' } })) onPronto() }}>Limpar</button>}
      </div>
    </div>
  )
}

function LancarResultado({ c, mes, onPronto }: { c: SaudeCliente; mes: string; onPronto: () => void }) {
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(c.metas.map(m => [m.id, String(c.lancamento.realizados?.find(r => r.metaId === m.id)?.realizado ?? '')])))
  if (!c.metas.length) return <div style={{ marginTop: 10, padding: 14, borderRadius: 12, background: 'var(--v2-surface2)' }}><p style={{ margin: '0 0 8px', fontSize: 13.5, color: 'var(--v2-ink2)' }}>Cadastre a meta do cliente primeiro (até 3 indicadores com meta mensal).</p><EditarMetas c={c} onPronto={onPronto} /></div>
  return (
    <div style={{ marginTop: 10, padding: 14, borderRadius: 12, background: 'var(--v2-surface2)', display: 'flex', flexDirection: 'column', gap: 10 }}>
      {c.metas.map(m => m.fonte === 'anuncios' ? (
        <p key={m.id} style={{ margin: 0, fontSize: 13.5, color: 'var(--v2-ink2)' }}><strong style={{ color: 'var(--v2-ink)' }}>{m.nome}</strong>: vem dos anúncios · {c.lancamento.realizados?.find(r => r.metaId === m.id)?.realizado ?? 'sem lançamento no mês'} de {m.meta}</p>
      ) : (
        <div key={m.id}><label style={rotuloCampo} htmlFor={`sc-r-${m.id}`}>{m.nome}: realizado em {nomeMes(mes)} (meta {m.meta})</label>
          <input id={`sc-r-${m.id}`} type="number" inputMode="decimal" min={0} value={vals[m.id] || ''} onChange={e => setVals(s => ({ ...s, [m.id]: e.target.value }))} style={campo} /></div>
      ))}
      <button type="button" style={{ ...btnSec, alignSelf: 'flex-start' }} onClick={async () => {
        if (await salvarCliente({ clienteId: c.clienteId, mes, lancamento: { realizados: c.metas.filter(m => m.fonte !== 'anuncios').map(m => ({ metaId: m.id, realizado: vals[m.id] === '' ? null : Number(vals[m.id]) })) } })) onPronto()
      }}>Salvar lançamento</button>
    </div>
  )
}

function EditarMetas({ c, onPronto }: { c: SaudeCliente; onPronto: () => void }) {
  const [metas, setMetas] = useState(() => (c.metas.length ? c.metas : [{ id: '', nome: '', meta: 0, fonte: 'manual' as const }]).map(m => ({ ...m, meta: m.meta ? String(m.meta) : '', origem: m.fonte === 'anuncios' && m.objetivo ? m.objetivo : '' })))
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
      {metas.map((m, i) => (
        <div key={i} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 1fr) auto', gap: 8, alignItems: 'end' }}>
          <div><label style={rotuloCampo} htmlFor={`sc-mn-${i}`}>Indicador</label><input id={`sc-mn-${i}`} value={m.nome} placeholder="Ex.: leads no mês" onChange={e => setMetas(l => l.map((x, k) => (k === i ? { ...x, nome: e.target.value } : x)))} style={campo} /></div>
          <div><label style={rotuloCampo} htmlFor={`sc-mv-${i}`}>Meta mensal</label><input id={`sc-mv-${i}`} type="number" inputMode="decimal" min={0} value={m.meta} onChange={e => setMetas(l => l.map((x, k) => (k === i ? { ...x, meta: e.target.value } : x)))} style={campo} /></div>
          <button type="button" aria-label="Remover meta" onClick={() => setMetas(l => l.filter((_, k) => k !== i))} style={{ ...btnSec, minHeight: 44, width: 44, padding: 0 }}>×</button>
          <div style={{ gridColumn: '1 / -1' }}><label style={rotuloCampo} htmlFor={`sc-mo-${i}`}>De onde vem o número</label>
            <select id={`sc-mo-${i}`} value={m.origem} onChange={e => setMetas(l => l.map((x, k) => (k === i ? { ...x, origem: e.target.value } : x)))} style={campo}>
              <option value="">A equipe lança à mão</option>
              {OBJETIVOS.map(o => <option key={o.chave} value={o.chave}>Anúncios: {o.resultado.plural} ({o.label})</option>)}
            </select></div>
        </div>
      ))}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        {metas.length < 3 && <button type="button" style={{ ...linkBtn, fontSize: 13.5 }} onClick={() => setMetas(l => [...l, { id: '', nome: '', meta: '', fonte: 'manual', origem: '' }])}>+ Indicador</button>}
        <button type="button" style={btnSec} onClick={async () => {
          if (await salvarCliente({ clienteId: c.clienteId, metas: metas.map((m, i) => ({ id: m.id || `meta-${Date.now().toString(36)}-${i}`, nome: m.nome, meta: Number(m.meta), fonte: m.origem ? 'anuncios' : 'manual', objetivo: m.origem || undefined })) })) { toast('Metas salvas.', 'sucesso'); onPronto() }
        }}>Salvar metas</button>
      </div>
    </div>
  )
}

/** Reuniões com o cliente (F3): pauta padrão. A presença do cliente entra no engajamento. */
function Reunioes({ c, mes, onMudou }: { c: SaudeCliente; mes: string; onMudou: () => void }) {
  const hoje = useMemo(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }, [])
  const [aberto, setAberto] = useState(false)
  const [data, setData] = useState(hoje)
  const [presente, setPresente] = useState<boolean | null>(null)
  const [resultados, setResultados] = useState('')
  const [entregas, setEntregas] = useState('')
  const [proximos, setProximos] = useState('')
  const [percepcao, setPercepcao] = useState(0)
  const [salvando, setSalvando] = useState(false)
  const doMes = c.reunioes.filter(r => r.data.slice(0, 7) === mes)

  async function salvar() {
    if (presente == null) { toast('Diga se o cliente esteve presente.', 'erro'); return }
    setSalvando(true)
    const r = await fetch('/api/saude/reuniao', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clienteId: c.clienteId, data, presente, resultados, entregas, proximosPassos: proximos, percepcao: percepcao || undefined }) }).catch(() => null)
    setSalvando(false)
    if (!r?.ok) { toast('Não foi possível registrar a reunião.', 'erro'); return }
    toast('Reunião registrada.', 'sucesso')
    setAberto(false); setPresente(null); setResultados(''); setEntregas(''); setProximos(''); setPercepcao(0); setData(hoje)
    onMudou()
  }
  async function excluir(r: ReuniaoCliente) {
    const ok = await fetch('/api/saude/reuniao', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clienteId: c.clienteId, id: r.id }) }).then(x => x.ok).catch(() => false)
    if (!ok) { toast('Não foi possível excluir.', 'erro'); return }
    toast('Reunião excluída.', 'sucesso'); onMudou()
  }

  const opcao = (ativo: boolean) => ({ ...btnSec, flex: 1, background: ativo ? 'var(--v2-ink)' : 'var(--v2-surface)', color: ativo ? 'var(--v2-surface)' : 'var(--v2-ink)', borderColor: ativo ? 'var(--v2-ink)' : 'var(--v2-rule)' })
  return (
    <details style={{ borderTop: '1px solid var(--v2-rule)', padding: '16px 0' }}>
      <summary style={{ cursor: 'pointer', fontSize: 15, fontWeight: 700, color: 'var(--v2-ink)', minHeight: 32 }}>Reuniões ({doMes.length} no mês)</summary>
      {!aberto && <button type="button" onClick={() => setAberto(true)} style={{ ...btnSec, marginTop: 10 }}>+ Registrar reunião</button>}
      {aberto && (
        <div style={{ marginTop: 10, padding: 14, borderRadius: 12, background: 'var(--v2-surface2)', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div><label style={rotuloCampo} htmlFor="sc-rd">Data</label><input id="sc-rd" type="date" max={hoje} value={data} onChange={e => setData(e.target.value)} style={campo} /></div>
          <div><span style={rotuloCampo}>O cliente esteve presente?</span>
            <div style={{ display: 'flex', gap: 8 }} role="group" aria-label="Presença do cliente">
              <button type="button" aria-pressed={presente === true} onClick={() => setPresente(true)} style={opcao(presente === true)}>Sim</button>
              <button type="button" aria-pressed={presente === false} onClick={() => setPresente(false)} style={opcao(presente === false)}>Não</button>
            </div></div>
          <div><label style={rotuloCampo} htmlFor="sc-rr">Resultados</label><textarea id="sc-rr" rows={2} value={resultados} onChange={e => setResultados(e.target.value)} style={{ ...campo, resize: 'vertical' }} /></div>
          <div><label style={rotuloCampo} htmlFor="sc-re">Entregas</label><textarea id="sc-re" rows={2} value={entregas} onChange={e => setEntregas(e.target.value)} style={{ ...campo, resize: 'vertical' }} /></div>
          <div><label style={rotuloCampo} htmlFor="sc-rp">Próximos passos</label><textarea id="sc-rp" rows={2} value={proximos} onChange={e => setProximos(e.target.value)} style={{ ...campo, resize: 'vertical' }} /></div>
          <div><span style={rotuloCampo}>Percepção do cliente (1 a 5)</span>
            <div style={{ display: 'flex', gap: 6 }} role="group" aria-label="Percepção do cliente">
              {[1, 2, 3, 4, 5].map(n => <button key={n} type="button" aria-pressed={percepcao === n} onClick={() => setPercepcao(p => (p === n ? 0 : n))} style={{ ...opcao(percepcao === n), padding: 0 }}>{n}</button>)}
            </div></div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <button type="button" onClick={salvar} disabled={salvando} style={btnPrim}>{salvando ? 'Salvando…' : 'Registrar'}</button>
            <button type="button" onClick={() => setAberto(false)} style={{ ...linkBtn, color: 'var(--v2-ink2)' }}>Cancelar</button>
          </div>
        </div>
      )}
      {c.reunioes.length > 0 && (
        <ul style={{ listStyle: 'none', margin: '12px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {c.reunioes.map(r => (
            <li key={r.id} style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid var(--v2-rule)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, color: 'var(--v2-ink)' }}>
                <strong>{ddmm(r.data)}</strong>
                <span style={{ color: r.presente ? 'var(--v2-ok)' : 'var(--v2-hot)' }}>{r.presente ? 'Cliente presente' : 'Cliente ausente'}</span>
                {r.percepcao ? <span style={{ color: 'var(--v2-ink3)' }}>· percepção {r.percepcao}/5</span> : null}
                <button type="button" aria-label={`Excluir reunião de ${ddmm(r.data)}`} onClick={() => excluir(r)} style={{ ...linkBtn, marginLeft: 'auto', color: 'var(--v2-ink3)', fontSize: 12.5, minHeight: 32 }}>Excluir</button>
              </div>
              {[['Resultados', r.resultados], ['Entregas', r.entregas], ['Próximos passos', r.proximosPassos]].filter(([, t]) => t).map(([rot, t]) => (
                <p key={rot} style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--v2-ink2)', whiteSpace: 'pre-wrap' }}><span style={{ color: 'var(--v2-ink3)' }}>{rot}:</span> {t}</p>
              ))}
            </li>
          ))}
        </ul>
      )}
    </details>
  )
}

function AjustesSaude({ cfg, onClose, onSalvo }: { cfg?: ConfigSaude; onClose: () => void; onSalvo: (c: ConfigSaude) => void }) {
  const [pesos, setPesos] = useState<Record<string, string>>(() => Object.fromEntries(CRITERIOS.map(k => [k.chave, String(cfg?.pesos[k.chave] ?? '')])))
  const [verde, setVerde] = useState(String(cfg?.verdeMin ?? 75))
  const [amarelo, setAmarelo] = useState(String(cfg?.amareloMin ?? 50))
  const soma = Object.values(pesos).reduce((s, v) => s + (Number(v) || 0), 0)
  async function salvar() {
    const r = await fetch('/api/saude/config', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pesos: Object.fromEntries(Object.entries(pesos).map(([k, v]) => [k, Number(v)])), verdeMin: Number(verde), amareloMin: Number(amarelo) }) }).then(x => x.json().then(j => ({ ok: x.ok, j }))).catch(() => ({ ok: false, j: {} as any }))
    if (!r.ok) { toast(r.j?.error === 'nao autorizado' ? 'Só o administrador muda os pesos.' : 'Não foi possível salvar.', 'erro'); return }
    toast('Pesos e cortes salvos.', 'sucesso'); onSalvo(r.j.config); onClose()
  }
  return (
    <Folha titulo="Pesos e cortes" onClose={onClose} larguraDesktop={480} rodape={<button type="button" onClick={salvar} style={{ ...btnPrim, width: '100%' }}>Salvar</button>}>
      <p style={{ margin: '0 0 12px', fontSize: 13.5, color: 'var(--v2-ink2)' }}>Quanto cada critério pesa na nota. Critério sem dado no mês não conta: o peso dele se divide entre os outros.</p>
      {CRITERIOS.map(k => (
        <div key={k.chave} style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <label htmlFor={`sc-p-${k.chave}`} style={{ flex: 1, fontSize: 14, color: 'var(--v2-ink)' }}>{k.nome}</label>
          <input id={`sc-p-${k.chave}`} type="number" min={0} max={100} value={pesos[k.chave]} onChange={e => setPesos(p => ({ ...p, [k.chave]: e.target.value }))} style={{ ...campo, width: 90 }} />
        </div>
      ))}
      <p style={{ margin: '4px 0 16px', fontSize: 12.5, color: soma === 100 ? 'var(--v2-ink3)' : 'var(--v2-amber)' }}>Soma: {soma}{soma === 100 ? '' : ' (não precisa ser 100; a nota usa a proporção)'}</p>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div><label style={rotuloCampo} htmlFor="sc-cv">Verde a partir de</label><input id="sc-cv" type="number" min={0} max={100} value={verde} onChange={e => setVerde(e.target.value)} style={campo} /></div>
        <div><label style={rotuloCampo} htmlFor="sc-ca">Amarelo a partir de</label><input id="sc-ca" type="number" min={0} max={100} value={amarelo} onChange={e => setAmarelo(e.target.value)} style={campo} /></div>
      </div>
    </Folha>
  )
}
