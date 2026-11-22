'use client'
import { useEffect, useMemo, useState } from 'react'
import { v4 as uuid } from 'uuid'
import { useT } from './Idioma'
import { toast } from '@/lib/toast'
import type { ConfigPontos } from '@/lib/pontos'

// PROGRAMA DE PONTOS — Configurações (pedido do dono em 22/11/2026; regras em
// lib/pontos). Só o admin chega aqui. Grava no "Salvar" porque mudar o valor do
// ponto recalcula o saldo de todas as pacientes: a mudança precisa ser decidida.

type Procedimento = { id: string; nome: string; valorPadrao?: number }

const campo: React.CSSProperties = { padding: '9px 11px', border: '1px solid var(--v2-rule)', borderRadius: 9, fontSize: 13.5, fontFamily: 'inherit', background: 'var(--v2-surface)', color: 'var(--v2-ink)', boxSizing: 'border-box' }
const rotulo: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)' }
const botao: React.CSSProperties = { padding: '8px 14px', borderRadius: 9, border: '1px solid var(--v2-rule)', background: 'var(--v2-surface)', color: 'var(--v2-ink)', fontWeight: 700, fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit' }

export default function ProgramaPontosConfig() {
  const tr = useT()
  const [cfg, setCfg] = useState<ConfigPontos | null>(null)
  const [original, setOriginal] = useState('')
  const [procs, setProcs] = useState<Procedimento[]>([])
  const [novo, setNovo] = useState({ nome: '', pontos: '' })
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState(false)

  useEffect(() => {
    fetch('/api/pontos/config').then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(d => { setCfg(d.config); setOriginal(JSON.stringify(d.config)) }).catch(() => setErro(true))
    fetch('/api/procedimentos').then(r => r.json()).then(d => { if (Array.isArray(d?.procedimentos)) setProcs(d.procedimentos) }).catch(() => {})
  }, [])

  const mudou = !!cfg && JSON.stringify(cfg) !== original
  const porNome = useMemo(() => new Map(procs.map(p => [p.nome.trim().toLowerCase(), p])), [procs])
  const mudar = (parcial: Partial<ConfigPontos>) => setCfg(c => (c ? { ...c, ...parcial } : c))

  function escolherNome(nome: string) {
    // Procedimento do catálogo com preço de referência: sugere pontos = preço (ver a dica).
    const p = porNome.get(nome.trim().toLowerCase())
    setNovo(n => ({ nome, pontos: n.pontos || (p?.valorPadrao ? String(Math.round(p.valorPadrao)) : '') }))
  }

  function adicionar() {
    const nome = novo.nome.trim(), pontos = Math.round(Number(novo.pontos))
    if (!cfg || !nome || !(pontos > 0)) return
    mudar({ catalogo: [...cfg.catalogo, { id: uuid(), nome, pontos }] })
    setNovo({ nome: '', pontos: '' })
  }

  async function salvar() {
    if (!cfg) return
    setSalvando(true)
    const r = await fetch('/api/pontos/config', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cfg) })
      .then(x => x.json().catch(() => null)).catch(() => null)
    setSalvando(false)
    if (!r?.ok) { toast(r?.error || tr('pts.falha-salvar'), 'erro'); return }
    setCfg(r.config); setOriginal(JSON.stringify(r.config)); toast(tr('pts.salvo'), 'sucesso')
  }

  if (erro) return <p style={{ margin: 0, fontSize: 13, color: 'var(--v2-hot)' }}>{tr('pts.falha-carregar')}</p>
  if (!cfg) return <p style={{ margin: 0, fontSize: 13, color: 'var(--v2-ink3)' }}>{tr('conta.carregando')}</p>

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontWeight: 800, color: 'var(--v2-ink)', cursor: 'pointer' }}>
        <input type="checkbox" checked={cfg.ativo} onChange={e => mudar({ ativo: e.target.checked })} style={{ width: 18, height: 18, accentColor: 'var(--v2-amber-on, #F8B311)' }} />
        {tr('pts.ligado')}
      </label>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
        <label style={rotulo}>
          {tr('pts.reais-por-ponto')}
          <input type="number" min={1} step={1} inputMode="numeric" value={cfg.reaisPorPonto} onChange={e => mudar({ reaisPorPonto: Number(e.target.value) })} style={campo} />
        </label>
        <label style={rotulo}>
          {tr('pts.validade')}
          <input type="number" min={1} max={120} step={1} inputMode="numeric" value={cfg.validadeMeses} onChange={e => mudar({ validadeMeses: Number(e.target.value) })} style={campo} />
        </label>
        <label style={rotulo}>
          {tr('pts.inicio')}
          <input type="date" value={cfg.inicio} onChange={e => mudar({ inicio: e.target.value })} style={campo} />
        </label>
      </div>
      <p style={{ margin: 0, fontSize: 12, color: 'var(--v2-amber)', fontWeight: 700 }}>{tr('pts.aviso-recalculo')}</p>

      <label style={rotulo}>
        {tr('pts.whatsapp')}
        <input value={cfg.whatsapp || ''} onChange={e => mudar({ whatsapp: e.target.value })} inputMode="tel" placeholder="55 55 99999-0000" style={{ ...campo, maxWidth: 260 }} />
      </label>

      <div>
        <p style={{ margin: '4px 0 2px', fontSize: 13, fontWeight: 800, color: 'var(--v2-ink)' }}>{tr('pts.catalogo')}</p>
        <p style={{ margin: '0 0 8px', fontSize: 12, color: 'var(--v2-ink3)', lineHeight: 1.45 }}>{tr('pts.dica-catalogo', { pct: Math.round(100 / Math.max(1, cfg.reaisPorPonto)) })}</p>
        {cfg.catalogo.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
            {cfg.catalogo.map(i => (
              <div key={i.id} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input value={i.nome} aria-label={tr('pts.item-nome')} onChange={e => mudar({ catalogo: cfg.catalogo.map(x => (x.id === i.id ? { ...x, nome: e.target.value } : x)) })} style={{ ...campo, flex: 1, minWidth: 0 }} />
                <input type="number" min={1} step={1} inputMode="numeric" value={i.pontos} aria-label={tr('pts.item-pontos')}
                  onChange={e => mudar({ catalogo: cfg.catalogo.map(x => (x.id === i.id ? { ...x, pontos: Number(e.target.value) } : x)) })} style={{ ...campo, width: 110 }} />
                <button onClick={() => mudar({ catalogo: cfg.catalogo.filter(x => x.id !== i.id) })} aria-label={tr('comum.remover')} title={tr('comum.remover')}
                  style={{ ...botao, padding: '6px 10px', color: 'var(--v2-hot)' }}>×</button>
              </div>
            ))}
          </div>
        )}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <input list="pts-procedimentos" value={novo.nome} onChange={e => escolherNome(e.target.value)} placeholder={tr('pts.item-nome')} aria-label={tr('pts.item-nome')} style={{ ...campo, flex: 1, minWidth: 180 }} />
          <datalist id="pts-procedimentos">{procs.map(p => <option key={p.id} value={p.nome} />)}</datalist>
          <input type="number" min={1} step={1} inputMode="numeric" value={novo.pontos} onChange={e => setNovo(n => ({ ...n, pontos: e.target.value }))} placeholder={tr('pts.item-pontos')} aria-label={tr('pts.item-pontos')} style={{ ...campo, width: 110 }}
            onKeyDown={e => { if (e.key === 'Enter') adicionar() }} />
          <button onClick={adicionar} disabled={!novo.nome.trim() || !(Number(novo.pontos) > 0)} style={botao}>+ {tr('pts.adicionar')}</button>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <button onClick={salvar} disabled={!mudou || salvando}
          style={{ ...botao, background: mudou ? 'var(--v2-ink)' : 'var(--v2-surface1)', color: mudou ? 'var(--v2-surface)' : 'var(--v2-ink3)', border: 'none', cursor: mudou && !salvando ? 'pointer' : 'default' }}>
          {salvando ? tr('crm.salvando') : tr('comum.salvar')}
        </button>
        {cfg.atualizadoEm && <span style={{ fontSize: 11.5, color: 'var(--v2-ink3)' }}>{cfg.atualizadoPorNome
          ? tr('fn.atualizado', { data: new Date(cfg.atualizadoEm).toLocaleDateString('pt-BR'), nome: cfg.atualizadoPorNome })
          : tr('fn.atualizado-em', { data: new Date(cfg.atualizadoEm).toLocaleDateString('pt-BR') })}</span>}
      </div>
    </div>
  )
}
