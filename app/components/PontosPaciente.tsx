'use client'
import { useCallback, useEffect, useState } from 'react'
import { useT, useIdioma } from './Idioma'
import Folha from './Folha'
import { localeDe } from '@/lib/i18n'
import { toast, confirmar } from '@/lib/toast'
import type { ResumoPontos, ItemCatalogo, EventoExtrato } from '@/lib/pontos'

// PONTOS NA FICHA DA PACIENTE (pedido do dono em 22/11/2026; regras em lib/pontos).
// Saldo, o próximo resgate, o que vence logo, o extrato e o link que a paciente
// recebe. Resgate: admin e comercial; cancelar resgate: só o admin. Com o
// programa desligado, a seção não aparece.

type Ativo = { ativo: true; resumo: ResumoPontos; catalogo: ItemCatalogo[]; reaisPorPonto: number; validadeMeses: number; inicio: string; podeResgatar: boolean; podeCancelar: boolean; token: string | null }
type Dados = { ativo: false; podeConfigurar?: boolean } | Ativo

const rotulo: React.CSSProperties = { display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 6 }
const botaoTexto: React.CSSProperties = { background: 'none', border: 'none', padding: 0, fontSize: 12, fontWeight: 700, color: 'var(--v2-info)', cursor: 'pointer', fontFamily: 'inherit' }
const botaoPrincipal: React.CSSProperties = { padding: '8px 16px', borderRadius: 9, border: 'none', background: 'var(--marca, var(--v2-amber-on))', color: 'var(--marca-texto, var(--v2-ink))', fontWeight: 800, fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit' }

export default function PontosPaciente({ contatoId, nome }: { contatoId: string; nome?: string }) {
  const tr = useT()
  const { idioma } = useIdioma()
  const loc = localeDe(idioma)
  const [dados, setDados] = useState<Dados | null>(null)
  const [erro, setErro] = useState(false)
  const [resgatando, setResgatando] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [tudo, setTudo] = useState(false)

  const carregar = useCallback(() => {
    setErro(false)
    fetch(`/api/pontos?contatoId=${encodeURIComponent(contatoId)}`).then(r => (r.ok ? r.json() : Promise.reject(r.status))).then(setDados).catch(() => setErro(true))
  }, [contatoId])
  useEffect(() => { carregar() }, [carregar])

  if (erro) return <p style={{ margin: 0, fontSize: 12, color: 'var(--v2-ink3)' }}>{tr('pts.falha-carregar')}</p>
  if (!dados || !dados.ativo) return null
  const d = dados as Ativo
  const { resumo } = d
  const dia = (ymd: string) => new Date(ymd + 'T12:00').toLocaleDateString(loc, { day: '2-digit', month: '2-digit', year: 'numeric' })
  const url = (t: string) => `${window.location.origin}/pontos/${t}`

  async function post(corpo: object): Promise<any> {
    setOcupado(true)
    const r = await fetch('/api/pontos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contatoId, ...corpo }) })
      .then(x => x.json().catch(() => null)).catch(() => null)
    setOcupado(false)
    if (!r?.ok) { toast(r?.error || tr('pts.falha'), 'erro'); return null }
    return r
  }

  async function resgatar(item: ItemCatalogo) {
    if (!(await confirmar(tr('pts.confirmar-resgate', { item: item.nome, n: item.pontos, nome: nome || '' }), { titulo: tr('pts.resgatar'), okLabel: tr('pts.resgatar') }))) return
    const r = await post({ acao: 'resgatar', itemId: item.id })
    if (r) { setDados(r); setResgatando(false); toast(tr('pts.resgatado', { item: item.nome }), 'sucesso') }
  }

  async function cancelar(e: EventoExtrato & { tipo: 'resgate' }) {
    if (!(await confirmar(tr('pts.confirmar-cancelar', { item: e.item, n: e.pontos }), { titulo: tr('pts.cancelar-resgate'), okLabel: tr('pts.cancelar-resgate'), perigo: true }))) return
    const r = await post({ acao: 'cancelar', resgateId: e.refId })
    if (r) { setDados(r); toast(tr('pts.resgate-cancelado'), 'sucesso') }
  }

  async function linkDaPaciente(): Promise<string | null> {
    if (d.token) return url(d.token)
    const r = await post({ acao: 'link' })
    if (!r?.token) return null
    setDados(x => (x && x.ativo ? { ...x, token: r.token } : x))
    return url(r.token)
  }
  async function copiarLink() {
    const u = await linkDaPaciente()
    if (!u) return
    try { await navigator.clipboard.writeText(u); toast(tr('pts.link-copiado'), 'sucesso') } catch { window.prompt(tr('pts.copie-link'), u) }
  }
  async function verComoPaciente() {
    // A janela abre no clique (senão o navegador bloqueia) e recebe o endereço depois.
    const janela = window.open('', '_blank')
    const u = await linkDaPaciente()
    if (u && janela) janela.location.href = u
    else if (janela) janela.close()
  }

  const linhaExtrato = (e: EventoExtrato) => {
    const sinal = e.tipo === 'ganho' ? '+' : '−'
    const cor = e.tipo === 'ganho' ? 'var(--v2-ok)' : e.tipo === 'resgate' ? 'var(--v2-hot)' : 'var(--v2-ink3)'
    const titulo = e.tipo === 'ganho'
      ? [tr('pts.ganho'), e.procedimentos.join(', ')].filter(Boolean).join(' · ')
      : e.tipo === 'resgate' ? `${tr('pts.resgate')} · ${e.item}` : tr('pts.vencido')
    const detalhe = e.tipo === 'ganho' ? tr('pts.vence-em', { data: dia(e.vence) }) : e.tipo === 'resgate' && e.por ? tr('pts.por', { nome: e.por }) : ''
    return (
      <li key={`${e.tipo}-${e.refId}`} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '7px 0', borderTop: '1px solid var(--v2-surface1)' }}>
        <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--v2-ink3)', minWidth: 76, flexShrink: 0 }}>{dia(e.dia)}</span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 12.5, color: 'var(--v2-ink)', wordBreak: 'break-word' }}>{titulo}</span>
          {(detalhe || (e.tipo === 'resgate' && d.podeCancelar)) && (
            <span style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 11, color: 'var(--v2-ink3)' }}>
              {detalhe}
              {e.tipo === 'resgate' && d.podeCancelar && <button onClick={() => cancelar(e)} disabled={ocupado} style={{ ...botaoTexto, fontSize: 11, color: 'var(--v2-hot)' }}>{tr('pts.cancelar-resgate')}</button>}
            </span>
          )}
        </span>
        <span style={{ fontSize: 13, fontWeight: 800, color: cor, flexShrink: 0 }}>{sinal}{e.pontos.toLocaleString(loc)}</span>
      </li>
    )
  }

  const extrato = tudo ? resumo.extrato : resumo.extrato.slice(0, 5)
  const catalogo = [...d.catalogo].sort((a, b) => a.pontos - b.pontos)

  return (
    <div>
      <label style={rotulo}>{tr('pts.titulo')}</label>
      <div style={{ border: '1px solid var(--v2-rule)', borderRadius: 12, padding: 12, background: 'var(--v2-surface)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 26, fontWeight: 800, color: 'var(--v2-ink)', lineHeight: 1 }}>{resumo.saldo.toLocaleString(loc)}</span>
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--v2-ink3)' }}>{tr('pts.pontos')}</span>
          <span style={{ flex: 1 }} />
          {d.podeResgatar && catalogo.length > 0 && <button onClick={() => setResgatando(true)} style={botaoPrincipal}>{tr('pts.resgatar')}</button>}
        </div>
        <p style={{ margin: '8px 0 0', fontSize: 12.5, color: 'var(--v2-ink2)' }}>
          {resumo.proximo ? tr('pts.faltam', { n: resumo.proximo.faltam.toLocaleString(loc), item: resumo.proximo.item.nome }) : catalogo.length ? tr('pts.tudo-disponivel') : tr('pts.sem-catalogo')}
        </p>
        {resumo.vencendo.map(v => (
          <p key={v.vence} style={{ margin: '4px 0 0', fontSize: 12, fontWeight: 700, color: 'var(--v2-amber)' }}>{tr('pts.vencem', { n: v.pontos.toLocaleString(loc), data: dia(v.vence) })}</p>
        ))}
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 10 }}>
          <button onClick={copiarLink} disabled={ocupado} style={botaoTexto}>{tr('pts.copiar-link')}</button>
          <button onClick={verComoPaciente} disabled={ocupado} style={botaoTexto}>{tr('pts.ver-como-paciente')}</button>
        </div>
        {resumo.extrato.length ? (<>
          <p style={{ ...rotulo, margin: '12px 0 2px', fontSize: 11 }}>{tr('pts.extrato')}</p>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{extrato.map(linhaExtrato)}</ul>
          {resumo.extrato.length > 5 && <button onClick={() => setTudo(v => !v)} style={{ ...botaoTexto, marginTop: 6 }}>{tudo ? tr('pts.ver-menos') : tr('pts.ver-tudo', { n: resumo.extrato.length })}</button>}
        </>) : <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--v2-ink3)', lineHeight: 1.45 }}>{tr('pts.sem-movimento')}</p>}
      </div>

      {resgatando && (
        <Folha titulo={tr('pts.resgatar')} onClose={() => setResgatando(false)} larguraDesktop={460}>
          <p style={{ margin: '0 0 10px', fontSize: 13, color: 'var(--v2-ink2)' }}>{tr('pts.saldo-de', { nome: nome || '', n: resumo.saldo.toLocaleString(loc) })}</p>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {catalogo.map(i => {
              const pode = resumo.disponiveis.includes(i.id)
              return (
                <li key={i.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderTop: '1px solid var(--v2-surface1)', opacity: pode ? 1 : 0.6 }}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 13.5, fontWeight: 700, color: 'var(--v2-ink)' }}>{i.nome}</span>
                    <span style={{ fontSize: 12, color: 'var(--v2-ink3)' }}>{i.pontos.toLocaleString(loc)} {tr('pts.pontos')}</span>
                  </span>
                  {pode
                    ? <button onClick={() => resgatar(i)} disabled={ocupado} style={botaoPrincipal}>{tr('pts.resgatar')}</button>
                    : <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)' }}>{tr('pts.faltam-curto', { n: (i.pontos - resumo.saldo).toLocaleString(loc) })}</span>}
                </li>
              )
            })}
          </ul>
        </Folha>
      )}
    </div>
  )
}
