'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { v4 as uuid } from 'uuid'
import { useT, useIdioma } from './Idioma'
import { localeDe } from '@/lib/i18n'
import { toast } from '@/lib/toast'
import { abrirTarefa } from '@/lib/abrirTarefa'
import { pedirFichaContato } from '@/lib/conversaInterna'
import { fimDoDiaBR } from '@/lib/datas'
import {
  MAX_PRIORIDADES, sobrasSaoDeOntem, trazerSobras, adicionarPrioridade, adicionarItem, alternarItem, removerItem,
  alternarAuto, adicionarIdeia, removerIdeia, feitosPorUltimo,
  type EstadoDia, type ItemAuto, type IdeiaDia, type OrigemAuto,
} from '@/lib/seuDia'

// SEU DIA — pedido do dono em 22/11/2026, desenho aprovado pelo protótipo do
// Lovable. Mora no topo do Painel da clínica e numa aba própria do Comercial.
// As regras (virada do dia, sobras, o que entra sozinho) estão em lib/seuDia; a
// rota /api/seu-dia guarda o dia de cada pessoa. Cada mudança salva na hora.

type Resposta = { hoje: string; estado: EstadoDia; auto: ItemAuto[]; pessoa: { email: string; nome: string }; equipe?: { email: string; nome: string }[] }

const cartao: React.CSSProperties = { background: 'var(--v2-surface)', borderRadius: 14, padding: 16, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', minWidth: 0, display: 'flex', flexDirection: 'column' }
const vazio: React.CSSProperties = { margin: '4px 0 0', fontSize: 12.5, color: 'var(--v2-ink3)', lineHeight: 1.5 }
const botaoTexto: React.CSSProperties = { background: 'none', border: 'none', padding: '2px 0', fontSize: 12, fontWeight: 700, color: 'var(--v2-info)', cursor: 'pointer', fontFamily: 'inherit' }
const COR_ORIGEM: Record<OrigemAuto, string> = { agenda: 'var(--v2-info)', confirmacao: 'var(--v2-amber)', tarefa: 'var(--v2-ink2)', funil: 'var(--v2-ok)' }

function Bloco({ titulo, contador, children }: { titulo: string; contador?: number; children: React.ReactNode }) {
  return (
    <div style={cartao}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <span style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--v2-ink)' }}>{titulo}</span>
        {!!contador && <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--v2-ink2)', background: 'var(--v2-surface2)', borderRadius: 999, padding: '1px 8px' }}>{contador}</span>}
      </div>
      {children}
    </div>
  )
}

function Linha({ texto, feito, leitura, onAlternar, onRemover, rotuloRemover, extra }: {
  texto: string; feito?: boolean; leitura: boolean; onAlternar: () => void; onRemover?: () => void; rotuloRemover?: string; extra?: React.ReactNode
}) {
  return (
    <li style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '7px 0', borderTop: '1px solid var(--v2-surface1)' }}>
      <input type="checkbox" checked={!!feito} disabled={leitura} onChange={onAlternar} aria-label={texto}
        style={{ width: 18, height: 18, margin: '1px 0 0', accentColor: 'var(--v2-amber-on, #F8B311)', flexShrink: 0, cursor: leitura ? 'default' : 'pointer' }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <span style={{ fontSize: 13, lineHeight: 1.45, color: feito ? 'var(--v2-ink3)' : 'var(--v2-ink)', textDecoration: feito ? 'line-through' : 'none', wordBreak: 'break-word' }}>{texto}</span>
        {extra}
      </div>
      {onRemover && !leitura && (
        <button onClick={onRemover} aria-label={rotuloRemover} title={rotuloRemover}
          style={{ background: 'none', border: 'none', color: 'var(--v2-ink3)', cursor: 'pointer', fontSize: 17, lineHeight: 1, padding: '0 2px', flexShrink: 0 }}>×</button>
      )}
    </li>
  )
}

function Adicionar({ rotulo, onAdicionar }: { rotulo: string; onAdicionar: (t: string) => void }) {
  const [v, setV] = useState('')
  return (
    <form onSubmit={e => { e.preventDefault(); const t = v.trim(); if (t) { onAdicionar(t); setV('') } }} style={{ display: 'flex', gap: 6, marginTop: 10 }}>
      <input value={v} onChange={e => setV(e.target.value)} placeholder={rotulo} aria-label={rotulo} maxLength={300}
        style={{ flex: 1, minWidth: 0, padding: '8px 10px', border: '1px solid var(--v2-rule)', borderRadius: 9, fontSize: 13, fontFamily: 'inherit', background: 'var(--v2-surface)', color: 'var(--v2-ink)' }} />
      <button type="submit" aria-label={rotulo} title={rotulo}
        style={{ padding: '0 12px', border: '1px solid var(--v2-rule)', borderRadius: 9, background: 'var(--v2-surface1)', color: 'var(--v2-ink)', fontWeight: 800, fontSize: 16, cursor: 'pointer', fontFamily: 'inherit' }}>+</button>
    </form>
  )
}

export default function SeuDia({ onIr }: { onIr?: (aba: string) => void }) {
  const tr = useT()
  const { idioma } = useIdioma()
  const loc = localeDe(idioma)
  const router = useRouter()
  const { data: session } = useSession()
  const role = String((session?.user as any)?.role || '')
  const meuEmail = String(session?.user?.email || '').trim().toLowerCase()
  const meuNome = String(session?.user?.name || '')
  // O Comercial vive fora da operação: não cria nem abre tarefa por aqui.
  const mexeEmTarefa = role !== 'vendas'

  const [alvo, setAlvo] = useState('') // '' = o próprio dia
  const [dados, setDados] = useState<Resposta | null>(null)
  const [erro, setErro] = useState(false)
  const leitura = !!alvo && alvo !== meuEmail
  const estadoRef = useRef<EstadoDia | null>(null)
  const ultimoSalvar = useRef(0)

  const buscar = useCallback(() => fetch(`/api/seu-dia${alvo ? `?email=${encodeURIComponent(alvo)}` : ''}`)
    .then(r => (r.ok ? r.json() : Promise.reject(r.status))) as Promise<Resposta>, [alvo])

  const carregar = useCallback(() => {
    setErro(false)
    buscar().then(d => { estadoRef.current = d.estado; setDados(d) }).catch(() => setErro(true))
  }, [buscar])
  useEffect(() => { setDados(null); carregar() }, [carregar])

  // Cada mudança aparece na hora e salva em seguida; só a resposta da ÚLTIMA
  // gravação volta para a tela (uma resposta atrasada não desfaz um clique novo).
  function mudar(fn: (e: EstadoDia) => EstadoDia) {
    const atual = estadoRef.current
    if (!atual || leitura) return
    const novo = fn(atual)
    if (novo === atual) return
    estadoRef.current = novo
    setDados(d => (d ? { ...d, estado: novo } : d))
    const n = ++ultimoSalvar.current
    fetch('/api/seu-dia', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(novo) })
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(r => { if (n === ultimoSalvar.current && r?.estado) { estadoRef.current = r.estado; setDados(d => (d ? { ...d, estado: r.estado } : d)) } })
      .catch(() => toast(tr('sd.falha-salvar'), 'erro'))
  }

  // Só a parte automática recarrega (a tarefa nova aparece em "Fazer hoje" sem mexer no que a pessoa escreveu).
  const atualizarAuto = () => { buscar().then(d => setDados(x => (x ? { ...x, auto: d.auto } : x))).catch(() => {}) }

  async function virarTarefa(ideia: IdeiaDia) {
    if (!dados) return
    const r = await fetch('/api/tarefas', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ titulo: ideia.texto, responsavelEmail: meuEmail, responsavelNome: meuNome, prazo: fimDoDiaBR(dados.hoje), status: 'a_fazer' }),
    }).then(x => x.json().catch(() => null)).catch(() => null)
    if (!r?.ok) { toast(r?.error || r?.mensagem || tr('sd.falha-tarefa'), 'erro'); return }
    mudar(e => removerIdeia(e, ideia.id))
    toast(tr('sd.tarefa-criada'), 'sucesso')
    atualizarAuto()
  }

  function abrirAuto(a: ItemAuto) {
    if (a.origem === 'tarefa') { abrirTarefa(a.refId, url => router.push(url)); return }
    if (a.origem === 'funil') { if (a.contatoId) pedirFichaContato(a.contatoId); onIr?.('crm'); return }
    onIr?.('agenda')
  }

  const hora = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' }) : '')
  const textoAuto = (a: ItemAuto): string => {
    if (a.origem === 'agenda') return tr('sd.item-consulta', { hora: hora(a.hora), paciente: a.paciente || '' }) + (a.servico ? ` · ${a.servico}` : '')
    if (a.origem === 'confirmacao') return tr('sd.item-confirmar', { paciente: a.paciente || '', quando: tr(a.amanha ? 'sd.amanha-as' : 'sd.hoje-as', { hora: hora(a.hora) }) })
    if (a.origem === 'funil') return a.contexto ? `${a.titulo} · ${a.contexto}` : tr('sd.item-followup', { titulo: a.titulo || '' })
    return a.titulo || ''
  }

  const titulo = (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
      <h2 id="seu-dia-titulo" style={{ margin: 0, fontSize: 20, color: 'var(--v2-ink)' }}>{tr('sd.titulo')}</h2>
      {dados && <span style={{ fontSize: 13, color: 'var(--v2-ink3)' }}>{(() => { const s = new Date(dados.hoje + 'T12:00').toLocaleDateString(loc, { weekday: 'long', day: 'numeric', month: 'long' }); return s.charAt(0).toUpperCase() + s.slice(1) })()}</span>}
    </div>
  )

  if (erro) return (
    <section aria-labelledby="seu-dia-titulo" style={{ marginBottom: 24 }}>
      {titulo}
      <p style={{ ...vazio, color: 'var(--v2-hot)' }}>{tr('sd.falha-carregar')} <button onClick={carregar} style={botaoTexto}>{tr('sd.tentar')}</button></p>
    </section>
  )
  if (!dados) return (
    <section aria-labelledby="seu-dia-titulo" style={{ marginBottom: 24 }}>
      {titulo}
      <p style={vazio}>{tr('conta.carregando')}</p>
    </section>
  )

  const { estado, auto, hoje } = dados
  const prioridades = feitosPorUltimo(estado.prioridades)
  type Fazer = { chave: string; livre?: { id: string }; auto?: ItemAuto; texto: string; feito?: boolean }
  const fazer: Fazer[] = feitosPorUltimo([
    ...estado.itens.map(i => ({ chave: i.id, livre: { id: i.id }, texto: i.texto, feito: i.feito })),
    ...auto.map(a => ({ chave: a.id, auto: a, texto: textoAuto(a), feito: estado.feitosAuto.includes(a.id) })),
  ])
  const abertosFazer = fazer.filter(f => !f.feito).length
  const equipe = dados.equipe || []

  return (
    <section aria-labelledby="seu-dia-titulo" style={{ marginBottom: 24 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
        {titulo}
        <span style={{ flex: 1 }} />
        {leitura && <span style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--v2-ink2)', background: 'var(--v2-surface2)', borderRadius: 999, padding: '3px 10px' }}>{tr('sd.somente-leitura')}</span>}
        {role === 'admin' && equipe.length > 1 && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)' }}>
            {tr('sd.ver-dia-de')}
            <select value={alvo || meuEmail} onChange={e => setAlvo(e.target.value === meuEmail ? '' : e.target.value)}
              style={{ padding: '6px 8px', border: '1px solid var(--v2-rule)', borderRadius: 8, fontSize: 12.5, fontFamily: 'inherit', background: 'var(--v2-surface)', color: 'var(--v2-ink)' }}>
              {equipe.map(p => <option key={p.email} value={p.email}>{p.email === meuEmail ? tr('sd.voce', { nome: p.nome }) : p.nome}</option>)}
            </select>
          </label>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 14 }}>
        <Bloco titulo={tr('sd.prioridades')} contador={estado.prioridades.filter(p => !p.feito).length}>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {prioridades.map(p => (
              <Linha key={p.id} texto={p.texto} feito={p.feito} leitura={leitura} rotuloRemover={tr('comum.remover')}
                onAlternar={() => mudar(e => alternarItem(e, 'prioridades', p.id))} onRemover={() => mudar(e => removerItem(e, 'prioridades', p.id))} />
            ))}
          </ul>
          {leitura ? (!prioridades.length && <p style={vazio}>{tr('sd.vazio-prioridades')}</p>)
            : estado.prioridades.length >= MAX_PRIORIDADES ? <p style={{ ...vazio, marginTop: 10 }}>{tr('sd.limite-prioridades')}</p>
            : <Adicionar rotulo={tr('sd.add-prioridade')} onAdicionar={t => mudar(e => adicionarPrioridade(e, uuid(), t))} />}
        </Bloco>

        <Bloco titulo={tr('sd.fazer-hoje')} contador={abertosFazer}>
          {estado.sobras.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', background: 'var(--v2-amber-bg, var(--v2-surface1))', borderRadius: 10, padding: '8px 10px', margin: '2px 0 8px' }}>
              <span style={{ flex: 1, minWidth: 140, fontSize: 12.5, fontWeight: 700, color: 'var(--v2-ink)' }}
                title={estado.sobras.map(s => s.texto).join(' · ')}>
                {tr(sobrasSaoDeOntem(estado, hoje) ? 'sd.ficou-ontem' : 'sd.ficou-antes', { n: estado.sobras.length })}
              </span>
              {!leitura && <button onClick={() => mudar(trazerSobras)} style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid var(--v2-rule)', background: 'var(--v2-surface)', color: 'var(--v2-ink)', fontWeight: 700, fontSize: 12, cursor: 'pointer', fontFamily: 'inherit' }}>{tr('sd.trazer-hoje')}</button>}
            </div>
          )}
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {fazer.map(f => (
              <Linha key={f.chave} texto={f.texto} feito={f.feito} leitura={leitura} rotuloRemover={tr('comum.remover')}
                onAlternar={() => mudar(e => (f.auto ? alternarAuto(e, f.auto.id) : alternarItem(e, 'itens', f.livre!.id)))}
                onRemover={f.livre ? () => mudar(e => removerItem(e, 'itens', f.livre!.id)) : undefined}
                extra={f.auto && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
                    <span style={{ fontSize: 10.5, fontWeight: 800, color: COR_ORIGEM[f.auto.origem], background: 'var(--v2-surface2)', borderRadius: 999, padding: '1px 8px' }}>{tr(`sd.origem.${f.auto.origem}`)}</span>
                    {f.auto.atrasado && <span style={{ fontSize: 10.5, fontWeight: 800, color: 'var(--v2-hot)' }}>{tr('sd.atrasado')}</span>}
                    {(f.auto.origem !== 'tarefa' || mexeEmTarefa) && <button onClick={() => abrirAuto(f.auto!)} style={botaoTexto}>{tr('sd.abrir')}</button>}
                  </div>
                )} />
            ))}
          </ul>
          {!fazer.length && <p style={vazio}>{tr('sd.vazio-fazer')}</p>}
          {!leitura && <Adicionar rotulo={tr('sd.add-item')} onAdicionar={t => mudar(e => adicionarItem(e, uuid(), t))} />}
        </Bloco>

        <Bloco titulo={tr('sd.ideias')} contador={estado.ideias.length}>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {estado.ideias.map(i => (
              <li key={i.id} style={{ background: 'var(--v2-surface1)', borderRadius: 10, padding: '8px 10px' }}>
                <span style={{ fontSize: 13, lineHeight: 1.45, color: 'var(--v2-ink)', wordBreak: 'break-word' }}>{i.texto}</span>
                {!leitura && (
                  <div style={{ display: 'flex', gap: 12, marginTop: 4 }}>
                    {mexeEmTarefa && <button onClick={() => virarTarefa(i)} style={botaoTexto}>{tr('sd.virar-tarefa')}</button>}
                    <button onClick={() => { mudar(e => removerIdeia(e, i.id)); toast(tr('sd.ideia-arquivada'), 'info') }} style={{ ...botaoTexto, color: 'var(--v2-ink3)' }}>{tr('sd.arquivar')}</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {!estado.ideias.length && !leitura && <p style={vazio}>{tr('sd.vazio-ideias')}</p>}
          {!leitura && <Adicionar rotulo={tr('sd.anotar-ideia')} onAdicionar={t => mudar(e => adicionarIdeia(e, uuid(), t, new Date().toISOString()))} />}
        </Bloco>
      </div>
      <p style={{ margin: '10px 0 0', fontSize: 11.5, color: 'var(--v2-ink3)', lineHeight: 1.5 }}>{tr('sd.dica')}</p>
    </section>
  )
}
