'use client'
import { useRouter } from 'next/navigation'
import { abrirTarefa } from '@/lib/abrirTarefa'
import { tarefaDaPauta, tarefaAberta, anexosCriativoPronto, STATUS_TAREFA_LABEL } from '@/lib/producaoVinculo'
import { revisaoInternaDoCriativo, podeEnviarAoCliente } from '@/lib/esteiraFluxo'
import { emRodadaDeAjuste } from '@/lib/rodadaAjuste'
import { aprovarEReenviar } from '@/lib/reenvioCliente'
import { FORMATOS as FORMATOS_LIB } from '@/lib/formatoPost'
import { opcoesEtapas, separarValor, juntarValor, rotuloEtapa, opcaoDoValorAtual, type MarcoOpcao } from '@/lib/etapaPlaybook'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { upload } from '@vercel/blob/client'
import { toast, confirmar } from '@/lib/toast'
import { registrarDesfazer } from '@/lib/desfazer'
import { contraste, LARGURA, ALTURA } from '@/lib/criativoTemplates'
import { OBJETIVOS, objetivoDef } from '@/lib/criativoObjetivos'
import { atrasada, emRisco } from '@/lib/entregas'
import ProducaoBoard from './ProducaoBoard'
import { fecharFora } from '@/lib/fecharModal'
import { useCountUp } from '@/lib/useCountUp'
import { useT, useArea } from '@/app/components/Idioma'
import { useSession } from 'next-auth/react'
import { useVagas, pescarTarefa } from '@/app/components/VagasDemandas'
import { filaDe, naFila as naFilaDeProducao } from '@/lib/limiteDemandas'

// ===== Studio (Fase 1) — tabela viva do mês por cliente =====
// Substitui o kanban de 6 colunas por uma linha por pauta, editável inline.
// Os estados fluem sozinhos: rascunho da IA -> equipe adiciona criativo -> envia
// ao cliente (link único) -> aprovado/agendado -> publicado. Mede a taxa de
// edição (quanto a equipe ajusta o que a IA gerou) desde o dia 1 — prova da Fase 0.

type Cliente = { id: string; nome: string; logo?: string; corPrimaria?: string; corSecundaria?: string }
type Plano = { id: string; clienteId: string; clienteNome: string; mes: number; ano: number; titulo?: string }
type Pauta = {
  id: string; clienteId: string; clienteNome: string; imagens: string[]; legenda: string
  status: string; formato?: string; etapa?: string; briefing?: string; headline?: string; planoId?: string
  marcoId?: string; subetapaId?: string
  sugestaoImagem?: string; textoImagem?: string; sugestaoLegenda?: string
  subheadline?: string; cta?: string; anexos?: { nome: string; url: string; tipo: string }[]
  laminas?: { texto: string; anexo?: { nome: string; url: string; tipo: string } }[]
  medidas?: string; localAplicacao?: string
  tarefaId?: string; criativoEntregueEm?: string; criativoRevisaoInternaEm?: string; ajusteInterno?: string
  dataAgendada?: string; codigo?: string; colaboradores?: string[]; capasVideo?: Record<string, string>; redes?: string[]
  ajusteCopy?: string; ajusteCriativo?: string; motivoReprovacao?: string; anotacoes?: any[]
  criadoEm?: string; atualizadoEm?: string
  iaGerado?: { briefing?: string; headline?: string; subheadline?: string; legenda?: string; sugestaoImagem?: string; textoImagem?: string; cta?: string; formato?: string; geradoEm: string }
  editadoAposIA?: boolean
  criativoGerado?: boolean
  criativoData?: any // receita do criativo (para reabrir no editor)
}

type Camada =
  | { id: string; tipo: 'texto'; x: number; y: number; w: number; texto: string; fontSize: number; cor: string; peso: number; align: 'left' | 'center' | 'right'; lineHeight?: number }
  | { id: string; tipo: 'imagem'; x: number; y: number; w: number; h: number; url?: string; radius: number; fit: 'cover' | 'contain' }
  | { id: string; tipo: 'forma'; x: number; y: number; w: number; h: number; cor: string; radius: number }
type CriativoSpec = { template: string; headline?: string; subheadline?: string; bullets?: string[]; rodape?: string; corFundo?: string; corAccent?: string; fundoUrl?: string; logoUrl?: string; handle?: string; camadas?: Camada[] }
const TEMPLATES_ART: { key: string; label: string }[] = [
  { key: 'capa', label: 'Capa' }, { key: 'foto', label: 'Foto' }, { key: 'dica', label: 'Dica' }, { key: 'citacao', label: 'Citação' }, { key: 'dado', label: 'Dado' },
]

// Nome do mês: o dicionário manda (lib/i18n, 'mes.1'…'mes.12'); esta lista é a reserva.
function nomeMes(m: number, tr: (c: string) => string) { return tr(`mes.${m}`) }

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']
// A lista vive em lib/formatoPost: o link do cliente mostra o MESMO rótulo (dono, 09/09).
const FORMATOS = FORMATOS_LIB.map(f => ({ key: f.chave, rotulo: f.rotulo, cor: f.cor }))

// Estado da linha e a ação natural seguinte (o "próximo passo" de cada pauta).
function estadoStudio(p: Pauta, tr: (c: string) => string): { label: string; cor: string; bg: string } {
  switch (p.status) {
    case 'publicado': return { label: tr('pauta.publicado'), cor: 'var(--v2-ok)', bg: 'var(--v2-ok-bg)' }
    case 'agendado': return { label: tr('pauta.agendado'), cor: 'var(--v2-amber)', bg: 'var(--v2-amber-bg)' }
    case 'aprovado': return { label: tr('pauta.aprovado'), cor: 'var(--v2-ok)', bg: 'var(--v2-ok-bg)' }
    case 'aguardando_aprovacao': return { label: tr('pauta.no-cliente'), cor: 'var(--v2-amber)', bg: 'var(--v2-amber-bg)' }
    case 'corrigir':
      // Rodada de ajuste (lib/rodadaAjuste): o designer já entregou — a bola é da equipe.
      if ((p as any).versaoNova) return { label: tr('pauta.nova-versao'), cor: 'var(--v2-info)', bg: 'var(--v2-info-bg)' }
      return { label: tr('pauta.ajuste-pedido'), cor: 'var(--v2-amber)', bg: '#fff3cd' }
    case 'reprovado': return { label: tr('pauta.reprovado'), cor: 'var(--v2-hot)', bg: 'var(--v2-hot-bg)' }
    case 'falha_publicacao': return { label: tr('pauta.falha'), cor: 'var(--v2-hot)', bg: 'var(--v2-hot-bg)' }
    default: // rascunho
      if (revisaoInternaDoCriativo(p) === 'pendente') return { label: tr('pauta.revisao-interna'), cor: 'var(--v2-amber)', bg: 'var(--v2-amber-bg)' }
      if (revisaoInternaDoCriativo(p) === 'aguardando_designer') return { label: tr('pauta.com-designer'), cor: 'var(--v2-amber)', bg: 'var(--v2-amber-bg)' }
      return (p.imagens || []).length > 0
        ? { label: tr('pauta.pronto-enviar'), cor: 'var(--v2-info)', bg: 'var(--v2-info-bg)' }
        : { label: tr('pauta.rascunho'), cor: 'var(--v2-ink2)', bg: 'var(--v2-surface2)' }
  }
}

function toLocalInput(iso?: string): string {
  if (!iso) return ''
  const d = new Date(iso); if (isNaN(d.getTime())) return ''
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

// Campo com edição inline (painel expandido) — largura total, auto-cresce, sem alça.
function CelulaEditavel({ valor, onSalvar, placeholder, editavel }: {
  valor?: string; onSalvar: (v: string) => Promise<void>; placeholder?: string; editavel: boolean
}) {
  const [v, setV] = useState(valor || '')
  const [estado, setEstado] = useState<'idle' | 'salvando' | 'ok'>('idle')
  const original = useRef(valor || '')
  const focado = useRef(false)
  const ref = useRef<HTMLTextAreaElement>(null)
  function crescer() { const el = ref.current; if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px` } }
  useEffect(() => { if (!focado.current) { setV(valor || ''); original.current = valor || '' } }, [valor])
  useEffect(() => { crescer() }, [v])

  if (!editavel) return <div style={{ width: '100%', fontSize: 12.5, color: 'var(--v2-ink)', whiteSpace: 'pre-wrap', lineHeight: 1.45 }}>{v || <span style={{ color: 'var(--v2-ink3)' }}>—</span>}</div>

  async function blur() {
    focado.current = false
    if (v === original.current) return
    setEstado('salvando')
    await onSalvar(v)
    original.current = v
    setEstado('ok'); setTimeout(() => setEstado('idle'), 1200)
  }
  return (
    <div style={{ position: 'relative', width: '100%' }} onClick={e => e.stopPropagation()}>
      <textarea lang="pt-BR" ref={ref} value={v} placeholder={placeholder} className="st-input"
        onFocus={() => { focado.current = true }}
        onChange={e => setV(e.target.value)} onBlur={blur}
        style={{ width: '100%', boxSizing: 'border-box', padding: '9px 11px', border: '1px solid var(--v2-rule)', borderRadius: 10, fontSize: 12.5, fontFamily: 'inherit', resize: 'none', overflow: 'hidden', minHeight: 36, background: 'var(--v2-surface)', color: 'var(--v2-ink)', lineHeight: 1.5 }} />
      {estado !== 'idle' && (
        <span style={{ position: 'absolute', top: 6, right: 8, fontSize: 9, fontWeight: 700, color: estado === 'ok' ? 'var(--v2-ok)' : 'var(--v2-ink3)' }}>
          {estado === 'ok' ? '✓ salvo' : 'salvando…'}
        </span>
      )}
    </div>
  )
}

// Rótulo curto acima de cada campo do painel expandido.
function CampoLabel({ children }: { children: ReactNode }) {
  return <span style={{ display: 'block', fontSize: 10, fontWeight: 800, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.03em', marginBottom: 4 }}>{children}</span>
}

// Régua do pipeline IA-first da pauta:
// DNA DA MARCA > BRIEFING > COPY > CRIATIVO > APROVAÇÃO > POSTAGEM.
// Mostra onde a pauta está e qual é o próximo passo.
function PipelinePauta({ p }: { p: Pauta }) {
  const temCriativo = (p.imagens || []).length > 0
  const revisao = revisaoInternaDoCriativo(p)
  // falha_publicacao já passou pela aprovação — o problema é na POSTAGEM.
  const aprovado = ['aprovado', 'agendado', 'publicando', 'publicado', 'falha_publicacao'].includes(p.status)
  const passos: { label: string; ok: boolean; alerta?: boolean; meio?: boolean }[] = [
    { label: 'DNA da marca', ok: true }, // vem do cadastro do cliente (Marca)
    { label: 'Briefing', ok: !!(p.briefing || '').trim() },
    { label: 'Copy', ok: !!(p.legenda || '').trim() },
    { label: 'Criativo', ok: temCriativo },
    ...(revisao !== 'nao_se_aplica' ? [{ label: revisao === 'aguardando_designer' ? 'Com o designer' : 'Revisão interna', ok: revisao === 'aprovada' || aprovado || p.status === 'aguardando_aprovacao', meio: revisao === 'pendente' || revisao === 'aguardando_designer' }] : []),
    {
      label: p.status === 'aguardando_aprovacao' ? 'No cliente' : p.status === 'corrigir' ? 'Ajuste pedido' : p.status === 'reprovado' ? 'Reprovado' : 'Aprovação',
      ok: aprovado, alerta: p.status === 'corrigir' || p.status === 'reprovado', meio: p.status === 'aguardando_aprovacao',
    },
    {
      label: p.status === 'publicado' ? 'Publicado' : p.status === 'falha_publicacao' ? 'Falha na publicação' : (p.status === 'agendado' || p.status === 'publicando') ? 'Agendado' : 'Postagem',
      ok: p.status === 'publicado', alerta: p.status === 'falha_publicacao', meio: p.status === 'agendado' || p.status === 'publicando',
    },
  ]
  // Passo "atual" = o primeiro não-concluído. Se ele está em alerta (ajuste/falha)
  // ou no meio (no cliente/agendado), a cor própria dele prevalece — e os passos
  // seguintes ficam cinza (nada de destacar "Postagem" com a bola no cliente).
  const atualIdx = passos.findIndex(s => !s.ok)
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', padding: '10px 12px', background: 'var(--v2-surface1)', border: '1px solid var(--v2-rule)', borderRadius: 12 }}>
      {passos.map((s, i) => {
        const cor = s.alerta ? 'var(--v2-hot)' : s.ok ? 'var(--v2-ok)' : s.meio ? 'var(--v2-amber)' : i === atualIdx ? 'var(--v2-ink)' : '#c2c2c6'
        const bg = s.alerta ? 'var(--v2-hot-bg)' : s.ok ? 'var(--v2-ok-bg)' : s.meio ? 'var(--v2-amber-bg)' : i === atualIdx ? '#ffcb3a33' : 'transparent'
        return (
          <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '4px 10px', borderRadius: 999, background: bg, color: cor, fontSize: 11, fontWeight: i === atualIdx || s.alerta ? 800 : 700, whiteSpace: 'nowrap' }}>
              {s.ok ? (
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
              ) : (
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: cor, display: 'inline-block' }} />
              )}
              {s.label}
            </span>
            {i < passos.length - 1 && <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#d8d8db" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18l6-6-6-6" /></svg>}
          </span>
        )
      })}
    </div>
  )
}

export default function StudioMes({ clientes, clienteFixo, onAbrirComposer, podeEditar = true, podeExcluir = true, podeGerarIA = true, podeEnviarCliente = true, postsGlobais, usuariosEquipe, meuEmail, foco }: {
  clientes: Cliente[]
  clienteFixo?: string
  onAbrirComposer?: (pauta: Pauta) => void
  // Chegada de FORA apontando uma pauta (ex.: Solicitações do cliente, quando o
  // pedido é de COPY — que vive aqui, não no Planner). Seleciona cliente+plano,
  // abre a linha e rola até ela. `em` muda a cada clique para reabrir a mesma pauta.
  foco?: { pautaId: string; clienteId?: string; planoId?: string; em: number }
  podeEditar?: boolean
  podeExcluir?: boolean
  podeGerarIA?: boolean
  podeEnviarCliente?: boolean
  // Visão "Hoje na produção" (tela de abertura): todas as pautas de todos os clientes
  postsGlobais?: any[]
  usuariosEquipe?: { nome: string; email: string }[]
  meuEmail?: string
}) {
  const tr = useT()
  const router = useRouter()
  const area = useArea()
  const [planos, setPlanos] = useState<Plano[]>([])
  // Seleção persistida (ao atualizar a página, permanece no mesmo lugar).
  const chaveSel = clienteFixo ? `studio:sel:${clienteFixo}` : 'studio:sel'
  const [clienteSel, setClienteSel] = useState<string>(() => {
    if (clienteFixo) return clienteFixo
    return typeof window !== 'undefined' ? (sessionStorage.getItem(`${chaveSel}:cli`) || '') : ''
  })
  // ETAPA DO PLAYBOOK (dono, 09/09): "quando o criativo sai do Studio e enviamos para
  // aprovação, ele vai SEM a etapa marcada. Precisamos adicionar isso sempre, antes de
  // enviar para aprovação e/ou programar". A peça só avança com o vínculo preenchido.
  const [marcosCliente, setMarcosCliente] = useState<MarcoOpcao[]>([])
  const [pedirEtapa, setPedirEtapa] = useState<{ pauta: Pauta; seguir: (p: Pauta) => void } | null>(null)
  const [planoSel, setPlanoSel] = useState<string>(() => (typeof window !== 'undefined' ? (sessionStorage.getItem(`${chaveSel}:plano`) || '') : ''))
  const [pautas, setPautas] = useState<Pauta[]>([])
  const [carregando, setCarregando] = useState(false)
  const [novoPlano, setNovoPlano] = useState(false)
  const [formPlano, setFormPlano] = useState({ clienteId: clienteFixo || '', mes: new Date().getMonth() + 1, ano: new Date().getFullYear() })
  const [gerandoIA, setGerandoIA] = useState(false)
  const [iaMsg, setIaMsg] = useState('')
  const [criandoLinha, setCriandoLinha] = useState(false)
  const [abertos, setAbertos] = useState<Set<string>>(new Set()) // linhas expandidas
  const [gerandoCriativo, setGerandoCriativo] = useState<string | null>(null)
  const [gerandoFoto, setGerandoFoto] = useState<string | null>(null) // foto realista por IA
  const [ideogramOn, setIdeogramOn] = useState(false) // algum motor de foto ligado
  const [motorFoto, setMotorFoto] = useState<string | null>(null) // 'nano-banana' | 'ideogram'
  const [linkModal, setLinkModal] = useState<{ url: string; cliente: string; mensagem?: string } | null>(null) // compartilhar link de aprovação (+ mensagem pronta do reenvio)
  const [reenviandoId, setReenviandoId] = useState<string | null>(null)

  // RODADA DE AJUSTE — "Aprovar e reenviar ao cliente" (dono, 29/09: revisão interna
  // obrigatória em 1 clique; aviso ao cliente = mensagem pronta para copiar). O servidor troca
  // a arte e arquiva a anterior (lib/rodadaAjuste); aqui é o clique e a mensagem.
  async function aprovarNovaVersao(p: Pauta) {
    setReenviandoId(p.id)
    const r = await aprovarEReenviar(p as any)
    setReenviandoId(null)
    if (!r.ok) { toast(r.erro || 'Não foi possível reenviar.', 'erro'); return }
    if (r.mensagem) {
      const url = (r.mensagem.match(/https?:\/\/\S+/) || [''])[0]
      setLinkModal({ url, cliente: p.clienteNome || 'cliente', mensagem: r.mensagem })
    }
    toast(r.copiado ? 'Reenviado ao cliente. Mensagem copiada.' : (r.erro || 'Reenviado ao cliente.'), 'sucesso')
    carregarPautas(planoSel)
  }
  const [preview, setPreview] = useState<Pauta | null>(null) // lightbox estilo prévia de post
  // Modal "Gerar arte" — escolher imagem de referência
  const [gerarModal, setGerarModal] = useState<Pauta | null>(null)
  const [modalAssets, setModalAssets] = useState<{ url: string; categoria: string }[]>([])
  const [modalCarregando, setModalCarregando] = useState(false)
  const [refSel, setRefSel] = useState<string>('sem') // 'sem' | url da imagem
  const [refHeadline, setRefHeadline] = useState('') // headline fixa (seguida à risca)
  const [modalEnviando, setModalEnviando] = useState(false)
  const [modalProg, setModalProg] = useState<number | null>(null)
  // Brief rico do motor novo (IA designer): objetivo + campos de anúncio
  const [briefObj, setBriefObj] = useState('')
  const [briefVals, setBriefVals] = useState<Record<string, string>>({})
  const rid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  // Editor de arte (Nível 1)
  const [editorPost, setEditorPost] = useState<Pauta | null>(null)
  const [editorSpec, setEditorSpec] = useState<CriativoSpec | null>(null)
  const [editorImg, setEditorImg] = useState('')
  const [editorPrompt, setEditorPrompt] = useState('')
  const [editorAplicando, setEditorAplicando] = useState(false)
  // Editor de arte Nível 2 (visual): camadas arrastáveis no canvas 1080x1350.
  const [editorModo, setEditorModo] = useState<'simples' | 'visual'>('simples')
  const [selCamada, setSelCamada] = useState<string | null>(null)
  const dragRef = useRef<{ id: string; sx: number; sy: number; ox: number; oy: number } | null>(null)
  function toggleLinha(id: string) {
    // A pauta abre como MODAL (uma por vez): abrir outra fecha a anterior.
    setAbertos(s => s.has(id) ? new Set() : new Set([id]))
  }
  // Seleção em massa (checkbox por linha) para excluir várias pautas de uma vez.
  const [pautasSel, setPautasSel] = useState<Set<string>>(new Set())
  function toggleSel(id: string) {
    setPautasSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  }
  // Renomear o plano (Plano.titulo) — o PUT /api/planos já aceita o campo.
  const [renomeando, setRenomeando] = useState(false)
  const [tituloEdit, setTituloEdit] = useState('')
  function abrirRenomear() {
    const plano = planos.find(x => x.id === planoSel)
    setTituloEdit(plano?.titulo || '')
    setRenomeando(true)
  }
  async function salvarRenomear() {
    const r = await fetch('/api/planos', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: planoSel, titulo: tituloEdit.trim() }),
    }).then(x => x.json()).catch(() => null)
    if (!r?.ok) { toast('Falha ao renomear o plano.', 'erro'); return }
    setRenomeando(false)
    carregarPlanos()
    toast('Plano renomeado.', 'sucesso')
  }
  // Mover uma pauta para OUTRO plano do mesmo cliente (troca planoId + índices no servidor).
  async function moverPautaDePlano(p: Pauta, novoPlanoId: string) {
    if (!novoPlanoId || novoPlanoId === planoSel) return
    setPautas(ps => ps.filter(x => x.id !== p.id)) // sai da lista do plano atual
    setAbertos(new Set())
    await fetch('/api/posts', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: p.id, planoId: novoPlanoId }),
    }).catch(() => {})
    const destino = planos.find(x => x.id === novoPlanoId)
    toast(tr('est.aviso-movida', { destino: destino ? `${nomeMes(destino.mes, tr)}/${destino.ano}` : tr('est.outro-plano') }), 'sucesso')
  }
  // Busca de pautas (lupa) — filtra a lista do plano por qualquer texto da copy.
  const [buscaPauta, setBuscaPauta] = useState('')

  // LIXEIRA das pautas — soft-delete de 30 dias (posts_excluidos no servidor).
  const [mostrarLixeira, setMostrarLixeira] = useState(false)
  const [lixeiraPautas, setLixeiraPautas] = useState<any[]>([])
  function carregarLixeira() {
    const cid = clienteFixo || clienteSel
    fetch(`/api/posts?lixeira=1${cid ? `&clienteId=${cid}` : ''}`).then(r => r.json())
      .then(d => setLixeiraPautas(Array.isArray(d) ? d : [])).catch(() => setLixeiraPautas([]))
  }
  useEffect(() => { if (mostrarLixeira) carregarLixeira() }, [mostrarLixeira, clienteSel])
  async function restaurarPauta(p: any) {
    setLixeiraPautas(ls => ls.filter(x => x.id !== p.id))
    await fetch('/api/posts', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: p.id, restaurar: true }) }).catch(() => {})
    toast('Pauta restaurada.', 'sucesso')
    if (planoSel) carregarPautas(planoSel)
  }
  async function excluirPautaPermanente(p: any) {
    if (!(await confirmar('Excluir esta pauta PERMANENTEMENTE? Não dá para recuperar.', { titulo: 'Excluir de vez', okLabel: 'Excluir', perigo: true }))) return
    setLixeiraPautas(ls => ls.filter(x => x.id !== p.id))
    const r = await fetch(`/api/posts?id=${p.id}&permanente=true`, { method: 'DELETE' }).then(x => x.json()).catch(() => null)
    if (!r?.ok) { carregarLixeira(); toast(r?.error || tr('est.falha-excluir-pauta'), 'erro'); return }
    toast('Pauta excluída permanentemente.', 'sucesso')
  }
  function diasRestantesLixeira(excluidoEm?: string) {
    if (!excluidoEm) return 30
    return Math.max(0, 30 - Math.floor((Date.now() - new Date(excluidoEm).getTime()) / 86400000))
  }

  async function excluirPlano() {
    const plano = planos.find(x => x.id === planoSel)
    if (!plano) return
    const n = pautas.length
    const ok = await confirmar(
      tr('est.dlg-excluir-plano', { mes: `${nomeMes(plano.mes, tr)}/${plano.ano}`, extra: n > 0 ? tr('est.e-suas-pautas', { n }) : '' }),
      { titulo: tr('est.dlg-titulo-plano'), okLabel: tr('comum.excluir'), perigo: true }
    )
    if (!ok) return
    const r = await fetch(`/api/planos?id=${planoSel}`, { method: 'DELETE' }).then(x => x.json()).catch(() => null)
    if (!r?.ok) { toast(r?.error || 'Falha ao excluir o plano.', 'erro'); return }
    toast(r.preservadas > 0 ? tr('est.plano-excluido-preservadas', { n: r.preservadas }) : tr('est.plano-excluido'), 'sucesso')
    setPlanoSel('')
    setPautas([])
    carregarPlanos()
  }
  async function excluirSelecionadas() {
    const ids = Array.from(pautasSel)
    if (!ids.length) return
    if (!(await confirmar(tr('est.dlg-excluir-varias', { n: ids.length }), { titulo: tr('est.dlg-titulo-excluir'), okLabel: tr('comum.excluir'), perigo: true }))) return
    setPautas(ps => ps.filter(x => !pautasSel.has(x.id)))
    setPautasSel(new Set())
    let falhas = 0, motivo = ''
    for (const id of ids) {
      const r = await fetch(`/api/posts?id=${id}`, { method: 'DELETE' }).then(x => x.json()).catch(() => null)
      if (!r?.ok) { falhas++; motivo = motivo || r?.error || '' }
    }
    if (falhas) {
      if (planoSel) carregarPautas(planoSel)
      toast(tr('est.falhas-excluir', { n: falhas, total: ids.length, motivo: motivo || tr('est.falha-excluir-pauta') }), 'erro')
      if (falhas === ids.length) return
    }
    toast(tr('est.aviso-excluidas', { n: ids.length - falhas }), 'sucesso')
  }

  function carregarPlanos() {
    const url = clienteFixo ? `/api/planos?clienteId=${clienteFixo}` : '/api/planos'
    fetch(url).then(r => r.json()).then(d => {
      const lista = Array.isArray(d) ? d : []
      setPlanos(lista)
      // NÃO seleciona ninguém por padrão na visão da agência (pergunta o cliente).
      // No portal (cliente fixo), abre no plano mais recente se não houver seleção salva.
      if (clienteFixo && !planoSel && lista.length > 0) setPlanoSel(lista[0].id)
    }).catch(() => {})
  }
  useEffect(() => { carregarPlanos() }, [clienteFixo])
  // Persiste a seleção (cliente + plano) para sobreviver ao refresh.
  useEffect(() => { if (typeof window !== 'undefined') sessionStorage.setItem(`${chaveSel}:cli`, clienteSel) }, [clienteSel, chaveSel])
  useEffect(() => { if (typeof window !== 'undefined') sessionStorage.setItem(`${chaveSel}:plano`, planoSel) }, [planoSel, chaveSel])

  // FOCO: leva a tela até a pauta pedida (cliente + plano + linha aberta).
  useEffect(() => {
    if (!foco?.pautaId) return
    if (foco.clienteId && !clienteFixo) setClienteSel(foco.clienteId)
    if (foco.planoId) setPlanoSel(foco.planoId)
    setAbertos(prev => { const n = new Set(prev); n.add(foco.pautaId); return n })
  }, [foco?.em]) // eslint-disable-line react-hooks/exhaustive-deps

  // Rolar só DEPOIS que a pauta existe na lista (as pautas chegam por fetch).
  useEffect(() => {
    if (!foco?.pautaId || !pautas.some(x => x.id === foco.pautaId)) return
    const el = typeof document !== 'undefined' ? document.getElementById(`pauta-${foco.pautaId}`) : null
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [foco?.em, pautas]) // eslint-disable-line react-hooks/exhaustive-deps

  function carregarPautas(planoId: string) {
    if (!planoId) { setPautas([]); return }
    setPautasSel(new Set()) // troca de plano/recarga limpa a seleção em massa
    setCarregando(true)
    fetch(`/api/planos?id=${planoId}&pautas=1`).then(r => r.json())
      .then(d => setPautas(ordenar(d?.pautas || [])))
      .finally(() => setCarregando(false))
  }
  useEffect(() => { carregarPautas(planoSel) }, [planoSel])
  const clienteDasPautas = clienteFixo || pautas[0]?.clienteId || ''
  useEffect(() => {
    if (!clienteDasPautas) { setMarcosCliente([]); return }
    fetch(`/api/playbook?clienteId=${clienteDasPautas}`).then(r => r.ok ? r.json() : [])
      .then(d => setMarcosCliente(Array.isArray(d) ? d : [])).catch(() => setMarcosCliente([]))
  }, [clienteDasPautas])
  // Portão: sem etapa do Playbook, a peça não sai do Studio. Com etapa, segue direto.
  function comEtapa(p: Pauta, seguir: (p: Pauta) => void) {
    if (p.marcoId) { seguir(p); return }
    setPedirEtapa({ pauta: p, seguir })
  }

  function ordenar(lista: Pauta[]) {
    // Sem data = pauta em construção (nova linha): fica NO TOPO, a mais recente
    // primeiro. Preencheu a data, entra na ordem cronológica do mês.
    return [...lista].sort((a, b) => {
      const da = a.dataAgendada ? new Date(a.dataAgendada).getTime() : -Infinity
      const db = b.dataAgendada ? new Date(b.dataAgendada).getTime() : -Infinity
      if (da !== db) return da - db
      if (da === -Infinity) return (b.criadoEm || '').localeCompare(a.criadoEm || '')
      return (a.criadoEm || '').localeCompare(b.criadoEm || '')
    })
  }

  async function criarPlano() {
    const cid = clienteFixo || formPlano.clienteId
    if (!cid) return
    const cli = clientes.find(c => c.id === cid)
    const r = await fetch('/api/planos', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clienteId: cid, clienteNome: cli?.nome, mes: formPlano.mes, ano: formPlano.ano }),
    }).then(x => x.json())
    if (r?.plano) { setNovoPlano(false); carregarPlanos(); setPlanoSel(r.plano.id) }
  }

  // Salva um campo inline (otimista, sem recarregar tudo).
  async function salvarCampo(id: string, campo: string, valor: string) {
    setPautas(ps => ps.map(p => p.id === id ? { ...p, [campo]: valor } : p))
    await fetch('/api/posts', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, [campo]: valor }),
    }).catch(() => {})
  }

  // Vários campos de uma vez (checklist da solicitação do cliente): otimista, sem recarregar.
  async function salvarPatch(id: string, campos: Record<string, unknown>) {
    setPautas(ps => ps.map(p => p.id === id ? { ...p, ...campos } : p))
    await fetch('/api/posts', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...campos }),
    }).catch(() => {})
  }

  // Anexos da pauta (referências p/ o designer): sobem pro Blob e ficam no Post.
  const [anexando, setAnexando] = useState<string | null>(null)
  async function salvarAnexos(id: string, anexos: { nome: string; url: string; tipo: string }[]) {
    setPautas(ps => ps.map(x => x.id === id ? { ...x, anexos } : x))
    await fetch('/api/posts', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, anexos }),
    }).catch(() => {})
  }
  async function anexarArquivos(p: Pauta, files: FileList) {
    setAnexando(p.id)
    try {
      const novos: { nome: string; url: string; tipo: string }[] = []
      for (const file of Array.from(files)) {
        // /api/upload adiciona sufixo aleatório — o nome original vive no campo `nome`.
        const blob = await upload(`pautas/${p.id}/${file.name}`, file, {
          access: 'public', handleUploadUrl: '/api/upload',
          contentType: file.type || 'application/octet-stream', clientPayload: file.type || 'application/octet-stream',
        })
        novos.push({ nome: file.name, url: blob.url, tipo: file.type || '' })
      }
      await salvarAnexos(p.id, [...(p.anexos || []), ...novos])
    } catch (e: any) {
      toast(e?.message || 'Falha ao enviar o anexo. Tente novamente.', 'erro')
    } finally { setAnexando(null) }
  }

  // Gera a copy estruturada da pauta (headline/sub/texto na arte/CTA/legenda) a
  // partir do briefing + DNA da marca. Preenche só os vazios; substituir é opt-in.
  const [gerandoCopy, setGerandoCopy] = useState<string | null>(null)
  async function gerarCopyIA(p: Pauta) {
    if (!(p.briefing || '').trim()) { toast('Escreva o briefing da pauta primeiro — é dele que a IA parte.', 'erro'); return }
    const temAlgo = [p.headline, p.subheadline, p.textoImagem, p.cta, p.legenda].some(v => (v || '').trim())
    let sobrescrever = false
    if (temAlgo) sobrescrever = await confirmar('Há campos de copy já preenchidos. Substituir pelo texto novo da IA? "Cancelar" mantém o que existe e preenche só os vazios.', { titulo: 'Gerar copy', okLabel: 'Substituir tudo', cancelLabel: 'Só os vazios' })
    setGerandoCopy(p.id)
    try {
      const r = await fetch('/api/esteira/gerar-copy', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postId: p.id, sobrescrever }),
      }).then(x => x.json())
      if (!r?.ok) { toast(r?.error || 'Falha ao gerar a copy.', 'erro'); return }
      if (r.post) setPautas(ps => ps.map(x => x.id === p.id ? { ...x, ...r.post } : x))
      if (r.aplicados?.length) toast(tr('est.aviso-copy', { n: r.aplicados.length }), 'sucesso')
      else toast('Todos os campos já tinham conteúdo — nada foi alterado.', 'sucesso')
    } catch { toast('Erro de conexão ao gerar a copy.', 'erro') }
    finally { setGerandoCopy(null) }
  }

  // Controles MANUAIS da linha de montagem: o responsável manda no processo.
  const [acaoPauta, setAcaoPauta] = useState<string | null>(null)
  // Tarefas de produção: para mostrar, em cada pauta, o estado da tarefa vinculada.
  const [tarefasVinc, setTarefasVinc] = useState<any[]>([])
  const carregarTarefasVinc = () => fetch('/api/tarefas').then(r => r.ok ? r.json() : []).then(d => setTarefasVinc(Array.isArray(d) ? d : [])).catch(() => {})
  // Recarrega ao trocar de plano: a tarefa do plano nasce junto com ele (servidor).
  useEffect(() => { carregarTarefasVinc() }, [planoSel])
  // LIMITADOR DE DEMANDAS (15/11): o Estúdio não empurra trabalho. Cada pauta diz em que pé está a
  // tarefa dela ("Na fila de Lucas · 4º", "Em produção com Lucas", "Esperando vaga (Lucas 3/3)") e,
  // para quem é a peça, "Pescar e começar".
  const { data: sessaoStudio } = useSession()
  const meuEmailStudio = String(sessaoStudio?.user?.email || '').toLowerCase()
  const { dados: vagasTime } = useVagas()
  const [pescandoPauta, setPescandoPauta] = useState('')
  function situacaoNaFila(t: any): { texto: string; podePescar: boolean } | null {
    if (!vagasTime?.ligado || !t?.responsavelEmail) return null
    const email = String(t.responsavelEmail).toLowerCase()
    const nome = String(t.responsavelNome || email.split('@')[0]).split(' ')[0]
    if (t.status === 'em_andamento' || t.status === 'em_ajuste') return t.aguardandoMaterial ? null : { texto: `Em produção com ${nome}`, podePescar: false }
    if (!naFilaDeProducao(t)) return null
    const pessoa = vagasTime.porPessoa.find(x => x.email.toLowerCase() === email)
    const souEu = email === meuEmailStudio
    const livres = souEu ? vagasTime.minhas.livres : pessoa ? pessoa.livres : 1
    if (livres === 0) {
      const v = souEu ? vagasTime.minhas : pessoa
      return { texto: `Esperando vaga (${nome} ${v?.ocupadas ?? 0}/${v?.limite ?? 0})`, podePescar: false }
    }
    const pos = filaDe(email, tarefasVinc as any).findIndex(x => x.id === t.id) + 1
    return { texto: `Na fila de ${nome}${pos > 0 ? ` · ${pos}º` : ''}`, podePescar: souEu }
  }
  async function pescarDaPauta(t: any, botao?: HTMLButtonElement) {
    if (pescandoPauta) return
    setPescandoPauta(t.id)
    const ok = await pescarTarefa({ id: t.id, titulo: t.titulo, status: t.status, prioridade: t.prioridade, ajuste: !!t.ajustePedidoEm }, (vagasTime?.minhas.fila || []), botao)
    setPescandoPauta('')
    if (ok) carregarTarefasVinc()
  }
  const [criandoTarefaPlano, setCriandoTarefaPlano] = useState(false)
  const [trazendoTarefas, setTrazendoTarefas] = useState(false)
  async function trazerTarefasParaOPlano(maeTitulo: string, soltas: any[]) {
    if (!planoSel || !soltas.length) return
    const exemplos = soltas.slice(0, 3).map(t => `"${t.titulo}"`).join(', ') + (soltas.length > 3 ? '…' : '')
    if (!(await confirmar(tr('est.dlg-trazer', { n: soltas.length, mae: maeTitulo, exemplos }), { titulo: tr('est.trazer'), okLabel: tr('est.trazer-ok') }))) return
    setTrazendoTarefas(true)
    const r = await fetch('/api/planos', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: planoSel, trazerTarefas: true }) }).then(x => x.json()).catch(() => null)
    setTrazendoTarefas(false)
    if (!r?.ok) { toast(r?.error || tr('est.falha-trazer'), 'erro'); return }
    carregarTarefasVinc()
    if (r.movidas < r.total) toast(tr('est.trazer-parcial', { n: r.movidas, total: r.total }), 'erro')
    else toast(tr('est.trazer-feito', { n: r.movidas }), 'sucesso')
  }
  async function criarTarefaDoPlano() {
    if (!planoSel) return
    setCriandoTarefaPlano(true)
    const r = await fetch('/api/planos', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: planoSel, criarTarefa: true }) }).then(x => x.json()).catch(() => null)
    setCriandoTarefaPlano(false)
    if (!r?.ok) { toast(r?.error || tr('est.falha-tarefa-plano'), 'erro'); return }
    setPlanos(ps => ps.map(p => p.id === planoSel ? { ...p, tarefaId: r.tarefaId } as any : p))
    carregarTarefasVinc()
    toast(tr('est.tarefa-plano-criada'), 'sucesso')
  }
  async function aprovarCopyInterno(p: Pauta) {
    const ok = await confirmar('Aprovar a copy internamente, sem esperar o cliente? A pauta avança para Criativo e a tarefa do designer é criada.', { titulo: 'Aprovar internamente', okLabel: 'Aprovar copy' })
    if (!ok) return
    setAcaoPauta(p.id)
    try {
      const r = await fetch('/api/esteira/aprovar', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postId: p.id, acao: 'aprovar_copy', comentario: '' }),
      }).then(x => x.json())
      if (!r?.ok) { toast(r?.error || 'Falha ao aprovar a copy.', 'erro'); return }
      toast('Copy aprovada internamente — a pauta avançou para Criativo.', 'sucesso')
      carregarPautas(planoSel)
    } catch { toast('Erro de conexão.', 'erro') } finally { setAcaoPauta(null) }
  }
  // Aprovação interna do CRIATIVO: soberana — tira a peça de reprovado/ajuste e
  // agenda pela data (a API exige data; sem ela, avisa).
  async function aprovarCriativoInterno(p: Pauta) {
    const ok = await confirmar(p.status === 'reprovado'
      ? 'O cliente reprovou esta peça. Aprovar internamente sobrepõe a decisão dele: a peça sai de Reprovado e é agendada pela data. Continuar?'
      : 'Aprovar o criativo internamente, sem esperar o cliente? A peça é agendada pela data definida.', { titulo: 'Aprovar internamente', okLabel: 'Aprovar criativo' })
    if (!ok) return
    setAcaoPauta(p.id)
    try {
      const r = await fetch('/api/esteira/aprovar', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postId: p.id, acao: 'aprovar_criativo', comentario: '' }),
      }).then(x => x.json())
      if (!r?.ok) { toast(r?.error || 'Falha ao aprovar o criativo.', 'erro'); return }
      toast('Criativo aprovado internamente — peça agendada.', 'sucesso')
      carregarPautas(planoSel)
    } catch { toast('Erro de conexão.', 'erro') } finally { setAcaoPauta(null) }
  }
  // REVISÃO INTERNA do criativo (dono, 07/09: "a aprovação do criativo é primeiro
  // interna, a equipe conduz"). Aprovar libera o envio ao cliente; pedir ajuste
  // devolve ao designer (reabre a tarefa com o feedback) e a pauta segue no Studio.
  const [ajusteInternoPara, setAjusteInternoPara] = useState<Pauta | null>(null)
  const [ajusteInternoTexto, setAjusteInternoTexto] = useState('')
  async function revisarCriativoInterno(p: Pauta) {
    setAcaoPauta(p.id)
    try {
      const r = await fetch('/api/esteira/aprovar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ postId: p.id, acao: 'revisar_criativo' }) }).then(x => x.json())
      if (!r?.ok) { toast(r?.error || 'Falha na revisão interna.', 'erro'); return }
      toast('Criativo aprovado internamente — pode enviar ao cliente.', 'sucesso')
      carregarPautas(planoSel)
    } catch { toast('Erro de conexão.', 'erro') } finally { setAcaoPauta(null) }
  }
  async function pedirAjusteInterno() {
    const p = ajusteInternoPara
    if (!p) return
    const texto = ajusteInternoTexto.trim()
    if (!texto) { toast('Escreva o que precisa mudar.', 'erro'); return }
    setAcaoPauta(p.id)
    try {
      const r = await fetch('/api/esteira/aprovar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ postId: p.id, acao: 'ajuste_interno', comentario: texto }) }).then(x => x.json())
      if (!r?.ok) { toast(r?.error || 'Falha ao pedir o ajuste.', 'erro'); return }
      setAjusteInternoPara(null); setAjusteInternoTexto('')
      toast(r.tarefaReaberta ? 'Ajuste enviado ao designer — a tarefa foi reaberta.' : 'Ajuste registrado na pauta.', 'sucesso')
      carregarPautas(planoSel)
    } catch { toast('Erro de conexão.', 'erro') } finally { setAcaoPauta(null) }
  }
  // Aprovação da COPY: manda a pauta para o cliente aprovar o texto (etapa
  // aprovacao_copy — aparece nas Aprovações do portal; o PUT já marca o SLA).
  async function enviarCopyAprovacao(p: Pauta) {
    const temCopy = [p.headline, p.legenda, p.textoImagem, ...(p.laminas || []).map(l => l.texto)].some(v => (v || '').trim())
    if (!temCopy) { toast('Escreva a copy antes de enviar para aprovação.', 'erro'); return }
    const ok = await confirmar('Enviar a copy desta pauta para o cliente aprovar? Ela aparece nas Aprovações do portal dele.', { titulo: 'Aprovação de copy', okLabel: 'Enviar copy' })
    if (!ok) return
    setAcaoPauta(p.id)
    try {
      await fetch('/api/posts', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: p.id, etapa: 'aprovacao_copy', status: 'aguardando_aprovacao' }),
      })
      toast('Copy enviada para aprovação do cliente.', 'sucesso')
      // Mesma experiência do criativo: gera/copia o LINK público e abre o modal.
      await copiarLink(p.clienteId, p.clienteNome)
      carregarPautas(planoSel)
    } catch { toast('Erro de conexão.', 'erro') } finally { setAcaoPauta(null) }
  }
  // VOLTAR da aprovação (sem excluir): tira a pauta do link/portal do cliente e
  // devolve à produção — briefing/criativo que subiu como teste ou por engano
  // (pedido do dono, 13/08). Mesma rota do botão de equipe do link público.
  async function voltarDaAprovacao(p: Pauta) {
    const ok = await confirmar('Tirar esta pauta da aprovação do cliente e voltar para a produção? Ela some do link/portal dele — a pauta continua aqui no Studio, nada é excluído.', { titulo: 'Voltar para produção', okLabel: 'Voltar para produção' })
    if (!ok) return
    setAcaoPauta(p.id)
    try {
      const r = await fetch('/api/posts/voltar-aprovacao', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: p.id }) }).then(x => x.json()).catch(() => null)
      if (!r?.ok) { toast(r?.error || 'Não foi possível voltar a pauta.', 'erro'); return }
      toast('Pauta fora da aprovação — de volta à produção.', 'sucesso')
      carregarPautas(planoSel)
    } finally { setAcaoPauta(null) }
  }
  // Lâminas do carrossel: copy separada lâmina a lâmina, cada uma com seu anexo.
  const [anexandoLamina, setAnexandoLamina] = useState<string | null>(null)
  async function salvarLaminas(id: string, laminas: NonNullable<Pauta['laminas']>) {
    setPautas(ps => ps.map(x => x.id === id ? { ...x, laminas } : x))
    await fetch('/api/posts', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, laminas }),
    }).catch(() => {})
  }
  async function anexarLamina(p: Pauta, i: number, file: File) {
    setAnexandoLamina(`${p.id}:${i}`)
    try {
      const blob = await upload(`pautas/${p.id}/lamina-${i + 1}-${file.name}`, file, {
        access: 'public', handleUploadUrl: '/api/upload',
        contentType: file.type || 'application/octet-stream', clientPayload: file.type || 'application/octet-stream',
      })
      const ls = [...(p.laminas || [])]
      ls[i] = { ...ls[i], anexo: { nome: file.name, url: blob.url, tipo: file.type || '' } }
      await salvarLaminas(p.id, ls)
    } catch (e: any) {
      toast(e?.message || 'Falha ao enviar o anexo da lâmina.', 'erro')
    } finally { setAnexandoLamina(null) }
  }
  // RASCUNHO NO PROGRAMADOR (dono, 02/12/2026: "subir em rascunho do Estúdio para o Programador...
  // muitos ajustes de legendas precisam ser feitos, ou revisões do gestor de projetos"). Vale de
  // Briefing, Copy ou Criativo: a pauta vira rascunho e entra na Fila de programação
  // (filaProgramacaoDesde, lib/plannerFiltro.estadoNaFila), onde a equipe ajusta a legenda, revisa e
  // envia ao cliente. A tarefa continua aberta com quem está.
  async function enviarAoPlannerManual(p: Pauta) {
    const ok = await confirmar('Enviar esta pauta ao Programador de postagens como rascunho? Ela entra na Fila de programação para ajustar a legenda e revisar antes de ir ao cliente. A tarefa continua aberta.', { titulo: 'Enviar ao Programador', okLabel: 'Enviar' })
    if (!ok) return
    setAcaoPauta(p.id)
    try {
      const r = await fetch('/api/posts', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: p.id, etapa: 'pronto', status: 'rascunho', filaProgramacaoDesde: new Date().toISOString() }),
      })
      if (!r.ok) { toast('Não foi possível enviar ao Programador.', 'erro'); return }
      if (p.tarefaId) fetch('/api/tarefas', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: p.tarefaId, novoComentario: 'Pauta enviada ao Programador como rascunho (Fila de programação), sem concluir a tarefa.' }),
      }).catch(() => {})
      toast('Pauta no Programador, na Fila de programação.', 'sucesso')
      carregarPautas(planoSel)
    } catch { toast('Erro de conexão.', 'erro') } finally { setAcaoPauta(null) }
  }

  async function salvarData(id: string, localValue: string) {
    const iso = localValue ? new Date(localValue).toISOString() : ''
    setPautas(ps => ps.map(p => p.id === id ? { ...p, dataAgendada: iso } : p))
    await fetch('/api/posts', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, dataAgendada: iso }),
    }).catch(() => {})
    setPautas(ps => ordenar(ps))
  }

  async function novaLinha() {
    const plano = planos.find(p => p.id === planoSel)
    if (!plano) return
    setCriandoLinha(true)
    const r = await fetch('/api/posts', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clienteId: plano.clienteId, clienteNome: plano.clienteNome, imagens: [], legenda: '',
        formato: 'feed', rascunhoInterno: true, planoId: plano.id, etapa: 'briefing', briefing: '',
      }),
    }).then(x => x.json()).catch(() => null)
    setCriandoLinha(false)
    // A linha nova entra NO TOPO e o modal dela já abre — sem caçar na lista.
    if (r?.post) {
      setPautas(ps => ordenar([r.post, ...ps]))
      setAbertos(new Set([r.post.id]))
    } else {
      carregarPautas(planoSel)
    }
  }

  // Quantas pautas e com quais pilares — o dono pede "me dá 3 de bastidor" no
  // meio do mês, não só o mês fechado de 12. As pautas ENTRAM no plano atual
  // (a rota acrescenta, não substitui).
  const [planoModal, setPlanoModal] = useState(false)
  const [gerarQtd, setGerarQtd] = useState(12)
  const [gerarPilares, setGerarPilares] = useState('')

  async function gerarPlanoIA(qtd: number, pilares: string) {
    if (!planoSel) return
    setPlanoModal(false)
    setGerandoIA(true); setIaMsg(tr('est.gerando-pautas', { n: qtd }))
    try {
      const r = await fetch('/api/esteira/gerar-plano', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planoId: planoSel, quantidade: qtd, pilares: pilares.trim() || undefined }),
      })
      const d = await r.json()
      if (!r.ok) { setIaMsg(d?.error || 'Falha ao gerar o plano.'); return }
      setIaMsg(tr('est.pautas-criadas', { n: d.quantidade }))
      carregarPautas(planoSel)
      setTimeout(() => setIaMsg(''), 6000)
    } catch { setIaMsg('Erro de conexão ao gerar o plano.') }
    finally { setGerandoIA(false) }
  }

  // Envia a pauta ao cliente: status aguardando_aprovacao + copia o link único.
  async function enviarAoCliente(p: Pauta) {
    if ((p.imagens || []).length === 0) {
      const ok = await confirmar('Esta pauta ainda não tem criativo (imagem/vídeo). O cliente verá só a legenda. Enviar assim mesmo?', { titulo: 'Sem criativo', okLabel: 'Enviar mesmo assim' })
      if (!ok) return
    }
    // etapa 'aprovacao_criativo' faz o post aparecer na tela Aprovações do portal
    // do cliente (que filtra por etapa); status 'aguardando_aprovacao' mantém o
    // link público funcionando. O PUT seta aguardandoDesde ao entrar na etapa.
    setPautas(ps => ps.map(x => x.id === p.id ? { ...x, status: 'aguardando_aprovacao', etapa: 'aprovacao_criativo' } : x))
    await fetch('/api/posts', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: p.id, status: 'aguardando_aprovacao', etapa: 'aprovacao_criativo' }),
    }).catch(() => {})
    const tk = await fetch('/api/aprovacao-link', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clienteId: p.clienteId }),
    }).then(x => x.json()).catch(() => null)
    const url = tk?.token ? `${window.location.origin}/aprovacoes/${tk.token}` : ''
    if (url) {
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).catch(() => {})
      setLinkModal({ url, cliente: p.clienteNome || 'cliente' })
      toast('Enviado! Link pronto para compartilhar.', 'sucesso')
    } else {
      toast('Enviado ao cliente. Pegue o link em Configurações › Clientes.', 'sucesso')
    }
    carregarPautas(planoSel)
  }

  // Gera o criativo (imagem) via template de marca — IA dirige a arte, servidor
  // rasteriza e devolve os bytes; o cliente sobe pelo fluxo upload() (URL pública).
  async function gerarCriativo(p: Pauta, opts?: { fundoUrl?: string; semFoto?: boolean; headline?: string }) {
    setGerarModal(null)
    setGerandoCriativo(p.id)
    try {
      const r = await fetch('/api/studio/gerar-criativo', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postId: p.id, fundoUrl: opts?.fundoUrl, semFoto: opts?.semFoto, headline: opts?.headline }),
      }).then(x => x.json()).catch(() => null)
      if (!r || r.error || !r.imagemBase64) { toast(r?.error || 'Falha ao gerar o criativo.', 'erro'); return }
      // base64 -> File
      const bin = atob(r.imagemBase64)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      const file = new File([bytes], `criativo-${p.id}.png`, { type: 'image/png' })
      const blob = await upload(`criativos/${p.id}-${Date.now()}.png`, file, {
        access: 'public', handleUploadUrl: '/api/upload', contentType: 'image/png', clientPayload: 'image/png',
      })
      await fetch('/api/posts', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: p.id, imagens: [blob.url, ...(p.imagens || [])], criativoGerado: true, criativoData: r.criativoData, formato: p.formato || 'feed' }),
      })
      toast(tr('est.aviso-criativo', { modelo: r.template }), 'sucesso')
      carregarPautas(planoSel)
    } catch (e: any) {
      toast(tr('est.erro-criativo', { erro: e?.message || tr('est.erro-curto') }), 'erro')
    } finally {
      setGerandoCriativo(null)
    }
  }

  // MOTOR NOVO (IA designer) — o Claude DESENHA o criativo em HTML com a
  // identidade real da marca (fontes/cores/logo/elementos) e o servidor
  // rasteriza via Chrome headless. Brief rico entra na direção de arte.
  async function gerarCriativoHtml(p: Pauta, opts?: { fundoUrl?: string; semFoto?: boolean; headline?: string }) {
    setGerarModal(null)
    setGerandoCriativo(p.id)
    try {
      const brief: Record<string, string> = { objetivo: briefObj }
      for (const [k, v] of Object.entries(briefVals)) { if (v.trim()) brief[k] = v.trim() }
      const r = await fetch('/api/studio/gerar-criativo-html', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postId: p.id, fundoUrl: opts?.fundoUrl, semFoto: opts?.semFoto, headline: opts?.headline, brief }),
      }).then(x => x.json()).catch(() => null)
      if (!r || r.error || !r.imagemBase64) { toast(r?.error || 'Falha ao gerar o criativo.', 'erro'); return }
      const blob = await upload(`criativos/${p.id}-${Date.now()}.png`, base64ParaFile(r.imagemBase64, `criativo-${p.id}.png`), {
        access: 'public', handleUploadUrl: '/api/upload', contentType: 'image/png', clientPayload: 'image/png',
      })
      await fetch('/api/posts', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: p.id, imagens: [blob.url, ...(p.imagens || [])], criativoGerado: true, criativoData: r.criativoData, formato: p.formato || 'feed' }),
      })
      toast('Criativo desenhado pela IA com a identidade da marca!', 'sucesso')
      carregarPautas(planoSel)
    } catch (e: any) {
      toast(tr('est.erro-criativo', { erro: e?.message || tr('est.erro-curto') }), 'erro')
    } finally {
      setGerandoCriativo(null)
    }
  }

  // Remove SÓ o criativo (imagem/arte) da pauta — a pauta continua existindo.
  async function removerCriativo(p: Pauta) {
    if (!(await confirmar('Remover o criativo desta pauta? A pauta continua — só a arte/imagem é apagada.', { titulo: 'Remover criativo', okLabel: 'Remover', cancelLabel: 'Cancelar', perigo: true }))) return
    await fetch('/api/posts', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: p.id, imagens: [], criativoData: null, criativoGerado: false, thumbnail: '', capasVideo: {} }),
    }).catch(() => {})
    toast('Criativo removido. A pauta continua.', 'sucesso')
    carregarPautas(planoSel)
  }

  // Abre o modal de geração — carrega os ativos do cliente p/ escolher a referência.
  async function abrirGerarModal(p: Pauta) {
    setGerarModal(p); setRefSel('sem'); setModalAssets([]); setModalCarregando(true)
    // A HEADLINE da pauta manda: é a frase pensada para a arte. textoImagem e
    // briefing viram reserva (pauta antiga, de antes do campo existir).
    setRefHeadline((p.headline || p.textoImagem || p.briefing || '').trim())
    // Prefill do brief rico (se a pauta já tem receita salva)
    const cd = p.criativoData || {}
    setBriefObj(cd.objetivo || '')
    setBriefVals({
      cta: cd.cta || p.cta || '', oferta: cd.oferta || '', preco: cd.preco || '', dataEvento: cd.dataEvento || '',
      horaEvento: cd.horaEvento || '', localEvento: cd.localEvento || '', legal: cd.legal || '', whatsapp: cd.whatsapp || '',
    })
    // Descobre se a foto realista está ligada e qual motor (Nano Banana/Ideogram).
    fetch('/api/studio/gerar-foto-ia').then(r => r.json()).then(d => { setIdeogramOn(!!d?.configurado); setMotorFoto(d?.motor || null) }).catch(() => { setIdeogramOn(false); setMotorFoto(null) })
    try {
      const c = await fetch(`/api/clientes?id=${p.clienteId}`).then(x => x.json())
      const assets = Array.isArray(c?.assetsMarca) ? c.assetsMarca : []
      setModalAssets(assets.filter((a: any) => a?.url).map((a: any) => ({ url: a.url, categoria: a.categoria || 'outro' })))
    } catch { /* segue sem ativos */ } finally { setModalCarregando(false) }
  }

  // Converte base64 -> File (para subir no Blob pelo fluxo upload()).
  function base64ParaFile(b64: string, nome: string): File {
    const bin = atob(b64); const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return new File([bytes], nome, { type: 'image/png' })
  }

  // FOTO REALISTA (Ideogram) -> CRIATIVO do briefing. Encadeia os dois motores:
  // 1) Ideogram gera a foto (fundo); 2) o gerador de arte escreve a mensagem do
  // briefing + logo/marca POR CIMA (template "foto"). Assim sai um criativo pronto,
  // não uma foto crua. Se a etapa 2 falhar, salva a foto pura (editável no visual).
  async function gerarFotoIA(p: Pauta) {
    setGerarModal(null)
    setGerandoFoto(p.id)
    try {
      // 1) Foto base no Ideogram
      const r = await fetch('/api/studio/gerar-foto-ia', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postId: p.id }),
      }).then(x => x.json()).catch(() => null)
      if (!r || r.error || !r.imagemBase64) { toast(r?.error || 'Falha ao gerar a foto.', 'erro'); return }
      const fotoBlob = await upload(`criativos/${p.id}-fotobase-${Date.now()}.png`, base64ParaFile(r.imagemBase64, `fotobase-${p.id}.png`), {
        access: 'public', handleUploadUrl: '/api/upload', contentType: 'image/png', clientPayload: 'image/png',
      })

      // 2) Criativo do briefing usando a foto como FUNDO (template "foto" + headline)
      const rc = await fetch('/api/studio/gerar-criativo', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postId: p.id, template: 'foto', fundoUrl: fotoBlob.url, headline: (p.headline || p.textoImagem || p.briefing || '').trim() || undefined }),
      }).then(x => x.json()).catch(() => null)

      if (rc && !rc.error && rc.imagemBase64) {
        const artBlob = await upload(`criativos/${p.id}-${Date.now()}.png`, base64ParaFile(rc.imagemBase64, `criativo-${p.id}.png`), {
          access: 'public', handleUploadUrl: '/api/upload', contentType: 'image/png', clientPayload: 'image/png',
        })
        await fetch('/api/posts', {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: p.id, imagens: [artBlob.url, ...(p.imagens || [])], criativoGerado: true, criativoData: rc.criativoData, formato: p.formato || 'feed' }),
        })
        toast('Criativo gerado com foto por IA!', 'sucesso')
      } else {
        // Fallback: salva a foto crua como fundo editável (sem overlay).
        const criativoData = { template: 'livre', corFundo: '#141414', corAccent: '#ffc00f', fundoUrl: fotoBlob.url, camadas: [] }
        await fetch('/api/posts', {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: p.id, imagens: [fotoBlob.url, ...(p.imagens || [])], criativoGerado: true, criativoData, formato: p.formato || 'feed' }),
        })
        toast(tr('est.foto-sem-overlay', { erro: rc?.error || tr('est.arte-falhou') }), 'info')
      }
      carregarPautas(planoSel)
    } catch (e: any) {
      toast(tr('est.erro-foto', { erro: e?.message || tr('est.erro-curto') }), 'erro')
    } finally {
      setGerandoFoto(null)
    }
  }

  // Adiciona uma nova imagem de referência no modal (sobe no Blob + salva nos ativos).
  async function subirNovaRef(p: Pauta, file: File) {
    setModalEnviando(true); setModalProg(0)
    try {
      const ext = file.name.split('.').pop() || 'jpg'
      const blob = await upload(`ativos/${p.clienteId}/${rid()}.${ext}`, file, {
        access: 'public', handleUploadUrl: '/api/upload', contentType: file.type, clientPayload: file.type,
        onUploadProgress: ({ percentage }) => setModalProg(percentage),
      })
      setModalAssets(a => [{ url: blob.url, categoria: 'foto' }, ...a]); setRefSel(blob.url)
      // persiste no cliente para reuso futuro
      const c = await fetch(`/api/clientes?id=${p.clienteId}`).then(x => x.json()).catch(() => null)
      const atuais = Array.isArray(c?.assetsMarca) ? c.assetsMarca : []
      await fetch('/api/clientes', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: p.clienteId, assetsMarca: [{ id: rid(), url: blob.url, categoria: 'foto', nome: file.name, criadoEm: new Date().toISOString() }, ...atuais] }),
      }).catch(() => {})
    } catch (e: any) { toast(tr('est.erro-upload', { erro: e?.message || tr('est.erro-curto') }), 'erro') }
    finally { setModalEnviando(false); setModalProg(null) }
  }

  // Abre o editor de arte a partir da receita salva. Criativos com FOTO de fundo
  // (template 'foto'/'livre' ou fundoUrl) abrem no editor VISUAL — a foto vira
  // fundo e o texto vira camadas editáveis, sem risco de "sumir" ao re-renderizar.
  function abrirEditor(p: Pauta) {
    if (!p.criativoData) { toast('Gere a arte primeiro para poder editar.', 'info'); return }
    // Criativo do motor novo (IA designer): ajuste pelo brief + regenerar (refino visual = próxima fase).
    if (p.criativoData?.template === 'html') {
      toast('Criativo do IA designer: ajuste o brief e gere de novo para alterar.', 'info')
      abrirGerarModal(p)
      return
    }
    const capa = (p.imagens || []).find(u => /\.(jpg|jpeg|png|gif|webp)(\?|$)/i.test(u)) || (p.imagens || [])[0] || ''
    const cd = p.criativoData || {}
    const ehFoto = cd.template === 'livre' || cd.template === 'foto' || !!cd.fundoUrl
    // Converte foto→livre (mantém a foto de fundo, semeia o texto como camadas).
    const spec = (ehFoto && cd.template !== 'livre') ? { ...cd, template: 'livre', camadas: seedCamadas(cd) } : { ...cd }
    setEditorPost(p); setEditorSpec(spec); setEditorImg(capa); setEditorPrompt('')
    setEditorModo(ehFoto ? 'visual' : 'simples'); setSelCamada(null)
    // Carrega os ativos da marca (para adicionar como camadas de imagem no visual).
    setModalAssets([])
    fetch(`/api/clientes?id=${p.clienteId}`).then(r => r.json()).then((c: any) => {
      const assets = Array.isArray(c?.assetsMarca) ? c.assetsMarca : []
      setModalAssets(assets.filter((a: any) => a?.url).map((a: any) => ({ url: a.url, categoria: a.categoria || 'outro' })))
    }).catch(() => {})
  }

  // ===== Editor visual (Nível 2) — helpers de camada =====
  const camadas = (editorSpec?.camadas || []) as Camada[]
  function setCamadas(next: Camada[]) { setEditorSpec(sp => sp ? { ...sp, camadas: next } : sp) }
  function updCamada(id: string, patch: any) { setCamadas(camadas.map(c => c.id === id ? { ...c, ...patch } as Camada : c)) }
  function delCamada(id: string) { setCamadas(camadas.filter(c => c.id !== id)); if (selCamada === id) setSelCamada(null) }
  function moveCamada(id: string, dir: -1 | 1) {
    const i = camadas.findIndex(c => c.id === id); if (i < 0) return
    const j = i + dir; if (j < 0 || j >= camadas.length) return
    const n = [...camadas];[n[i], n[j]] = [n[j], n[i]]; setCamadas(n)
  }
  function addCamada(c: Camada) { setCamadas([...camadas, c]); setSelCamada(c.id) }
  // Deriva camadas iniciais a partir da receita de template (dá um ponto de partida).
  function seedCamadas(s: CriativoSpec): Camada[] {
    const temFoto = !!s.fundoUrl
    const cor = temFoto ? '#ffffff' : contraste(s.corFundo || '#141414')
    const out: Camada[] = []
    // Scrim escuro na base p/ o texto branco ficar legível sobre a foto.
    if (temFoto) out.push({ id: rid(), tipo: 'forma', x: 0, y: 610, w: LARGURA, h: ALTURA - 610, cor: 'rgba(0,0,0,0.5)', radius: 0 })
    if (s.logoUrl) out.push({ id: rid(), tipo: 'imagem', url: s.logoUrl, x: 80, y: 80, w: 150, h: 150, radius: 16, fit: 'contain' })
    if (s.headline) out.push({ id: rid(), tipo: 'texto', texto: s.headline, x: 88, y: temFoto ? 900 : 560, w: 904, fontSize: 78, cor, peso: 700, align: 'left', lineHeight: 1.08 })
    if (s.subheadline) out.push({ id: rid(), tipo: 'texto', texto: s.subheadline, x: 88, y: temFoto ? 1130 : 812, w: 904, fontSize: 38, cor, peso: 400, align: 'left', lineHeight: 1.3 })
    const assinatura = (s.rodape || s.handle || '').toString()
    if (assinatura) out.push({ id: rid(), tipo: 'texto', texto: assinatura, x: 88, y: temFoto ? 1275 : 1190, w: 904, fontSize: 30, cor, peso: 600, align: 'left' })
    if (out.filter(c => c.tipo === 'texto').length === 0) out.push({ id: rid(), tipo: 'texto', texto: 'Texto', x: 120, y: 600, w: 840, fontSize: 78, cor, peso: 700, align: 'left', lineHeight: 1.08 })
    return out
  }
  // Alterna para o modo visual, semeando camadas na primeira vez.
  function entrarVisual() {
    setEditorSpec(sp => {
      if (!sp) return sp
      if (sp.template === 'livre' && Array.isArray(sp.camadas) && sp.camadas.length) return sp
      return { ...sp, template: 'livre', camadas: seedCamadas(sp) }
    })
    setEditorModo('visual'); setSelCamada(null)
  }

  // Aplica edição: re-renderiza (manual) ou refina (IA), sobe no Blob e salva no post.
  async function aplicarEditor(refinar: boolean) {
    if (!editorPost || !editorSpec) return
    setEditorAplicando(true)
    try {
      const body = refinar
        ? { postId: editorPost.id, modo: 'refinar', dados: editorSpec, instrucao: editorPrompt }
        : { postId: editorPost.id, modo: 'render', dados: editorSpec }
      const r = await fetch('/api/studio/gerar-criativo', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      }).then(x => x.json()).catch(() => null)
      if (!r || r.error || !r.imagemBase64) { toast(r?.error || 'Falha ao aplicar.', 'erro'); return }
      const bin = atob(r.imagemBase64); const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      const file = new File([bytes], `criativo-${editorPost.id}.png`, { type: 'image/png' })
      const blob = await upload(`criativos/${editorPost.id}-${Date.now()}.png`, file, {
        access: 'public', handleUploadUrl: '/api/upload', contentType: 'image/png', clientPayload: 'image/png',
      })
      const novasImagens = [blob.url, ...((editorPost.imagens || []).slice(1))]
      await fetch('/api/posts', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: editorPost.id, imagens: novasImagens, criativoData: r.criativoData, criativoGerado: true }),
      }).catch(() => {})
      setEditorSpec(r.criativoData); setEditorImg(blob.url)
      setEditorPost(ep => ep ? { ...ep, imagens: novasImagens, criativoData: r.criativoData } : ep)
      if (refinar) setEditorPrompt('')
      carregarPautas(planoSel)
      toast('Arte atualizada!', 'sucesso')
    } catch (e: any) { toast(tr('est.erro-generico', { erro: e?.message || tr('est.erro-falha') }), 'erro') }
    finally { setEditorAplicando(false) }
  }

  async function copiarLink(clienteId: string, clienteNome?: string) {
    const r = await fetch('/api/aprovacao-link', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clienteId }),
    }).then(x => x.json()).catch(() => null)
    if (r?.token) {
      const link = `${window.location.origin}/aprovacoes/${r.token}`
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(link).catch(() => {})
      setLinkModal({ url: link, cliente: clienteNome || 'cliente' })
    } else {
      toast('Não foi possível gerar o link. Tente em Configurações › Clientes.', 'erro')
    }
  }

  async function excluir(p: Pauta) {
    if (!(await confirmar('Excluir esta pauta? Será removida permanentemente.', { titulo: 'Excluir pauta', okLabel: 'Excluir', perigo: true }))) return
    setPautas(ps => ps.filter(x => x.id !== p.id))
    const r = await fetch(`/api/posts?id=${p.id}`, { method: 'DELETE' }).then(x => x.json()).catch(() => null)
    if (!r?.ok) { if (planoSel) carregarPautas(planoSel); toast(r?.error || tr('est.falha-excluir-pauta'), 'erro'); return }
    registrarDesfazer(tr('est.desfazer-exclusao', { nome: (p.briefing || p.legenda || '—').slice(0, 40) }), async () => {
      const r = await fetch('/api/posts', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: p.id, restaurar: true }) }).catch(() => null)
      if (planoSel) carregarPautas(planoSel)
      return !!r?.ok
    })
  }

  // Métrica da Fase 0: quanto a equipe ajusta o que a IA gerou.
  const geradas = pautas.filter(p => p.iaGerado)
  const editadas = geradas.filter(p => p.editadoAposIA)
  // Métricas com contagem animada (a COR condicional segue lendo o valor real).
  const nPautasAnim = useCountUp(pautas.length)
  const taxa = geradas.length ? Math.round((editadas.length / geradas.length) * 100) : null
  const taxaAnim = useCountUp(taxa ?? 0)

  // Seleção: cliente primeiro (agência), depois o mês/plano daquele cliente.
  // Todos os clientes ativos aparecem — quem ainda não tem plano vem marcado, e
  // escolher já abre o form do mês em vez de cair numa tela vazia.
  const comPlano = new Set(planos.map(p => p.clienteId))
  const clientesDosPlanos = (clientes as any[])
    .filter(c => c.tipo !== 'interno')
    .map(c => ({ id: c.id, nome: c.nome, temPlano: comPlano.has(c.id) }))
    .sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt'))
  const planosDoCliente = clienteSel ? planos.filter(p => p.clienteId === clienteSel) : []
  // Pautas visíveis na lista, aplicando a busca (lupa) sobre toda a copy.
  const buscaPautaLc = buscaPauta.trim().toLowerCase()
  const pautasVis = buscaPautaLc
    ? pautas.filter(p => `${p.briefing || ''} ${p.headline || ''} ${p.subheadline || ''} ${p.textoImagem || ''} ${p.cta || ''} ${p.legenda || ''} ${p.sugestaoImagem || ''}`.toLowerCase().includes(buscaPautaLc))
    : pautas
  function escolherCliente(cid: string) {
    setClienteSel(cid)
    const ps = planos.filter(p => p.clienteId === cid)
    setPlanoSel(ps[0]?.id || '') // planos vêm do mais recente ao mais antigo
    if (cid && ps.length === 0) { setFormPlano(f => ({ ...f, clienteId: cid })); setNovoPlano(true) }
  }

  // Abre uma pauta clicada na visão "Hoje na produção": seleciona cliente + mês
  // e expande a pauta — tudo dentro do Studio, sem trocar de aba.
  // Post avulso (sem plano/mês, criado direto no Planner): só abre no editor se
  // ainda estiver em produção — post já encaminhado (agendado/no cliente) NÃO
  // pode cair no composer, que sem a data agendada desagendaria ao salvar.
  function abrirPautaDoBoard(p: any) {
    if (!p.planoId) {
      const emProducao = ['rascunho', 'corrigir', 'reprovado'].includes(p.status)
      if (emProducao && onAbrirComposer) onAbrirComposer(p)
      else toast('Post avulso já encaminhado — gerencie pelo Planner.', 'info')
      return
    }
    setClienteSel(p.clienteId)
    setPlanoSel(p.planoId)
    setAbertos(new Set([p.id]))
  }

  return (
    <div className="st-root">
      <style>{`
        .st-root{--ease:var(--ease-out)}
        .st-btn{transition:transform .16s var(--ease),box-shadow .18s,filter .18s,background .18s,opacity .16s;will-change:transform}
        .st-btn:hover{transform:translateY(-1px)}
        .st-btn:active{transform:translateY(0)}
        .st-cta{box-shadow:0 1px 3px rgba(0,0,0,.1)}
        .st-cta:hover{filter:brightness(1.03);box-shadow:0 4px 12px -4px rgba(0,0,0,.2)}
        .st-card{background:var(--v2-surface);border:1px solid rgba(17,17,17,.05);border-radius:20px;box-shadow:0 1px 2px rgba(0,0,0,.025),0 18px 44px -32px rgba(0,0,0,.22)}
        .st-metric{transition:transform .18s var(--ease),box-shadow .18s}
        .st-metric:hover{transform:translateY(-2px);box-shadow:0 12px 26px -16px rgba(0,0,0,.28)}
        .st-row{animation:stFade .4s var(--ease) both;transition:background .16s ease}
        .st-row:hover{background:#fafbfc}
        .st-detail{animation:stSlide .26s var(--ease) both}
        .st-preview{transition:transform .2s var(--ease),box-shadow .2s}
        .st-preview:hover{transform:scale(1.03) rotate(-.4deg);box-shadow:0 18px 40px -18px rgba(0,0,0,.5)}
        .st-input{transition:border-color .15s,box-shadow .15s,background .15s}
        .st-input:focus{outline:none;border-color:var(--marca,var(--v2-amber-on));box-shadow:0 0 0 3px rgba(255,192,15,.2)}
        .st-chev{transition:transform .2s var(--ease)}
        @keyframes stFade{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
        @keyframes stSlide{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
      `}</style>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 23, fontWeight: 800, color: 'var(--v2-ink)', letterSpacing: '-0.03em', display: 'flex', alignItems: 'center', gap: 9 }}>
            {area('studio')}
            <span style={{ fontSize: 10, fontWeight: 800, color: '#7c3aed', background: 'linear-gradient(135deg,#7c3aed18,#7c3aed08)', border: '1px solid #7c3aed30', borderRadius: 999, padding: '3px 9px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{tr('est.beta')}</span>
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--v2-ink3)' }}>{tr('est.subtitulo')}</p>
        </div>
        {!clienteFixo && clienteSel && (
          <button className="st-btn" onClick={() => { setClienteSel(''); setPlanoSel('') }} title={tr('est.voltar-visao-geral')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '10px 14px', background: 'var(--v2-surface)', color: 'var(--v2-ink2)', border: '1px solid var(--v2-rule)', borderRadius: 11, fontWeight: 600, fontSize: 12.5, cursor: 'pointer', whiteSpace: 'nowrap' }}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M12 19l-7-7 7-7" /></svg>
            Hoje na produção
          </button>
        )}
        {!clienteFixo && (
          <select className="st-input" value={clienteSel} onChange={e => escolherCliente(e.target.value)}
            style={{ padding: '10px 14px', borderRadius: 12, border: '1.5px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit', minWidth: 200, background: 'var(--v2-surface)', cursor: 'pointer' }}>
            <option value="">{tr('est.escolher-cliente')}</option>
            {clientesDosPlanos.map(c => <option key={c.id} value={c.id}>{c.nome}{c.temPlano ? '' : ' · sem plano'}</option>)}
          </select>
        )}
        {clienteSel && (
          <select className="st-input" value={planoSel} onChange={e => setPlanoSel(e.target.value)}
            style={{ padding: '10px 14px', borderRadius: 12, border: '1.5px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit', minWidth: 160, background: 'var(--v2-surface)', cursor: 'pointer' }}>
            <option value="">{tr('est.mes-reticencias')}</option>
            {planosDoCliente.map(p => <option key={p.id} value={p.id}>{nomeMes(p.mes, tr)}/{p.ano}{p.titulo ? ` · ${p.titulo}` : ''}</option>)}
          </select>
        )}
        {podeEditar && <button className="st-btn" onClick={() => { setFormPlano(f => ({ ...f, clienteId: clienteSel || f.clienteId })); setNovoPlano(true) }} style={{ padding: '10px 16px', background: 'var(--v2-surface)', color: '#3a3a3a', border: '1px solid var(--v2-rule)', borderRadius: 11, fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>{tr('est.novo-plano')}</button>}
        {podeExcluir && (clienteSel || clienteFixo) && (
          <button className="st-btn" onClick={() => setMostrarLixeira(v => !v)} title={tr('est.lixeira-dica')}
            style={{ padding: '10px 14px', background: mostrarLixeira ? 'var(--v2-hot-bg)' : 'var(--v2-surface)', color: mostrarLixeira ? 'var(--v2-hot)' : '#3a3a3a', border: `1px solid ${mostrarLixeira ? 'var(--v2-hot-bg)' : 'var(--v2-surface2)'}`, borderRadius: 11, fontWeight: 600, fontSize: 13, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6h14" /></svg>
            {tr(mostrarLixeira ? 'comum.voltar' : 'est.lixeira-botao')}
          </button>
        )}
        {planoSel && podeEditar && !mostrarLixeira && (
          <button className="st-btn" onClick={abrirRenomear} title={tr('est.renomear-plano')} style={{ padding: '10px 14px', background: 'var(--v2-surface)', color: '#3a3a3a', border: '1px solid var(--v2-rule)', borderRadius: 11, fontWeight: 600, fontSize: 13, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>
            {tr('est.renomear')}
          </button>
        )}
        {planoSel && podeEditar && <>
          <button className="st-btn st-cta" onClick={novaLinha} disabled={criandoLinha} style={{ padding: '10px 16px', background: '#ffcb3a', color: '#3d3000', border: 'none', borderRadius: 11, fontWeight: 600, fontSize: 13, cursor: criandoLinha ? 'wait' : 'pointer' }}>{tr('est.add-linha')}</button>
          {podeGerarIA && <button className="st-btn" onClick={() => setPlanoModal(true)} disabled={gerandoIA} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '10px 16px', background: 'var(--v2-surface)', color: '#7a6a2e', border: '1px solid #ece6d3', borderRadius: 11, fontWeight: 500, fontSize: 13, cursor: gerandoIA ? 'not-allowed' : 'pointer', opacity: gerandoIA ? 0.6 : 1 }}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="#b8901f"><path d="M12 2L9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61z" /></svg>
            {/* Espera longa (o modelo escreve as 12 pautas de uma vez): o rótulo
                fica vivo em vez de parado. Ver .anim-shimmer em globals.css. */}
            {gerandoIA
              ? <span className="anim-shimmer" style={{ ['--shimmer-cor' as any]: '#7a6a2e', ['--shimmer-brilho' as any]: '#d8c47a' }}>{tr('est.gerando')}</span>
              : tr('est.gerar-plano')}
          </button>}
        </>}
      </div>

      {/* Renomear plano — inline */}
      {renomeando && (
        <div style={{ background: 'var(--v2-surface)', borderRadius: 14, padding: 18, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', marginBottom: 18, display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 200 }}>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 6 }}>{tr('est.nome-plano')}<span style={{ fontWeight: 400, color: 'var(--v2-ink3)' }}>{tr('est.nome-plano-ex')}</span></label>
            <input autoFocus value={tituloEdit} onChange={e => setTituloEdit(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') salvarRenomear() }} placeholder={tr('est.nome-plano-vazio')} style={{ width: '100%', boxSizing: 'border-box', padding: '9px 12px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }} />
          </div>
          <button onClick={salvarRenomear} style={{ padding: '10px 20px', background: 'var(--marca, var(--v2-amber-on))', color: 'var(--marca-texto, var(--v2-ink))', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>{tr('comum.salvar')}</button>
          <button onClick={() => setRenomeando(false)} style={{ padding: '10px 16px', background: 'var(--v2-surface2)', color: 'var(--v2-ink2)', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>{tr('comum.cancelar')}</button>
        </div>
      )}

      {/* Form de novo plano */}
      {novoPlano && (
        <div style={{ background: 'var(--v2-surface)', borderRadius: 14, padding: 18, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', marginBottom: 18, display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          {!clienteFixo && (
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 6 }}>{tr('comum.cliente')}</label>
              <select value={formPlano.clienteId} onChange={e => setFormPlano(f => ({ ...f, clienteId: e.target.value }))} style={{ padding: '9px 12px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 13, minWidth: 200 }}>
                <option value="">{tr('tarefa.escolha-marco')}</option>
                {clientes.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </div>
          )}
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 6 }}>{tr('est.mes')}</label>
            <select value={formPlano.mes} onChange={e => setFormPlano(f => ({ ...f, mes: Number(e.target.value) }))} style={{ padding: '9px 12px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 13 }}>
              {MESES.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
            </select>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 6 }}>{tr('est.ano')}</label>
            <input type="number" value={formPlano.ano} onChange={e => setFormPlano(f => ({ ...f, ano: Number(e.target.value) }))} style={{ padding: '9px 12px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 13, width: 90 }} />
          </div>
          <button onClick={criarPlano} disabled={!clienteFixo && !formPlano.clienteId} style={{ padding: '10px 20px', background: (clienteFixo || formPlano.clienteId) ? 'var(--marca, var(--v2-amber-on))' : 'var(--v2-surface2)', color: (clienteFixo || formPlano.clienteId) ? 'var(--marca-texto, var(--v2-ink))' : 'var(--v2-ink3)', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 13, cursor: (clienteFixo || formPlano.clienteId) ? 'pointer' : 'not-allowed' }}>{tr('est.criar-plano')}</button>
          <button onClick={() => setNovoPlano(false)} style={{ padding: '10px 16px', background: 'var(--v2-surface2)', color: 'var(--v2-ink2)', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>{tr('comum.cancelar')}</button>
        </div>
      )}

      {iaMsg && (
        <div style={{ background: iaMsg.includes('criadas') ? 'var(--v2-ok-bg)' : iaMsg.includes('Gerando') ? 'var(--v2-info-bg)' : 'var(--v2-hot-bg)', border: `1px solid ${iaMsg.includes('criadas') ? 'var(--v2-ok-bg)' : iaMsg.includes('Gerando') ? '#bfdbfe' : 'var(--v2-hot-bg)'}`, borderRadius: 12, padding: '12px 16px', marginBottom: 16, fontSize: 13, color: iaMsg.includes('criadas') ? 'var(--v2-ok)' : iaMsg.includes('Gerando') ? 'var(--v2-info)' : 'var(--v2-hot)', display: 'flex', alignItems: 'center', gap: 10 }}>
          {gerandoIA && <span style={{ width: 14, height: 14, border: '2px solid #bfdbfe', borderTopColor: 'var(--v2-info)', borderRadius: '50%', display: 'inline-block', animation: 'soma-girar 0.8s linear infinite', flexShrink: 0 }} />}
          {iaMsg}
        </div>
      )}

      {/* TAREFA DO PLANO (dono, 20/10/2026: "pautas no estúdio viram uma única tarefa. Cada pauta
          como subtarefa!"). O mês é UMA tarefa do Social Media / Copywriter; cada pauta vira subtarefa
          do designer quando a copy é aprovada (lib/tarefasDaPauta). Squad sem designer = pauta sem
          responsável e ninguém avisado: o aviso fica em vermelho aqui. */}
      {planoSel && !carregando && !mostrarLixeira && (() => {
        const plano: any = planos.find(p => p.id === planoSel)
        if (!plano) return null
        const cli: any = (clientes || []).find((c: any) => c.id === (plano.clienteId || clienteSel || clienteFixo))
        const papeis = cli?.squadPapeis || {}
        const mae = plano.tarefaId ? tarefasVinc.find(t => t.id === plano.tarefaId) : null
        const subs = mae ? tarefasVinc.filter(t => t.tarefaPaiId === mae.id && t.status !== 'descartado') : []
        const prontas = subs.filter(t => t.status === 'concluido').length
        const semDesigner = !String(papeis.designer || '').trim()
        const semSocial = !String(papeis.social_media || '').trim()
        // Fase 4: tarefas de pauta deste plano que nasceram soltas (antes de 20/10/2026).
        const soltas = mae ? Array.from(new Map(pautas.map(p => tarefaDaPauta(p as any, tarefasVinc as any) as any).filter((t: any) => t && !t.tarefaPaiId && t.id !== mae.id).map((t: any) => [t.id, t])).values()) : []
        return (
          <div style={{ background: 'var(--v2-surface)', border: '1px solid var(--v2-rule)', borderRadius: 14, padding: '12px 16px', marginBottom: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--v2-ink2)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ flexShrink: 0 }}><path d="M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg>
              <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{tr('est.tarefa-plano')}</span>
              {mae ? (<>
                <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--v2-ink)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{mae.titulo}</span>
                <span style={{ fontSize: 12.5, color: mae.responsavelNome ? 'var(--v2-ink2)' : 'var(--v2-hot)', fontWeight: 600 }}>{mae.responsavelNome ? tr('est.com-pessoa', { nome: mae.responsavelNome }) : tr('est.sem-responsavel')}</span>
                {subs.length > 0 && <span style={{ fontSize: 12, color: 'var(--v2-ink3)' }}>{tr('est.subtarefas-prontas', { n: prontas, total: subs.length })}</span>}
                <button type="button" onClick={() => abrirTarefa(mae.id, u => router.push(u))}
                  style={{ marginLeft: 'auto', padding: '6px 12px', borderRadius: 8, border: '1.5px solid var(--v2-rule)', background: 'var(--v2-surface)', color: 'var(--v2-ink)', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{tr('est.abrir-tarefa')}</button>
              </>) : plano.tarefaId ? (
                <span style={{ fontSize: 12.5, color: 'var(--v2-ink3)' }}>…</span>
              ) : (<>
                <span style={{ fontSize: 12.5, color: 'var(--v2-ink3)' }}>{tr('est.tarefa-plano-nasce')}</span>
                {podeEditar && <button type="button" onClick={criarTarefaDoPlano} disabled={criandoTarefaPlano}
                  style={{ marginLeft: 'auto', padding: '6px 12px', borderRadius: 8, border: 'none', background: 'var(--v2-ink)', color: 'var(--v2-surface)', fontSize: 12, fontWeight: 700, cursor: criandoTarefaPlano ? 'progress' : 'pointer', fontFamily: 'inherit', opacity: criandoTarefaPlano ? 0.6 : 1 }}>{tr('est.criar-tarefa-plano')}</button>}
              </>)}
            </div>
            {soltas.length > 0 && podeEditar && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: 12, color: 'var(--v2-ink2)' }}>
                <span>{tr('est.soltas', { n: soltas.length })}</span>
                <button type="button" onClick={() => trazerTarefasParaOPlano(mae.titulo, soltas)} disabled={trazendoTarefas}
                  style={{ padding: '5px 11px', borderRadius: 8, border: '1.5px solid var(--v2-rule)', background: 'var(--v2-surface)', color: 'var(--v2-ink)', fontSize: 12, fontWeight: 700, cursor: trazendoTarefas ? 'progress' : 'pointer', fontFamily: 'inherit', opacity: trazendoTarefas ? 0.6 : 1 }}>
                  {trazendoTarefas ? '…' : tr('est.trazer')}
                </button>
              </div>
            )}
            {semDesigner && <p style={{ margin: 0, fontSize: 12, fontWeight: 600, color: 'var(--v2-hot)' }}>{tr('est.sem-designer')}</p>}
            {semSocial && <p style={{ margin: 0, fontSize: 12, color: 'var(--v2-amber)' }}>{tr('est.sem-social')}</p>}
          </div>
        )
      })()}

      {/* Barra de métricas — taxa de edição (payoff da Fase 0) */}
      {planoSel && pautas.length > 0 && (
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
          <div className="st-metric" style={{ background: 'var(--v2-surface)', border: '1px solid rgba(17,17,17,.06)', borderRadius: 14, padding: '12px 18px', fontSize: 12.5, boxShadow: '0 1px 2px rgba(0,0,0,.03)' }}>
            <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--v2-ink)', letterSpacing: '-0.02em', lineHeight: 1 }}>{nPautasAnim}</div>
            <div style={{ color: 'var(--v2-ink3)', marginTop: 3, fontSize: 12 }}>{tr('est.pautas-no-mes')}</div>
          </div>
          {taxa !== null && (
            <div className="st-metric" title="Quantas pautas geradas pela IA a equipe ajustou. Alta = matéria-prima ainda precisa de trabalho; baixa = IA acertando bem." style={{ background: 'var(--v2-surface)', border: '1px solid rgba(17,17,17,.06)', borderRadius: 14, padding: '12px 18px', fontSize: 12.5, boxShadow: '0 1px 2px rgba(0,0,0,.03)' }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                <span style={{ fontSize: 22, fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1, color: taxa >= 60 ? 'var(--v2-amber)' : 'var(--v2-ok)' }}>{taxaAnim}%</span>
                <span style={{ fontSize: 11.5, color: 'var(--v2-ink3)', fontWeight: 700 }}>{tr('est.taxa-edicao')}</span>
              </div>
              <div style={{ color: 'var(--v2-ink3)', marginTop: 3, fontSize: 12 }}>{editadas.length} de {geradas.length} pautas da IA ajustadas</div>
            </div>
          )}
        </div>
      )}

      {/* Barra de ações em massa — aparece quando há pautas selecionadas */}
      {pautasSel.size > 0 && (
        <div className="anim-in" style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--v2-ink)', color: 'var(--v2-surface)', borderRadius: 12, padding: '10px 16px', marginBottom: 14 }}>
          <span style={{ fontSize: 13, fontWeight: 700 }}>{pautasSel.size} selecionada(s)</span>
          {pautasSel.size < pautas.length && (
            <button onClick={() => setPautasSel(new Set(pautas.map(x => x.id)))} style={{ background: 'none', border: '1px solid rgba(255,255,255,0.25)', borderRadius: 8, padding: '6px 12px', fontSize: 12, color: 'var(--v2-rule2)', cursor: 'pointer', fontWeight: 600 }}>Selecionar todas ({pautas.length})</button>
          )}
          <button onClick={() => setPautasSel(new Set())} style={{ background: 'none', border: '1px solid rgba(255,255,255,0.25)', borderRadius: 8, padding: '6px 12px', fontSize: 12, color: 'var(--v2-rule2)', cursor: 'pointer', fontWeight: 600 }}>{tr('comum.limpar')}</button>
          <span style={{ flex: 1 }} />
          <button onClick={excluirSelecionadas} style={{ background: 'var(--v2-hot)', color: 'var(--v2-surface)', border: 'none', borderRadius: 8, padding: '8px 16px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{tr('est.excluir-selecionadas')}</button>
        </div>
      )}

      {/* LIXEIRA — pautas excluídas (30 dias), restaurar ou apagar de vez */}
      {mostrarLixeira ? (
        <div className="st-card" style={{ overflow: 'hidden' }}>
          <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--v2-rule)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--v2-ink)' }}>{tr('est.lixeira')}</span>
            <span style={{ fontSize: 11.5, color: 'var(--v2-ink3)' }}>{tr('est.lixeira-prazo')}</span>
          </div>
          {lixeiraPautas.length === 0 ? (
            <p style={{ margin: 0, padding: 40, textAlign: 'center', color: 'var(--v2-ink3)', fontSize: 13 }}>{tr('est.lixeira-vazia')}</p>
          ) : lixeiraPautas.map((p: any) => {
            const dias = diasRestantesLixeira(p.excluidoEm)
            return (
              <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 18px', borderBottom: '1px solid var(--v2-rule)' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: 'var(--v2-ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.briefing || p.headline || p.legenda || 'Pauta sem título'}</p>
                  <p style={{ margin: '2px 0 0', fontSize: 11, color: dias <= 5 ? 'var(--v2-hot)' : 'var(--v2-ink3)' }}>{p.excluidoPor ? tr('est.excluida-por', { quem: p.excluidoPor }) : tr('est.excluida')} · {dias === 0 ? tr('est.some-hoje') : tr('est.dias-restantes', { n: dias })}</p>
                </div>
                <button onClick={() => restaurarPauta(p)} style={{ padding: '7px 14px', background: 'var(--v2-surface)', color: 'var(--v2-ok)', border: '1px solid var(--v2-ok-bg)', borderRadius: 9, fontWeight: 600, fontSize: 12, cursor: 'pointer', flexShrink: 0 }}>{tr('comum.restaurar')}</button>
                <button onClick={() => excluirPautaPermanente(p)} title={tr('est.excluir-de-vez')} style={{ padding: '7px 12px', background: 'transparent', color: '#c0716b', border: '1px solid #f1dddd', borderRadius: 9, fontWeight: 600, fontSize: 12, cursor: 'pointer', flexShrink: 0 }}>{tr('est.excluir-de-vez')}</button>
              </div>
            )
          })}
        </div>
      ) : (<>
      {/* Busca por pautas (lupa) — filtra a lista por qualquer texto da copy */}
      {planoSel && !carregando && pautas.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--v2-surface)', border: '1.5px solid var(--v2-rule)', borderRadius: 11, padding: '2px 12px', marginBottom: 14, maxWidth: 420 }}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--v2-ink3)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>
          <input value={buscaPauta} onChange={e => setBuscaPauta(e.target.value)} placeholder={tr('est.buscar-pauta')}
            style={{ flex: 1, border: 'none', outline: 'none', padding: '9px 0', fontSize: 13, fontFamily: 'inherit', background: 'transparent' }} />
          {buscaPauta && <button onClick={() => setBuscaPauta('')} style={{ background: 'none', border: 'none', color: 'var(--v2-ink3)', cursor: 'pointer', fontSize: 16, lineHeight: 1, padding: 0 }}>×</button>}
        </div>
      )}
      {/* Lista viva do mês — grid fluido, cabe na página sem scroll lateral */}
      {!planoSel ? (
        (!clienteSel && !clienteFixo && (postsGlobais || []).length > 0) ? (
          /* Tela de ABERTURA: visão "Hoje na produção" — todos os clientes numa
             lista só (atrasados primeiro, quem está com a bola). Clicar numa
             pauta abre ela aqui mesmo, no cliente e mês certos. */
          <ProducaoBoard
            clientes={(clientes as any[]).filter(c => c.tipo !== 'interno')}
            posts={postsGlobais as any}
            usuarios={usuariosEquipe}
            meuEmail={meuEmail}
            onAbrirPauta={abrirPautaDoBoard}
          />
        ) : (
          <div className="st-card" style={{ textAlign: 'center', padding: '56px 24px' }}>
            {(!clienteSel && !clienteFixo) ? (
              <>
                <div style={{ width: 52, height: 52, borderRadius: '50%', background: 'linear-gradient(135deg,#fff4cf,#ffe79a)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="#a9781a"><path d="M12 2L9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61z" /></svg>
                </div>
                <h3 style={{ margin: '0 0 6px', fontSize: 21, fontWeight: 700, color: 'var(--v2-ink)', letterSpacing: '-0.02em' }}>{tr('est.qual-cliente')}</h3>
                <p style={{ margin: '0 0 20px', fontSize: 13, color: 'var(--v2-ink3)' }}>{tr('est.escolha-cliente')}</p>
                <select className="st-input" value={clienteSel} onChange={e => escolherCliente(e.target.value)}
                  style={{ padding: '12px 18px', borderRadius: 12, border: '1.5px solid var(--v2-rule)', fontSize: 14, minWidth: 280, background: 'var(--v2-surface)', cursor: 'pointer', fontFamily: 'inherit' }}>
                  <option value="">{tr('est.escolher-cliente')}</option>
                  {clientesDosPlanos.some(c => c.temPlano) && (
                    <optgroup label="Com plano">
                      {clientesDosPlanos.filter(c => c.temPlano).map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                    </optgroup>
                  )}
                  {clientesDosPlanos.some(c => !c.temPlano) && (
                    <optgroup label="Sem plano — escolher já cria">
                      {clientesDosPlanos.filter(c => !c.temPlano).map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                    </optgroup>
                  )}
                </select>
                {clientesDosPlanos.length === 0 && <p style={{ margin: '16px 0 0', fontSize: 12.5, color: 'var(--v2-ink3)' }}>{tr('est.sem-cliente')}</p>}
              </>
            ) : (
              <>
                <h3 style={{ margin: '0 0 6px', fontSize: 18, fontWeight: 700, color: 'var(--v2-ink)' }}>{tr('est.escolha-mes')}</h3>
                <p style={{ margin: 0, fontSize: 13, color: 'var(--v2-ink3)' }}>{tr('est.escolha-mes-ou-novo')}</p>
              </>
            )}
          </div>
        )
      ) : carregando ? (
        <div style={{ textAlign: 'center', padding: 60, color: 'var(--v2-ink3)' }}>{tr('est.carregando-pautas')}</div>
      ) : pautas.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 50, color: 'var(--v2-ink3)', background: 'var(--v2-surface)', borderRadius: 14, border: '1px solid var(--v2-rule)' }}>
          <p style={{ margin: '0 0 6px' }}>{tr('est.sem-pauta-plano')}</p>
          {podeEditar && <p style={{ margin: 0, fontSize: 13 }}>{tr('est.clique-gerar', { gerar: tr('est.gerar-plano'), novo: tr('est.add-linha') })}</p>}
        </div>
      ) : pautasVis.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 44, color: 'var(--v2-ink3)', background: 'var(--v2-surface)', borderRadius: 14, border: '1px solid var(--v2-rule)' }}>
          <p style={{ margin: 0, fontSize: 13.5 }}>{tr('est.sem-pauta-busca')}<strong>“{buscaPauta}”</strong>.</p>
        </div>
      ) : (
        <div className="st-card" style={{ overflow: 'hidden' }}>
          <div style={{ maxHeight: 'calc(100vh - 300px)', overflowY: 'auto' }}>
            {pautasVis.map((p, idx) => {
              const est = estadoStudio(p, tr)
              const ajuste = p.ajusteCopy || p.ajusteCriativo || p.motivoReprovacao
              const anot = Array.isArray(p.anotacoes) ? p.anotacoes : []
              const podeEnviar = ['rascunho', 'corrigir', 'reprovado'].includes(p.status)
              const semMidia = (p.imagens || []).length === 0
              const aberto = abertos.has(p.id)
              const capa = (p.imagens || []).find(u => /\.(jpg|jpeg|png|gif|webp)(\?|$)/i.test(u))
              const podeGerar = podeEditar && podeGerarIA && ['rascunho', 'corrigir', 'reprovado'].includes(p.status)
              const fmt = FORMATOS.find(f => f.key === (p.formato || 'feed')) || FORMATOS[0]
              const dataFmt = p.dataAgendada ? `${new Date(p.dataAgendada).toLocaleDateString(undefined, { day: '2-digit', month: 'short' })} · ${new Date(p.dataAgendada).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}` : tr('est.sem-data')
              return (
                <div key={p.id} id={`pauta-${p.id}`} className="st-row" style={{ borderBottom: '1px solid var(--v2-surface1)', background: aberto ? '#fbfbfd' : undefined, ...(foco?.pautaId === p.id ? { boxShadow: 'inset 3px 0 0 #ffc00f' } : {}), animationDelay: `${Math.min(idx, 16) * 26}ms` }}>
                  {/* Item recolhido — lista limpa, sem controles nativos */}
                  <div onClick={() => toggleLinha(p.id)} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '13px 18px', cursor: 'pointer' }}>
                    {podeExcluir && (
                      <input type="checkbox" checked={pautasSel.has(p.id)} title={tr('est.selecionar-massa')}
                        onClick={e => e.stopPropagation()} onChange={() => toggleSel(p.id)}
                        style={{ width: 15, height: 15, accentColor: 'var(--v2-ink)', cursor: 'pointer', flexShrink: 0, margin: 0 }} />
                    )}
                    <svg className="st-chev" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#cbcbce" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, transform: aberto ? 'rotate(90deg)' : 'none' }}><path d="M9 18l6-6-6-6" /></svg>
                    {capa ? (
                      <img src={capa} alt="" onClick={e => { e.stopPropagation(); setPreview(p) }} title={tr('est.ver-previa')} style={{ width: 46, height: 58, borderRadius: 10, objectFit: 'cover', flexShrink: 0, boxShadow: '0 5px 14px -7px rgba(0,0,0,.45)', cursor: 'zoom-in' }} />
                    ) : (
                      <div style={{ width: 46, height: 58, borderRadius: 10, flexShrink: 0, background: 'linear-gradient(135deg,var(--v2-surface1),#ececed)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#cfcfd3' }}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="3" /><path d="M3 15l5-4 4 3 4-4 5 4" /><circle cx="9" cy="8.5" r="1.4" /></svg>
                      </div>
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        <span style={{ fontSize: 13.5, fontWeight: 600, color: p.briefing ? 'var(--v2-ink)' : 'var(--v2-ink3)', letterSpacing: '-0.01em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.briefing || 'Sem título — clique para editar'}</span>
                        {p.editadoAposIA && <span title={tr('est.ajustada-equipe')} style={{ fontSize: 9, fontWeight: 700, color: '#7c3aed', flexShrink: 0 }}>{tr('est.editada')}</span>}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginTop: 5 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 700, color: est.cor, whiteSpace: 'nowrap' }}>
                          <span style={{ width: 6, height: 6, borderRadius: '50%', background: est.cor }} />{est.label}
                        </span>
                        <span style={{ width: 3, height: 3, borderRadius: '50%', background: '#d8d8db', flexShrink: 0 }} />
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, color: '#9a9a9a', whiteSpace: 'nowrap' }}>
                          <span style={{ width: 6, height: 6, borderRadius: 2, background: fmt.cor }} />{tr(fmt.rotulo)}
                        </span>
                        <span style={{ width: 3, height: 3, borderRadius: '50%', background: '#d8d8db', flexShrink: 0 }} />
                        <span style={{ fontSize: 11.5, color: atrasada(p) ? 'var(--v2-hot)' : '#9a9a9a', fontWeight: atrasada(p) ? 800 : undefined, whiteSpace: 'nowrap' }}>{dataFmt}</span>
                        {atrasada(p) && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', padding: '2px 8px', borderRadius: 999, background: 'var(--v2-hot-bg)', color: 'var(--v2-hot)', fontSize: 10.5, fontWeight: 800, whiteSpace: 'nowrap' }}>{tr('est.atrasado')}</span>
                        )}
                        {!atrasada(p) && emRisco(p) && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', padding: '2px 8px', borderRadius: 999, background: 'var(--v2-amber-bg)', color: 'var(--v2-amber)', fontSize: 10.5, fontWeight: 800, whiteSpace: 'nowrap' }}>{tr('est.vence-breve')}</span>
                        )}
                      </div>
                    </div>
                    <div onClick={e => e.stopPropagation()} style={{ display: 'flex', gap: 7, flexShrink: 0 }}>
                      {podeGerar && (() => { const ocupado = gerandoCriativo === p.id || gerandoFoto === p.id; return (
                        <button className="st-btn" onClick={() => abrirGerarModal(p)} disabled={ocupado} title={tr('est.ia-dirige')}
                          style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '7px 12px', background: 'transparent', color: '#7a6a2e', border: '1px solid #ece6d3', borderRadius: 10, fontWeight: 500, fontSize: 11.5, cursor: ocupado ? 'wait' : 'pointer', opacity: ocupado ? 0.7 : 1, whiteSpace: 'nowrap' }}>
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="#b8901f"><path d="M12 2L9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61z" /></svg>
                          {gerandoFoto === p.id ? tr('est.gerando-foto') : gerandoCriativo === p.id ? tr('est.gerando') : tr(capa ? 'est.regerar' : 'est.criar-arte')}
                        </button>
                      ) })()}
                      {podeEnviar && !semMidia && podeEditar && podeEnviarCliente && podeEnviarAoCliente(p) && (
                        <button className="st-btn" onClick={() => comEtapa(p, enviarAoCliente)} style={{ padding: '8px 15px', background: '#ffcb3a', color: '#3d3000', border: 'none', borderRadius: 10, fontWeight: 600, fontSize: 11.5, cursor: 'pointer', whiteSpace: 'nowrap' }}>{tr('comum.enviar')}</button>
                      )}
                      {p.status === 'aguardando_aprovacao' && (
                        <button className="st-btn" onClick={() => copiarLink(p.clienteId, p.clienteNome)} style={{ padding: '8px 13px', background: 'var(--v2-surface)', color: 'var(--v2-ink2)', border: '1px solid var(--v2-rule)', borderRadius: 10, fontWeight: 500, fontSize: 11.5, cursor: 'pointer', whiteSpace: 'nowrap' }}>{tr('est.compartilhar-link')}</button>
                      )}
                      {podeEditar && (p.status === 'aguardando_aprovacao' || p.etapa === 'aprovacao_copy' || p.etapa === 'aprovacao_criativo') && (
                        <button className="st-btn" onClick={() => voltarDaAprovacao(p)} disabled={acaoPauta === p.id} title={tr('est.tira-aprovacao')}
                          style={{ padding: '8px 13px', background: 'var(--v2-surface)', color: 'var(--v2-amber)', border: '1px dashed #fcd34d', borderRadius: 10, fontWeight: 600, fontSize: 11.5, cursor: acaoPauta === p.id ? 'wait' : 'pointer', whiteSpace: 'nowrap' }}>{tr('comum.voltar')}</button>
                      )}
                      {podeExcluir && (
                        <button onClick={() => excluir(p)} title={tr('est.excluir-pauta')}
                          onMouseEnter={e => { e.currentTarget.style.background = 'var(--v2-hot-bg)'; e.currentTarget.style.color = 'var(--v2-hot)' }}
                          onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = '#c8c8cc' }}
                          style={{ width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'transparent', color: '#c8c8cc', border: 'none', borderRadius: 8, cursor: 'pointer', padding: 0, flexShrink: 0 }}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Painel da pauta — MODAL (pedido do dono 23/07): só ela na tela.
                      Expandir inline virava um mar de campos sem começo nem fim na rolagem.
                      PORTAL no body: o st-row anima com transform, e transform em ancestral
                      prende o position:fixed dentro da linha (modal saía clipado). */}
                  {aberto && createPortal(
                    <div onClick={fecharFora(() => toggleLinha(p.id), { perguntar: false })} className="anim-overlay" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', backdropFilter: 'blur(2px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 950, padding: 20 }}>
                    <div onClick={e => e.stopPropagation()} className="soma10-no-invert anim-modal" style={{ background: 'var(--v2-surface)', borderRadius: 16, width: '100%', maxWidth: 960, maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 30px 80px rgba(0,0,0,0.35)', padding: '18px 24px 24px', boxSizing: 'border-box' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 700, color: est.cor, background: est.bg, borderRadius: 999, padding: '4px 11px', flexShrink: 0 }}>{est.label}</span>
                      <span style={{ flex: 1, fontSize: 14.5, fontWeight: 700, color: 'var(--v2-ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.briefing || 'Pauta sem título'}</span>
                      <button onClick={() => toggleLinha(p.id)} title={tr('comum.fechar')} style={{ width: 30, height: 30, borderRadius: 9, background: 'var(--v2-surface1)', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--v2-ink2)', flexShrink: 0 }}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
                      </button>
                    </div>
                    {(() => { const fk = p.formato || 'feed'; return (
                    <div className="st-detail" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                      {/* Régua do pipeline: onde a pauta está e o próximo passo */}
                      <div><PipelinePauta p={p} /></div>
                      {p.ajusteInterno && !p.criativoEntregueEm && (
                        <p style={{ margin: 0, fontSize: 12.5, color: 'var(--v2-ink2)', background: 'var(--v2-surface1)', border: '1px solid var(--v2-rule)', borderRadius: 10, padding: '8px 12px' }}><strong style={{ fontWeight: 600 }}>{tr('est.ajuste-pedido')}</strong> “{p.ajusteInterno}” — a tarefa foi reaberta; ao concluir de novo, o criativo volta para revisão.</p>
                      )}
                      {/* SOLICITAÇÃO DO CLIENTE como checklist: cada pedido (texto + marcações no
                          criativo) vira um item que a equipe marca ao atender. Usa os campos que já
                          existem (motivoResolvido / anotacoes[i].resolvido — os mesmos do Planner). */}
                      {(ajuste || anot.length > 0) && (() => {
                        type ItemSol = { k: string; texto: string; ok: boolean; i?: number }
                        const itens: ItemSol[] = [
                          ...(ajuste ? [{ k: 'motivo', texto: String(ajuste), ok: !!(p as any).motivoResolvido }] : []),
                          ...anot.map((a: any, i: number) => ({ k: `anot-${i}`, texto: String(a.text || a.texto || ''), ok: !!a.resolvido, i })),
                        ]
                        const feitos = itens.filter(i => i.ok).length
                        const tudo = feitos === itens.length
                        const origem = p.ajusteCopy ? 'ajuste na copy' : p.ajusteCriativo ? 'ajuste no criativo' : p.motivoReprovacao ? 'reprovação' : 'marcações no criativo'
                        const marcar = (it: ItemSol) => {
                          if (it.k === 'motivo') salvarPatch(p.id, { motivoResolvido: !it.ok })
                          else salvarPatch(p.id, { anotacoes: anot.map((a: any, j: number) => j === it.i ? { ...a, resolvido: !it.ok } : a) })
                        }
                        return (
                          <div style={{ fontSize: 12.5, color: tudo ? 'var(--v2-ok)' : 'var(--v2-hot)', background: tudo ? 'var(--v2-ok-bg)' : 'var(--v2-hot-bg)', borderRadius: 12, padding: '12px 14px', lineHeight: 1.5 }}>
                            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 4, flexWrap: 'wrap' }}>
                              <strong style={{ fontSize: 11, letterSpacing: '0.1em', textTransform: 'uppercase' }}>Solicitação do cliente · {origem}</strong>
                              <span style={{ marginLeft: 'auto', fontSize: 11.5, opacity: 0.85 }}>{tudo ? 'Tudo atendido' : `${feitos} de ${itens.length} ${itens.length === 1 ? 'atendido' : 'atendidos'}`}</span>
                            </div>
                            {itens.map(it => (
                              <label key={it.k} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '5px 0', cursor: 'pointer', color: 'var(--v2-ink)', minHeight: 30 }}>
                                <input type="checkbox" checked={it.ok} onChange={() => marcar(it)} aria-label={tr('est.marcar-atendido')} style={{ marginTop: 3, accentColor: 'var(--v2-ok)', width: 16, height: 16, flexShrink: 0 }} />
                                <span style={{ flex: 1, whiteSpace: 'pre-wrap', textDecoration: it.ok ? 'line-through' : 'none', opacity: it.ok ? 0.6 : 1 }}>{it.texto}</span>
                              </label>
                            ))}
                            <p style={{ margin: '6px 0 0', fontSize: 11.5, opacity: 0.85 }}>{tudo ? 'Pronto para reenviar ao cliente.' : 'Marque cada pedido ao atender. O cliente recebe a peça de volta quando você reenviar.'}</p>
                          </div>
                        )
                      })()}
                      {/* TOPO: formato + data — o formato personaliza o formulário abaixo */}
                      <div style={{ display: 'flex', gap: 22, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                        <div>
                          <CampoLabel>{tr('composer.formato')}</CampoLabel>
                          <div style={{ display: 'inline-flex', gap: 4, background: 'var(--v2-surface1)', borderRadius: 11, padding: 3 }}>
                            {FORMATOS.map(f => {
                              const on = fk === f.key
                              return (
                                <button key={f.key} className="st-btn" disabled={!podeEditar} onClick={() => salvarCampo(p.id, 'formato', f.key)}
                                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 11px', borderRadius: 8, border: 'none', background: on ? 'var(--v2-surface)' : 'transparent', color: on ? f.cor : '#8a8a8a', fontWeight: on ? 700 : 500, fontSize: 12, cursor: podeEditar ? 'pointer' : 'default', boxShadow: on ? '0 1px 4px rgba(0,0,0,.12)' : 'none' }}>
                                  <span style={{ width: 6, height: 6, borderRadius: 2, background: f.cor }} />{tr(f.rotulo)}
                                </button>
                              )
                            })}
                          </div>
                        </div>
                        <div>
                          <CampoLabel>{tr('est.data-hora')}</CampoLabel>
                          <input type="datetime-local" className="st-input" value={toLocalInput(p.dataAgendada)} disabled={!podeEditar} onChange={e => salvarData(p.id, e.target.value)}
                            style={{ padding: '9px 12px', borderRadius: 10, border: '1px solid var(--v2-rule)', fontSize: 12.5, fontFamily: 'inherit', color: 'var(--v2-ink)', background: 'var(--v2-surface)' }} />
                        </div>
                        {podeEditar && podeGerarIA && fk !== 'grafico' && (
                          <div style={{ marginLeft: 'auto' }}>
                            <button className="st-btn" onClick={() => gerarCopyIA(p)} disabled={gerandoCopy === p.id}
                              style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '8px 14px', background: 'transparent', color: '#7a6a2e', border: '1px solid #ece6d3', borderRadius: 10, fontWeight: 500, fontSize: 11.5, cursor: gerandoCopy === p.id ? 'not-allowed' : 'pointer', opacity: gerandoCopy === p.id ? 0.6 : 1 }}>
                              <svg width="12" height="12" viewBox="0 0 24 24" fill="#b8901f"><path d="M12 2L9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61z" /></svg>
                              {gerandoCopy === p.id ? 'Gerando copy…' : 'Gerar copy'}
                            </button>
                          </div>
                        )}
                      </div>
                      {/* Formulário personalizado por formato (pedido do dono 23/07):
                          Feed = completo; Reel = Headline/Gancho/Desenvolvimento/CTA;
                          Carrossel = lâmina por lâmina; Story = sem legenda. */}
                      <div><CampoLabel>{tr('est.pauta-briefing')}</CampoLabel><CelulaEditavel valor={p.briefing} editavel={podeEditar} placeholder={tr('est.tema-pauta')} onSalvar={v => salvarCampo(p.id, 'briefing', v)} /></div>
                      {fk === 'grafico' && (
                        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                          <div style={{ flex: '1 1 200px', minWidth: 0 }}><CampoLabel>{tr('est.medidas')}</CampoLabel><CelulaEditavel valor={p.medidas} editavel={podeEditar} placeholder={tr('est.medidas-ph')} onSalvar={v => salvarCampo(p.id, 'medidas', v)} /></div>
                          <div style={{ flex: '1 1 200px', minWidth: 0 }}><CampoLabel>{tr('est.local-aplicacao')}</CampoLabel><CelulaEditavel valor={p.localAplicacao} editavel={podeEditar} placeholder={tr('est.local-ph')} onSalvar={v => salvarCampo(p.id, 'localAplicacao', v)} /></div>
                        </div>
                      )}
                      {fk !== 'grafico' && (
                        <div><CampoLabel>{fk === 'reel' ? 'Headline (abertura do vídeo)' : fk === 'carrossel' ? 'Headline (capa do carrossel)' : 'Headline (arte)'}</CampoLabel><CelulaEditavel valor={p.headline} editavel={podeEditar} placeholder={tr('est.frase-para-parar')} onSalvar={v => salvarCampo(p.id, 'headline', v)} /></div>
                      )}
                      {fk !== 'carrossel' && fk !== 'grafico' && (
                        <div><CampoLabel>{fk === 'reel' ? 'Gancho' : 'Sub-headline (opcional)'}</CampoLabel><CelulaEditavel valor={p.subheadline} editavel={podeEditar} placeholder={fk === 'reel' ? 'Os primeiros segundos que seguram o dedo...' : 'Apoio da headline na arte...'} onSalvar={v => salvarCampo(p.id, 'subheadline', v)} /></div>
                      )}
                      {fk !== 'carrossel' && (
                        <div><CampoLabel>{fk === 'reel' ? 'Desenvolvimento (roteiro do vídeo)' : fk === 'grafico' ? 'Copy do criativo (todas as informações em texto)' : 'Copy do criativo (texto na arte)'}</CampoLabel><CelulaEditavel valor={p.textoImagem} editavel={podeEditar} placeholder={fk === 'reel' ? 'O que o vídeo mostra e fala, na ordem...' : fk === 'grafico' ? 'Tudo que o material precisa dizer: textos, contatos, endereço, QR code...' : 'Texto que aparece na imagem...'} onSalvar={v => salvarCampo(p.id, 'textoImagem', v)} /></div>
                      )}
                      {fk === 'carrossel' && (
                        <div>
                          <CampoLabel>{tr('est.laminas')}</CampoLabel>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                            {(p.laminas || []).map((l, i) => (
                              <div key={i} className="anim-item" style={{ border: '1px solid var(--v2-rule)', borderRadius: 12, padding: '10px 12px', background: '#fbfbfc', ['--i' as any]: i }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 7 }}>
                                  <span style={{ fontSize: 10.5, fontWeight: 800, color: '#0891b2', background: '#e0f2fe', borderRadius: 999, padding: '2px 10px' }}>Lâmina {i + 1}</span>
                                  <span style={{ flex: 1 }} />
                                  {podeEditar && (
                                    <button onClick={() => salvarLaminas(p.id, (p.laminas || []).filter((_, j) => j !== i))} title={tr('est.remover-lamina')} style={{ background: 'none', border: 'none', color: '#c0716b', cursor: 'pointer', padding: 0, display: 'flex' }}>
                                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
                                    </button>
                                  )}
                                </div>
                                <CelulaEditavel valor={l.texto} editavel={podeEditar} placeholder={tr('est.texto-lamina-n', { n: i + 1 })} onSalvar={async v => { const ls = [...(p.laminas || [])]; ls[i] = { ...ls[i], texto: v }; await salvarLaminas(p.id, ls) }} />
                                <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
                                  {l.anexo ? (
                                    <>
                                      {/(image\/|\.(jpg|jpeg|png|gif|webp))/i.test(`${l.anexo.tipo} ${l.anexo.url}`) ? (
                                        <a href={l.anexo.url} target="_blank" rel="noreferrer" style={{ flexShrink: 0 }}>
                                          <img src={l.anexo.url} alt="" style={{ width: 38, height: 38, borderRadius: 8, objectFit: 'cover', border: '1px solid var(--v2-rule)', display: 'block' }} />
                                        </a>
                                      ) : (
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--v2-ink3)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" /></svg>
                                      )}
                                      <a href={l.anexo.url} target="_blank" rel="noreferrer" style={{ flex: 1, minWidth: 0, fontSize: 11.5, color: 'var(--v2-info)', textDecoration: 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.anexo.nome}</a>
                                      {podeEditar && (
                                        <label title={tr('est.trocar-anexo-lamina')} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10.5, fontWeight: 600, color: 'var(--v2-ink2)', cursor: 'pointer', flexShrink: 0 }}>
                                          Trocar
                                          <input type="file" style={{ display: 'none' }} disabled={anexandoLamina !== null}
                                            onChange={e => { if (e.target.files?.[0]) anexarLamina(p, i, e.target.files[0]); e.target.value = '' }} />
                                        </label>
                                      )}
                                      {podeEditar && (
                                        <button onClick={() => { const ls = [...(p.laminas || [])]; ls[i] = { texto: ls[i].texto }; salvarLaminas(p.id, ls) }} title={tr('est.remover-anexo-lamina')} style={{ background: 'none', border: 'none', color: '#c0716b', cursor: 'pointer', padding: 0, display: 'flex', flexShrink: 0 }}>
                                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
                                        </button>
                                      )}
                                    </>
                                  ) : podeEditar && (
                                    <label className="st-btn" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 13px', background: 'var(--v2-surface)', color: '#0891b2', border: '1px dashed #7dd3fc', borderRadius: 10, fontWeight: 600, fontSize: 11, cursor: anexandoLamina ? 'wait' : 'pointer' }}>
                                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" /></svg>
                                      {anexandoLamina === `${p.id}:${i}` ? tr('est.enviando') : tr('est.anexar-lamina-n', { n: i + 1 })}
                                      <input type="file" style={{ display: 'none' }} disabled={anexandoLamina !== null}
                                        onChange={e => { if (e.target.files?.[0]) anexarLamina(p, i, e.target.files[0]); e.target.value = '' }} />
                                    </label>
                                  )}
                                </div>
                              </div>
                            ))}
                            {podeEditar && (
                              <button className="st-btn" onClick={() => salvarLaminas(p.id, [...(p.laminas || []), { texto: '' }])}
                                style={{ alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', background: 'var(--v2-surface)', color: '#0891b2', border: '1px solid #bae6fd', borderRadius: 10, fontWeight: 600, fontSize: 11.5, cursor: 'pointer' }}>
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M5 12h14" /></svg>
                                Adicionar lâmina
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                      {fk !== 'grafico' && (
                        <div><CampoLabel>{fk === 'reel' ? 'CTA (call to action)' : 'CTA (na arte)'}</CampoLabel><CelulaEditavel valor={p.cta} editavel={podeEditar} placeholder={tr('est.cta-ph')} onSalvar={v => salvarCampo(p.id, 'cta', v)} /></div>
                      )}
                      {fk !== 'story' && fk !== 'grafico' && (
                        <div><CampoLabel>{tr('composer.legenda')}</CampoLabel><CelulaEditavel valor={p.legenda} editavel={podeEditar} placeholder={tr('est.legenda-ph')} onSalvar={v => salvarCampo(p.id, 'legenda', v)} /></div>
                      )}
                      {fk !== 'grafico' && (
                        <div><CampoLabel>{tr('est.direcao-criativo')}</CampoLabel><CelulaEditavel valor={p.sugestaoImagem} editavel={podeEditar} placeholder={tr('est.descricao-designer')} onSalvar={v => salvarCampo(p.id, 'sugestaoImagem', v)} /></div>
                      )}
                        <div>
                          <CampoLabel>{tr('est.anexos-designer')}</CampoLabel>
                          {(p.anexos || []).length > 0 && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
                              {(p.anexos || []).map(a => (
                                <div key={a.url} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--v2-surface1)', border: '1px solid var(--v2-rule)', borderRadius: 9, padding: '6px 10px' }}>
                                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--v2-ink3)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" /></svg>
                                  <a href={a.url} target="_blank" rel="noreferrer" style={{ flex: 1, fontSize: 12, color: 'var(--v2-info)', textDecoration: 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.nome}</a>
                                  {podeEditar && (
                                    <button onClick={() => salvarAnexos(p.id, (p.anexos || []).filter(x => x.url !== a.url))} title={tr('est.remover-anexo')} style={{ background: 'none', border: 'none', color: '#c0716b', cursor: 'pointer', padding: 0, display: 'flex' }}>
                                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                          {podeEditar && (
                            <label className="st-btn" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', background: 'var(--v2-surface)', color: 'var(--v2-ink2)', border: '1px solid var(--v2-rule)', borderRadius: 10, fontWeight: 600, fontSize: 11.5, cursor: anexando === p.id ? 'wait' : 'pointer' }}>
                              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M5 12h14" /></svg>
                              {anexando === p.id ? 'Enviando…' : 'Anexar arquivo'}
                              <input type="file" multiple style={{ display: 'none' }} disabled={anexando !== null}
                                onChange={e => { if (e.target.files?.length) anexarArquivos(p, e.target.files); e.target.value = '' }} />
                            </label>
                          )}
                        </div>
                      {/* RODAPÉ: as ações da pauta. Sem bloco "Criativo" aqui — a arte
                          vive no nível da TAREFA do designer (decisão do dono, 23/07). */}
                      <div style={{ borderTop: '1px solid var(--v2-rule)', paddingTop: 14, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        {podeExcluir && (
                          <button onClick={() => excluir(p)} style={{ padding: '9px 12px', background: 'transparent', color: '#c0716b', border: 'none', borderRadius: 9, fontWeight: 600, fontSize: 11.5, cursor: 'pointer' }}>{tr('comum.excluir')}</button>
                        )}
                        {/* Mover a pauta para outro plano do mesmo cliente */}
                        {podeEditar && planosDoCliente.filter(pl => pl.id !== planoSel).length > 0 && (
                          <select value="" onChange={e => { if (e.target.value) moverPautaDePlano(p, e.target.value) }} title={tr('est.mover-outro-plano')}
                            style={{ padding: '9px 12px', borderRadius: 9, border: '1px solid var(--v2-rule)', fontSize: 11.5, fontFamily: 'inherit', background: 'var(--v2-surface)', color: 'var(--v2-ink2)', cursor: 'pointer' }}>
                            <option value="">{tr('est.mover-para')}</option>
                            {planosDoCliente.filter(pl => pl.id !== planoSel).map(pl => (
                              <option key={pl.id} value={pl.id}>{nomeMes(pl.mes, tr)}/{pl.ano}{pl.titulo ? ` · ${pl.titulo}` : ''}</option>
                            ))}
                          </select>
                        )}
                        <span style={{ flex: 1 }} />
                        {podeEditar && onAbrirComposer && (
                          <button className="st-btn" onClick={() => onAbrirComposer(p)} style={{ padding: '10px 14px', background: 'var(--v2-surface)', color: 'var(--v2-ink2)', border: '1px solid var(--v2-rule)', borderRadius: 11, fontWeight: 500, fontSize: 11.5, cursor: 'pointer' }}>{semMidia ? 'Subir manual' : 'Abrir no Planner'}</button>
                        )}
                        {/* A TAREFA DA PAUTA (dono, 13/11/2026): toda pauta nasce com a sua tarefa; aqui se vê
                            com quem está e em que fase, e um clique abre a tarefa. "Criar tarefa desta
                            pauta" deixou de existir. */}
                        {(() => { const t = tarefaDaPauta(p as any, tarefasVinc); if (!t) return null; const aberta = tarefaAberta(t); const fase = (t as any).fasePauta === 'copy' ? ' (copy)' : (t as any).fasePauta === 'criativo' ? ' (criativo)' : ''; const sit = situacaoNaFila(t); return (<>
                          <button type="button" className="st-btn" onClick={() => abrirTarefa(t.id, u => router.push(u))} title={`Abrir a tarefa: ${t.titulo || ''}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 10px', borderRadius: 999, fontSize: 11, fontWeight: 600, border: 'none', cursor: 'pointer', fontFamily: 'inherit', background: aberta ? 'var(--v2-amber-bg)' : 'var(--v2-ok-bg)', color: aberta ? 'var(--v2-amber)' : 'var(--v2-ok)' }}>
                            <span style={{ width: 6, height: 6, borderRadius: 999, background: 'currentColor' }} />Tarefa{fase} · {sit ? sit.texto : `${STATUS_TAREFA_LABEL[t.status || ''] || t.status}${t.responsavelNome ? ` · ${t.responsavelNome}` : ''}`} · Abrir
                          </button>
                          {sit?.podePescar && (
                            <button type="button" className="st-btn" onClick={e => pescarDaPauta(t, e.currentTarget)} disabled={!!pescandoPauta} title="Pescar: a tarefa vai para Em andamento com você e ocupa uma das suas vagas"
                              style={{ padding: '6px 12px', borderRadius: 999, fontSize: 11, fontWeight: 800, border: 'none', cursor: pescandoPauta ? 'wait' : 'pointer', fontFamily: 'inherit', background: 'var(--v2-amber-on)', color: '#17150E' }}>
                              {pescandoPauta === t.id ? 'Pescando...' : 'Pescar e começar'}
                            </button>
                          )}
                        </>) })()}
                        {/* RODADA DE AJUSTE: versão nova do designer esperando a revisão da equipe. O cliente
                            ainda vê a anterior; aprovar aqui troca a arte e reenvia (lib/rodadaAjuste). */}
                        {(p as any).versaoNova && emRodadaDeAjuste(p) && (() => {
                          const vn = (p as any).versaoNova as { imagens: string[]; completa: boolean; por?: string }
                          return (
                            <div style={{ width: '100%', padding: 12, borderRadius: 12, border: '1px solid #bfdbfe', background: 'var(--v2-info-bg)' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                                <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--v2-info)' }}>Nova versão entregue{vn.por ? ` por ${vn.por}` : ''} — o cliente ainda vê a anterior</span>
                              </div>
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                                {vn.imagens.map((u, n) => (
                                  <button key={n} type="button" onClick={() => window.open(u, '_blank', 'noopener')}
                                    style={{ padding: 0, border: '1px solid var(--v2-rule)', borderRadius: 9, overflow: 'hidden', background: 'var(--v2-surface)', cursor: 'zoom-in', lineHeight: 0 }}>
                                    {/\.(mp4|mov|m4v)(\?|$)/i.test(u)
                                      ? <video src={u} style={{ width: 92, height: 92, objectFit: 'cover' }} muted />
                                      : <img src={u} alt="" style={{ width: 92, height: 92, objectFit: 'cover' }} />}
                                  </button>
                                ))}
                              </div>
                              {!vn.completa && <p style={{ margin: '0 0 10px', fontSize: 11.5, color: 'var(--v2-amber)' }}>Entrega parcial: {vn.imagens.length} arquivo(s) para {(p.imagens || []).length} lâminas. Monte a sequência no Planner e reenvie por lá.</p>}
                              {podeEditar && (
                                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                  {vn.completa && podeEnviarCliente && (
                                    <button className="st-btn st-cta" onClick={() => aprovarNovaVersao(p)} disabled={reenviandoId === p.id}
                                      style={{ padding: '9px 15px', background: 'var(--v2-ok)', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 12, cursor: reenviandoId === p.id ? 'wait' : 'pointer' }}>
                                      {reenviandoId === p.id ? 'Reenviando…' : 'Aprovar e reenviar ao cliente'}
                                    </button>
                                  )}
                                  <button className="st-btn" onClick={() => { setAjusteInternoPara(p); setAjusteInternoTexto('') }}
                                    style={{ padding: '9px 13px', background: 'var(--v2-surface)', color: 'var(--v2-hot)', border: '1px solid var(--v2-hot-bg)', borderRadius: 10, fontWeight: 600, fontSize: 11.5, cursor: 'pointer' }}>
                                    Pedir outro ajuste ao designer
                                  </button>
                                </div>
                              )}
                            </div>
                          )
                        })()}
                        {/* CRIATIVO PRONTO vindo da tarefa (dono, 07/09): a arte entregue pelo designer.
                            Se a pauta ainda não tem mídia, um clique usa; se já tem, fica como referência.
                            Enquanto há versão nova da rodada de ajuste, quem aparece é o bloco acima. */}
                        {!(p as any).versaoNova && ((p as any).anexosTarefa?.length || 0) > 0 && (() => {
                          // CRIATIVO PRONTO vindo da tarefa (dono, 07/09 e 09/09): a arte entregue pelo
                          // designer aparece AQUI, para a revisão interna acontecer olhando a peça.
                          // Antes era só um botão de texto e, quando a pauta já tinha mídia, ele ficava
                          // desabilitado — dava para saber que existia arte nova e não dava para vê-la.
                          const mid = anexosCriativoPronto((p as any).anexosTarefa)
                          const semMidia = !((p as any).imagens || []).length
                          const entregue = (p as any).criativoEntregueEm
                          if (!mid.length) return (
                            <span style={{ padding: '10px 14px', fontSize: 11.5, color: 'var(--v2-ink3)' }}>
                              {(p as any).anexosTarefa.length} anexo(s) na tarefa, nenhum marcado como criativo pronto
                            </span>
                          )
                          return (
                            <div style={{ width: '100%', padding: 12, borderRadius: 12, border: `1px solid ${entregue ? 'var(--v2-ok-bg)' : 'var(--v2-rule)'}`, background: entregue ? 'var(--v2-ok-bg)' : 'var(--v2-surface1)' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                                <span style={{ fontSize: 11.5, fontWeight: 700, color: entregue ? 'var(--v2-ok)' : 'var(--v2-ink2)' }}>
                                  {entregue ? tr('est.criativo-entregue-em', { data: new Date(entregue).toLocaleDateString() }) : tr('est.arquivos-criativo', { n: mid.length })}
                                </span>
                                {podeEditar && (
                                  <button className="st-btn" style={{ marginLeft: 'auto', padding: '7px 12px', background: 'var(--v2-surface)', color: 'var(--v2-info)', border: '1px solid var(--v2-info-bg)', borderRadius: 9, fontWeight: 600, fontSize: 11.5, cursor: 'pointer' }}
                                    title={semMidia ? 'Usa a arte entregue como mídia desta pauta' : 'Troca a mídia atual da pauta pela arte entregue na tarefa'}
                                    onClick={async () => {
                                      if (!semMidia && !(await confirmar('A pauta já tem mídia. Substituir pela arte entregue na tarefa?', { titulo: 'Substituir a mídia', okLabel: 'Substituir' }))) return
                                      salvarPatch(p.id, { imagens: mid.map(a => a.url) })
                                    }}>
                                    {semMidia ? 'Usar como mídia da pauta' : 'Substituir a mídia da pauta'}
                                  </button>
                                )}
                              </div>
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                                {mid.map((a, n) => (
                                  <button key={n} type="button" onClick={() => window.open(a.url, '_blank', 'noopener')} title={tr('est.abrir-anexo', { nome: a.nome || tr('est.criativo') })}
                                    style={{ padding: 0, border: '1px solid var(--v2-rule)', borderRadius: 9, overflow: 'hidden', background: 'var(--v2-surface)', cursor: 'zoom-in', lineHeight: 0 }}>
                                    {(a.tipo || '').startsWith('video') || /\.(mp4|mov|m4v)(\?|$)/i.test(a.url)
                                      ? <video src={a.url} style={{ width: 92, height: 92, objectFit: 'cover' }} muted />
                                      : <img src={a.url} alt={a.nome || ''} style={{ width: 92, height: 92, objectFit: 'cover' }} />}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )
                        })()}
                        {/* Vínculo com o Playbook, visível e editável ANTES de tentar enviar */}
                        {podeEditar && (
                          <button className="st-btn" onClick={() => setPedirEtapa({ pauta: p, seguir: () => {} })}
                            title={tr(p.marcoId ? 'est.trocar-etapa' : 'est.sem-etapa-nao-sai')}
                            style={{ padding: '10px 14px', background: 'var(--v2-surface)', color: p.marcoId ? 'var(--v2-ink2)' : 'var(--v2-hot)', border: `1px solid ${p.marcoId ? 'var(--v2-rule)' : 'var(--v2-hot-bg)'}`, borderRadius: 11, fontWeight: 600, fontSize: 11.5, cursor: 'pointer', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {p.marcoId ? tr('est.etapa-do-plano', { etapa: rotuloEtapa(marcosCliente, p.marcoId, p.subetapaId) || tr('est.etapa-removida') }) : tr('est.sem-etapa')}
                          </button>
                        )}
                        {podeEditar && (p.etapa === 'aprovacao_copy' || (p.status === 'reprovado' && (p.etapa === 'copy' || p.etapa === 'briefing'))) && (
                          <button className="st-btn" onClick={() => aprovarCopyInterno(p)} disabled={acaoPauta === p.id}
                            style={{ padding: '10px 14px', background: 'var(--v2-surface)', color: 'var(--v2-ok)', border: '1px solid var(--v2-ok-bg)', borderRadius: 11, fontWeight: 600, fontSize: 11.5, cursor: acaoPauta === p.id ? 'wait' : 'pointer' }}>
                            Aprovar copy internamente
                          </button>
                        )}
                        {podeEditar && (p.etapa === 'aprovacao_criativo' || (p.status === 'reprovado' && p.etapa !== 'copy' && p.etapa !== 'briefing' && p.etapa !== 'aprovacao_copy')) && (
                          <button className="st-btn" onClick={() => comEtapa(p, aprovarCriativoInterno)} disabled={acaoPauta === p.id}
                            title={p.status === 'reprovado' ? 'Aprovação interna é soberana: tira a peça de Reprovado e agenda pela data' : 'Aprova o criativo sem esperar o cliente e agenda pela data'}
                            style={{ padding: '10px 14px', background: 'var(--v2-surface)', color: 'var(--v2-ok)', border: '1px solid var(--v2-ok-bg)', borderRadius: 11, fontWeight: 600, fontSize: 11.5, cursor: acaoPauta === p.id ? 'wait' : 'pointer' }}>
                            Aprovar criativo internamente
                          </button>
                        )}
                        {podeEditar && (p.etapa === 'aprovacao_copy' || p.etapa === 'aprovacao_criativo' || p.status === 'aguardando_aprovacao') && (
                          <button className="st-btn" onClick={() => voltarDaAprovacao(p)} disabled={acaoPauta === p.id}
                            title={tr('est.subiu-por-engano')}
                            style={{ padding: '10px 14px', background: 'var(--v2-surface)', color: 'var(--v2-amber)', border: '1px dashed #fcd34d', borderRadius: 11, fontWeight: 600, fontSize: 11.5, cursor: acaoPauta === p.id ? 'wait' : 'pointer' }}>
                            Voltar da aprovação
                          </button>
                        )}
                        {podeEditar && (p.etapa === 'briefing' || p.etapa === 'copy' || p.etapa === 'criativo') && (
                          <button className="st-btn" onClick={() => enviarAoPlannerManual(p)} disabled={acaoPauta === p.id}
                            title={tr('est.mesmo-destino')}
                            style={{ padding: '10px 14px', background: 'var(--v2-surface)', color: '#7c3aed', border: '1px solid #e6dcf7', borderRadius: 11, fontWeight: 600, fontSize: 11.5, cursor: acaoPauta === p.id ? 'wait' : 'pointer' }}>
                            Enviar ao Programador (rascunho)
                          </button>
                        )}
                        {podeEditar && podeEnviarCliente && (p.etapa === 'briefing' || p.etapa === 'copy') && (
                          <button className="st-btn st-cta" onClick={() => enviarCopyAprovacao(p)} disabled={acaoPauta === p.id}
                            title={tr('est.cliente-aprova-texto')}
                            style={{ padding: '10px 16px', background: '#ffcb3a', color: '#3d3000', border: 'none', borderRadius: 11, fontWeight: 700, fontSize: 12, cursor: acaoPauta === p.id ? 'wait' : 'pointer' }}>
                            Enviar copy para aprovação
                          </button>
                        )}
                        {podeEditar && revisaoInternaDoCriativo(p) === 'pendente' && (
                          <>
                            <button className="st-btn st-cta" onClick={() => revisarCriativoInterno(p)} disabled={acaoPauta === p.id}
                              title={tr('est.aprovacao-interna')}
                              style={{ padding: '10px 16px', background: 'var(--v2-ok)', color: '#fff', border: 'none', borderRadius: 11, fontWeight: 700, fontSize: 12, cursor: acaoPauta === p.id ? 'wait' : 'pointer' }}>
                              Aprovar criativo (revisão interna)
                            </button>
                            <button className="st-btn" onClick={() => { setAjusteInternoPara(p); setAjusteInternoTexto('') }} disabled={acaoPauta === p.id}
                              title={tr('est.devolve-designer')}
                              style={{ padding: '10px 14px', background: 'var(--v2-surface)', color: 'var(--v2-hot)', border: '1px solid var(--v2-hot-bg)', borderRadius: 11, fontWeight: 600, fontSize: 11.5, cursor: acaoPauta === p.id ? 'wait' : 'pointer' }}>{tr('est.pedir-ajuste')}</button>
                          </>
                        )}
                        {podeEditar && podeEnviar && !semMidia && podeEnviarCliente && podeEnviarAoCliente(p) && (
                          <button className="st-btn st-cta" onClick={() => comEtapa(p, enviarAoCliente)} style={{ padding: '10px 16px', background: '#ffcb3a', color: '#3d3000', border: 'none', borderRadius: 11, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>{tr('est.enviar-cliente')}</button>
                        )}
                      </div>
                    </div>
                    ) })()}
                    </div>
                    </div>
                  , document.body)}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Excluir plano — DENTRO da área do plano, nomeando o alvo (a lixeira
          solta na toolbar era ambígua: "exclui o atual ou todos?"). */}
      {planoSel && podeExcluir && !carregando && (() => {
        const pl = planos.find(x => x.id === planoSel)
        return pl ? (
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
            <button className="st-btn" onClick={excluirPlano}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', background: 'transparent', color: '#c0716b', border: '1px solid #f1dddd', borderRadius: 10, fontWeight: 600, fontSize: 11.5, cursor: 'pointer' }}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6h14" /></svg>
              {tr('est.dlg-titulo-plano')}: {nomeMes(pl.mes, tr)}/{pl.ano}
            </button>
          </div>
        ) : null
      })()}
      </>)}

      {/* Editor de arte (Nível 1) — editar textos/cores/template + refinar por prompt */}
      {editorPost && editorSpec && (() => {
        const s = editorSpec
        const set = (patch: Partial<CriativoSpec>) => setEditorSpec(sp => sp ? { ...sp, ...patch } : sp)
        const inp: any = { width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 9, border: '1px solid var(--v2-rule)', fontSize: 12.5, fontFamily: 'inherit', resize: 'vertical', lineHeight: 1.4 }
        const ghost: any = { padding: '5px 10px', background: 'var(--v2-surface1)', border: 'none', borderRadius: 8, color: 'var(--v2-ink3)', cursor: 'pointer', fontSize: 12, fontWeight: 600 }
        return (
          <div onClick={fecharFora(() => !editorAplicando && setEditorPost(null))} className="anim-overlay" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100, padding: 20 }}>
            <div onClick={e => e.stopPropagation()} className="anim-modal" style={{ background: 'var(--v2-surface)', borderRadius: 18, maxWidth: editorModo === 'visual' ? 940 : 720, width: '100%', maxHeight: '92vh', overflowY: 'auto', padding: 22 }}>
              <div style={{ display: 'flex', alignItems: 'center', marginBottom: 14, gap: 10 }}>
                <h3 style={{ margin: 0, fontSize: 17, color: 'var(--v2-ink)' }}>{tr('est.editar-arte')}</h3>
                <div style={{ display: 'inline-flex', gap: 3, background: 'var(--v2-surface1)', borderRadius: 999, padding: 3, marginLeft: 'auto' }}>
                  {(['simples', 'visual'] as const).map(m => { const on = editorModo === m; return (
                    <button key={m} onClick={() => m === 'visual' ? entrarVisual() : setEditorModo('simples')} style={{ padding: '5px 15px', borderRadius: 999, border: 'none', background: on ? '#1f1f22' : 'transparent', color: on ? 'var(--v2-surface)' : '#8a8a8a', fontWeight: on ? 700 : 500, fontSize: 12, cursor: 'pointer' }}>{m === 'simples' ? 'Simples' : 'Visual'}</button>
                  ) })}
                </div>
                <button onClick={() => setEditorPost(null)} aria-label={tr('comum.fechar')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--v2-ink3)', display: 'flex' }}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg></button>
              </div>
              {editorModo === 'simples' && (
              <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
                <div style={{ flex: '0 0 220px' }}>
                  {editorImg ? <img src={editorImg} alt="" style={{ width: 220, height: 275, objectFit: 'cover', borderRadius: 14, border: '1px solid var(--v2-rule)', boxShadow: '0 14px 34px -18px rgba(0,0,0,.4)' }} /> : <div style={{ width: 220, height: 275, borderRadius: 14, background: 'var(--v2-surface1)' }} />}
                  {editorAplicando && <p style={{ margin: '8px 0 0', fontSize: 12, color: '#7c3aed', fontWeight: 700 }}>{tr('est.aplicando')}</p>}
                </div>
                <div style={{ flex: '1 1 340px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div>
                    <CampoLabel>{tr('est.template')}</CampoLabel>
                    <div style={{ display: 'inline-flex', gap: 4, background: 'var(--v2-surface1)', borderRadius: 11, padding: 3, flexWrap: 'wrap' }}>
                      {TEMPLATES_ART.map(t => { const on = s.template === t.key; return (
                        <button key={t.key} onClick={() => set({ template: t.key })} style={{ padding: '6px 11px', borderRadius: 8, border: 'none', background: on ? 'var(--v2-surface)' : 'transparent', color: on ? 'var(--v2-ink)' : '#8a8a8a', fontWeight: on ? 700 : 500, fontSize: 12, cursor: 'pointer', boxShadow: on ? '0 1px 4px rgba(0,0,0,.12)' : 'none' }}>{t.label}</button>
                      ) })}
                    </div>
                  </div>
                  <div><CampoLabel>{tr('est.headline')}</CampoLabel><textarea lang="pt-BR" value={s.headline || ''} onChange={e => set({ headline: e.target.value })} rows={2} className="st-input" style={inp} /></div>
                  <div><CampoLabel>{tr('est.subtexto')}</CampoLabel><textarea lang="pt-BR" value={s.subheadline || ''} onChange={e => set({ subheadline: e.target.value })} rows={2} className="st-input" style={inp} /></div>
                  {s.template === 'dica' && (
                    <div>
                      <CampoLabel>{tr('est.bullets')}</CampoLabel>
                      {(s.bullets || []).map((b, i) => (
                        <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                          <input value={b} onChange={e => { const bl = [...(s.bullets || [])]; bl[i] = e.target.value; set({ bullets: bl }) }} className="st-input" style={{ ...inp, flex: 1 }} />
                          <button onClick={() => set({ bullets: (s.bullets || []).filter((_, j) => j !== i) })} style={ghost}>×</button>
                        </div>
                      ))}
                      {(s.bullets || []).length < 4 && <button onClick={() => set({ bullets: [...(s.bullets || []), ''] })} style={ghost}>{tr('est.add-bullet')}</button>}
                    </div>
                  )}
                  <div><CampoLabel>{tr('est.rodape')}</CampoLabel><input value={s.rodape || ''} onChange={e => set({ rodape: e.target.value })} className="st-input" style={inp} /></div>
                  <div style={{ display: 'flex', gap: 18 }}>
                    <div><CampoLabel>{tr('est.cor-fundo')}</CampoLabel><input type="color" value={s.corFundo || '#141414'} onChange={e => set({ corFundo: e.target.value })} style={{ width: 48, height: 34, borderRadius: 8, border: '1px solid #e6e6e6', cursor: 'pointer', background: '#fff' }} /></div>
                    <div><CampoLabel>{tr('est.cor-destaque')}</CampoLabel><input type="color" value={s.corAccent || '#ffc00f'} onChange={e => set({ corAccent: e.target.value })} style={{ width: 48, height: 34, borderRadius: 8, border: '1px solid #e6e6e6', cursor: 'pointer', background: '#fff' }} /></div>
                  </div>
                  <button className="st-btn st-cta" onClick={() => aplicarEditor(false)} disabled={editorAplicando} style={{ padding: '11px 0', background: '#ffcb3a', color: '#3d3000', border: 'none', borderRadius: 11, fontWeight: 700, fontSize: 13, cursor: editorAplicando ? 'wait' : 'pointer', opacity: editorAplicando ? 0.6 : 1 }}>{tr('est.aplicar-mudancas')}</button>
                  <div style={{ borderTop: '1px solid var(--v2-rule)', paddingTop: 12 }}>
                    <CampoLabel>{tr('est.refinar-ia')}</CampoLabel>
                    <textarea lang="pt-BR" value={editorPrompt} onChange={e => setEditorPrompt(e.target.value)} placeholder={tr('est.refinar-ph')} rows={2} className="st-input" style={inp} />
                    <button className="st-btn" onClick={() => aplicarEditor(true)} disabled={editorAplicando || !editorPrompt.trim()} style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 6, padding: '9px 14px', background: '#1f1f22', color: '#ffce4a', border: 'none', borderRadius: 10, fontWeight: 600, fontSize: 12.5, cursor: editorPrompt.trim() && !editorAplicando ? 'pointer' : 'not-allowed', opacity: editorPrompt.trim() && !editorAplicando ? 1 : 0.5 }}>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61z" /></svg>
                      Refinar
                    </button>
                  </div>
                </div>
              </div>
              )}
              {editorModo === 'visual' && (() => {
                const CW = 300, scale = CW / LARGURA, CH = ALTURA * scale
                const sel = camadas.find(c => c.id === selCamada) || null
                const onMove = (e: any) => { const d = dragRef.current; if (!d) return; updCamada(d.id, { x: Math.round(d.ox + (e.clientX - d.sx) / scale), y: Math.round(d.oy + (e.clientY - d.sy) / scale) }) }
                const startDrag = (c: Camada, e: any) => { e.stopPropagation(); setSelCamada(c.id); dragRef.current = { id: c.id, sx: e.clientX, sy: e.clientY, ox: c.x, oy: c.y } }
                const num: any = { width: 62, padding: '5px 7px', borderRadius: 7, border: '1px solid var(--v2-rule)', fontSize: 12, fontFamily: 'inherit' }
                const mini: any = { padding: '4px 8px', background: 'var(--v2-surface1)', border: 'none', borderRadius: 7, color: 'var(--v2-ink2)', cursor: 'pointer', fontSize: 11.5, fontWeight: 600 }
                return (
                  <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
                    <div style={{ flex: '0 0 auto' }}>
                      <div onPointerDown={e => { if (e.currentTarget === e.target) setSelCamada(null) }} onPointerMove={onMove} onPointerUp={() => { dragRef.current = null }} onPointerLeave={() => { dragRef.current = null }}
                        style={{ position: 'relative', width: CW, height: CH, borderRadius: 12, overflow: 'hidden', background: s.corFundo || '#141414', border: '1px solid #e6e6e6', boxShadow: '0 14px 34px -18px rgba(0,0,0,.4)', touchAction: 'none', userSelect: 'none' }}>
                        {s.fundoUrl && <img src={s.fundoUrl} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', pointerEvents: 'none' }} />}
                        {camadas.map(c => {
                          const on = c.id === selCamada
                          const common: any = { position: 'absolute', left: c.x * scale, top: c.y * scale, cursor: 'move', outline: on ? '2px solid #7c3aed' : '1px dashed rgba(255,255,255,.22)', outlineOffset: 1 }
                          if (c.tipo === 'texto') return <div key={c.id} onPointerDown={e => startDrag(c, e)} style={{ ...common, width: c.w * scale }}><span style={{ display: 'block', width: '100%', fontSize: c.fontSize * scale, color: c.cor, fontWeight: c.peso, textAlign: c.align, lineHeight: c.lineHeight || 1.15, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{c.texto}</span></div>
                          if (c.tipo === 'imagem') return <img key={c.id} onPointerDown={e => startDrag(c, e)} src={c.url} alt="" style={{ ...common, width: c.w * scale, height: c.h * scale, objectFit: c.fit, borderRadius: c.radius * scale }} />
                          return <div key={c.id} onPointerDown={e => startDrag(c, e)} style={{ ...common, width: c.w * scale, height: c.h * scale, background: c.cor, borderRadius: c.radius * scale }} />
                        })}
                      </div>
                      <p style={{ margin: '8px 0 0', fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('est.arraste-elementos')}</p>
                      {editorAplicando && <p style={{ margin: '4px 0 0', fontSize: 12, color: '#7c3aed', fontWeight: 700 }}>{tr('est.aplicando')}</p>}
                    </div>
                    <div style={{ flex: '1 1 300px', minWidth: 260, display: 'flex', flexDirection: 'column', gap: 12 }}>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button style={mini} onClick={() => addCamada({ id: rid(), tipo: 'texto', texto: 'Novo texto', x: 120, y: 300, w: 760, fontSize: 56, cor: s.fundoUrl ? '#ffffff' : contraste(s.corFundo || '#141414'), peso: 700, align: 'left', lineHeight: 1.15 })}>{tr('est.add-texto')}</button>
                        <button style={mini} onClick={() => addCamada({ id: rid(), tipo: 'forma', x: 120, y: 300, w: 400, h: 120, cor: s.corAccent || '#ffc00f', radius: 16 })}>{tr('est.add-forma')}</button>
                      </div>
                      {modalAssets.length > 0 && (
                        <div>
                          <CampoLabel>{tr('est.adicionar-imagem-marca')}</CampoLabel>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {modalAssets.slice(0, 10).map(a => (
                              <button key={a.url} onClick={() => addCamada({ id: rid(), tipo: 'imagem', url: a.url, x: 120, y: 120, w: 320, h: 320, radius: 0, fit: a.categoria === 'logo' || a.categoria === 'icone' ? 'contain' : 'cover' })} style={{ width: 42, height: 42, borderRadius: 8, overflow: 'hidden', border: '1px solid var(--v2-rule)', padding: 0, cursor: 'pointer', background: 'var(--v2-surface)' }}>
                                <img src={a.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      <div style={{ display: 'flex', gap: 14, alignItems: 'flex-end' }}>
                        <div><CampoLabel>{tr('est.cor-fundo')}</CampoLabel><input type="color" value={s.corFundo || '#141414'} onChange={e => set({ corFundo: e.target.value })} style={{ width: 44, height: 32, borderRadius: 8, border: '1px solid #e6e6e6', cursor: 'pointer', background: '#fff' }} /></div>
                        {s.fundoUrl && <button style={mini} onClick={() => set({ fundoUrl: '' })}>{tr('est.remover-fundo')}</button>}
                      </div>
                      <div>
                        <CampoLabel>{tr('est.camadas')}</CampoLabel>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          {[...camadas].reverse().map(c => {
                            const on = c.id === selCamada
                            const nome = c.tipo === 'texto' ? (c.texto || 'Texto').slice(0, 20) : c.tipo === 'imagem' ? 'Imagem' : 'Forma'
                            return (
                              <div key={c.id} onClick={() => setSelCamada(c.id)} style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '5px 8px', borderRadius: 8, background: on ? '#f3ecff' : 'var(--v2-surface1)', border: on ? '1px solid #d9c9f7' : '1px solid var(--v2-surface2)', cursor: 'pointer' }}>
                                <span style={{ flex: 1, fontSize: 12, color: 'var(--v2-ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nome}</span>
                                <button onClick={e => { e.stopPropagation(); moveCamada(c.id, 1) }} style={mini} title={tr('est.trazer-frente')}>↑</button>
                                <button onClick={e => { e.stopPropagation(); moveCamada(c.id, -1) }} style={mini} title={tr('est.enviar-tras')}>↓</button>
                                <button onClick={e => { e.stopPropagation(); delCamada(c.id) }} style={{ ...mini, color: '#c0392b' }} title={tr('comum.excluir')}>×</button>
                              </div>
                            )
                          })}
                          {!camadas.length && <p style={{ margin: 0, fontSize: 12, color: 'var(--v2-ink3)' }}>{tr('est.sem-camadas')}</p>}
                        </div>
                      </div>
                      {sel && (
                        <div style={{ borderTop: '1px solid var(--v2-rule)', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                          <CampoLabel>{tr('est.selecionado')}</CampoLabel>
                          {sel.tipo === 'texto' && <>
                            <textarea lang="pt-BR" value={sel.texto} onChange={e => updCamada(sel.id, { texto: e.target.value })} rows={2} className="st-input" style={inp} />
                            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                              <label style={{ fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('est.tamanho')}<input type="number" value={sel.fontSize} onChange={e => updCamada(sel.id, { fontSize: Number(e.target.value) || 12 })} style={num} /></label>
                              <label style={{ fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('est.largura')}<input type="number" value={sel.w} onChange={e => updCamada(sel.id, { w: Number(e.target.value) || 40 })} style={num} /></label>
                              <select value={sel.peso} onChange={e => updCamada(sel.id, { peso: Number(e.target.value) })} style={{ ...num, width: 96 }}><option value={400}>{tr('peso.regular')}</option><option value={600}>{tr('peso.semibold')}</option><option value={700}>{tr('peso.bold')}</option></select>
                              <input type="color" value={sel.cor} onChange={e => updCamada(sel.id, { cor: e.target.value })} style={{ width: 40, height: 30, borderRadius: 7, border: '1px solid #e6e6e6', cursor: 'pointer', background: '#fff' }} />
                            </div>
                            <div style={{ display: 'inline-flex', gap: 3, background: 'var(--v2-surface1)', borderRadius: 8, padding: 3, alignSelf: 'flex-start' }}>
                              {(['left', 'center', 'right'] as const).map(al => { const ona = sel.align === al; return <button key={al} onClick={() => updCamada(sel.id, { align: al })} style={{ padding: '4px 11px', borderRadius: 6, border: 'none', background: ona ? 'var(--v2-surface)' : 'transparent', color: ona ? 'var(--v2-ink)' : 'var(--v2-ink3)', fontSize: 11, fontWeight: ona ? 700 : 500, cursor: 'pointer', boxShadow: ona ? '0 1px 3px rgba(0,0,0,.12)' : 'none' }}>{al === 'left' ? 'Esq.' : al === 'center' ? 'Centro' : 'Dir.'}</button> })}
                            </div>
                          </>}
                          {sel.tipo === 'imagem' && (
                            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                              <label style={{ fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('est.largura')}<input type="number" value={sel.w} onChange={e => updCamada(sel.id, { w: Number(e.target.value) || 20 })} style={num} /></label>
                              <label style={{ fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('est.altura')}<input type="number" value={sel.h} onChange={e => updCamada(sel.id, { h: Number(e.target.value) || 20 })} style={num} /></label>
                              <label style={{ fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('est.raio')}<input type="number" value={sel.radius} onChange={e => updCamada(sel.id, { radius: Number(e.target.value) || 0 })} style={num} /></label>
                              <select value={sel.fit} onChange={e => updCamada(sel.id, { fit: e.target.value })} style={{ ...num, width: 104 }}><option value="cover">{tr('est.preencher')}</option><option value="contain">{tr('est.conter')}</option></select>
                            </div>
                          )}
                          {sel.tipo === 'forma' && (
                            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                              <label style={{ fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('est.largura')}<input type="number" value={sel.w} onChange={e => updCamada(sel.id, { w: Number(e.target.value) || 20 })} style={num} /></label>
                              <label style={{ fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('est.altura')}<input type="number" value={sel.h} onChange={e => updCamada(sel.id, { h: Number(e.target.value) || 20 })} style={num} /></label>
                              <label style={{ fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('est.raio')}<input type="number" value={sel.radius} onChange={e => updCamada(sel.id, { radius: Number(e.target.value) || 0 })} style={num} /></label>
                              <input type="color" value={sel.cor} onChange={e => updCamada(sel.id, { cor: e.target.value })} style={{ width: 40, height: 30, borderRadius: 7, border: '1px solid #e6e6e6', cursor: 'pointer', background: '#fff' }} />
                            </div>
                          )}
                        </div>
                      )}
                      <button className="st-btn st-cta" onClick={() => aplicarEditor(false)} disabled={editorAplicando} style={{ padding: '11px 0', background: '#ffcb3a', color: '#3d3000', border: 'none', borderRadius: 11, fontWeight: 700, fontSize: 13, cursor: editorAplicando ? 'wait' : 'pointer', opacity: editorAplicando ? 0.6 : 1 }}>{tr('est.renderizar')}</button>
                    </div>
                  </div>
                )
              })()}
            </div>
          </div>
        )
      })()}

      {/* Quantas pautas gerar e com quais pilares. Entram NO PLANO ATUAL. */}
      {planoModal && (
        <div onClick={fecharFora(() => setPlanoModal(false), { temAlteracoes: () => !!gerarPilares.trim() })} className="anim-overlay" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
          <div onClick={e => e.stopPropagation()} className="soma10-no-invert anim-modal" style={{ background: 'var(--v2-surface)', borderRadius: 16, maxWidth: 420, width: '100%', padding: 22 }}>
            <h3 style={{ margin: '0 0 4px', fontSize: 16, color: 'var(--v2-ink)' }}>{tr('est.gerar-pautas')}</h3>
            <p style={{ margin: '0 0 16px', fontSize: 12, color: 'var(--v2-ink3)', lineHeight: 1.5 }}>
              Elas entram no plano aberto, a partir de hoje. A IA recebe o que esta marca já publicou e não repete tema usado.
            </p>

            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 6 }}>{tr('est.quantas-pautas')}</label>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
              {[1, 2, 3, 5, 8, 12].map(n => (
                <button key={n} onClick={() => setGerarQtd(n)} style={{
                  minWidth: 40, padding: '7px 12px', borderRadius: 9, fontSize: 13, fontWeight: 700, cursor: 'pointer',
                  background: gerarQtd === n ? 'var(--v2-ink)' : 'var(--v2-surface)', color: gerarQtd === n ? 'var(--v2-surface)' : 'var(--v2-ink2)',
                  border: gerarQtd === n ? '1px solid var(--v2-ink)' : '1px solid var(--v2-surface2)',
                }}>{n}</button>
              ))}
              <input type="number" min={1} max={30} value={gerarQtd}
                onChange={e => setGerarQtd(Math.min(Math.max(Number(e.target.value) || 1, 1), 30))}
                style={{ width: 74, padding: '7px 10px', borderRadius: 9, border: '1.5px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }} />
            </div>
            <p style={{ margin: '0 0 14px', fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('est.quantas-ajuda')}</p>

            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 6 }}>{tr('est.pilares')}</label>
            <input value={gerarPilares} onChange={e => setGerarPilares(e.target.value)}
              placeholder={tr('est.pilares-ex')}
              style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }} />
            <p style={{ margin: '5px 0 16px', fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('est.pilares-ajuda')}</p>

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button onClick={() => setPlanoModal(false)} style={{ padding: '9px 16px', background: 'var(--v2-surface2)', color: 'var(--v2-ink2)', border: 'none', borderRadius: 9, fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>{tr('comum.cancelar')}</button>
              <button onClick={() => gerarPlanoIA(gerarQtd, gerarPilares)} style={{ padding: '9px 18px', background: '#1f1f22', color: '#ffce4a', border: 'none', borderRadius: 9, fontWeight: 800, fontSize: 12.5, cursor: 'pointer' }}>
                Gerar {gerarQtd} {gerarQtd === 1 ? 'pauta' : 'pautas'}
              </button>
            </div>
            <p style={{ margin: '10px 0 0', fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('est.consome-creditos')}</p>
          </div>
        </div>
      )}

      {/* Modal "Gerar arte" — escolher imagem de referência */}
      {gerarModal && (() => {
        const p = gerarModal
        return (
          <div onClick={fecharFora(() => setGerarModal(null))} className="anim-overlay" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
            <div onClick={e => e.stopPropagation()} className="anim-modal" style={{ background: 'var(--v2-surface)', borderRadius: 18, maxWidth: 540, width: '100%', maxHeight: '90vh', overflowY: 'auto', padding: 22 }}>
              <h3 style={{ margin: '0 0 4px', fontSize: 17, color: 'var(--v2-ink)', letterSpacing: '-0.01em' }}>{tr('est.gerar-arte')}</h3>
              <p style={{ margin: '0 0 16px', fontSize: 12.5, color: 'var(--v2-ink3)', lineHeight: 1.5 }}>{tr('est.ia-usa-marca')}</p>

              <div style={{ marginBottom: 16 }}>
                <label style={{ display: 'block', fontSize: 10.5, fontWeight: 800, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>{tr('est.texto-principal')}</label>
                <textarea lang="pt-BR" value={refHeadline} onChange={e => setRefHeadline(e.target.value)} placeholder={tr('est.headline-ph')} rows={2}
                  style={{ width: '100%', boxSizing: 'border-box', padding: '9px 11px', borderRadius: 10, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit', resize: 'vertical', lineHeight: 1.4 }} />
                <p style={{ margin: '5px 0 0', fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('est.ia-usa-frase')}</p>
              </div>

              {/* Brief do anúncio (motor novo) — objetivo + campos que entram na arte */}
              <div style={{ marginBottom: 16 }}>
                <label style={{ display: 'block', fontSize: 10.5, fontWeight: 800, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>{tr('est.objetivo-post')}</label>
                <select value={briefObj} onChange={e => setBriefObj(e.target.value)}
                  style={{ width: '100%', padding: '9px 11px', borderRadius: 10, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit', cursor: 'pointer', background: 'var(--v2-surface)' }}>
                  <option value="">{tr('est.automatico-ia')}</option>
                  {OBJETIVOS.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
                </select>
                {(() => {
                  const def = objetivoDef(briefObj)
                  const campos = def?.campos?.length ? def.campos : []
                  if (!campos.length) return def ? <p style={{ margin: '5px 0 0', fontSize: 11, color: 'var(--v2-ink3)' }}>{def.dica}</p> : null
                  const rotulo: Record<string, string> = { cta: 'Chamada (CTA)', oferta: 'Oferta', preco: 'Preço', dataEvento: 'Data', horaEvento: 'Hora', localEvento: 'Local', legal: 'Texto legal', whatsapp: 'WhatsApp' }
                  return (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8, marginTop: 8 }}>
                      {campos.map(c => (
                        <input key={c} value={briefVals[c] || ''} onChange={e => setBriefVals(v => ({ ...v, [c]: e.target.value }))}
                          placeholder={rotulo[c] || c}
                          style={{ padding: '8px 10px', borderRadius: 9, border: '1px solid var(--v2-rule)', fontSize: 12.5, fontFamily: 'inherit' }} />
                      ))}
                    </div>
                  )
                })()}
              </div>

              <label style={{ display: 'block', fontSize: 10.5, fontWeight: 800, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 8 }}>{tr('est.imagem-referencia')}</label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))', gap: 10 }}>
                <button onClick={() => setRefSel('sem')} style={{ aspectRatio: '1/1', borderRadius: 12, border: refSel === 'sem' ? '2px solid var(--marca, var(--v2-amber-on))' : '1.5px solid var(--v2-surface2)', background: 'var(--v2-surface1)', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, color: 'var(--v2-ink3)', fontSize: 11, fontWeight: 600 }}>
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 4l16 16M20 4L4 20" /></svg>
                  Sem imagem
                </button>
                <label style={{ aspectRatio: '1/1', borderRadius: 12, border: '1.5px dashed #d8d8d8', background: '#fbfbfc', cursor: modalEnviando ? 'wait' : 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, color: 'var(--v2-ink3)', fontSize: 11, fontWeight: 600, textAlign: 'center', padding: 6 }}>
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
                  {modalEnviando ? (modalProg != null ? `${modalProg}%` : 'Enviando…') : 'Nova imagem'}
                  <input type="file" accept="image/*" style={{ display: 'none' }} disabled={modalEnviando} onChange={e => { if (e.target.files?.[0]) subirNovaRef(p, e.target.files[0]); e.target.value = '' }} />
                </label>
                {modalAssets.map(a => (
                  <button key={a.url} onClick={() => setRefSel(a.url)} style={{ aspectRatio: '1/1', borderRadius: 12, overflow: 'hidden', border: refSel === a.url ? '2px solid var(--marca, var(--v2-amber-on))' : '1.5px solid var(--v2-surface2)', padding: 0, cursor: 'pointer', background: 'var(--v2-surface2)' }}>
                    <img src={a.url} alt="" style={{ width: '100%', height: '100%', objectFit: a.categoria === 'logo' || a.categoria === 'icone' ? 'contain' : 'cover', background: 'var(--v2-surface)' }} />
                  </button>
                ))}
              </div>
              {modalCarregando && <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--v2-ink3)' }}>Carregando ativos…</p>}
              {!modalCarregando && modalAssets.length === 0 && <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--v2-ink3)' }}>Nenhum ativo da marca ainda. Use “Nova imagem” ou gere sem imagem.</p>}
              <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
                <button className="st-btn st-cta" onClick={() => gerarCriativoHtml(p, { ...(refSel === 'sem' ? { semFoto: true } : { fundoUrl: refSel }), headline: refHeadline.trim() || undefined })} disabled={modalEnviando}
                  style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, padding: '12px 0', background: '#1f1f22', color: '#ffce4a', border: 'none', borderRadius: 11, fontWeight: 600, fontSize: 13.5, cursor: modalEnviando ? 'wait' : 'pointer', opacity: modalEnviando ? 0.6 : 1 }}>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61z" /></svg>
                  Gerar arte (IA designer)
                </button>
                <button onClick={() => setGerarModal(null)} style={{ padding: '12px 20px', background: 'var(--v2-surface2)', color: 'var(--v2-ink2)', border: 'none', borderRadius: 11, fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>{tr('comum.cancelar')}</button>
              </div>
              <button className="st-btn" onClick={() => gerarCriativo(p, { ...(refSel === 'sem' ? { semFoto: true } : { fundoUrl: refSel }), headline: refHeadline.trim() || undefined })} disabled={modalEnviando}
                style={{ marginTop: 10, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, padding: '11px 0', background: 'var(--v2-surface)', color: 'var(--v2-ink)', border: '1px solid var(--v2-rule)', borderRadius: 11, fontWeight: 600, fontSize: 13, cursor: modalEnviando ? 'wait' : 'pointer', opacity: modalEnviando ? 0.6 : 1 }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18M9 21V9" /></svg>
                Modo clássico (templates)
              </button>
              {ideogramOn && (
                <button className="st-btn" onClick={() => gerarFotoIA(p)} disabled={modalEnviando}
                  style={{ marginTop: 10, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, padding: '11px 0', background: 'var(--v2-surface)', color: 'var(--v2-ink)', border: '1px solid var(--v2-rule)', borderRadius: 11, fontWeight: 600, fontSize: 13, cursor: modalEnviando ? 'wait' : 'pointer', opacity: modalEnviando ? 0.6 : 1 }}>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="9" cy="9" r="2" /><path d="m21 15-3.5-3.5L11 18" /></svg>
                  Foto realista (IA) — {motorFoto === 'nano-banana' ? 'Nano Banana' : 'Ideogram'}
                </button>
              )}
              <p style={{ margin: '8px 0 0', fontSize: 11, color: 'var(--v2-ink3)', textAlign: 'center' }}>{ideogramOn ? (motorFoto === 'nano-banana' ? 'A foto usa as FOTOS REAIS da marca como referência (Nano Banana).' : 'Arte de marca (template) ou foto realista gerada por IA.') : 'Foto realista por IA disponível ao configurar GEMINI_API_KEY (Nano Banana).'}</p>
            </div>
          </div>
        )
      })()}

      {/* Modal de compartilhamento do link de aprovação */}
      {ajusteInternoPara && (
        <div onClick={fecharFora(() => setAjusteInternoPara(null), { temAlteracoes: () => !!ajusteInternoTexto.trim() })} className="anim-overlay" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1250, padding: 20 }}>
          <div onClick={e => e.stopPropagation()} className="soma10-no-invert anim-modal" style={{ background: 'var(--v2-surface)', borderRadius: 16, width: '100%', maxWidth: 520, padding: 22, boxSizing: 'border-box' }}>
            <h3 style={{ margin: '0 0 4px', fontSize: 16, color: 'var(--v2-ink)' }}>{tr('est.pedir-ajuste')}</h3>
            <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--v2-ink3)' }}>“{ajusteInternoPara.briefing || ajusteInternoPara.headline || 'Pauta'}” — a tarefa é reaberta com este feedback e a pauta continua no Studio até a nova entrega.</p>
            <textarea autoFocus value={ajusteInternoTexto} onChange={e => setAjusteInternoTexto(e.target.value)} rows={4} placeholder={tr('est.ajuste-ph')}
              style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 13.5, fontFamily: 'inherit', background: 'var(--v2-surface)', color: 'var(--v2-ink)', resize: 'vertical' }} />
            <div style={{ display: 'flex', gap: 8, marginTop: 14, justifyContent: 'flex-end' }}>
              <button onClick={() => setAjusteInternoPara(null)} style={{ padding: '10px 16px', background: 'var(--v2-surface1)', color: 'var(--v2-ink2)', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>{tr('comum.cancelar')}</button>
              <button onClick={pedirAjusteInterno} disabled={acaoPauta === ajusteInternoPara.id || !ajusteInternoTexto.trim()} style={{ padding: '10px 18px', background: 'var(--v2-hot)', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer', opacity: ajusteInternoTexto.trim() ? 1 : 0.5 }}>{tr('est.enviar-designer')}</button>
            </div>
          </div>
        </div>
      )}
      {/* PORTÃO DA ETAPA: a peça não sai do Studio sem o vínculo com o Playbook (dono, 09/09) */}
      {pedirEtapa && (() => {
        const grupos = opcoesEtapas(marcosCliente)
        const temEtapa = grupos.length > 0
        return (
          <div onClick={fecharFora(() => setPedirEtapa(null), { perguntar: false })} className="anim-overlay" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1200, padding: 20 }}>
            <div onClick={e => e.stopPropagation()} style={{ background: 'var(--v2-surface)', borderRadius: 16, maxWidth: 460, width: '100%', padding: 22 }}>
              <h3 style={{ margin: '0 0 4px', fontSize: 16, color: 'var(--v2-ink)' }}>{tr('est.etapa-playbook-pergunta')}</h3>
              <p style={{ margin: '0 0 16px', fontSize: 12.5, color: 'var(--v2-ink3)' }}>
                Toda peça que vai para aprovação ou para a grade precisa estar ligada ao plano do cliente. Assim o Playbook mostra o que a etapa entregou.
              </p>
              {!temEtapa ? (
                <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--v2-hot)' }}>{tr('est.sem-marcos')}</p>
              ) : (
                <select autoFocus value={juntarValor(pedirEtapa.pauta.marcoId, pedirEtapa.pauta.subetapaId)}
                  onChange={e => { const v = separarValor(e.target.value); setPedirEtapa(pe => pe && ({ ...pe, pauta: { ...pe.pauta, marcoId: v.marcoId, subetapaId: v.subetapaId } })) }}
                  style={{ width: '100%', padding: '11px 12px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 13.5, fontFamily: 'inherit', background: 'var(--v2-surface)', marginBottom: 16 }}>
                  <option value="">{tr('composer.etapa-escolha')}</option>
                  {(() => { const a = opcaoDoValorAtual(grupos, juntarValor(pedirEtapa.pauta.marcoId, pedirEtapa.pauta.subetapaId)); return a ? <option value={a.valor}>{a.rotulo}</option> : null })()}
                  {grupos.map(g => g.opcoes.length > 1 ? (
                    <optgroup key={g.marcoId} label={g.titulo}>
                      {g.opcoes.map(o => <option key={o.valor} value={o.valor}>{o.ehMarco ? o.rotulo : `  └ ${o.rotulo}`}</option>)}
                    </optgroup>
                  ) : <option key={g.marcoId} value={g.marcoId}>{g.titulo}</option>)}
                </select>
              )}
              <div style={{ display: 'flex', gap: 8 }}>
                <button disabled={!pedirEtapa.pauta.marcoId}
                  onClick={async () => {
                    const alvo = pedirEtapa.pauta
                    const seguir = pedirEtapa.seguir
                    setPedirEtapa(null)
                    setPautas(ps => ps.map(x => x.id === alvo.id ? { ...x, marcoId: alvo.marcoId, subetapaId: alvo.subetapaId } : x))
                    const r = await fetch('/api/posts', {
                      method: 'PUT', headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ id: alvo.id, marcoId: alvo.marcoId, subetapaId: alvo.subetapaId || '' }),
                    }).catch(() => null)
                    if (!r || !r.ok) { toast('Não foi possível gravar a etapa.', 'erro'); return }
                    seguir(alvo)
                  }}
                  style={{ flex: 1, padding: '11px 0', background: pedirEtapa.pauta.marcoId ? 'var(--v2-ink)' : 'var(--v2-surface2)', color: pedirEtapa.pauta.marcoId ? 'var(--v2-surface)' : 'var(--v2-ink3)', border: 0, borderRadius: 10, fontWeight: 800, fontSize: 13, cursor: pedirEtapa.pauta.marcoId ? 'pointer' : 'default', fontFamily: 'inherit' }}>
                  Vincular e continuar
                </button>
                <button onClick={() => setPedirEtapa(null)} style={{ padding: '11px 16px', background: 'var(--v2-surface2)', color: 'var(--v2-ink2)', border: 0, borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>{tr('comum.cancelar')}</button>
              </div>
            </div>
          </div>
        )
      })()}

      {linkModal && (
        <div onClick={fecharFora(() => setLinkModal(null), { perguntar: false })} className="anim-overlay" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1200, padding: 20 }}>
          <div onClick={e => e.stopPropagation()} className="anim-modal" style={{ background: 'var(--v2-surface)', borderRadius: 16, maxWidth: 460, width: '100%', padding: 22 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <span style={{ width: 30, height: 30, borderRadius: '50%', background: 'var(--v2-ok-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--v2-ok)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
              </span>
              <h3 style={{ margin: 0, fontSize: 16.5, color: 'var(--v2-ink)' }}>Link de aprovação — {linkModal.cliente}</h3>
            </div>
            <p style={{ margin: '0 0 14px', fontSize: 12.5, color: 'var(--v2-ink3)', lineHeight: 1.5 }}>{linkModal.mensagem ? 'Nova versão reenviada. A mensagem abaixo já foi copiada — cole no WhatsApp do cliente (nada é enviado sozinho).' : tr('est.link-ajuda')}</p>
            {linkModal.mensagem ? (
              <div style={{ marginBottom: 12 }}>
                <pre style={{ margin: '0 0 8px', whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontFamily: 'inherit', fontSize: 12.5, color: 'var(--v2-ink)', background: 'var(--v2-surface1)', border: '1px solid var(--v2-rule)', borderRadius: 9, padding: '10px 12px', maxHeight: 220, overflow: 'auto' }}>{linkModal.mensagem}</pre>
                <button onClick={() => { if (navigator.clipboard?.writeText) navigator.clipboard.writeText(linkModal.mensagem || '').then(() => toast('Mensagem copiada!', 'sucesso')).catch(() => {}) }}
                  style={{ padding: '9px 16px', background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', borderRadius: 9, fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>Copiar mensagem</button>
              </div>
            ) : (
            <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
              <input readOnly value={linkModal.url} onFocus={e => e.currentTarget.select()} style={{ flex: 1, minWidth: 0, padding: '10px 12px', borderRadius: 9, border: '1px solid var(--v2-rule)', fontSize: 12.5, color: 'var(--v2-ink)', background: 'var(--v2-surface1)', fontFamily: 'inherit' }} />
              <button onClick={() => { if (navigator.clipboard?.writeText) navigator.clipboard.writeText(linkModal.url).then(() => toast('Link copiado!', 'sucesso')).catch(() => {}) }}
                style={{ padding: '10px 16px', background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', borderRadius: 9, fontWeight: 700, fontSize: 12.5, cursor: 'pointer', whiteSpace: 'nowrap' }}>{tr('est.copiar')}</button>
            </div>
            )}
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(linkModal.mensagem || ('Olá! Segue o material para sua aprovação:\n' + linkModal.url))}`, '_blank')}
                style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, padding: '11px 0', background: '#25d366', color: 'var(--v2-surface)', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M17.5 14.4c-.3-.2-1.8-.9-2-1s-.5-.2-.7.1-.8 1-1 1.2-.4.2-.7.1a8 8 0 0 1-2.4-1.5 9 9 0 0 1-1.6-2c-.2-.3 0-.5.1-.6l.5-.6.3-.5v-.5l-1-2.3c-.2-.6-.5-.5-.7-.5h-.6a1.2 1.2 0 0 0-.8.4A3.4 3.4 0 0 0 4.5 9c0 2 1.5 4 1.7 4.2s2.9 4.4 7 6c2.4 1 3.4 1 4.6.9.7 0 1.8-.8 2.1-1.5.3-.8.3-1.4.2-1.5l-.6-.3z" /><path d="M12 2a10 10 0 0 0-8.5 15.3L2 22l4.8-1.4A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2z" /></svg>
                WhatsApp
              </button>
              <button onClick={() => window.open(linkModal.url, '_blank')} style={{ padding: '11px 18px', background: 'var(--v2-surface)', color: 'var(--v2-ink2)', border: '1px solid var(--v2-rule)', borderRadius: 10, fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>{tr('comum.abrir-maiusculo')}</button>
              <button onClick={() => setLinkModal(null)} style={{ padding: '11px 18px', background: 'var(--v2-surface2)', color: 'var(--v2-ink2)', border: 'none', borderRadius: 10, fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>{tr('comum.fechar')}</button>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox — prévia de post (como no Planner): imagem ampliada + legenda */}
      {preview && (() => {
        const img = (preview.imagens || []).find(u => /\.(jpg|jpeg|png|gif|webp)(\?|$)/i.test(u)) || (preview.imagens || [])[0]
        const inicial = (preview.clienteNome || '?').trim().charAt(0).toUpperCase()
        return (
          <div onClick={fecharFora(() => setPreview(null), { perguntar: false })} className="anim-overlay" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.62)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
            <div onClick={e => e.stopPropagation()} className="anim-modal" style={{ background: 'var(--v2-surface)', borderRadius: 18, maxWidth: 400, width: '100%', maxHeight: '92vh', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px' }}>
                <div style={{ width: 34, height: 34, borderRadius: '50%', background: 'var(--marca, var(--v2-amber-on))', color: '#1a1400', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 14, flexShrink: 0 }}>{inicial}</div>
                <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--v2-ink)' }}>{preview.clienteNome}</span>
                <button onClick={() => setPreview(null)} aria-label={tr('comum.fechar')} style={{ marginLeft: 'auto', background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--v2-ink3)', display: 'flex' }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
                </button>
              </div>
              {img && <img src={img} alt="" style={{ width: '100%', display: 'block', maxHeight: '64vh', objectFit: 'contain', background: 'var(--v2-ink)' }} />}
              {preview.legenda && (
                <div style={{ padding: '12px 14px', overflowY: 'auto' }}>
                  <p style={{ margin: 0, fontSize: 13, color: 'var(--v2-ink)', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}><strong>{preview.clienteNome}</strong> {preview.legenda}</p>
                </div>
              )}
            </div>
          </div>
        )
      })()}
    </div>
  )
}
