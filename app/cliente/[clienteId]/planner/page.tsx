'use client'
import { useIsMobile } from '@/lib/useIsMobile'
import { useParams } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import Calendar from '@/app/components/Calendar'
import PostComposer from '@/app/components/PostComposer'
import dynamic from 'next/dynamic'
import { apareceNoPlanner } from '@/lib/plannerFiltro'
import { toast, confirmar } from '@/lib/toast'
import { fecharFora } from '@/lib/fecharModal'
import { camposYouTube } from '@/lib/youtubePost'
import SuspensaoPost from '@/app/components/SuspensaoPost'
import { useArea } from '@/app/components/Idioma'

// Acompanha o status da publicacao pelo proprio post (resiliente a requisicoes longas:
// Reels demoram e a conexao do navegador pode cair antes do servidor terminar).
async function acompanharPublicacao(id: string): Promise<{ ok: boolean; error?: string }> {
  for (let i = 0; i < 75; i++) { // ~5 min (75 x 4s)
    await new Promise(r => setTimeout(r, 4000))
    const p = await fetch(`/api/posts?id=${id}`).then(r => r.json()).catch(() => null)
    if (p?.status === 'publicado') return { ok: true }
    if (p?.status === 'falha_publicacao') return { ok: false, error: p.erroPublicacao || 'falha na publicação' }
  }
  return { ok: false, error: 'A publicação está demorando mais que o normal (Reels podem demorar). Aguarde alguns instantes e confira se o post foi publicado antes de tentar de novo.' }
}

function capaDoPost(post: any): string {
  const ehVideo = (u: string) => /\.(mp4|mov|m4v)(\?|$)/i.test(u || '')
  if (post?.thumbnail) return post.thumbnail
  const caps = post?.capasVideo || {}
  for (const url of (post?.imagens || [])) { if (caps[url]) return caps[url] }
  const img = (post?.imagens || []).find((u: string) => !ehVideo(u))
  if (img) return img
  return Object.values(caps)[0] as string || (post?.imagens || [])[0] || ''
}

function ImagemComFallback({ src }: { src: string }) {
  const [erro, setErro] = useState(false)
  if (erro) return <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--v2-ink3)', fontSize: 11 }}>Sem imagem</div>
  if (/\.(mp4|mov|m4v)(\?|$)/i.test(src || '')) return <video src={src} muted playsInline preload="metadata" onError={() => setErro(true)} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
  return <img src={src} alt="" onError={() => setErro(true)} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
}

const STATUS_COLOR: Record<string, string> = { rascunho: 'var(--v2-surface2)', aguardando_aprovacao: 'var(--v2-amber-bg)', corrigir: '#ffedd5', aprovado: 'var(--v2-ok-bg)', reprovado: 'var(--v2-hot-bg)', agendado: 'var(--v2-amber-bg)', publicando: 'var(--v2-info-bg)', publicado: 'var(--v2-ok-bg)', falha_publicacao: 'var(--v2-hot-bg)' }
const STATUS_LABEL: Record<string, string> = { rascunho: 'Rascunho', aguardando_aprovacao: 'Aguardando aprovação', corrigir: 'Ajuste solicitado', aprovado: 'Aprovado', reprovado: 'Reprovado', agendado: 'Agendado', publicando: 'Publicando...', publicado: 'Publicado', falha_publicacao: 'Falha' }

function paraDatetimeLocal(iso?: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  const tz = d.getTimezoneOffset() * 60000
  return new Date(d.getTime() - tz).toISOString().slice(0, 16)
}

// SUBIR EM MASSA (dono, 29/10/2026): vários posts de uma vez, já neste cliente.
const SubirEmMassa = dynamic(() => import('@/app/components/SubirEmMassa'), { ssr: false })

export default function PlannerPage() {
  const mobile = useIsMobile()
  const area = useArea()
  const { clienteId } = useParams()
  const [posts, setPosts] = useState<any[]>([])
  const [clientes, setClientes] = useState<any[]>([])
  const [cliente, setCliente] = useState<any>(null)
  const [view, setView] = useState<'lista' | 'calendario'>('lista')
  const [preview, setPreview] = useState<any>(null)
  const [previewSlide, setPreviewSlide] = useState(0)
  // Suspender é ação da EQUIPE (a rota recusa o papel cliente); o cliente não vê o botão.
  const { data: sessao } = useSession()
  const ehEquipe = !!sessao && (sessao.user as any)?.role !== 'cliente'
  const [legendaExpandida, setLegendaExpandida] = useState(false)
  useEffect(() => { setPreviewSlide(0); setLegendaExpandida(false) }, [preview])
  const [novoPost, setNovoPost] = useState(false)
  const [loteAberto, setLoteAberto] = useState(false)
  const [editPost, setEditPost] = useState<any>(null)
  const [enviando, setEnviando] = useState(false)
  const [salvandoRascunho, setSalvandoRascunho] = useState(false)
  // Publicacao em segundo plano (o modal "minimiza" e o progresso aparece num card flutuante)
  const [pubBg, setPubBg] = useState<{ id: string; titulo: string; capa: string; status: 'publicando' | 'ok' | 'falha'; error?: string } | null>(null)
  async function publicarEmBackground(id: string, titulo: string, capa: string) {
    setPubBg({ id, titulo, capa, status: 'publicando' })
    fetch('/api/publicar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) }).catch(() => {})
    const r = await acompanharPublicacao(id)
    setPubBg(prev => (prev && prev.id === id ? { ...prev, status: r.ok ? 'ok' : 'falha', error: r.error } : prev))
    carregar()
    if (r.ok) setTimeout(() => setPubBg(prev => (prev && prev.id === id && prev.status === 'ok' ? null : prev)), 6000)
  }

  function carregar() {
    fetch(`/api/posts?clienteId=${clienteId}`).then(r => r.json()).then(d => setPosts(Array.isArray(d) ? d : [])).catch(() => {})
  }
  useEffect(() => {
    carregar()
    fetch('/api/clientes').then(r => r.json()).then(d => setClientes(Array.isArray(d) ? d : [])).catch(() => {})
    fetch(`/api/clientes?id=${clienteId}`).then(r => r.json()).then(d => { if (d && !d.error) setCliente(d) }).catch(() => {})
  }, [clienteId])

  // Layout padrao da agencia (sem cor por cliente): botoes primarios no amarelo Soma10.
  const corCliente = 'var(--marca, var(--v2-amber-on))'
  const corClienteTexto = 'var(--marca-texto, var(--v2-ink))'

  // Cria/agenda/publica respeitando a acao escolhida no compositor
  async function enviarPost(valor: any) {
    const acao = valor.acao || 'publicar'
    const dataISO = valor.dataAgendada ? new Date(valor.dataAgendada).toISOString() : ''
    const body: any = { ...valor, dataAgendada: dataISO, clienteId, clienteNome: cliente?.nome }
    if (acao === 'rascunho') body.rascunhoInterno = true
    if (acao === 'agendar') body.statusInicial = 'agendado'
    if (acao === 'aprovacao') { body.statusInicial = 'aguardando_aprovacao'; body.etapa = 'aprovacao_criativo' } // etapa: aparece nas Aprovações do portal (filtram por etapa)

    const res = await fetch('/api/posts', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then(r => r.json()).catch(() => null)

    // Falhou (P3, 03/12): o editor continua aberto com o que foi preenchido.
    if (!res?.post) { toast(res?.error ? `Não foi possível criar o post: ${res.error}` : 'Não foi possível criar o post. Tente de novo.', 'erro'); return }

    if (acao === 'aprovacao' && res?.post) {
      // Copia o link ÚNICO do cliente (todos os materiais aguardando aprovação)
      const tk = await fetch('/api/aprovacao-link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clienteId }) }).then(x => x.json()).catch(() => null)
      const url = tk?.token ? `${window.location.origin}/aprovacoes/${tk.token}` : ''
      if (url && navigator.clipboard?.writeText) navigator.clipboard.writeText(url).catch(() => {})
      toast(url ? 'Enviado para aprovação! Link do cliente copiado.' : 'Enviado para aprovação.', 'sucesso')
      setNovoPost(false)
      carregar()
      return
    }

    if (acao === 'publicar' && res?.post?.id) {
      // Minimiza: fecha o modal e publica em segundo plano (com barra de progresso)
      setNovoPost(false)
      const capa = (res.post.imagens || [])[0] || ''
      publicarEmBackground(res.post.id, cliente?.nome || 'Post', capa)
      carregar()
      return
    }
    setNovoPost(false)
    carregar()
  }

  async function criarPost(valor: any) {
    setEnviando(true)
    await enviarPost(valor)
    setEnviando(false)
  }
  // Fechar o editor NUNCA joga trabalho fora (regra do sistema, 16/07; P4 03/12): fechar com
  // alteração salva sozinho, como no painel. Post novo vira rascunho; edição salva mantendo o estado.
  const valorAtual = useRef<any>(null)
  const valorAoAbrir = useRef<string>('')
  function aoMudarComposer(v: any) {
    if (!valorAoAbrir.current) valorAoAbrir.current = JSON.stringify(v)
    valorAtual.current = v
  }
  function fecharEditor() {
    const v = valorAtual.current
    const mudou = !!v && JSON.stringify(v) !== valorAoAbrir.current
    const temConteudo = !!v && (String(v.legenda || '').trim() || (v.imagens || []).length || v.dataAgendada)
    valorAtual.current = null; valorAoAbrir.current = ''
    if (mudou && temConteudo && !enviando) {
      if (editPost) atualizarPost({ ...v, acao: 'salvar' })
      else salvarRascunho(v)
      return // fecha quando gravar; com erro, o editor fica aberto com o aviso
    }
    setNovoPost(false); setEditPost(null)
  }

  async function salvarRascunho(valor: any) {
    setSalvandoRascunho(true)
    await enviarPost({ ...valor, acao: 'rascunho' })
    setSalvandoRascunho(false)
  }

  // Editar um post existente (rascunho/agendado) — usa PUT
  async function atualizarPost(valor: any) {
    if (!editPost) return
    setEnviando(true)
    const acao = valor.acao || 'salvar'
    const dataISO = valor.dataAgendada ? new Date(valor.dataAgendada).toISOString() : ''
    const updates: any = {
      id: editPost.id, legenda: valor.legenda, imagens: valor.imagens, formato: valor.formato,
      capasVideo: valor.capasVideo, redes: valor.redes, colaboradores: valor.colaboradores, dataAgendada: dataISO,
      // A etapa do Playbook e os perfis escolhidos na edição também são gravados (antes a
      // etapa escolhida aqui se perdia ao salvar).
      marcoId: valor.marcoId || '', subetapaId: valor.subetapaId || '',
      ...(valor.contaIds ? { contaIds: valor.contaIds } : {}),
      // Configurações do YouTube (só vêm quando a rede está marcada).
      ...camposYouTube(valor),
    }
    // Salvar NÃO desagenda (dono, 17/09): agendado com data nova continua agendado.
    // O status sai da regra rodando no servidor sobre o post gravado (P2, 03/12): a cópia desta
    // tela pode estar velha. Enviar para aprovação continua explícito.
    if (acao === 'aprovacao') updates.status = 'aguardando_aprovacao'
    else if (acao === 'agendar' || acao === 'salvar') updates.statusPorAcao = acao
    if (acao === 'aprovacao') updates.etapa = 'aprovacao_criativo' // etapa faz aparecer nas Aprovações do portal (que filtram por etapa)
    const res = await fetch('/api/posts', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(updates) }).then(r => r.json()).catch(() => null)
    // Falhou (P3, 03/12): o editor continua aberto com o que foi editado.
    if (!res?.post) { toast(res?.error ? `Não foi possível salvar: ${res.error}` : 'Não foi possível salvar. Tente de novo.', 'erro'); setEnviando(false); return }
    if (acao === 'aprovacao') { toast('Reenviado para aprovação!', 'sucesso'); setEnviando(false); setEditPost(null); carregar(); return }
    if (acao === 'publicar' && res?.post?.id) {
      // Minimiza: fecha o modal e publica em segundo plano (com barra de progresso)
      setEnviando(false)
      setEditPost(null)
      const capa = capaDoPost(res.post)
      publicarEmBackground(res.post.id, cliente?.nome || 'Post', capa)
      carregar()
      return
    }
    setEnviando(false)
    setEditPost(null)
    carregar()
  }

  async function excluirPost(id: string) {
    if (!(await confirmar('Excluir este post? Esta ação não pode ser desfeita.', { titulo: 'Excluir post', okLabel: 'Excluir', perigo: true }))) return
    const r = await fetch(`/api/posts?id=${id}`, { method: 'DELETE' }).then(x => x.json()).catch(() => ({ error: 'falha de conexão' }))
    if (r?.error) { toast(`Não foi possível excluir: ${r.error}`, 'erro'); return }
    setPreview(null)
    carregar()
  }

  function abrirEdicao(post: any) {
    setPreview(null)
    setEditPost(post)
  }

  async function republicar(id: string) {
    const post = posts.find(p => p.id === id)
    setPreview(null)
    publicarEmBackground(id, cliente?.nome || 'Post', post ? capaDoPost(post) : '')
  }

  // Regra e histórico das regressões: lib/plannerFiltro.ts (com testes).
  const filtrados = posts.filter(p => apareceNoPlanner(p as any))
    .sort((a, b) => new Date(b.dataAgendada || b.criadoEm).getTime() - new Date(a.dataAgendada || a.criadoEm).getTime())

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
        <h2 style={{ margin: 0, fontSize: 18, color: 'var(--v2-ink)' }}>{area('planner')}</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ display: 'flex', background: 'var(--v2-surface2)', borderRadius: 10, padding: 3 }}>
            {(['lista', 'calendario'] as const).map(v => (
              <button key={v} onClick={() => setView(v)} style={{
                padding: '7px 14px', border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 13, fontWeight: 700,
                background: view === v ? 'var(--v2-surface)' : 'transparent', color: view === v ? 'var(--v2-ink)' : 'var(--v2-ink3)',
                boxShadow: view === v ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
              }}>{v === 'lista' ? 'Lista' : 'Calendario'}</button>
            ))}
          </div>
          {ehEquipe && (
            <button onClick={() => setLoteAberto(true)} title="Vários posts de uma vez: cada um com a sua legenda, dia, horário e colab" style={{ padding: '8px 14px', background: 'var(--v2-surface)', color: 'var(--v2-ink)', border: '1.5px solid var(--v2-rule)', borderRadius: 10, fontWeight: 800, fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" /></svg> Subir em massa
            </button>
          )}
          <button onClick={() => setNovoPost(true)} style={{ padding: '9px 16px', background: corCliente, color: corClienteTexto, border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 16, lineHeight: 1 }}>+</span> Nova postagem
          </button>
        </div>
      </div>

      {view === 'calendario' && <Calendar posts={filtrados as any} onSelectPost={(p: any) => setPreview(p)} />}

      {view === 'lista' && (
        <>
          {filtrados.length === 0 && <p style={{ textAlign: 'center', padding: 60, color: 'var(--v2-ink3)', background: 'var(--v2-surface)', borderRadius: 14, border: '1px solid var(--v2-rule)' }}>Nenhum post ainda.</p>}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 12 }}>
            {filtrados.map(post => {
              const capa = capaDoPost(post)
              const dataMostrar = post.status === 'agendado' ? (post.dataAgendada || post.criadoEm) : (post.atualizadoEm || post.criadoEm)
              return (
                <div key={post.id} onClick={() => setPreview(post)} style={{ background: 'var(--v2-surface)', borderRadius: 12, overflow: 'hidden', cursor: 'pointer', border: '1px solid var(--v2-rule)' }}>
                  <div style={{ width: '100%', aspectRatio: post.formato === 'story' || post.formato === 'reel' ? '9/16' : '4/5', background: 'var(--v2-surface1)', position: 'relative', overflow: 'hidden' }}>
                    {capa ? <ImagemComFallback src={capa} /> : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--v2-ink3)', fontSize: 11 }}>Sem imagem</div>}
                  </div>
                  <div style={{ padding: 9 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 5 }}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--v2-ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{post.clienteNome}</span>
                      <span style={{ background: STATUS_COLOR[post.status] || 'var(--v2-surface2)', borderRadius: 999, padding: '2px 8px', fontSize: 9, fontWeight: 700, flexShrink: 0 }}>
                        {(post as any).suspenso ? 'Suspenso' : (STATUS_LABEL[post.status] || post.status)}
                      </span>
                    </div>
                    <p style={{ margin: '0 0 5px', fontSize: 10, color: 'var(--v2-ink3)' }}>{dataMostrar ? new Date(dataMostrar).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''}</p>
                    <p style={{ margin: 0, fontSize: 11, color: 'var(--v2-ink3)', lineHeight: 1.35, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{post.legenda}</p>
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}

      {loteAberto && <SubirEmMassa clientes={clientes} clienteFixo={String(clienteId)} onFechar={() => setLoteAberto(false)} onConcluido={() => carregar()} />}

      {/* Modal novo post / editar */}
      {(novoPost || editPost) && (
        <div onClick={fecharFora(fecharEditor, { perguntar: false })} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: mobile ? 'stretch' : 'center', justifyContent: 'center', zIndex: 1000, padding: mobile ? 0 : 20 }}>
          {/* No celular o editor ocupa a tela inteira (Mudança 2b, 21/11/2026). */}
          <div onClick={e => e.stopPropagation()} style={mobile
            ? { background: 'var(--v2-surface)', width: '100%', height: '100%', overflowY: 'auto', padding: 'calc(10px + var(--safe-top)) 14px 0', boxSizing: 'border-box' }
            : { background: 'var(--v2-surface)', borderRadius: 16, maxWidth: 700, width: '100%', maxHeight: '90vh', overflowY: 'auto', padding: 22 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <h3 style={{ margin: 0, fontSize: 16, color: 'var(--v2-ink)' }}>{editPost ? 'Editar postagem' : 'Nova postagem'}</h3>
              <button onClick={fecharEditor} aria-label="Fechar" style={{ width: mobile ? 40 : 28, height: mobile ? 40 : 28, borderRadius: 6, border: '1px solid var(--v2-rule)', background: 'var(--v2-surface)', cursor: 'pointer', fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--v2-ink3)' }}>x</button>
            </div>
            <PostComposer
              clientes={clientes}
              valorInicial={editPost ? {
                clienteId: editPost.clienteId,
                anexosTarefa: (editPost as any).anexosTarefa || [],
                marcoId: editPost.marcoId || '',
                subetapaId: editPost.subetapaId || '',
                ...(editPost.contaIds ? { contaIds: editPost.contaIds } : {}),
                legenda: editPost.legenda || '',
                dataAgendada: paraDatetimeLocal(editPost.dataAgendada),
                imagens: editPost.imagens || [],
                formato: editPost.formato || 'feed',
                colaboradores: editPost.colaboradores || [],
                capasVideo: editPost.capasVideo || {},
                redes: editPost.redes || ['instagram', 'facebook'],
                ...camposYouTube(editPost),
              } : { clienteId: clienteId as string }}
              onSubmit={editPost ? atualizarPost : criarPost}
              aoMudar={aoMudarComposer}
              onSalvarRascunho={editPost ? undefined : salvarRascunho}
              enviando={enviando}
              salvandoRascunho={salvandoRascunho}
              textoBotao="Agendar"
              travarCliente
              modoEdicao={!!editPost}
            />
          </div>
        </div>
      )}

      {/* Modal de preview */}
      {preview && (
        <div onClick={fecharFora(() => setPreview(null), { perguntar: false })} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: 'var(--v2-surface)', borderRadius: 16, maxWidth: 420, width: '100%', overflowY: 'auto', maxHeight: '92vh', display: 'flex', flexDirection: 'column' }}>
            {preview.imagens?.[0] && (() => {
              const imgs: string[] = preview.imagens
              const idx = Math.min(previewSlide, imgs.length - 1)
              const m = imgs[idx]
              const ehVideo = /\.(mp4|mov|m4v)(\?|$)/i.test(m)
              const ratio = preview.formato === 'story' || preview.formato === 'reel' ? '9/16' : '4/5'
              return (
                <div style={{ position: 'relative', width: '100%', aspectRatio: ratio, maxHeight: '46vh', background: 'var(--v2-ink)', overflow: 'hidden', flexShrink: 0 }}>
                  {ehVideo
                    ? <video src={m} poster={(preview.capasVideo || {})[m]} controls playsInline muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    : <img src={m} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                  {imgs.length > 1 && (
                    <>
                      {idx > 0 && (
                        <button type="button" onClick={() => setPreviewSlide(idx - 1)} aria-label="Anterior"
                          style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', width: 30, height: 30, borderRadius: '50%', border: 'none', background: 'rgba(255,255,255,0.85)', color: 'var(--v2-ink)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', boxShadow: '0 1px 4px rgba(0,0,0,0.25)' }}>
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
                        </button>
                      )}
                      {idx < imgs.length - 1 && (
                        <button type="button" onClick={() => setPreviewSlide(idx + 1)} aria-label="Próxima"
                          style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', width: 30, height: 30, borderRadius: '50%', border: 'none', background: 'rgba(255,255,255,0.85)', color: 'var(--v2-ink)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', boxShadow: '0 1px 4px rgba(0,0,0,0.25)' }}>
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18l6-6-6-6" /></svg>
                        </button>
                      )}
                      <div style={{ position: 'absolute', top: 8, right: 8, background: 'rgba(0,0,0,0.55)', color: 'var(--v2-surface)', fontSize: 11, fontWeight: 700, borderRadius: 999, padding: '2px 8px' }}>{idx + 1}/{imgs.length}</div>
                      <div style={{ position: 'absolute', bottom: 8, left: 0, right: 0, display: 'flex', justifyContent: 'center', gap: 5 }}>
                        {imgs.map((_, i) => (
                          <span key={i} onClick={() => setPreviewSlide(i)} style={{ width: 6, height: 6, borderRadius: '50%', background: i === idx ? 'var(--v2-surface)' : 'rgba(255,255,255,0.5)', boxShadow: '0 0 2px rgba(0,0,0,0.4)', cursor: 'pointer' }} />
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )
            })()}
            <div>
              {/* Barra de acoes estilo Instagram */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '12px 14px 6px' }}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--v2-ink)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 1 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z" /></svg>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--v2-ink)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 21l2-5.6A8.5 8.5 0 1 1 21 11.5z" /></svg>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--v2-ink)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" /></svg>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--v2-ink)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ marginLeft: 'auto' }}><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" /></svg>
              </div>
              {/* Legenda estilo Instagram: username + texto com "... mais" */}
              <div style={{ padding: '0 14px 12px' }}>
                {legendaExpandida ? (
                  <p style={{ margin: 0, fontSize: 13.5, color: 'var(--v2-ink)', lineHeight: 1.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                    <strong>{(cliente?.instagram || preview.clienteNome || '').replace(/^@/, '')}</strong>{' '}{preview.legenda}
                  </p>
                ) : (
                  <>
                    <p style={{ margin: 0, fontSize: 13.5, color: 'var(--v2-ink)', lineHeight: 1.5, wordBreak: 'break-word', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                      <strong>{(cliente?.instagram || preview.clienteNome || '').replace(/^@/, '')}</strong>{' '}{preview.legenda}
                    </p>
                    {(preview.legenda || '').length > 80 && (
                      <button onClick={() => setLegendaExpandida(true)} style={{ background: 'none', border: 'none', padding: 0, marginTop: 2, color: '#8e8e8e', fontSize: 13.5, cursor: 'pointer' }}>... mais</button>
                    )}
                  </>
                )}
              </div>
              <div style={{ padding: '0 14px 14px', borderTop: '1px solid var(--v2-rule)', paddingTop: 12 }}>
              {preview.dataAgendada && <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--v2-ink3)' }}>{new Date(preview.dataAgendada).toLocaleString('pt-BR')}</p>}
              {preview.status === 'falha_publicacao' && preview.erroPublicacao && (
                <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--v2-hot)', background: 'var(--v2-hot-bg)', borderRadius: 8, padding: '8px 10px' }}>Erro: {preview.erroPublicacao}</p>
              )}
              {(preview.status === 'corrigir' || preview.status === 'reprovado') && (preview.motivoReprovacao || (Array.isArray(preview.anotacoes) && preview.anotacoes.length > 0)) && (
                <div style={{ margin: '0 0 10px', fontSize: 12.5, color: 'var(--v2-amber)', background: 'var(--v2-amber-bg)', border: '1px solid var(--v2-amber-bg)', borderRadius: 8, padding: '10px 12px', lineHeight: 1.5 }}>
                  <strong>{preview.status === 'reprovado' ? 'Motivo da reprovação (cliente):' : 'Ajuste solicitado (cliente):'}</strong>
                  {preview.motivoReprovacao && <div style={{ marginTop: 4, whiteSpace: 'pre-wrap' }}>{preview.motivoReprovacao}</div>}
                  {Array.isArray(preview.anotacoes) && preview.anotacoes.length > 0 && (
                    <ol style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                      {preview.anotacoes.map((a: any, i: number) => <li key={i}>{a.text || a.texto}</li>)}
                    </ol>
                  )}
                </div>
              )}
              {/* SUSPENDER / REATIVAR (post inteiro ou uma rede) — lib/suspenderPost */}
              {ehEquipe && <SuspensaoPost post={preview} onAtualizado={(p: any) => { setPreview(p); carregar() }} />}
              {preview.status === 'falha_publicacao' && (
                <button onClick={() => republicar(preview.id)} style={{ width: '100%', padding: '11px 0', background: corCliente, color: corClienteTexto, border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 13, cursor: 'pointer', marginBottom: 8 }}>
                  Tentar publicar novamente
                </button>
              )}
              {(preview.status === 'rascunho' || preview.status === 'agendado' || preview.status === 'falha_publicacao' || preview.status === 'aguardando_aprovacao' || preview.status === 'corrigir' || preview.status === 'reprovado') && (
                <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                  <button onClick={() => abrirEdicao(preview)} style={{ flex: 1, padding: '10px 0', background: corCliente, color: corClienteTexto, border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Editar</button>
                  <button onClick={() => excluirPost(preview.id)} style={{ flex: 1, padding: '10px 0', background: 'var(--v2-surface)', color: 'var(--v2-hot)', border: '1px solid var(--v2-hot-bg)', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Excluir</button>
                </div>
              )}
              <button onClick={() => setPreview(null)} style={{ width: '100%', padding: '10px 0', background: 'var(--v2-surface1)', color: 'var(--v2-ink2)', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Fechar</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Card flutuante de publicacao em segundo plano (com barra de progresso) */}
      {pubBg && (
        <div style={{ position: 'fixed', right: 20, bottom: 20, width: 320, background: 'var(--v2-surface)', borderRadius: 14, boxShadow: '0 10px 36px rgba(0,0,0,0.20)', padding: 14, zIndex: 2000 }}>
          <style>{`@keyframes somaBarIndet { 0% { left: -40% } 100% { left: 100% } }`}</style>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            {pubBg.capa
              ? <div style={{ width: 40, height: 40, borderRadius: 8, overflow: 'hidden', flexShrink: 0, background: 'var(--v2-surface1)' }}><ImagemComFallback src={pubBg.capa} /></div>
              : <div style={{ width: 40, height: 40, borderRadius: 8, background: 'var(--v2-surface1)', flexShrink: 0 }} />}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--v2-ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{pubBg.titulo}</div>
              <div style={{ fontSize: 11, color: pubBg.status === 'ok' ? 'var(--v2-ok)' : pubBg.status === 'falha' ? 'var(--v2-hot)' : 'var(--v2-ink2)', marginTop: 1 }}>
                {pubBg.status === 'publicando' ? 'Publicando nas redes...' : pubBg.status === 'ok' ? 'Publicado com sucesso!' : 'Falha ao publicar'}
              </div>
            </div>
            {pubBg.status !== 'publicando' && (
              <button onClick={() => setPubBg(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--v2-ink3)', fontSize: 16, padding: 2, lineHeight: 1 }}>×</button>
            )}
          </div>
          {pubBg.status === 'publicando' && (
            <div style={{ marginTop: 10, height: 6, borderRadius: 999, background: 'var(--v2-surface2)', overflow: 'hidden', position: 'relative' }}>
              <div style={{ position: 'absolute', top: 0, bottom: 0, width: '40%', borderRadius: 999, background: corCliente, animation: 'somaBarIndet 1.2s infinite linear' }} />
            </div>
          )}
          {pubBg.status === 'falha' && (
            <>
              <p style={{ margin: '8px 0', fontSize: 11, color: 'var(--v2-hot)', lineHeight: 1.4 }}>{pubBg.error}</p>
              <button onClick={() => publicarEmBackground(pubBg.id, pubBg.titulo, pubBg.capa)} style={{ width: '100%', padding: '8px 0', background: corCliente, color: corClienteTexto, border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>Tentar de novo</button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
