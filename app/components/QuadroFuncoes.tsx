'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { v4 as uuid } from 'uuid'
import { useT } from './Idioma'
import Folha from './Folha'
import { toast, confirmar } from '@/lib/toast'
import { buscarFuncoes, moverItem, MAX_FUNCOES, MAX_ITENS_FUNCAO, type Funcao } from '@/lib/funcoes'

// QUADRO DE FUNÇÕES — pedido do dono em 22/11/2026, desenho aprovado pelo
// protótipo do Lovable. Responde "quem faz o quê na clínica?". Toda a equipe vê;
// só o admin edita, numa Folha que salva sozinha ao fechar (regra do sistema).
// Regras e busca em lib/funcoes; a rota é /api/funcoes.

type Pessoa = { email: string; nome: string; role?: string; foto?: string }
type Resposta = { funcoes: Funcao[]; equipe: Pessoa[]; podeEditar: boolean; atualizadoEm?: string; atualizadoPorNome?: string }

const cartao: React.CSSProperties = { background: 'var(--v2-surface)', borderRadius: 14, padding: 16, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', minWidth: 0, transition: 'opacity .15s ease' }
const rotulo: React.CSSProperties = { margin: '12px 0 6px', fontSize: 10.5, fontWeight: 800, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.05em' }
const campo: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '9px 11px', border: '1px solid var(--v2-rule)', borderRadius: 9, fontSize: 13.5, fontFamily: 'inherit', background: 'var(--v2-surface)', color: 'var(--v2-ink)' }
const botao: React.CSSProperties = { padding: '8px 14px', borderRadius: 9, border: '1px solid var(--v2-rule)', background: 'var(--v2-surface)', color: 'var(--v2-ink)', fontWeight: 700, fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit' }
const botaoPrincipal: React.CSSProperties = { ...botao, background: 'var(--marca, var(--v2-amber-on))', color: 'var(--marca-texto, var(--v2-ink))', border: 'none', fontWeight: 800 }
const botaoIcone: React.CSSProperties = { width: 30, height: 30, borderRadius: 8, border: '1px solid var(--v2-rule)', background: 'var(--v2-surface)', color: 'var(--v2-ink2)', cursor: 'pointer', fontSize: 13, lineHeight: 1, flexShrink: 0, fontFamily: 'inherit' }

const iniciais = (nome: string) => nome.replace(/^(dra?\.?|dr\.)\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase()

function Avatar({ p }: { p: Pessoa }) {
  return p.foto
    ? <img src={p.foto} alt="" style={{ width: 24, height: 24, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
    : <span aria-hidden style={{ width: 24, height: 24, borderRadius: '50%', background: 'var(--v2-surface2)', color: 'var(--v2-ink2)', fontSize: 10, fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{iniciais(p.nome) || '?'}</span>
}

export default function QuadroFuncoes() {
  const tr = useT()
  const [dados, setDados] = useState<Resposta | null>(null)
  const [erro, setErro] = useState(false)
  const [busca, setBusca] = useState('')
  const [editando, setEditando] = useState<Funcao | null>(null)
  const [salvando, setSalvando] = useState(false)
  const original = useRef('')

  const carregar = useCallback(() => {
    setErro(false)
    fetch('/api/funcoes').then(r => (r.ok ? r.json() : Promise.reject(r.status))).then((d: Resposta) => setDados(d)).catch(() => setErro(true))
  }, [])
  useEffect(() => { carregar() }, [carregar])

  const achado = useMemo(() => (dados ? buscarFuncoes(dados.funcoes, busca) : null), [dados, busca])
  const pessoaPor = useMemo(() => new Map((dados?.equipe || []).map(p => [p.email, p])), [dados])
  const pessoa = (email: string): Pessoa => pessoaPor.get(email) || { email, nome: email }

  async function gravar(corpo: object): Promise<boolean> {
    setSalvando(true)
    const r = await fetch('/api/funcoes', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })
      .then(x => x.json().catch(() => null)).catch(() => null)
    setSalvando(false)
    if (!r?.ok) { toast(r?.error || tr('fn.falha-salvar'), 'erro'); return false }
    setDados(d => (d ? { ...d, funcoes: r.funcoes, atualizadoEm: r.atualizadoEm, atualizadoPorNome: r.atualizadoPorNome } : d))
    return true
  }

  function abrir(f: Funcao) { const copia = JSON.parse(JSON.stringify(f)) as Funcao; original.current = JSON.stringify(copia); setEditando(copia) }
  // Função nova começa com nome; fechada sem mexer, ela não fica no quadro.
  const novaFuncao = () => abrir({ id: uuid(), nome: tr('fn.nova-nome'), objetivo: '', pessoas: [], itens: [] })
  const mudou = () => !!editando && JSON.stringify(editando) !== original.current

  // Fechar SALVA (regra do sistema: nunca "sair sem salvar"). Se a gravação
  // falhar, a Folha continua aberta e nada do que foi digitado se perde.
  async function fecharEditor() {
    if (!editando || !dados || salvando) return
    if (!mudou()) { setEditando(null); return }
    const limpa: Funcao = { ...editando, nome: editando.nome.trim() || tr('fn.sem-nome'), itens: editando.itens.filter(i => i.texto.trim()) }
    const existe = dados.funcoes.some(f => f.id === limpa.id)
    if (await gravar({ funcoes: existe ? dados.funcoes.map(f => (f.id === limpa.id ? limpa : f)) : [...dados.funcoes, limpa] })) {
      setEditando(null)
      toast(tr('fn.salvo'), 'sucesso')
    }
  }

  async function excluir() {
    if (!editando || !dados) return
    if (!(await confirmar(tr('fn.confirmar-excluir', { nome: editando.nome || tr('fn.sem-nome') }), { titulo: tr('fn.excluir'), okLabel: tr('comum.excluir'), perigo: true }))) return
    if (!dados.funcoes.some(f => f.id === editando.id)) { setEditando(null); return }
    if (await gravar({ funcoes: dados.funcoes.filter(f => f.id !== editando.id) })) setEditando(null)
  }

  const mudar = (fn: (f: Funcao) => Funcao) => setEditando(e => (e ? fn(e) : e))

  if (erro) return <p style={{ fontSize: 13, color: 'var(--v2-hot)' }}>{tr('fn.falha-carregar')} <button onClick={carregar} style={{ ...botao, padding: '4px 10px' }}>{tr('sd.tentar')}</button></p>
  if (!dados) return <p style={{ fontSize: 13, color: 'var(--v2-ink3)' }}>{tr('conta.carregando')}</p>

  const { funcoes, podeEditar } = dados
  const termo = busca.trim()

  return (
    <div style={{ maxWidth: 1100 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0, fontSize: 20, color: 'var(--v2-ink)' }}>{tr('fn.titulo')}</h2>
        <span style={{ flex: 1 }} />
        {podeEditar && funcoes.length > 0 && funcoes.length < MAX_FUNCOES && <button onClick={novaFuncao} style={botaoPrincipal}>+ {tr('fn.nova')}</button>}
      </div>
      <p style={{ margin: '4px 0 14px', fontSize: 13, color: 'var(--v2-ink3)' }}>{tr('fn.subtitulo')}</p>

      {funcoes.length === 0 ? (
        <div style={{ ...cartao, maxWidth: 560 }}>
          <p style={{ margin: 0, fontSize: 14, fontWeight: 700, color: 'var(--v2-ink)' }}>{tr('fn.vazio-titulo')}</p>
          {podeEditar ? (<>
            <p style={{ margin: '6px 0 14px', fontSize: 13, color: 'var(--v2-ink2)', lineHeight: 1.5 }}>{tr('fn.vazio-admin')}</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button onClick={async () => { if (await gravar({ usarModelo: true })) toast(tr('fn.modelo-pronto'), 'sucesso') }} disabled={salvando} style={botaoPrincipal}>{tr('fn.usar-modelo')}</button>
              <button onClick={novaFuncao} style={botao}>{tr('fn.comecar-vazio')}</button>
            </div>
          </>) : <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--v2-ink2)' }}>{tr('fn.vazio-equipe')}</p>}
        </div>
      ) : (<>
        <input type="search" value={busca} onChange={e => setBusca(e.target.value)} placeholder={tr('fn.buscar')} aria-label={tr('fn.buscar')}
          style={{ ...campo, maxWidth: 420, marginBottom: 8 }} />
        <p aria-live="polite" style={{ margin: '0 0 12px', minHeight: 16, fontSize: 12, color: 'var(--v2-ink3)' }}>
          {achado ? (achado.funcoes.size ? tr('fn.achou', { n: achado.funcoes.size, termo }) : tr('fn.nada', { termo })) : ''}
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))', gap: 14 }}>
          {funcoes.map(f => {
            const apagada = !!achado && !achado.funcoes.has(f.id)
            return (
              <section key={f.id} aria-label={f.nome} style={{ ...cartao, opacity: apagada ? 0.4 : 1, boxShadow: achado && !apagada ? '0 0 0 2px var(--v2-amber-on, #F8B311)' : cartao.boxShadow }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                  <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 800, color: 'var(--v2-ink)' }}>{f.nome}</h3>
                  <span style={{ flex: 1 }} />
                  {podeEditar && <button onClick={() => abrir(f)} style={{ background: 'none', border: 'none', padding: 0, fontSize: 12, fontWeight: 700, color: 'var(--v2-info)', cursor: 'pointer', fontFamily: 'inherit' }}>{tr('comum.editar')}</button>}
                </div>
                {f.objetivo && <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--v2-ink2)', lineHeight: 1.45 }}>{f.objetivo}</p>}
                <p style={rotulo}>{tr('fn.quem-ocupa')}</p>
                {f.pessoas.length ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {f.pessoas.map(e => { const p = pessoa(e); return (
                      <span key={e} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--v2-ink)' }}><Avatar p={p} />{p.nome}</span>
                    ) })}
                  </div>
                ) : <p style={{ margin: 0, fontSize: 12.5, color: 'var(--v2-ink3)' }}>{tr('fn.sem-pessoas')}</p>}
                <p style={rotulo}>{tr('fn.responde-por')}</p>
                {f.itens.length ? (
                  <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {f.itens.map(i => (
                      <li key={i.id} style={{ fontSize: 13, color: 'var(--v2-ink)', lineHeight: 1.45 }}>
                        <span style={achado?.itens.has(i.id) ? { background: 'var(--v2-amber-bg, #FFF4D6)', borderRadius: 4, padding: '0 3px', fontWeight: 700 } : undefined}>{i.texto}</span>
                      </li>
                    ))}
                  </ul>
                ) : <p style={{ margin: 0, fontSize: 12.5, color: 'var(--v2-ink3)' }}>{tr('fn.sem-itens')}</p>}
              </section>
            )
          })}
        </div>
        {dados.atualizadoEm && (
          <p style={{ margin: '12px 0 0', fontSize: 11.5, color: 'var(--v2-ink3)' }}>
            {dados.atualizadoPorNome
              ? tr('fn.atualizado', { data: new Date(dados.atualizadoEm).toLocaleDateString('pt-BR'), nome: dados.atualizadoPorNome })
              : tr('fn.atualizado-em', { data: new Date(dados.atualizadoEm).toLocaleDateString('pt-BR') })}
          </p>
        )}
      </>)}

      {editando && (
        <Folha titulo={tr('fn.editar-funcao')} onClose={fecharEditor} larguraDesktop={520} rodape={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }}>
            <button onClick={excluir} style={{ ...botao, color: 'var(--v2-hot)', borderColor: 'var(--v2-hot-bg, var(--v2-rule))' }}>{tr('fn.excluir')}</button>
            <span style={{ flex: 1 }} />
            <button onClick={fecharEditor} disabled={salvando} style={{ ...botaoPrincipal, cursor: salvando ? 'wait' : 'pointer' }}>{salvando ? tr('crm.salvando') : tr('fn.concluir')}</button>
          </div>
        }>
          <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)' }}>
            {tr('fn.nome')}
            <input value={editando.nome} onChange={e => mudar(f => ({ ...f, nome: e.target.value }))} maxLength={60} autoFocus style={{ ...campo, marginTop: 5, fontWeight: 700 }} />
          </label>
          <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginTop: 12 }}>
            {tr('fn.objetivo')}
            <textarea value={editando.objetivo} onChange={e => mudar(f => ({ ...f, objetivo: e.target.value }))} maxLength={240} rows={2} placeholder={tr('fn.objetivo-dica')} style={{ ...campo, marginTop: 5, resize: 'vertical' }} />
          </label>

          <p style={rotulo}>{tr('fn.quem-ocupa')}</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {dados.equipe.map(p => (
              <label key={p.email} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 0', fontSize: 13, color: 'var(--v2-ink)', cursor: 'pointer' }}>
                <input type="checkbox" checked={editando.pessoas.includes(p.email)} style={{ width: 17, height: 17, accentColor: 'var(--v2-amber-on, #F8B311)' }}
                  onChange={() => mudar(f => ({ ...f, pessoas: f.pessoas.includes(p.email) ? f.pessoas.filter(x => x !== p.email) : [...f.pessoas, p.email] }))} />
                <Avatar p={p} />{p.nome}
              </label>
            ))}
          </div>

          <p style={rotulo}>{tr('fn.responde-por')}</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {editando.itens.map((i, idx) => (
              <div key={i.id} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input value={i.texto} onChange={e => mudar(f => ({ ...f, itens: f.itens.map(x => (x.id === i.id ? { ...x, texto: e.target.value } : x)) }))}
                  maxLength={200} aria-label={tr('fn.item-n', { n: idx + 1 })} style={{ ...campo, flex: 1, minWidth: 0 }} />
                <button onClick={() => mudar(f => ({ ...f, itens: moverItem(f.itens, i.id, -1) }))} disabled={idx === 0} aria-label={tr('fn.subir')} title={tr('fn.subir')} style={{ ...botaoIcone, opacity: idx === 0 ? 0.35 : 1 }}>↑</button>
                <button onClick={() => mudar(f => ({ ...f, itens: moverItem(f.itens, i.id, 1) }))} disabled={idx === editando.itens.length - 1} aria-label={tr('fn.descer')} title={tr('fn.descer')} style={{ ...botaoIcone, opacity: idx === editando.itens.length - 1 ? 0.35 : 1 }}>↓</button>
                <button onClick={() => mudar(f => ({ ...f, itens: f.itens.filter(x => x.id !== i.id) }))} aria-label={tr('comum.remover')} title={tr('comum.remover')} style={{ ...botaoIcone, color: 'var(--v2-hot)' }}>×</button>
              </div>
            ))}
          </div>
          {editando.itens.length < MAX_ITENS_FUNCAO && (
            <button onClick={() => mudar(f => ({ ...f, itens: [...f.itens, { id: uuid(), texto: '' }] }))} style={{ ...botao, marginTop: 8 }}>+ {tr('fn.add-item')}</button>
          )}
        </Folha>
      )}
    </div>
  )
}
