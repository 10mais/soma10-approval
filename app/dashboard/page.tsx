'use client'
import { useSession, signOut } from 'next-auth/react'
import { useCallback, useEffect, useRef, useState, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import dynamic from 'next/dynamic'
import { ABAS_PERM, ACOES_PERM, podeAbaGranular, podeAcaoGranular } from '@/lib/permissoesGranular'
// Abas escondidas de TODOS os papéis conforme o perfil da instância (nav + guarda).
// A regra vive em lib/perfisInstanciaCatalogo.ts, com testes.
import { abasOcultasDoPerfil as abasOcultas, PERFIS as PERFIS_INSTANCIA } from '@/lib/perfisInstanciaCatalogo'
import { abasDoComercial, comercialVoltaAoCrm } from '@/lib/abasComercial'
import { podeLerProntuario } from '@/lib/prontuario'
import { MODULOS, MODULOS_PAGOS, totalMensalModulos } from '@/lib/modulos'
import { apareceNoPlanner, ordenarPorPostagem, estadoNaFila } from '@/lib/plannerFiltro'
import { pecasDoEstudioNoDia, textoAvisoPecaEstudio, rascunhoParaContinuar, trechoLegenda, type RascunhoRecente } from '@/lib/avisosNovoPost'
import FilaProgramacao from '@/app/components/FilaProgramacao'
// Nome de cada área vem do dicionário (lib/i18n), no idioma de quem está usando.
import { TEXTOS, t as traduz } from '@/lib/i18n'
import { useArea, useT, useIdioma } from '@/app/components/Idioma'
import { localeDe } from '@/lib/i18n'
import { camposYouTube } from '@/lib/youtubePost'
import SuspensaoPost from '@/app/components/SuspensaoPost'
import TextoChegando from '@/app/components/TextoChegando'
import { lerStreamDeTexto } from '@/lib/streamTexto'
import CartaoCriativo from '@/app/components/aprovacao/CartaoCriativo'
import TabelaCopies from '@/app/components/aprovacao/TabelaCopies'
import { postarDecisao, paraCartaoAprovacao, type CorpoDecisao } from '@/app/components/aprovacao/comum'
import { ordenarPorDataDePostagem } from '@/lib/ordemAprovacao'
import { esperandoCliente } from '@/lib/bolaDaVez'
import { PAPEIS_SQUAD } from '@/lib/squadPapeis'
import Calendar from '../components/Calendar'
import SeletorDataAgenda from '@/app/components/SeletorDataAgenda'
import BarraInferior, { ICONE_MENU, type ItemBarra } from '@/app/components/BarraInferior'
import PostComposer from '../components/PostComposer'
import ConectarRedesModal from '../components/ConectarRedesModal'
import BarraProximasTarefas from '../components/BarraProximasTarefas'
import { registrarAbridorDeTarefa } from '@/lib/abrirTarefa'
import UploadProgress from '../components/UploadProgress'
import NotificacoesConfig from '../components/NotificacoesConfig'
import OperacionalConfig from '../components/OperacionalConfig'
import SaudeSistema from '../components/SaudeSistema'
import LgpdCliente from '../components/LgpdCliente'
import AvatarCliente from '../components/AvatarCliente'
import { podeNivel, normalizaNivel, gruposDoPerfil, NIVEIS as PERM_NIVEIS } from '@/lib/permissoesCatalogo'
import { fecharFora } from '@/lib/fecharModal'

const ChatInterno = dynamic(() => import('../components/ChatInterno'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const StudioMes = dynamic(() => import('../components/StudioMes'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const SubirEmMassa = dynamic(() => import('../components/SubirEmMassa'), { ssr: false })
const DashboardHome = dynamic(() => import('../components/DashboardHome'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const DashboardHomeV2 = dynamic(() => import('../components/DashboardHomeV2'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const RegrasDoMes = dynamic(() => import('../components/RegrasDoMes'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const OnboardingConfig = dynamic(() => import('../components/OnboardingConfig'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const ClientesTodos = dynamic(() => import('../components/ClientesTodos'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const SplashRegra = dynamic(() => import('../components/SplashRegra'), { ssr: false })
const SaudeClientes = dynamic(() => import('../components/SaudeClientes'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const GestaoTarefas = dynamic(() => import('../components/GestaoTarefas'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const Playbook = dynamic(() => import('../components/Playbook'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const MinhaConta = dynamic(() => import('../components/MinhaConta'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const Briefings = dynamic(() => import('../components/Briefings'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const Candidaturas = dynamic(() => import('../components/Candidaturas'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const Rentabilidade = dynamic(() => import('../components/Rentabilidade'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const Modelos = dynamic(() => import('../components/Modelos'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const Automacoes = dynamic(() => import('../components/Automacoes'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const Agentes = dynamic(() => import('../components/Agentes'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const Procedimentos = dynamic(() => import('../components/Procedimentos'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const Metas = dynamic(() => import('../components/Metas'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const Documentos = dynamic(() => import('../components/Documentos'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const DashboardVendas = dynamic(() => import('../components/DashboardVendas'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const MapasMentais = dynamic(() => import('../components/MapasMentais'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const PersonalList = dynamic(() => import('../components/PersonalList'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const SeuDia = dynamic(() => import('../components/SeuDia'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const QuadroFuncoes = dynamic(() => import('../components/QuadroFuncoes'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const ProgramaPontosConfig = dynamic(() => import('../components/ProgramaPontosConfig'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const ImportarDados = dynamic(() => import('../components/ImportarDados'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const CRM = dynamic(() => import('../components/CRM'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const LogsCliente = dynamic(() => import('../components/LogsCliente'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const CargaEquipe = dynamic(() => import('../components/CargaEquipe'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const RelatorioMensalEditor = dynamic(() => import('../components/RelatorioMensalEditor'), { ssr: false })
const PlaybookBotao = dynamic(() => import('../components/BrandPlaybook'), { ssr: false })
const ReferenciasVisuais = dynamic(() => import('../components/ReferenciasVisuais'), { ssr: false })
const FontesMarca = dynamic(() => import('../components/FontesMarca'), { ssr: false })
const Agenda = dynamic(() => import('../components/Agenda'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const Reunioes = dynamic(() => import('../components/Reunioes'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const Frota = dynamic(() => import('../components/Frota'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const Viagens = dynamic(() => import('../components/Viagens'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const CalendarioViagens = dynamic(() => import('../components/CalendarioViagens'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const Reservas = dynamic(() => import('../components/Reservas'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const Processos = dynamic(() => import('../components/Processos'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const Produtos = dynamic(() => import('../components/Produtos'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const Vendas = dynamic(() => import('../components/Vendas'), { ssr: false, loading: () => <LoadingPlaceholder /> })
const WhatsAppConexao = dynamic(() => import('../components/WhatsAppConexao'), { ssr: false })
const PermissoesGranular = dynamic(() => import('../components/PermissoesGranular'), { ssr: false })
// Modal de tarefa standalone (aberto ao clicar numa notificação de tarefa, sem trocar de aba)
const TarefaModalNotif = dynamic(() => import('../components/GestaoTarefas').then(m => ({ default: m.TarefaModal })), { ssr: false })

// Acompanha o status da publicacao pelo proprio post (resiliente a requisicoes longas:
// Reels demoram e a conexao do navegador pode cair antes do servidor terminar).
async function acompanharPublicacao(id: string, recusa?: () => string): Promise<{ ok: boolean; error?: string; chaveErro?: string }> {
  for (let i = 0; i < 75; i++) { // ~5 min (75 x 4s)
    await new Promise(r => setTimeout(r, 4000))
    const recusado = recusa?.() // /api/publicar já respondeu que não vai publicar (suspenso, sem permissão...)
    if (recusado) return { ok: false, error: recusado }
    const p = await fetch(`/api/posts?id=${id}`).then(r => r.json()).catch(() => null)
    if (p?.status === 'publicado') return { ok: true }
    if (p?.status === 'falha_publicacao') return { ok: false, error: p.erroPublicacao || 'falha na publicação' }
  }
  return { ok: false, chaveErro: 'dash.publicacao-demorando' }
}

function LoadingPlaceholder() {
  return (
    <div style={{ padding: '40px 0' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ width: '35%', height: 22, background: 'var(--v2-surface2)', borderRadius: 8, animation: 'shimmer 1.5s infinite' }} />
        <div style={{ display: 'flex', gap: 12 }}>
          {[1,2,3].map(i => <div key={i} style={{ flex: 1, height: 120, background: 'var(--v2-surface1)', borderRadius: 12, animation: 'shimmer 1.5s infinite', animationDelay: `${i * 0.2}s` }} />)}
        </div>
        <div style={{ width: '60%', height: 14, background: 'var(--v2-surface1)', borderRadius: 6, animation: 'shimmer 1.5s infinite' }} />
        <div style={{ width: '40%', height: 14, background: 'var(--v2-surface2)', borderRadius: 6, animation: 'shimmer 1.5s infinite' }} />
      </div>
    </div>
  )
}
import { upload } from '@vercel/blob/client'
import { v4 as uuid } from 'uuid'
import { toast, confirmar } from '@/lib/toast'
import { setViewAsClient } from '@/lib/modoCliente'

type Post = { id: string; clienteId?: string; clienteNome: string; status: string; dataAgendada?: string; legenda: string; imagens: string[]; codigo?: string; formato?: string; erroPublicacao?: string; criadoEm?: string; atualizadoEm?: string; thumbnail?: string }
type Cliente = { id: string; nome: string; instagram: string; metaConectado?: boolean; instagramUsername?: string; instagramConectado?: boolean; instagramUserId?: string; facebookPageId?: string; loginEmail?: string; loginSenha?: string; logo?: string; corPrimaria?: string; corSecundaria?: string; tipo?: 'cliente' | 'interno'; entregaveis?: string[]; postsMensais?: number; contratoValor?: number; contratoInicio?: string; contratoRenovacao?: string; contratoCiclo?: 'mensal' | 'trimestral' | 'semestral' | 'anual'; diaVencimento?: number; receitasAvulsas?: { id: string; mes: string; valor: number; descricao?: string }[]; segmento?: string; palavrasChave?: string; descricao?: string; publicoAlvo?: string; tomDeVoz?: string; preferencias?: string; documentos?: { nome: string; url: string }[]; permissoes?: { entregas?: boolean; aprovacoes?: boolean; aprovar?: boolean; solicitar?: boolean; esteira?: boolean; planner?: boolean }; handoffVendas?: string; squad?: string[] }
type ConfigAgencia = { nomeAgencia: string; emailContato?: string; logo?: string; corPrimaria?: string; corSecundaria?: string; recrutamentoLogo?: string; recrutamentoTitulo?: string; recrutamentoSubtitulo?: string; recrutamentoDescricao?: string; recrutamentoMensagemFinalTitulo?: string; recrutamentoMensagemFinal?: string; recrutamentoVagas?: string[] }
type MetaPage = { pageId: string; pageName: string; pageToken: string | null; igToken?: string; igUserId?: string; instagram: { id: string; username: string; profilePic?: string } | null }

// O rótulo do status vive no dicionário (lib/i18n, 'status.post.*'); aqui fica só a lista
// de estados, na ordem em que aparecem no filtro. A CHAVE gravada no post não muda.
const STATUS_ORDEM = ['rascunho', 'agendado', 'aguardando_aprovacao', 'aprovado', 'corrigir', 'reprovado', 'publicando', 'publicado', 'falha_publicacao']
const rotuloStatus = (s: string, tr: (c: string) => string) => (STATUS_ORDEM.includes(s) ? tr(`status.post.${s}`) : s)

// Cor de fundo (clara) do selo / bolinha
const STATUS_COLOR: Record<string, string> = {
  rascunho: 'var(--v2-surface2)',
  agendado: 'var(--v2-amber-bg)',
  aguardando_aprovacao: 'var(--v2-amber-bg)',
  aprovado: 'var(--v2-ok-bg)',
  corrigir: '#fff3cd',
  reprovado: 'var(--v2-hot-bg)',
  publicando: 'var(--v2-info-bg)',
  publicado: 'var(--v2-ok-bg)',
  falha_publicacao: '#fde2e2',
}

// Cor do texto do selo
const STATUS_TEXT: Record<string, string> = {
  rascunho: 'var(--v2-ink2)',
  agendado: 'var(--v2-amber)',       // amarelo/âmbar
  aguardando_aprovacao: 'var(--v2-amber)',
  aprovado: 'var(--v2-ok)',
  corrigir: 'var(--v2-amber)',
  reprovado: 'var(--v2-hot)',
  publicando: 'var(--v2-info)',     // azul
  publicado: 'var(--v2-ok)',      // verde
  falha_publicacao: 'var(--v2-hot)', // vermelho escuro
}

const ENTREGAVEIS_OPCOES = [
  { key: 'social_media', rotulo: 'dash.social-media' },
  { key: 'trafego_meta', rotulo: 'dash.trafego-meta' },
  { key: 'trafego_google', rotulo: 'dash.trafego-google' },
  { key: 'landing_page', rotulo: 'dash.landing-pages' },
  { key: 'branding', rotulo: 'dash.branding' },
  { key: 'email_marketing', rotulo: 'dash.email-marketing' },
  { key: 'consultoria', rotulo: 'dash.consultoria' },
  { key: 'crm', rotulo: 'dash.sistema-crm' },
  { key: 'google_meu_negocio', rotulo: 'dash.google-negocio' },
  { key: 'hospedagem', rotulo: 'dash.hospedagem' },
]

// Ícones de contorno (substituem emojis por um visual mais profissional)
function Icon({ children, size = 16, ...props }: { children: any; size?: number } & Record<string, any>) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      {children}
    </svg>
  )
}
const IconSearch = (p: any) => <Icon {...p}><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.35-4.35" /></Icon>
const IconCalendar = (p: any) => <Icon {...p}><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></Icon>
const IconList = (p: any) => <Icon {...p}><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></Icon>
const IconFlow = (p: any) => <Icon {...p}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /><path d="M10 6.5h4a3 3 0 0 1 3 3V14M14 17.5H8a3 3 0 0 1-3-3V10" /></Icon>
const IconBell = (p: any) => <Icon {...p}><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></Icon>
const IconAlert = (p: any) => <Icon {...p}><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><path d="M12 9v4M12 17h.01" /></Icon>
const IconLock = (p: any) => <Icon {...p}><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></Icon>
const IconSave = (p: any) => <Icon {...p}><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" /><path d="M17 21v-8H7v8M7 3v5h8" /></Icon>
const IconTrash = (p: any) => <Icon {...p}><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0-1 14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2L4 6" /><path d="M10 11v6M14 11v6" /></Icon>
const IconImageOff = (p: any) => <Icon {...p}><path d="M10.5 8.5a2 2 0 1 0 0-.001M3 3l18 18" /><path d="M21 15l-5-5L5 21M3 7v12a2 2 0 0 0 2 2h12M21 17V5a2 2 0 0 0-2-2H9" /></Icon>
const IconChart = (p: any) => <Icon {...p}><path d="M3 3v18h18" /><rect x="7" y="13" width="3" height="5" rx="0.5" /><rect x="12" y="9" width="3" height="9" rx="0.5" /><rect x="17" y="6" width="3" height="12" rx="0.5" /></Icon>
const IconDownload = (p: any) => <Icon {...p}><path d="M12 3v12m0 0 4-4m-4 4-4-4" /><path d="M4 19h16" /></Icon>
const IconSun = (p: any) => <Icon {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" /></Icon>
const IconMoon = (p: any) => <Icon {...p}><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" /></Icon>
const IconEye = (p: any) => <Icon {...p}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" /><circle cx="12" cy="12" r="3" /></Icon>
const IconEyeOff = (p: any) => <Icon {...p}><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c6.5 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68M6.61 6.61A13.5 13.5 0 0 0 2 12s3.5 7 10 7a9.12 9.12 0 0 0 5.39-1.61" /><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24M1 1l22 22" /></Icon>
const IconCheck = (p: any) => <Icon {...p}><path d="M20 6 9 17l-5-5" /></Icon>
const IconDoc = (p: any) => <Icon {...p}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M8 13h8M8 17h8M8 9h2" /></Icon>
const IconRefresh = (p: any) => <Icon {...p}><path d="M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5M21 12a9 9 0 0 1-15 6.7L3 16M3 21v-5h5" /></Icon>
const IconBack = (p: any) => <Icon {...p}><path d="M19 12H5M12 19l-7-7 7-7" /></Icon>
const IconImage = (p: any) => <Icon {...p}><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="9" cy="9" r="2" /><path d="m21 15-3.5-3.5L5 21" /></Icon>
const IconFilm = (p: any) => <Icon {...p}><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M7 3v18M17 3v18M3 7.5h4M17 7.5h4M3 12h18M3 16.5h4M17 16.5h4" /></Icon>
const IconTrend = (p: any) => <Icon {...p}><path d="m23 6-9.5 9.5-5-5L1 18" /><path d="M17 6h6v6" /></Icon>

// Ícone (path único) por aba do menu — usado no modo recolhido (rail) e expandido.
const ICONE_ABA: Record<string, string> = {
  agentes: 'M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6L12 3zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',
  documentos: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h8M8 9h2',
  conversao: 'M3 3v18h18M18 9l-5 5-3-3-4 4',
  saude: 'M22 12h-4l-3 9L9 3l-3 9H2',
  mapas: 'M6 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM18 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM9 6h6a3 3 0 0 1 3 3v6M6 9v6',
  'meu-card': 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  equipe: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  'lista-pessoal': 'M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2M9 12l2 2 4-4',
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
  'seu-dia': 'M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z',
  funcoes: 'M9 2h6v6H9zM2 16h6v6H2zM16 16h6v6h-6zM5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3M12 12V8',
  tarefas: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  esteira: 'M3 4h7v7H3zM14 13h7v7h-7zM10 7.5h4a3 3 0 0 1 3 3V13M14 16.5H7a3 3 0 0 1-3-3V11',
  studio: 'M3 3h18v18H3zM3 9h18M9 9v12M3 15h6',
  fila: 'M4 4h4v16H4zM10 4h4v10h-4zM16 4h4v13h-4z',
  agenda: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9 16l2 2 4-4',
  procedimentos: 'M9 2h6a1 1 0 0 1 1 1v2H8V3a1 1 0 0 1 1-1zM8 5H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 12h6M9 16h4',
  carga: 'M17 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  reunioes: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9 15l2 2 4-4',
  playbook: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20M4 19.5A2.5 2.5 0 0 0 6.5 22H20V2H6.5A2.5 2.5 0 0 0 4 4.5z',
  campanhas: 'M3 11l18-5v12L3 14v-3zM11.6 16.8a3 3 0 1 1-5.8-1.6',
  modelos: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  automacoes: 'M13 2L3 14h9l-1 8 10-12h-9l1-8z',
  inbox: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
  mensagens: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  rentabilidade: 'M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
  config: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM19.4 13a7.5 7.5 0 0 0 0-2l2-1.5-2-3.5-2.3 1a7.5 7.5 0 0 0-1.7-1L15 2H9l-.4 2.5a7.5 7.5 0 0 0-1.7 1l-2.3-1-2 3.5L4.6 11a7.5 7.5 0 0 0 0 2l-2 1.5 2 3.5 2.3-1a7.5 7.5 0 0 0 1.7 1L9 22h6l.4-2.5a7.5 7.5 0 0 0 1.7-1l2.3 1 2-3.5z',
  clientes: 'M20 7h-4V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2zM10 5h4v2h-4z',
  usuarios: 'M17 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  candidaturas: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM19 8v6M22 11h-6',
  recrutamento: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h8',
  planner: 'M3 4h18v18H3zM16 2v4M8 2v4M3 10h18',
  aprovacoes: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
  marca: 'M12 2l2.4 7.4H22l-6 4.6 2.3 7.4-6.3-4.6L7.7 21l2.3-7.4-6-4.6h7.6z',
  listening: 'M22 12h-4l-3 9L9 3l-3 9H2',
  analytics: 'M3 3v18h18M7 14v4M12 9v9M17 5v13',
  metas: 'M3 17l6-6 4 4 7-7M21 8V4h-4',
  crm: 'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z',
  frota: 'M4 17V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v11M4 17h16M4 17v2a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-2M20 17v2a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-2M5 8h14M5 12h14M9 8v4M15 8v4',
  viagens: 'M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zM12 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  'calendario-viagens': 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM7 14h6M7 18h10',
  reservas: 'M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2 2 0 0 0 0-4zM14 5v14',
  default: 'M5 12h14',
}

// Miniatura de mídia do post — exibe um placeholder profissional quando a imagem não carrega
function PostThumb({ src, size = 60, radius = 10 }: { src?: string; size?: number; radius?: number }) {
  const [erro, setErro] = useState(false)
  if (!src || erro) {
    return (
      <div style={{
        width: size, height: size, borderRadius: radius, background: 'var(--v2-surface1)', border: '1px solid var(--v2-rule)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--v2-ink3)', flexShrink: 0,
      }}>
        <IconImageOff size={Math.round(size * 0.4)} />
      </div>
    )
  }
  return <img src={src} alt="" onError={() => setErro(true)} style={{ width: size, height: size, borderRadius: radius, objectFit: 'cover', flexShrink: 0, display: 'block' }} />
}

// Imagem que ocupa 100% do container, com fallback visual caso a URL não carregue
function ImagemComFallback({ src }: { src: string }) {
  const [erro, setErro] = useState(false)
  if (erro) {
    return (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--v2-ink3)', fontSize: 12, gap: 6, flexDirection: 'column' }}>
        <IconImageOff size={22} />
        Imagem indisponível
      </div>
    )
  }
  // Vídeo: renderiza um <video> (mostra o primeiro frame) em vez de tentar carregar como imagem
  if (/\.(mp4|mov|m4v)(\?|$)/i.test(src || '')) {
    return <video src={src} muted playsInline preload="metadata" onError={() => setErro(true)} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
  }
  return <img src={src} alt="" onError={() => setErro(true)} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
}

// Área de aprovações do cliente DENTRO do dashboard (o cliente logado e a equipe em "ver como
// cliente"). FASE 1 da rodada de ajuste (dono, 29/09): os MESMOS componentes e a MESMA rota do
// link público e do portal (app/components/aprovacao) — pontos marcados na arte, reprovar de
// verdade (antes o "Rejeitar" virava ajuste com "REJEITADO:" no texto) e o mesmo conjunto de
// materiais, na mesma ordem (postagem mais próxima primeiro).
function AprovacoesCli({ posts, clientes, onAtualizado }: { posts: any[]; clientes: any[]; onAtualizado: () => void }) {
  const tr = useT()
  const pendentes = ordenarPorDataDePostagem(posts.filter(p => p && !p.excluidoEm && (esperandoCliente(p) || p.status === 'corrigir')))
  // Esta aba pode misturar clientes: a prévia da copy leva a cor e a logo de CADA um.
  const copies = pendentes.filter(p => p.etapa === 'aprovacao_copy').map(p => {
    const cli = clientes.find((c: any) => c.id === p.clienteId)
    return { ...paraCartaoAprovacao(p), corMarca: cli?.corPrimaria, fotoUrl: `/api/foto-cliente?clienteId=${encodeURIComponent(p.clienteId || '')}` }
  })
  const criativos = pendentes.filter(p => p.etapa !== 'aprovacao_copy').map(paraCartaoAprovacao)
  const enviar = (corpo: CorpoDecisao) => postarDecisao(corpo)

  return (
    <div>
      <h2 style={{ margin: '0 0 16px', fontSize: 18, color: 'var(--v2-ink)' }}>{tr('dash.minhas-aprovacoes')}</h2>
      {pendentes.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 60, color: 'var(--v2-ink3)', background: 'var(--v2-surface)', borderRadius: 14, border: '1px solid var(--v2-rule)' }}>
          <p>{tr('dash.nenhuma-pendencia-aprovacao-mo')}</p>
        </div>
      ) : (
        <div style={{ maxWidth: 760 }}>
          {copies.length > 0 && <TabelaCopies posts={copies} enviar={enviar} onDecidido={() => onAtualizado()} />}
          {criativos.map(p => {
            const cli = clientes.find((c: any) => c.id === (p as any).clienteId)
            return (
              <CartaoCriativo key={p.id} post={p} enviar={enviar} onDecidido={() => onAtualizado()}
                handle={String(cli?.instagram || cli?.nome || (p as any).clienteNome || 'perfil').replace(/^@/, '')}
                fotoUrl={`/api/foto-cliente?clienteId=${encodeURIComponent((p as any).clienteId || '')}`} />
            )
          })}
        </div>
      )}
    </div>
  )
}

// Escolhe a melhor miniatura do post: thumbnail salva, capa de vídeo, imagem, ou a 1ª mídia
function capaDoPost(post: any): string {
  const ehVideo = (u: string) => /\.(mp4|mov|m4v)(\?|$)/i.test(u || '')
  if (post?.thumbnail) return post.thumbnail
  const caps = post?.capasVideo || {}
  for (const url of (post?.imagens || [])) { if (caps[url]) return caps[url] }
  const img = (post?.imagens || []).find((u: string) => !ehVideo(u))
  if (img) return img
  const anyCap = Object.values(caps)[0] as string | undefined
  if (anyCap) return anyCap
  return (post?.imagens || [])[0] || ''
}

// Selo da rede social (Instagram / Facebook) exibido no card
function RedeBadge({ rede }: { rede: 'instagram' | 'facebook' }) {
  const fb = rede === 'facebook'
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: 'rgba(0,0,0,0.6)', color: 'var(--v2-surface)', borderRadius: 999, padding: '2px 8px 2px 6px', fontSize: 9, fontWeight: 700 }}>
      <svg width="11" height="11" viewBox="0 0 24 24" fill="var(--v2-surface)">{fb
        ? <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
        : <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8z" />}</svg>
      {fb ? 'Facebook' : 'Instagram'}
    </span>
  )
}

// Converte uma data ISO para o formato aceito pelo input datetime-local (YYYY-MM-DDTHH:mm)
function paraDatetimeLocal(iso?: string) {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function emailValido(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
}

export default function DashboardPage() {
  return (
    <Suspense fallback={null}>
      <Dashboard />
    </Suspense>
  )
}

function Dashboard() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const searchParams = useSearchParams()
  const [posts, setPosts] = useState<Post[]>([])
  const [clientes, setClientes] = useState<Cliente[]>([])
  const area = useArea()
  const tr = useT()
  const { idioma } = useIdioma()
  // Título de grupo do menu pelo dicionário (lib/i18n) quando a chave existe; senão, o que veio.
  const tituloGrupo = (grupo: string, titulo: string) => (TEXTOS[`grupo.${grupo}`] ? traduz(`grupo.${grupo}`, idioma) : titulo)
  const [aba, setAbaRaw] = useState<'home' | 'posts' | 'planner' | 'calendario' | 'biblioteca' | 'clientes' | 'clientes-todos' | 'usuarios' | 'novo-post' | 'config' | 'analytics' | 'mensagens' | 'marca' | 'listening' | 'esteira' | 'studio' | 'fila' | 'agenda' | 'aprovacoes' | 'tarefas' | 'playbook' | 'minha-conta' | 'inbox' | 'campanhas' | 'candidaturas' | 'recrutamento' | 'rentabilidade' | 'modelos' | 'automacoes' | 'lista-pessoal' | 'carga' | 'crm' | 'agentes' | 'documentos' | 'conversao' | 'mapas' | 'solicitacoes' | 'reunioes' | 'frota' | 'viagens' | 'calendario-viagens' | 'reservas' | 'recebiveis' | 'procedimentos' | 'processos' | 'produtos' | 'vendas' | 'metas' | 'saude'>(() => {
    if (typeof window !== 'undefined') {
      const salva = sessionStorage.getItem('soma10_aba')
      if (salva === 'esteira') return 'studio' // Esteira removida — abre o Studio
      if (salva === 'producao') return 'studio' // aba Produção fundida no Studio
      if (salva === 'fila') return 'tarefas' // Fila de produção removida (dono, 29/11/2026)
      if (salva) return salva as any
    }
    return 'home'
  })
  // Guarda a aba de onde o editor (novo-post) foi aberto, p/ o "Voltar" retornar lá.
  const abaAntesComposer = useRef<typeof aba>('planner')
  // Espelho do que está no compositor AGORA (PostComposer > aoMudar). Ref, não
  // state: isto muda a cada tecla e não pode re-renderizar o dashboard inteiro.
  const composerValor = useRef<any>(null)
  const setAba = (a: typeof aba) => {
    if (a === 'novo-post' && aba !== 'novo-post') abaAntesComposer.current = aba
    setAbaRaw(a); if (typeof window !== 'undefined') sessionStorage.setItem('soma10_aba', a)
  }
  // Motion: re-dispara a entrada do conteúdo a cada troca de aba SEM remount
  // (key={aba} remontaria a árvore e perderia estado/dados das telas). O reflow
  // faz o navegador esquecer a animação anterior e reiniciá-la via classe.
  const abaAnimRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = abaAnimRef.current
    if (!el) return
    el.classList.remove('anim-aba')
    void el.offsetWidth
    el.classList.add('anim-aba')
  }, [aba])
  const [listeningData, setListeningData] = useState<any>(null)
  const [listeningLoading, setListeningLoading] = useState(false)
  // SUBIR EM MASSA (dono, 29/10/2026): vários posts de uma vez no Programador (components/SubirEmMassa).
  const [loteAberto, setLoteAberto] = useState(false)
  // 'fila' = Fila de programação (dono, 13/11/2026): o que a produção entregou para revisar e enviar.
  const [plannerView, setPlannerView] = useState<'lista' | 'calendario' | 'fila'>(() => { const v = typeof window !== 'undefined' ? sessionStorage.getItem('soma10_plannerView') : null; return v === 'calendario' || v === 'fila' ? v : 'lista' })
  // Tema (claro/escuro) — persistido no navegador, inicializa direto do localStorage
  const [tema, setTema] = useState<'claro' | 'escuro'>(() => {
    if (typeof window !== 'undefined') {
      const salvo = localStorage.getItem('soma10-tema')
      if (salvo === 'escuro') return 'escuro'
    }
    return 'claro'
  })
  // Tela de abertura com a regra do mês: uma vez por sessão do navegador.
  const [splash, setSplash] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false
    try { return sessionStorage.getItem('soma10_splash') !== '1' } catch { return false }
  })
  function alternarTema() {
    setTema(t => {
      const novo = t === 'claro' ? 'escuro' : 'claro'
      if (typeof window !== 'undefined') localStorage.setItem('soma10-tema', novo)
      return novo
    })
  }

  // Analytics
  const [analyticsClienteId, setAnalyticsClienteId] = useState('')
  const [analyticsDesde, setAnalyticsDesde] = useState(() => {
    const d = new Date(); d.setDate(d.getDate() - 30)
    return d.toISOString().slice(0, 10)
  })
  const [analyticsAte, setAnalyticsAte] = useState(() => new Date().toISOString().slice(0, 10))
  const [analyticsData, setAnalyticsData] = useState<any | null>(null)
  const [analyticsLoading, setAnalyticsLoading] = useState(false)
  const [analyticsErro, setAnalyticsErro] = useState('')
  const [exportandoPdf, setExportandoPdf] = useState(false)
  const [gerandoRelatorio, setGerandoRelatorio] = useState(false)
  const [relatorioEditor, setRelatorioEditor] = useState<any>(null)

  const [configAgencia, setConfigAgencia] = useState<ConfigAgencia>({ nomeAgencia: 'Soma10 Approval', corPrimaria: '#ffc00f', corSecundaria: '#111111' })
  const [salvandoConfig, setSalvandoConfig] = useState(false)
  // Hub de Configurações em abas
  // Volta garantida: quem veio do onboarding de um cliente vê a faixa "Voltar para o cliente".
  const [voltarCliente, setVoltarCliente] = useState<{ href: string; nome: string } | null>(null)
  useEffect(() => { try { const v = sessionStorage.getItem('soma10-voltar-cliente'); if (v) setVoltarCliente(JSON.parse(v)) } catch {} }, [])
  // Atalho vindo de outra tela (ex.: hub → "Editar fases e etapas"): abre direto na aba pedida, uma vez.
  const [abaConfig, setAbaConfig] = useState<'geral' | 'operacional' | 'notificacoes' | 'integracoes' | 'permissoes' | 'sistema' | 'regras' | 'onboarding'>(() => {
    if (typeof window === 'undefined') return 'geral'
    try { const s = sessionStorage.getItem('soma10_abaConfig'); if (s) { sessionStorage.removeItem('soma10_abaConfig'); if (s === 'onboarding' || s === 'regras' || s === 'geral' || s === 'operacional' || s === 'notificacoes' || s === 'integracoes' || s === 'permissoes' || s === 'sistema') return s } } catch {}
    return 'geral'
  })
  const [resyncFotos, setResyncFotos] = useState(false)
  async function ressincronizarFotos() {
    if (!(await confirmar(tr('dash.dlg-resync-fotos'), { titulo: tr('dash.tit-resync-fotos'), okLabel: tr('dash.ok-resync') }))) return
    setResyncFotos(true)
    const r = await fetch('/api/clientes/resync-fotos', { method: 'POST' }).then(x => x.json()).catch(() => null)
    setResyncFotos(false)
    if (r?.ok) {
      toast(tr('dash.fotos-atualizadas', { n: r.atualizados }) + (r.falhas ? tr('dash.falhas-extra', { n: r.falhas }) : '') + '.', 'sucesso')
      fetch('/api/clientes').then(x => x.json()).then(d => { if (Array.isArray(d)) setClientes(d) }).catch(() => {})
    } else toast(r?.error || 'Falha ao re-sincronizar.', 'erro')
  }
  const [configMsg, setConfigMsg] = useState('')
  const [enviandoLogoAgencia, setEnviandoLogoAgencia] = useState(false)
  const [saldoIA, setSaldoIA] = useState<{ saldo: number; limite: number; alertado?: boolean }>({ saldo: 0, limite: 1 })
  const [salvandoSaldoIA, setSalvandoSaldoIA] = useState(false)
  const [saldoIAMsg, setSaldoIAMsg] = useState('')
  const [editandoCliente, setEditandoCliente] = useState<string | null>(null)
  const [edicaoCliente, setEdicaoCliente] = useState<Partial<Cliente>>({})
  const [enviandoLogoCliente, setEnviandoLogoCliente] = useState(false)
  const [fotoClienteId, setFotoClienteId] = useState<string | null>(null)
  const [brandForm, setBrandForm] = useState<any>({})
  const [salvandoBrand, setSalvandoBrand] = useState(false)
  const [brandMsg, setBrandMsg] = useState('')
  const [enviandoDoc, setEnviandoDoc] = useState(false)
  const [gerandoDocIA, setGerandoDocIA] = useState(false)
  const [docIAMsg, setDocIAMsg] = useState('')
  // O documento como está sendo escrito pela IA, antes de virar o salvo.
  const [docIAPreview, setDocIAPreview] = useState('')
  const [brandModo, setBrandModo] = useState<'card' | 'editar' | 'ver'>('editar')
  const [editandoUsuario, setEditandoUsuario] = useState<string | null>(null)
  const [edicaoUsuario, setEdicaoUsuario] = useState<{ nome: string; role: string; novaSenha: string; cargo: string; foto: string; custoHora?: number; salarioFixo?: number; valorPorProjeto?: number; qtdProjetos?: number }>({ nome: '', role: 'gerente', novaSenha: '', cargo: '', foto: '' })
  const [bibBusca, setBibBusca] = useState('')
  // Cliente e status do Planner PERSISTEM ao atualizar (mesma aba/mesmo cliente).
  const [bibCliente, setBibCliente] = useState(() => (typeof window !== 'undefined' && sessionStorage.getItem('soma10_bibCliente')) || '')
  const [bibStatus, setBibStatus] = useState(() => (typeof window !== 'undefined' && sessionStorage.getItem('soma10_bibStatus')) || '')
  useEffect(() => { if (typeof window !== 'undefined') sessionStorage.setItem('soma10_plannerView', plannerView) }, [plannerView])
  useEffect(() => { if (typeof window !== 'undefined') sessionStorage.setItem('soma10_bibCliente', bibCliente) }, [bibCliente])
  // Filtro de cliente guarda o ID (P4, 03/12): pelo nome, renomear o cliente escondia os posts
  // antigos. Valor antigo (nome) guardado na sessão vira o ID quando a lista de clientes chega.
  useEffect(() => {
    if (!bibCliente || !clientes.length || clientes.some(c => c.id === bibCliente)) return
    const porNome = clientes.find(c => c.nome === bibCliente)
    if (porNome) setBibCliente(porNome.id)
  }, [bibCliente, clientes])
  const doClienteFiltrado = (p: any) => !!p && (p.clienteId === bibCliente || (!p.clienteId && p.clienteNome === bibCliente))
  useEffect(() => { if (typeof window !== 'undefined') sessionStorage.setItem('soma10_bibStatus', bibStatus) }, [bibStatus])
  const [bibSelecionados, setBibSelecionados] = useState<string[]>([])
  const [avisoFalhaOculto, setAvisoFalhaOculto] = useState(false)
  const [postPreview, setPostPreview] = useState<Post | null>(null)
  const [progImagem, setProgImagem] = useState<number | null>(null)
  const [postPreviewSlide, setPostPreviewSlide] = useState(0)
  const [postLegendaExpandida, setPostLegendaExpandida] = useState(false)
  useEffect(() => { setPostPreviewSlide(0); setPostLegendaExpandida(false) }, [postPreview])
  const [verComoClienteId, setVerComoClienteIdRaw] = useState(() => (typeof window !== 'undefined' ? sessionStorage.getItem('soma10_clienteId') || '' : ''))
  const setVerComoClienteId = (id: string) => { setVerComoClienteIdRaw(id); if (typeof window !== 'undefined') sessionStorage.setItem('soma10_clienteId', id) }
  // Varejo (telefonia): loja em foco no seletor lateral. '' = Todas (rede/consolidado).
  const [verComoLojaId, setVerComoLojaIdRaw] = useState(() => (typeof window !== 'undefined' ? sessionStorage.getItem('soma10_lojaId') || '' : ''))
  const setVerComoLojaId = (id: string) => { setVerComoLojaIdRaw(id); if (typeof window !== 'undefined') { if (id) sessionStorage.setItem('soma10_lojaId', id); else sessionStorage.removeItem('soma10_lojaId') } }
  // "Visualizar como" um PAPEL (admin prevê a visão de um colaborador gerente/usuário)
  const [verComoPapel, setVerComoPapelRaw] = useState<'' | 'gerente' | 'usuario'>(() => (typeof window !== 'undefined' ? (sessionStorage.getItem('soma10_verComoPapel') as any) || '' : ''))
  const setVerComoPapel = (p: '' | 'gerente' | 'usuario') => { setVerComoPapelRaw(p); if (typeof window !== 'undefined') sessionStorage.setItem('soma10_verComoPapel', p) }
  const [buscaCliente, setBuscaCliente] = useState('')
  const [clientesAberto, setClientesAberto] = useState(false)
  const [composerPrefill, setComposerPrefill] = useState<any>(null)
  const [composerKey, setComposerKey] = useState(0)
  // P5/D6 (03/12): "Voltar" no Novo post guarda rascunho sozinho; ao abrir de novo, oferecemos
  // continuar esse rascunho em vez de a equipe refazer o post e ficar com os dois.
  const [rascunhoRecente, setRascunhoRecente] = useState<RascunhoRecente | null>(() => {
    try { return JSON.parse(sessionStorage.getItem('soma10_rascunhoRecente') || 'null') } catch { return null }
  })
  function guardarRascunhoRecente(r: RascunhoRecente | null) {
    setRascunhoRecente(r)
    try { if (r) sessionStorage.setItem('soma10_rascunhoRecente', JSON.stringify(r)); else sessionStorage.removeItem('soma10_rascunhoRecente') } catch {}
  }
  const [criandoPost, setCriandoPost] = useState(false)
  const [salvandoRascunho, setSalvandoRascunho] = useState(false)
  const [rascunhoMsg, setRascunhoMsg] = useState('')
  const [linkAprovModal, setLinkAprovModal] = useState<{ url: string; cliente: string } | null>(null) // compartilhar link ao enviar p/ aprovação
  const [editandoPostId, setEditandoPostId] = useState<string | null>(null)
  const [visualizacaoPosts, setVisualizacaoPosts] = useState<'lista' | 'calendario' | 'fluxo'>('lista')
  const [tarefaAbrirId, setTarefaAbrirId] = useState<string | null>(null)
  const [mostrarFormCliente, setMostrarFormCliente] = useState(false)
  // #7 — tela de Clientes: visao lista/blocos + expandir detalhes ao clicar
  const [clientesView, setClientesView] = useState<'lista' | 'blocos'>(() => (typeof window !== 'undefined' && localStorage.getItem('clientesView') === 'blocos') ? 'blocos' : 'lista')
  const [clienteAberto, setClienteAberto] = useState<string | null>(null)
  const [clienteBusca, setClienteBusca] = useState('')
  const [clienteFiltro, setClienteFiltro] = useState<'todos' | 'renovar' | 'sem_conexao' | 'com_addon' | 'suspenso' | 'arquivado'>('todos')
  const [clientesArquivados, setClientesArquivados] = useState<Cliente[]>([])
  useEffect(() => {
    if (clienteFiltro !== 'arquivado') return
    fetch('/api/clientes?arquivados=1').then(r => r.json()).then(d => setClientesArquivados(Array.isArray(d) ? d : [])).catch(() => {})
  }, [clienteFiltro])
  const [stripeOn, setStripeOn] = useState(false)
  useEffect(() => { fetch('/api/stripe/cobrar').then(r => r.json()).then(d => setStripeOn(!!d?.configurado)).catch(() => {}) }, [])
  const [novoCliente, setNovoCliente] = useState<{ nome: string; instagram: string; loginEmail: string; logo?: string; corPrimaria?: string; corSecundaria?: string; tipo?: string; entregaveis?: string[]; postsMensais?: number; contratoValor?: number; contratoInicio?: string; contratoRenovacao?: string; contratoCiclo?: string; receitasAvulsas?: { id: string; mes: string; valor: number; descricao?: string }[] }>({ nome: '', instagram: '', loginEmail: '', corPrimaria: '#ffc00f', corSecundaria: '#111111', tipo: 'cliente', entregaveis: [], postsMensais: 12, receitasAvulsas: [] })
  const [enviandoLogoNovoCliente, setEnviandoLogoNovoCliente] = useState(false)
  const [credenciaisGeradas, setCredenciaisGeradas] = useState<{ nome: string; email: string; senha: string } | null>(null)
  const [erroCliente, setErroCliente] = useState('')
  const [novoUsuario, setNovoUsuario] = useState({ nome: '', email: '', senha: '', role: 'gerente', cargo: '', custoHora: 0, salarioFixo: 0, valorPorProjeto: 0, qtdProjetos: 0 })
  // Resumo semanal do cliente (WhatsApp + e-mail)
  const [resumoCliente, setResumoCliente] = useState<string | null>(null)
  const [resumoTexto, setResumoTexto] = useState('')
  const [resumoInfo, setResumoInfo] = useState<{ publicados: number; aguardando: number; proximos: number; emailCliente: string } | null>(null)
  const [resumoCarregando, setResumoCarregando] = useState(false)
  const [enviandoResumo, setEnviandoResumo] = useState(false)
  const [resumoMsg, setResumoMsg] = useState('')
  // Predefinicoes (templates) do resumo semanal
  type ResumoPreset = { id: string; nome: string; intro: string; fechamento: string }
  const [resumoTemplates, setResumoTemplates] = useState<ResumoPreset[]>([])
  const [resumoTemplateId, setResumoTemplateId] = useState('')
  const [gerirPresets, setGerirPresets] = useState(false)
  const [salvandoPresets, setSalvandoPresets] = useState(false)
  async function gerarResumoTexto(clienteId: string, templateId: string) {
    setResumoCarregando(true); setResumoMsg('')
    const q = `clienteId=${clienteId}${templateId ? `&templateId=${templateId}` : ''}`
    const r = await fetch(`/api/resumo-semanal?${q}`).then(x => x.json()).catch(() => null)
    setResumoCarregando(false)
    if (r?.texto !== undefined) { setResumoTexto(r.texto); setResumoInfo({ publicados: r.publicados, aguardando: r.aguardando, proximos: r.proximos, emailCliente: r.emailCliente || '' }) }
    else setResumoMsg(tr('dash.falha-resumo'))
  }
  async function abrirResumo(clienteId: string) {
    setResumoCliente(clienteId); setResumoTexto(''); setResumoInfo(null); setResumoMsg('')
    fetch('/api/resumo-templates').then(r => r.json()).then(d => setResumoTemplates(Array.isArray(d) ? d : [])).catch(() => {})
    gerarResumoTexto(clienteId, resumoTemplateId)
  }
  function aplicarTemplateResumo(id: string) {
    setResumoTemplateId(id)
    if (resumoCliente) gerarResumoTexto(resumoCliente, id)
  }
  async function salvarPresetsResumo() {
    setSalvandoPresets(true)
    const r = await fetch('/api/resumo-templates', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ templates: resumoTemplates }) }).then(x => x.json()).catch(() => null)
    setSalvandoPresets(false)
    if (r?.ok) { setResumoTemplates(r.templates); setResumoMsg(tr('dash.predefinicoes-salvas')) }
    else setResumoMsg(tr('dash.falha-salvar-predef'))
  }
  async function enviarResumoEmail() {
    if (!resumoCliente || enviandoResumo) return
    setEnviandoResumo(true); setResumoMsg('')
    const r = await fetch('/api/resumo-semanal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clienteId: resumoCliente, templateId: resumoTemplateId || undefined }) }).then(x => x.json()).catch(() => null)
    setEnviandoResumo(false)
    setResumoMsg(r?.ok ? 'Resumo enviado por e-mail ao cliente!' : (r?.error || 'Falha ao enviar e-mail.'))
  }
  // Lançamento de cobrança avulsa/modular no form de cliente
  const [avMes, setAvMes] = useState(`${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`)
  const [avValor, setAvValor] = useState('')
  const [avDesc, setAvDesc] = useState('')
  const [mostrarFormUsuario, setMostrarFormUsuario] = useState(false)
  const [verSenhaNovo, setVerSenhaNovo] = useState(false)
  const [verSenhaEdicao, setVerSenhaEdicao] = useState(false)
  const [erroUsuario, setErroUsuario] = useState('')
  const [usuarios, setUsuarios] = useState<any[]>([])
  const [permPapel, setPermPapel] = useState<Record<string, Record<string, boolean>>>({})
  const [permGranular, setPermGranular] = useState<any>({})
  // Perfil da instância (clinica/gestao/null=agência) — adapta home, CRM e Agenda
  const [perfilInstancia, setPerfilInstancia] = useState<string | null>(null)
  // `null` acima vale tanto "agência" quanto "ainda não chegou": quem precisa
  // separar os dois (a Agenda do Comercial, lib/abasComercial) olha este.
  const [perfilLido, setPerfilLido] = useState(false)
  const perfilClinica = perfilInstancia === 'clinica'
  const perfilTurismo = perfilInstancia === 'turismo'
  const perfilCidadania = perfilInstancia === 'cidadania'
  const perfilTelefonia = perfilInstancia === 'telefonia'
  // Lojas do varejo (perfil telefonia) — usadas no form de colaborador para
  // vincular o operador a uma unidade (isolamento; ver lib/escopoLoja).
  const [lojasTel, setLojasTel] = useState<{ id: string; nome: string; evolutionInstance?: string }[]>([])
  const [waLojaAberta, setWaLojaAberta] = useState('') // conexão WhatsApp: uma loja por vez (acordeão)
  useEffect(() => { if (perfilTelefonia) fetch('/api/lojas').then(r => r.json()).then(d => setLojasTel(Array.isArray(d) ? d : [])).catch(() => {}) }, [perfilTelefonia])
  // "Criar vendedor dentro da sub-account": ao abrir o cadastro com uma loja focada
  // no seletor lateral, a loja do colaborador já vem pré-selecionada (telefonia).
  useEffect(() => { if (perfilTelefonia && mostrarFormUsuario && verComoLojaId && !(novoUsuario as any).lojaId) setNovoUsuario(p => ({ ...p, lojaId: verComoLojaId } as any)) }, [mostrarFormUsuario, perfilTelefonia, verComoLojaId])
  const ocultas = abasOcultas(perfilInstancia)
  const [chatNaoLidas, setChatNaoLidas] = useState(0)
  const [configAberto, setConfigAberto] = useState(true)
  const [perfilAberto, setPerfilAberto] = useState(false)
  const [meuPerfil, setMeuPerfil] = useState<any>(null)
  const [perfilSalvando, setPerfilSalvando] = useState(false)
  const [perfilMsg, setPerfilMsg] = useState('')
  const [linkGerado, setLinkGerado] = useState('')
  const [codigoGerado, setCodigoGerado] = useState('')
  // Conexão manual por ID
  // OAuth Meta
  const [metaPages, setMetaPages] = useState<MetaPage[]>([])
  const [vinculos, setVinculos] = useState<Record<string, string>>({}) // pageId -> clienteId
  const [vinculando, setVinculando] = useState(false)
  const [metaErro, setMetaErro] = useState('')
  const [metaClienteAlvo, setMetaClienteAlvo] = useState('')
  const [metaComoNova, setMetaComoNova] = useState(false) // OAuth voltou pedindo perfil ADICIONAL
  const [vinculandoPagina, setVinculandoPagina] = useState('')
  const [conectarRedesCliente, setConectarRedesCliente] = useState<string | null>(null)
  const [conectarComoNova, setConectarComoNova] = useState(false) // abrir a conexão em modo "perfil adicional"
  // Notificações
  const [notificacoes, setNotificacoes] = useState<any[]>([])
  const [inboxAberto, setInboxAberto] = useState(false)
  // Biblioteca = arquivo: carrega o histórico COMPLETO (sem a janela de 120 dias) uma vez
  const histCarregadoRef = useRef(false)
  useEffect(() => {
    if (aba === 'biblioteca' && !histCarregadoRef.current && status === 'authenticated' && (session?.user as any)?.role !== 'cliente') {
      histCarregadoRef.current = true
      fetch('/api/posts?tudo=1').then(r => r.json()).then(d => { if (Array.isArray(d)) setPosts(d) }).catch(() => {})
    }
  }, [aba, status])
  // Sidebar recolhida (rail só com ícones) — preferência lembrada entre sessões
  const [recolhida, setRecolhida] = useState(false)
  // Largura do cluster flutuante do topo-direito: a barra "Próximas tarefas" ocupa a faixa do
  // topo ENTRE o menu e o cluster, sem passar por baixo dele (admin tem o "ver como", é mais largo).
  // Ref de CALLBACK: o cluster só aparece depois da sessão carregar (o painel devolve o splash antes).
  const [clusterTopoLarg, setClusterTopoLarg] = useState(420)
  const roClusterTopo = useRef<ResizeObserver | null>(null)
  const clusterTopoRef = useCallback((el: HTMLDivElement | null) => {
    roClusterTopo.current?.disconnect()
    roClusterTopo.current = null
    if (!el) return
    setClusterTopoLarg(el.offsetWidth)
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setClusterTopoLarg(el.offsetWidth))
    ro.observe(el)
    roClusterTopo.current = ro
  }, [])
  useEffect(() => { try { setRecolhida(localStorage.getItem('sidebarRecolhida') === '1') } catch {} }, [])
  function alternarRecolhida() { setRecolhida(v => { const n = !v; try { localStorage.setItem('sidebarRecolhida', n ? '1' : '0') } catch {}; return n }) }
  // Responsivo: no celular a sidebar vira drawer (menu hamburguer)
  const [mobile, setMobile] = useState(false)
  const [menuMobile, setMenuMobile] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)')
    const apply = () => setMobile(mq.matches)
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [])
  // No mobile o drawer mostra o menu completo (nao o rail recolhido)
  useEffect(() => { if (mobile && recolhida) setRecolhida(false) }, [mobile, recolhida])
  // Fecha o drawer ao trocar de aba
  useEffect(() => { setMenuMobile(false) }, [aba])
  // Tema no <html>: os tokens --v2-* vivem em :root[data-theme] (globals.css), então
  // modais em portal (fora da raiz do painel) e o body inteiro acompanham o tema.
  useEffect(() => {
    if (typeof document === 'undefined') return
    document.documentElement.setAttribute('data-theme', tema === 'escuro' ? 'dark' : 'light')
    document.body.style.background = tema === 'escuro' ? '#0F0E0A' : '#F5F4EF'
  }, [tema])
  // Notificação aberta em modal (sem sair do Inbox)
  const [notifAberta, setNotifAberta] = useState<any | null>(null)
  // Tarefa aberta em modal a partir de uma notificação (sobreposto, sem trocar de aba)
  const [tarefaNotif, setTarefaNotif] = useState<any | null>(null)
  const [carregandoTarefaNotif, setCarregandoTarefaNotif] = useState(false)
  // Busca a tarefa pelo id e abre o modal por cima da tela atual (mantém o usuário nas notificações)
  // Telas dentro do painel (Estúdio, barra do topo) abrem a tarefa por aqui, sem trocar de URL.
  useEffect(() => { registrarAbridorDeTarefa(id => { abrirTarefaPorId(id) }); return () => registrarAbridorDeTarefa(null) }, [])
  async function abrirTarefaPorId(id: string) {
    setNotifAberta(null); setInboxAberto(false)
    setCarregandoTarefaNotif(true)
    const lista = await fetch('/api/tarefas').then(r => r.json()).catch(() => [])
    setCarregandoTarefaNotif(false)
    const t = Array.isArray(lista) ? lista.find((x: any) => x.id === id) : null
    if (t) setTarefaNotif(t)
    else setAba('tarefas' as any) // fallback: tarefa não encontrada (talvez excluída)
  }
  // Abre o item relacionado a uma notificação (tarefa/post/mensagem) — usado pelo Inbox e pelo sino
  function abrirItemNotificacao(n: any) {
    setNotifAberta(null)
    if (n.tarefaId) { abrirTarefaPorId(n.tarefaId); return }
    if (n.postId) { const p = posts.find((x: any) => x.id === n.postId); if (p) { setPostPreview(p); return } }
    if (n.tipo?.startsWith('tarefa_')) { setAba('tarefas' as any); return }
    if (n.tipo === 'mensagem_privada') { setAba('mensagens' as any); return }
  }

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/login')
  }, [status])

  useEffect(() => {
    if (status !== 'authenticated') return
    const role = (session?.user as any)?.role
    const fetches: Promise<void>[] = [
      fetch('/api/clientes').then(r => r.json()).then(setClientes),
    ]
    // Vendas nao acessa a operacao: nao carrega posts da equipe
    if (role !== 'vendas') {
      fetches.push(fetch('/api/posts').then(r => r.json()).then(definirPostsDaRede))
    }
    if (role === 'admin' || role === 'gerente') {
      fetches.push(fetch('/api/usuarios').then(r => r.json()).then(setUsuarios).catch(() => {}))
    } else if (role === 'vendas' || role === 'usuario') {
      // Roster seguro (sem folha) para o dropdown de dono no CRM
      fetches.push(fetch('/api/equipe').then(r => r.json()).then(setUsuarios).catch(() => {}))
    }
    // Permissões por papel: admin (edita), gerente e usuario (gateiam o menu)
    if (role === 'admin' || role === 'gerente' || role === 'usuario') {
      fetches.push(fetch('/api/permissoes-papel').then(r => r.json()).then(d => { if (d && !d.error) setPermPapel(d) }).catch(() => {}))
      fetches.push(fetch('/api/permissoes-granular').then(r => r.json()).then(d => { if (d && !d.error) setPermGranular(d) }).catch(() => {}))
    }
    if (role !== 'cliente') {
      fetches.push(fetch('/api/perfil-instancia').then(r => r.json()).then(d => { if (d && !d.error) setPerfilInstancia(d.perfil || null) }).catch(() => {}).finally(() => setPerfilLido(true)))
    }
    if (role === 'admin') {
      fetches.push(fetch('/api/config').then(r => r.json()).then(setConfigAgencia))
      fetches.push(fetch('/api/anthropic-saldo').then(r => r.json()).then(d => { if (d && typeof d.saldo === 'number') setSaldoIA(d) }).catch(() => {}))
    }
    Promise.all(fetches).catch(() => {})
  }, [status])

  // Brand Board: ao trocar de cliente, recarrega os dados DAQUELE cliente (evita
  // misturar o documento/identidade de um cliente com outro) e define o modo.
  useEffect(() => {
    setBrandForm({}) // limpa imediatamente ao trocar de cliente (nunca mostra dado do anterior)
    if (!verComoClienteId) return
    const alvo = verComoClienteId
    let cancelado = false
    // Le SEMPRE do endpoint por id (direto do Redis, sem cache). So aceita se for EXATAMENTE este cliente.
    fetch(`/api/clientes?id=${alvo}`).then(r => r.json()).then((c: any) => {
      if (cancelado || !c || c.error || c.id !== alvo) return
      setBrandForm({
        segmento: c.segmento || '', palavrasChave: c.palavrasChave || '', descricao: c.descricao || '',
        publicoAlvo: c.publicoAlvo || '', tomDeVoz: c.tomDeVoz || '', preferencias: c.preferencias || '',
        documentos: c.documentos || [], documentoMarca: c.documentoMarca || '', documentoMarcaGeradoEm: c.documentoMarcaGeradoEm || '',
      })
      const tem = !!(c.segmento || c.palavrasChave || c.descricao || c.publicoAlvo || c.tomDeVoz || c.preferencias)
      setBrandModo(tem ? 'card' : 'editar')
    }).catch(() => {})
    return () => { cancelado = true }
  }, [verComoClienteId])

  // Notificacoes: carrega lista completa uma vez, depois poll so a contagem
  useEffect(() => {
    if (status !== 'authenticated') return
    fetch('/api/notificacoes').then(r => r.json()).then(d => setNotificacoes(Array.isArray(d) ? d : []))
    if ((session?.user as any)?.role !== 'cliente') {
      fetch('/api/mensagens?naoLidas=true').then(r => r.json()).then(d => setChatNaoLidas(d?.naoLidas || 0)).catch(() => {})
    }
    const intervalo = setInterval(() => {
      fetch('/api/notificacoes?contagem=true').then(r => r.json()).then(d => {
        if (d?.naoLidas > 0 && notificacoes.every(n => n.lida)) {
          fetch('/api/notificacoes').then(r => r.json()).then(nd => setNotificacoes(Array.isArray(nd) ? nd : []))
        }
      }).catch(() => {})
      if ((session?.user as any)?.role !== 'cliente') {
        fetch('/api/mensagens?naoLidas=true').then(r => r.json()).then(d => setChatNaoLidas(d?.naoLidas || 0)).catch(() => {})
      }
    }, 30000)
    return () => clearInterval(intervalo)
  }, [status]) // eslint-disable-line react-hooks/exhaustive-deps

  async function marcarNotificacaoLida(id: string) {
    setNotificacoes(ns => ns.map(n => n.id === id ? { ...n, lida: true } : n))
    await fetch('/api/notificacoes', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
  }

  async function marcarTodasNotificacoesLidas() {
    setNotificacoes(ns => ns.map(n => ({ ...n, lida: true })))
    await fetch('/api/notificacoes', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ todasComoLidas: true }) })
  }

  async function excluirNotificacao(id: string) {
    setNotificacoes(ns => ns.filter(n => n.id !== id))
    await fetch('/api/notificacoes', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
  }

  async function limparNotificacoes() {
    setNotificacoes([])
    await fetch('/api/notificacoes', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ todas: true }) })
  }

  // Carrega o Social Listening ao abrir a aba (uma vez por cliente)
  useEffect(() => {
    if (aba === 'listening' && verComoClienteId) carregarListening()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aba, verComoClienteId])

  // Ler páginas do cookie após OAuth
  useEffect(() => {
    const pagesId = searchParams.get('meta_pages')
    const erro = searchParams.get('meta_error')
    // /dashboard?tarefa=ID — a barra "Próximas tarefas" fora do painel (Equipe, hub do cliente) abre por aqui.
    const tarefaLink = searchParams.get('tarefa')
    if (tarefaLink) abrirTarefaPorId(tarefaLink)
    if (pagesId) {
      setAba('clientes')
      setMetaClienteAlvo(searchParams.get('meta_cliente') || '')
      setMetaComoNova(searchParams.get('meta_nova') === '1')
      fetch(`/api/meta/pages?id=${encodeURIComponent(pagesId)}`)
        .then(r => r.json())
        .then(pages => { if (Array.isArray(pages)) setMetaPages(pages) })
        .catch(() => {})
    }
    if (erro) {
      setAba('clientes')
      const erros: Record<string, string> = {
        acesso_negado: tr('dash.acesso-negado'),
        token_falhou: tr('dash.falha-token'),
        sem_paginas: tr('dash.sem-pagina-facebook'),
        sem_conta_ig: tr('dash.falha-conta-instagram'),
        ig_nao_configurado: tr('dash.instagram-nao-configurado'),
        erro_interno: tr('dash.erro-interno'),
      }
      setMetaErro(erros[erro] || tr('dash.erro-desconhecido-ponto'))
    }
    // YOUTUBE — volta do consentimento do Google (lib/youtube).
    const ytOk = searchParams.get('youtube_ok')
    const ytErro = searchParams.get('youtube_erro')
    if (ytOk) {
      setAba('clientes')
      fetch('/api/clientes').then(x => x.json()).then(d => { if (Array.isArray(d)) setClientes(d) }).catch(() => {})
      toast(tr('dash.youtube-conectado', { canal: ytOk === '1' ? '' : ytOk }).trim(), 'sucesso')
    }
    if (ytErro) {
      setAba('clientes')
      const errosYt: Record<string, string> = {
        sem_credenciais: tr('dash.youtube-sem-credenciais'),
        cancelado: tr('dash.acesso-negado'),
        sem_refresh: tr('dash.youtube-sem-refresh'),
        sem_canal: tr('dash.youtube-sem-canal'),
        sem_permissao: tr('dash.erro-interno'),
      }
      toast(errosYt[ytErro] || tr('dash.youtube-falhou', { erro: ytErro }), 'erro')
    }
    // Consome os params UMA vez. Sem isto a URL segue com ?meta_pages/?meta_error
    // e todo refresh re-dispara este efeito, jogando de volta em Clientes.
    if ((pagesId || erro || ytOk || ytErro || tarefaLink) && typeof window !== 'undefined') {
      window.history.replaceState({}, '', '/dashboard')
    }
  }, [searchParams])

  const role = (session?.user as any)?.role
  // Seletor de loja (telefonia): só admin e gestor-da-rede (gerente sem loja fixa) trocam;
  // operador vinculado a uma loja não tem seletor (fica selado — ver lib/escopoLoja).
  const meuLojaId = (session?.user as any)?.lojaId as string | undefined
  const podeTrocarLoja = perfilTelefonia && (role === 'admin' || (role === 'gerente' && !meuLojaId))
  // Isolamento dos COLABORADORES por loja (telefonia): recarrega o roster escopado
  // pela loja focada — os dropdowns de vendedor/responsável só mostram a equipe da
  // loja. Admin/gestor em "Todas" veem o compilado.
  useEffect(() => {
    if (!perfilTelefonia) return
    const url = (role === 'admin' || role === 'gerente') ? '/api/usuarios' : '/api/equipe'
    fetch(`${url}?lojaId=${encodeURIComponent(verComoLojaId)}`).then(r => r.json()).then(d => { if (Array.isArray(d)) setUsuarios(d) }).catch(() => {})
  }, [perfilTelefonia, verComoLojaId, role])
  const clienteEmVisualizacao = clientes.find(c => c.id === verComoClienteId)
  // Regra e histórico das regressões: lib/plannerFiltro.ts (com testes).
  const postsPlanner = posts.filter(p => apareceNoPlanner(p as any))
  const postsView = verComoClienteId ? postsPlanner.filter(p => p.clienteId === verComoClienteId) : postsPlanner

  // Cliente logado: trava na visao dele, aba padrao aprovacoes
  const ehCliente = role === 'cliente'
  useEffect(() => {
    if (ehCliente && (session?.user as any)?.clienteId) {
      setVerComoClienteId((session?.user as any).clienteId)
      setAba('aprovacoes')
    }
  }, [ehCliente, session])

  // Vendas: papel isolado da operacao. So acessa CRM, Meu dia, Personal list,
  // Mensagens (direct) e a propria conta. Qualquer outra aba cai no CRM.
  // Na CLINICA o Comercial tambem marca consulta: a Agenda entra (dono, 15/11).
  // A regra mora em lib/abasComercial, com teste.
  const ehVendas = role === 'vendas'
  useEffect(() => {
    if (ehVendas && comercialVoltaAoCrm(aba, perfilInstancia, perfilLido)) setAba('crm')
  }, [ehVendas, aba, perfilInstancia, perfilLido])

  // Preview de papel (só admin): a NAV e as permissões passam a refletir o papel
  // escolhido; as capacidades reais do admin continuam (é só uma prévia visual).
  const previewPapel = role === 'admin' && !!verComoPapel
  const roleView = previewPapel ? verComoPapel : role
  // Permissões por papel/usuário com 3 níveis (Ver/Editar/Excluir). Admin=tudo, Financeiro só admin.
  const minhasPermissoes = previewPapel ? undefined : ((session?.user as any)?.permissoes || {})
  const podeNivelDash = (grupo: string, nivel: 'ver' | 'editar' | 'excluir' = 'ver') =>
    podeNivel(roleView, grupo as any, nivel, minhasPermissoes, permPapel as any)
  const podeGrupo = (grupo: string) => podeNivelDash(grupo, 'ver')
  // Permissões DETALHADAS (por aba + por ação) — camada adicional ao módulo.
  const minhaGranular = previewPapel ? undefined : (session?.user as any)?.permissoesGranular
  const podeAbaDash = (aba: string) => podeAbaGranular(roleView, aba, minhaGranular, permGranular)
  const podeAcaoDash = (acao: any) => podeAcaoGranular(roleView, acao, minhaGranular, permGranular)

  // Matriz de níveis reutilizável. contexto 'usuario' edita o override do usuário;
  // 'papel' edita a config do papel (permPapel).
  function matrizNiveis(r: string, perm: any, onChange: (p: any) => void, contexto: 'usuario' | 'papel', titulo: string) {
    if (r !== 'gerente' && r !== 'usuario') return null
    const efetivo = (g: string, n: 'ver' | 'editar' | 'excluir') =>
      contexto === 'usuario' ? podeNivel(r, g as any, n, perm, permPapel as any) : podeNivel(r, g as any, n, undefined, { [r]: perm } as any)
    const setNivel = (g: string, n: 'ver' | 'editar' | 'excluir', valor: boolean) =>
      onChange({ ...(perm || {}), [g]: { ...normalizaNivel(perm?.[g]), [n]: valor } })
    return (
      <div style={{ width: '100%', marginTop: 4, background: 'var(--v2-surface1)', borderRadius: 10, padding: 12 }}>
        <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{titulo}</label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', rowGap: 6, columnGap: 12, alignItems: 'center' }}>
          <span />
          <div style={{ display: 'flex', gap: 6 }}>{PERM_NIVEIS.map(n => <span key={n.chave} style={{ width: 52, textAlign: 'center', fontSize: 10, fontWeight: 700, color: 'var(--v2-ink3)' }}>{n.label}</span>)}</div>
          {gruposDoPerfil(perfilInstancia).map(g => (
            <div key={g.chave} style={{ display: 'contents' }}>
              <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--v2-ink)' }}>{g.label}</span>
              <div style={{ display: 'flex', gap: 6 }}>
                {PERM_NIVEIS.map(n => {
                  const on = efetivo(g.chave, n.chave)
                  return (
                    <button key={n.chave} type="button" onClick={() => setNivel(g.chave, n.chave, !on)}
                      style={{ width: 52, height: 28, borderRadius: 7, border: on ? '1.5px solid var(--v2-ok)' : '1.5px solid var(--v2-rule)', background: on ? 'var(--v2-ok)' : 'var(--v2-surface)', color: on ? 'var(--v2-surface)' : 'var(--v2-ink3)', fontSize: 12, fontWeight: 800, cursor: 'pointer' }}>{on ? '✓' : '—'}</button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
        <p style={{ margin: '8px 0 0', fontSize: 10.5, color: 'var(--v2-ink3)' }}>Começa no padrão do papel; ajuste clicando. O Financeiro é exclusivo do admin.</p>
      </div>
    )
  }
  // Usado nos forms de criar/editar usuário (override do próprio usuário)
  const renderPermissoes = (r: string, perm: any, onChange: (p: any) => void) => matrizNiveis(r, perm, onChange, 'usuario', tr('dash.permissoes-usuario'))

  // Override DETALHADO por usuário (por aba + por ação). Começa no padrão do papel
  // (config:permissoesGranular) e o admin refina só o que quiser deste usuário.
  // `escopo` muda só o rodapé: 'usuario' = ajuste individual no cadastro;
  // 'papel' = padrão do papel (Configurações → Funcionalidades por papel).
  function renderGranular(r: string, perm: any, onChange: (p: any) => void, escopo: 'usuario' | 'papel' = 'usuario') {
    if (r !== 'gerente' && r !== 'usuario') return null
    const g: any = perm || {}
    const setAba = (aba: string, valor: boolean) => onChange({ ...g, abas: { ...(g.abas || {}), [aba]: valor } })
    const setAcao = (acao: string, valor: boolean) => onChange({ ...g, acoes: { ...(g.acoes || {}), [acao]: valor } })
    const Cel = ({ on, onClick }: { on: boolean; onClick: () => void }) => (
      <button type="button" onClick={onClick}
        style={{ width: 52, height: 28, borderRadius: 7, border: on ? '1.5px solid var(--v2-ok)' : '1.5px solid var(--v2-rule)', background: on ? 'var(--v2-ok)' : 'var(--v2-surface)', color: on ? 'var(--v2-surface)' : 'var(--v2-ink3)', fontSize: 12, fontWeight: 800, cursor: 'pointer' }}>{on ? '✓' : '—'}</button>
    )
    // Só as telas que EXISTEM nesta instância: tira as ocultas pelo perfil e as
    // exclusivas de outro perfil (a clínica não precisa ver "Viagens").
    const abasVisiveis = ABAS_PERM.filter(a => !ocultas.includes(a.key) && (!a.perfil || a.perfil === perfilInstancia))
    const cats = Array.from(new Set(abasVisiveis.map(a => a.categoria)))
    return (
      <div style={{ width: '100%', marginTop: 8, background: 'var(--v2-surface1)', borderRadius: 10, padding: 12 }}>
        <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{tr('dash.permissoes-detalhadas-telas-ac')}</label>
        <p style={{ margin: '0 0 6px', fontSize: 10.5, fontWeight: 800, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{tr('dash.acoes')}</p>
        {ACOES_PERM.map(a => {
          const on = podeAcaoGranular(r, a.key, perm, permGranular)
          return (
            <div key={a.key} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '5px 0' }}>
              <span style={{ flex: 1, fontSize: 12.5, color: on ? 'var(--v2-ink)' : 'var(--v2-ink3)' }}>{a.label}</span>
              <Cel on={on} onClick={() => setAcao(a.key, !on)} />
            </div>
          )
        })}
        <p style={{ margin: '10px 0 6px', fontSize: 10.5, fontWeight: 800, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{tr('dash.telas')}</p>
        {cats.map(cat => (
          <div key={cat} style={{ marginBottom: 6 }}>
            <p style={{ margin: '0 0 2px', fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)' }}>{cat}</p>
            {abasVisiveis.filter(a => a.categoria === cat).map(a => {
              const on = podeAbaGranular(r, a.key, perm, permGranular)
              return (
                <div key={a.key} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '4px 0' }}>
                  <span style={{ flex: 1, fontSize: 12.5, color: on ? 'var(--v2-ink)' : 'var(--v2-ink3)' }}>{a.label}</span>
                  <Cel on={on} onClick={() => setAba(a.key, !on)} />
                </div>
              )
            })}
          </div>
        ))}
        <p style={{ margin: '8px 0 0', fontSize: 10.5, color: 'var(--v2-ink3)' }}>{escopo === 'papel' ? tr('dash.vale-para-papel') : tr('dash.comeca-no-padrao')}</p>
      </div>
    )
  }

  // Mapa aba -> grupo (esconde e protege o acesso direto via sessionStorage)
  const ABA_GRUPO: Record<string, string> = { tarefas: 'producao', esteira: 'producao', studio: 'producao', fila: 'producao', agenda: 'producao', planner: 'producao', carga: 'producao', playbook: 'estrategia', campanhas: 'estrategia', modelos: 'estrategia', automacoes: 'estrategia', crm: 'crm', metas: 'crm', conversao: 'crm', frota: 'crm', viagens: 'crm', 'calendario-viagens': 'crm', reservas: 'crm', procedimentos: 'crm', processos: 'crm', rentabilidade: 'financeiro', saude: 'clientes', clientes: 'clientes' }
  useEffect(() => {
    // Modo clínica bloqueia o acesso direto às telas ocultas para qualquer papel.
    // Espera o perfil chegar (perfilLido): antes dele, `ocultas` é a lista da
    // agência, que esconde a Agenda — recarregar a página com a Agenda aberta na
    // clínica jogava todo mundo para o Início (e a Comercial, de lá, para o CRM).
    // O papel cliente não busca o perfil, então segue checando na hora, como antes.
    if ((perfilLido || role === 'cliente') && ocultas.includes(aba)) { setAba('home'); return }
    if (role !== 'gerente' && role !== 'usuario') return
    const g = ABA_GRUPO[aba]
    if (g && !podeGrupo(g)) { setAba('home'); return }
    // Camada granular: aba desligada para o papel/usuário também bloqueia o acesso direto
    if (ABAS_PERM.some(a => a.key === aba) && !podeAbaDash(aba)) setAba('home')
  }, [role, aba, permPapel, permGranular, perfilInstancia, perfilLido])
  // Config por papel (matriz na tela Colaboradores): salva o nível alterado
  function setPermPapelNivel(papel: 'gerente' | 'usuario', novoPerm: any) {
    setPermPapel(p => ({ ...p, [papel]: novoPerm }))
    fetch('/api/permissoes-papel', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ [papel]: novoPerm }) }).catch(() => {})
  }
  // Permissões DETALHADAS por papel (telas/ações) — padrão de todo gerente/usuário.
  // O ajuste individual no cadastro do colaborador continua valendo por cima deste.
  function setPermGranularPapel(papel: 'gerente' | 'usuario', novoPerm: any) {
    const atualizado = { ...permGranular, [papel]: novoPerm }
    setPermGranular(atualizado)
    fetch('/api/permissoes-granular', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(atualizado) })
      .then(r => r.json()).then(d => { if (!d?.ok) toast(d?.error || tr('dash.falha-salvar-permissoes'), 'erro') })
      .catch(() => toast(tr('dash.av-falha-permissoes'), 'erro'))
  }

  // Quando estamos numa area travada de cliente, o Analytics deve sempre se referir a ele
  useEffect(() => {
    if (ehCliente && (session?.user as any)?.clienteId) {
      setAnalyticsClienteId((session?.user as any).clienteId)
    } else if (verComoClienteId) {
      setAnalyticsClienteId(verComoClienteId)
    }
  }, [verComoClienteId, ehCliente, session])

  async function buscarAnalytics() {
    if (!analyticsClienteId) { setAnalyticsErro(tr('dash.selecione-cliente-desempenho')); return }
    setAnalyticsLoading(true)
    setAnalyticsErro('')
    setAnalyticsData(null)
    try {
      const params = new URLSearchParams({ clienteId: analyticsClienteId, desde: analyticsDesde, ate: analyticsAte })
      const res = await fetch(`/api/analytics?${params.toString()}`)
      const data = await res.json()
      if (!res.ok || data?.error) {
        setAnalyticsErro(data?.error || tr('dash.falha-carregar-desempenho'))
      } else if (data?.conectado === false) {
        setAnalyticsErro(data?.error || tr('dash.sem-instagram-meta'))
      } else {
        setAnalyticsData(data)
      }
    } catch (e) {
      setAnalyticsErro(tr('dash.erro-buscar-desempenho'))
    }
    setAnalyticsLoading(false)
  }

  async function exportarAnalyticsPdf() {
    if (!analyticsData) return
    setExportandoPdf(true)
    try {
      const { default: jsPDF } = await import('jspdf')
      const { default: autoTable } = await import('jspdf-autotable')
      const cliente = clientes.find(c => c.id === analyticsClienteId)
      const doc = new jsPDF()
      const totais = analyticsData.totais || {}

      doc.setFontSize(16)
      doc.text(tr('dash.pdf-relatorio', { nome: cliente?.nome || analyticsData.instagramUsername || tr('dash.cliente') }), 14, 18)
      doc.setFontSize(10)
      doc.setTextColor(120)
      doc.text(`Período: ${analyticsDesde} a ${analyticsAte}${analyticsData.instagramUsername ? '  ·  @' + analyticsData.instagramUsername : ''}`, 14, 25)
      doc.text(tr('dash.gerado-em', { quando: new Date().toLocaleString(localeDe(idioma)) }), 14, 30)

      autoTable(doc, {
        startY: 38,
        head: [[tr('dash.card-posts-curto'), tr('dash.card-curtidas'), tr('dash.card-comentarios'), tr('dash.card-alcance'), tr('dash.card-visualizacoes'), tr('dash.card-salvamentos'), tr('dash.card-compartilhamentos')]],
        body: [[
          totais.posts ?? 0, totais.curtidas ?? 0, totais.comentarios ?? 0,
          totais.alcance ?? 0, totais.impressoes ?? 0, totais.salvamentos ?? 0, totais.compartilhamentos ?? 0,
        ]],
        theme: 'grid',
        headStyles: { fillColor: [17, 17, 17], textColor: [255, 192, 15] },
      })

      const posts: any[] = analyticsData.posts || []
      autoTable(doc, {
        startY: ((doc as any).lastAutoTable?.finalY || 38) + 12,
        head: [[tr('dash.pdf-data'), tr('comum.tipo'), tr('dash.legenda'), tr('dash.card-curtidas'), tr('dash.card-comentarios'), tr('dash.card-alcance'), tr('dash.card-visualizacoes')]],
        body: posts.map(p => [
          p.publicadoEm ? new Date(p.publicadoEm).toLocaleDateString(localeDe(idioma)) : '—',
          p.tipo || '—',
          (p.legenda || '').slice(0, 60) + ((p.legenda || '').length > 60 ? '…' : ''),
          p.curtidas ?? 0, p.comentarios ?? 0, p.alcance ?? 0, p.impressoes ?? 0,
        ]),
        theme: 'striped',
        headStyles: { fillColor: [17, 17, 17], textColor: [255, 192, 15] },
        styles: { fontSize: 8 },
        columnStyles: { 2: { cellWidth: 70 } },
      })

      doc.save(`analytics-${(cliente?.nome || 'cliente').toLowerCase().replace(/\s+/g, '-')}-${analyticsDesde}-a-${analyticsAte}.pdf`)
    } catch (e: any) {
      console.error('[pdf] erro:', e)
      toast(tr('dash.falha-pdf', { erro: e?.message || tr('dash.erro-desconhecido') }), 'erro')
    }
    setExportandoPdf(false)
  }

  async function gerarRelatorioMensalPdf() {
    if (!analyticsData) return
    setGerandoRelatorio(true)
    try {
      const cliente = clientes.find(c => c.id === analyticsClienteId)
      const refDate = analyticsDesde ? new Date(analyticsDesde) : new Date()
      const mes = refDate.getMonth(), ano = refDate.getFullYear()
      const ehDoMes = (iso?: string) => { if (!iso) return false; const d = new Date(iso); return d.getMonth() === mes && d.getFullYear() === ano }
      // Considera "entregue" quem já saiu da produção (etapa 'pronto' ou status pós-esteira)
      const PLANNER_STATUS_OK = ['aprovado', 'agendado', 'publicando', 'publicado', 'falha_publicacao']
      const entregue = (posts as any[]).filter(p => {
        if (p.clienteId !== analyticsClienteId) return false
        if (p.etapa && p.etapa !== 'pronto' && !PLANNER_STATUS_OK.includes(p.status)) return false
        if (p.status === 'publicado') return ehDoMes(p.atualizadoEm || p.criadoEm)
        if (p.status === 'agendado') return ehDoMes(p.dataAgendada)
        return false
      }).length
      const MESES = Array.from({ length: 12 }, (_, i) => tr(`mes.${i + 1}`))
      const { montarModeloRelatorio } = await import('@/lib/relatorioMensal')
      const modelo = montarModeloRelatorio(cliente, analyticsData, entregue, `${MESES[mes]}/${ano}`)
      setRelatorioEditor({ cliente, modelo }) // abre o editor; exporta lá dentro
    } catch (e: any) {
      console.error('[relatorio] erro:', e)
      toast(tr('dash.falha-relatorio', { erro: e?.message || tr('dash.erro-desconhecido') }), 'erro')
    }
    setGerandoRelatorio(false)
  }

  // Resposta da rede só vira a lista se for uma lista (P4): sessão expirada devolve {error} e
  // derrubava a tela inteira em posts.filter.
  function definirPostsDaRede(d: any) { if (Array.isArray(d)) setPosts(d) }

  async function criarPost(valor: any, opcoes?: { auto?: boolean }): Promise<any> {
    const acao = valor.acao || 'publicar'
    if (!valor.clienteId) return null
    // P5/D4 (03/12): a peça do Estúdio chega sozinha ao Programador quando o designer entrega;
    // subir a mesma arte por aqui deixava o post repetido. Pergunta antes (o editor segue aberto).
    if (!opcoes?.auto && valor.dataAgendada) {
      const pecas = pecasDoEstudioNoDia(posts as any[], valor.clienteId, new Date(valor.dataAgendada).toISOString())
      if (pecas.length && !(await confirmar(textoAvisoPecaEstudio(pecas), { titulo: 'Peça do Estúdio no mesmo dia', okLabel: 'Criar mesmo assim', cancelLabel: 'Voltar ao post' }))) return null
    }
    setCriandoPost(true)
    setRascunhoMsg(acao === 'publicar' ? tr('dash.publicando-redes') : acao === 'agendar' ? tr('dash.agendando') : acao === 'aprovacao' ? tr('dash.enviando-aprovacao') : tr('dash.salvando-rascunho'))
    // Fecha o compositor e volta ao Planner enquanto processa/carrega
    setEditandoPostId(null)
    setComposerPrefill(null)
    setComposerKey(k => k + 1)
    setAba(abaAntesComposer.current) // volta pra onde o editor foi aberto (Studio/Esteira/Planner)
    const cliente = clientes.find(c => c.id === valor.clienteId)
    // Converte a data local (datetime-local) para ISO absoluto, evitando erro de fuso no servidor
    const dataISO = valor.dataAgendada ? new Date(valor.dataAgendada).toISOString() : ''
    const body: any = { ...valor, dataAgendada: dataISO, clienteNome: cliente?.nome }
    if (acao === 'rascunho') body.rascunhoInterno = true
    if (acao === 'agendar') body.statusInicial = 'agendado'
    if (acao === 'aprovacao') { body.statusInicial = 'aguardando_aprovacao'; body.etapa = 'aprovacao_criativo' } // etapa: aparece nas Aprovações do portal (filtram por etapa) além do link público

    const res = await fetch('/api/posts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then(r => r.json()).catch(() => null)

    // Falhou (P3, 03/12): antes a tela dizia "agendado" mesmo com erro, ou ficava girando para
    // sempre no "Publicar". Agora o editor volta com tudo o que foi preenchido.
    if (!res?.post) {
      setCriandoPost(false)
      setRascunhoMsg('')
      const { acao: _a, ...preenchido } = valor
      setComposerPrefill(preenchido)
      setComposerKey(k => k + 1)
      setAba('novo-post')
      toast(res?.error ? `Não foi possível criar o post: ${res.error}` : 'Não foi possível criar o post. O que você preencheu voltou para o editor; tente de novo.', 'erro')
      return null
    }
    if (!opcoes?.auto) guardarRascunhoRecente(null)

    if (acao === 'publicar') {
      let recusa = ''
      fetch('/api/publicar', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: res.post.id }),
      }).then(async x => { if (!x.ok && x.status < 500) { const j = await x.json().catch(() => null); if (!j?.emAndamento) recusa = j?.error || 'não foi possível publicar' } }).catch(() => {})
      const pub = await acompanharPublicacao(res.post.id, () => recusa)
      setRascunhoMsg(pub.ok ? tr('dash.publicado-sucesso') : tr('dash.falha-publicar-erro', { erro: pub.chaveErro ? tr(pub.chaveErro) : pub.error || '' }))
    } else if (acao === 'agendar') {
      setRascunhoMsg(tr('dash.post-agendado-para', { quando: new Date(valor.dataAgendada).toLocaleString(localeDe(idioma), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) }))
    } else if (acao === 'aprovacao') {
      // Link ÚNICO do cliente (mostra TODOS os materiais aguardando aprovação dele)
      const tk = await fetch('/api/aprovacao-link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clienteId: valor.clienteId }) }).then(x => x.json()).catch(() => null)
      const url = tk?.token ? `${window.location.origin}/aprovacoes/${tk.token}` : ''
      if (url) {
        if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).catch(() => {})
        setLinkAprovModal({ url, cliente: cliente?.nome || 'cliente' })
      }
      setRascunhoMsg(url ? tr('dash.av-enviado-link') : 'Enviado para aprovação. Pegue o link em Configurações › Clientes › "Link de aprovação".')
    } else {
      setRascunhoMsg(tr('dash.rascunho-salvo'))
    }

    // insere o novo post localmente; ao publicar, o status muda no servidor -> recarrega só ele
    // Sem repetir (P1, 03/12): outra ação pode ter recarregado a lista enquanto este post era criado.
    if (res?.post) {
      if (acao === 'publicar') {
        const atual = await fetch(`/api/posts?id=${res.post.id}`).then(r => r.json()).catch(() => null)
        const novo = atual && !atual.error ? atual : res.post
        setPosts(ps => [novo, ...ps.filter(p => p?.id !== novo.id)])
      } else {
        setPosts(ps => [res.post, ...ps.filter(p => p?.id !== res.post.id)])
      }
    }
    setCriandoPost(false)
    setTimeout(() => setRascunhoMsg(''), 8000)
    return res.post
  }

  function iniciarEdicaoPost(post: Post) {
    const cliente = clientes.find(c => c.id === post.clienteId || c.nome === post.clienteNome)
    setEditandoPostId(post.id)
    setComposerPrefill({
      clienteId: cliente?.id || post.clienteId || '',
      marcoId: (post as any).marcoId || '',
      subetapaId: (post as any).subetapaId || '', // sem isto, salvar a edição apagava a etapa do post
      anexosTarefa: (post as any).anexosTarefa || [], // anexos da tarefa de produção vinculada (viram mídia com um clique)
      legenda: post.legenda || '',
      dataAgendada: paraDatetimeLocal(post.dataAgendada),
      imagens: post.imagens || [],
      formato: (post as any).formato || 'feed',
      colaboradores: (post as any).colaboradores || [],
      capasVideo: (post as any).capasVideo || {},
      redes: (post as any).redes || ['instagram', 'facebook'],
      ...((post as any).contaIds ? { contaIds: (post as any).contaIds } : {}),
      ...camposYouTube(post), // sem isto, editar o post apagava título/configurações do YouTube
    })
    setComposerKey(k => k + 1)
    setPostPreview(null)
    setAba('novo-post')
  }

  function cancelarEdicaoPost() {
    setEditandoPostId(null)
    setComposerPrefill(null)
    setComposerKey(k => k + 1)
  }

  // Calendário → "+" no dia: abre o Novo Post já com a data daquele dia
  function novoPostNoDia(date: Date) {
    const dl = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}T${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
    setEditandoPostId(null)
    setComposerPrefill({
      clienteId: verComoClienteId || '',
      legenda: '', dataAgendada: dl, imagens: [], formato: 'feed',
      colaboradores: [], capasVideo: {}, redes: ['instagram', 'facebook'],
    })
    setComposerKey(k => k + 1)
    setAba('novo-post')
  }

  // Calendário → arrastar post para outro dia: muda a data (mantém o horário original)
  async function moverPostData(post: Post, date: Date) {
    const nova = new Date(date)
    if (post.dataAgendada) {
      const orig = new Date(post.dataAgendada)
      nova.setHours(orig.getHours(), orig.getMinutes(), 0, 0)
    }
    const novaISO = nova.toISOString()
    // Agendado arrastado para um horário que já passou sai no minuto seguinte (P3): pergunta antes.
    if (post.status === 'agendado' && nova.getTime() < Date.now()) {
      if (!(await confirmar(tr('dash.dlg-data-passada'), { titulo: tr('dash.tit-data-passado'), okLabel: tr('dash.ok-programar-assim') }))) return
    }
    // Arrastar SÓ remarca a data — nunca promove a 'agendado'. Forçar 'agendado'
    // punha post 'aguardando_aprovacao'/'reprovado'/'corrigir'/'rascunho' na fila
    // do cron, que publicava sem o cliente aprovar. Mantém o status: agendado segue
    // agendado (remarcado); o resto só muda de dia.
    // O status quem decide é o servidor, sobre o post gravado (P2, 03/12): a cópia da tela pode
    // estar velha (o cliente aprovou depois que a lista carregou).
    setPosts(ps => ps.map(p => p && p.id === post.id ? { ...p, dataAgendada: novaISO } : p))
    const res = await fetch('/api/posts', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: post.id, dataAgendada: novaISO, statusPorAcao: 'remarcar' }),
    }).catch(() => null)
    const j = res && res.ok ? await res.json().catch(() => null) : null
    if (j?.post) setPosts(ps => ps.map(x => x && x.id === post.id ? j.post : x))
    // Falha: ressincroniza só este post.
    else fetch(`/api/posts?id=${post.id}`).then(r => r.json()).then(p => p && !p.error && setPosts(ps => ps.map(x => x && x.id === post.id ? p : x))).catch(() => {})
  }

  // "Programar novamente" — remarca data/hora de uma peça sem passar pelo editor.
  // REGRA (a mesma de moverPostData): remarcar NUNCA promove material que o cliente
  // ainda não aprovou, senão o cron publicaria sem aprovação. A única mudança de
  // status é 'aprovado' -> 'agendado', que é exatamente o que "programar" significa
  // (aprovado com data ainda NÃO entra no índice `agendados` que o cron lê).
  async function reprogramarPost(post: Post, valorLocal: string) {
    const d = new Date(valorLocal)
    if (!valorLocal || isNaN(d.getTime())) { toast(tr('dash.av-data-invalida'), 'erro'); return }
    const novaISO = d.toISOString()
    const status = post.status === 'aprovado' || post.status === 'falha_publicacao' ? 'agendado' : post.status
    if (d.getTime() < Date.now() && status === 'agendado') {
      if (!(await confirmar(tr('dash.dlg-data-passada'), { titulo: tr('dash.tit-data-passado'), okLabel: tr('dash.ok-programar-assim') }))) return
    }
    setSalvandoReprog(true)
    const antes = post.dataAgendada
    setPosts(ps => ps.map(x => x && x.id === post.id ? { ...x, dataAgendada: novaISO, status } as any : x))
    setPostPreview(x => x && x.id === post.id ? { ...x, dataAgendada: novaISO, status } as any : x)
    const res = await fetch('/api/posts', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: post.id, dataAgendada: novaISO, statusPorAcao: 'programar' }),
    }).catch(() => null)
    setSalvandoReprog(false)
    const salvo = res && res.ok ? (await res.json().catch(() => null))?.post : null
    if (!res || !res.ok) {
      // Desfaz o otimismo: melhor a data velha na tela do que uma mentira.
      setPosts(ps => ps.map(x => x && x.id === post.id ? { ...x, dataAgendada: antes, status: post.status } as any : x))
      setPostPreview(x => x && x.id === post.id ? { ...x, dataAgendada: antes, status: post.status } as any : x)
      toast(tr('dash.av-falha-reprogramar'), 'erro')
      return
    }
    setReprogramandoId(null)
    // O que vale é o status que o servidor gravou (P2): a tela podia estar desatualizada.
    if (salvo) { setPosts(ps => ps.map(x => x && x.id === post.id ? salvo : x)); setPostPreview(x => x && x.id === post.id ? salvo : x) }
    toast((salvo?.status || status) === 'agendado'
      ? tr('dash.programado-para', { quando: d.toLocaleString(localeDe(idioma)) })
      : tr('dash.data-remarcada', { quando: d.toLocaleString(localeDe(idioma)) }), 'sucesso')
  }

  // Vindo das Solicitações, o post PRECISA vir do servidor: `posts` foi carregado
  // quando o painel abriu e o cliente pode ter mexido depois (a atualização de 30s
  // só cuida de notificação/chat). Antes a memória vinha primeiro e a rede era só
  // fallback — ou seja, justamente o post já carregado podia abrir desatualizado,
  // e "Programar novamente"/"Abrir e corrigir" gravariam por cima de dado velho.
  async function buscarPostFresco(postId: string): Promise<Post | null> {
    const p = await fetch(`/api/posts?id=${postId}`).then(r => r.ok ? r.json() : null).catch(() => null)
    if (p && !p.error && p.id) {
      setPosts(ps => ps.some(x => x && x.id === postId) ? ps.map(x => x && x.id === postId ? p : x) : [p, ...ps])
      return p as Post
    }
    // Rede falhou: melhor abrir com o que temos do que travar o fluxo.
    return (posts.find(x => x.id === postId) as Post) || null
  }

  // Leva o Studio até a pauta (cliente + plano + linha aberta). `em` muda sempre,
  // para reabrir a MESMA pauta num segundo clique.
  function abrirPautaNoStudio(p: any) {
    setFocoStudio({ pautaId: p.id, clienteId: p.clienteId, planoId: p.planoId, em: Date.now() })
    setPostPreview(null)
    setAba('studio')
  }

  // Link público de status (sem login) do cliente
  async function statusPublico(clienteId: string) {
    const r = await fetch('/api/status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clienteId }) }).then(x => x.json()).catch(() => null)
    if (r?.token) {
      const link = `${window.location.origin}/status/${r.token}`
      navigator.clipboard?.writeText(link).catch(() => {})
      window.open(link, '_blank')
    } else toast(tr('dash.av-falha-link-status'), 'erro')
  }

  // Revoga o link de status atual (para de funcionar) e gera um novo.
  async function revogarLinkStatus(clienteId: string) {
    if (!(await confirmar(tr('dash.dlg-revogar-status'), { titulo: tr('dash.tit-revogar-status'), okLabel: tr('dash.ok-revogar'), perigo: true }))) return
    const r = await fetch('/api/status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clienteId, rotacionar: true }) }).then(x => x.json()).catch(() => null)
    if (r?.token) {
      const link = `${window.location.origin}/status/${r.token}`
      navigator.clipboard?.writeText(link).catch(() => {})
      toast(tr('dash.av-link-status-revogado'), 'sucesso')
    } else toast(tr('dash.av-falha-revogar-status'), 'erro')
  }

  // Link ÚNICO de aprovação do cliente (todos os materiais aguardando aprovação)
  async function linkAprovacao(clienteId: string) {
    const r = await fetch('/api/aprovacao-link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clienteId }) }).then(x => x.json()).catch(() => null)
    if (r?.token) {
      const link = `${window.location.origin}/aprovacoes/${r.token}`
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(link).then(() => toast(tr('dash.av-link-unico-copiado'), 'sucesso')).catch(() => toast(link, 'info'))
      else toast(link, 'info')
    } else toast(tr('dash.av-falha-link-aprovacao'), 'erro')
  }

  // Revoga o link de aprovação atual (para de funcionar) e gera um novo.
  async function revogarLinkAprovacao(clienteId: string, nome: string) {
    if (!(await confirmar(tr('dash.dlg-revogar-link'), { titulo: tr('dash.tit-revogar-link'), okLabel: tr('dash.ok-revogar'), perigo: true }))) return
    const r = await fetch('/api/aprovacao-link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clienteId, rotacionar: true }) }).then(x => x.json()).catch(() => null)
    if (r?.token) {
      const url = `${window.location.origin}/aprovacoes/${r.token}`
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).catch(() => {})
      setLinkAprovModal({ url, cliente: nome })
      toast(tr('dash.av-link-revogado'), 'sucesso')
    } else toast(tr('dash.av-falha-revogar'), 'erro')
  }

  // Reaproveitamento (1 vira 3): duplica o post como rascunho em outro formato
  const reaproveitando = useRef(false)
  async function reaproveitar(post: any, formato: string) {
    if (reaproveitando.current) return // clique duplo criava duas cópias (P1, 03/12)
    reaproveitando.current = true
    try { await reaproveitarAgora(post, formato) } finally { reaproveitando.current = false }
  }
  async function reaproveitarAgora(post: any, formato: string) {
    // Publicado: a mídia foi apagada do armazenamento depois de ir ao ar (lib/publicar), e copiar
    // os links criava um rascunho que falharia ao publicar. Vai só o texto; a mídia sobe de novo.
    const semMidia = !!post.midiaRemovida
    if (semMidia) toast('A mídia deste post foi apagada depois da publicação. A cópia leva a legenda; suba a mídia de novo nela.', 'info')
    const body = { clienteId: post.clienteId, clienteNome: post.clienteNome, imagens: semMidia ? [] : post.imagens || [], legenda: post.legenda || '', formato, capasVideo: post.capasVideo || {}, redes: post.redes || ['instagram', 'facebook'], rascunhoInterno: true, ...(post.marcoId ? { marcoId: post.marcoId } : {}) }
    const res = await fetch('/api/posts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json()).catch(() => null)
    if (res?.ok) {
      if (res.post) setPosts(ps => [res.post, ...ps.filter(p => p?.id !== res.post.id)])
      setPostPreview(null)
      toast(tr('dash.copia-criada', { formato }), 'sucesso')
    } else toast(tr('dash.av-falha-reaproveitar'), 'erro')
  }

  // Fechar o compositor NUNCA joga trabalho fora (pedido do dono, 16/07): salva
  // sozinho, em qualquer fase do preenchimento.
  // - post novo -> rascunho (rascunhoInterno: não vai para o cliente);
  // - editando -> "salvar", que preserva o status (publicado continua publicado,
  //   com data segue agendado). Salvar como rascunho DESAGENDARIA o post.
  // "Cancelar edição" continua descartando: ali a intenção é explícita.
  function fecharComposer() {
    const v = composerValor.current
    const temConteudo = !!(v && (String(v.legenda || '').trim() || (v.imagens || []).length || v.dataAgendada))
    const voltar = () => setAba(abaAntesComposer.current || (verComoClienteId ? 'planner' : 'home'))

    if (!temConteudo) { if (editandoPostId) cancelarEdicaoPost(); voltar(); return }
    if (!v.clienteId) {
      // Sem cliente não há onde guardar: o rascunho ficaria órfão, invisível no
      // Planner. Melhor segurar aqui do que "salvar" no vazio.
      toast(tr('dash.av-escolha-cliente'), 'erro')
      return
    }
    if (editandoPostId) salvarEdicaoPost({ ...v, acao: 'salvar' })
    else criarPost({ ...v, acao: 'rascunho' }, { auto: true }).then(p => { if (p?.id) guardarRascunhoRecente({ id: p.id, em: Date.now() }) })
  }

  async function salvarEdicaoPost(valor: any) {
    if (!editandoPostId) return
    const idEditado = editandoPostId
    setCriandoPost(true)
    const cliente = clientes.find(c => c.id === valor.clienteId)
    // "Enviar para aprovação" é a única mudança de status decidida aqui (é explícita). O resto
    // manda só a INTENÇÃO e o servidor aplica a regra sobre o post gravado (P2, 03/12;
    // lib/composerPendencias.statusPeloServidor): a lista da tela pode estar velha.
    // "Publicar agora" num post que já existe: salva mantendo o estado e publica em seguida
    // (antes virava rascunho e nada ia ao ar).
    const paraAprovacao = valor.acao === 'aprovacao'
    const publicarAgora = valor.acao === 'publicar'
    const dataISO = valor.dataAgendada ? new Date(valor.dataAgendada).toISOString() : ''
    const { acao: _acao, ...campos } = valor
    const body: any = { id: idEditado, ...campos, dataAgendada: dataISO, clienteNome: cliente?.nome }
    if (paraAprovacao) {
      body.status = 'aguardando_aprovacao'
      // Ao reenviar para aprovação, marca a etapa: as Aprovações do portal filtram por etapa
      // e o link público filtra por status — assim o material reaparece para o cliente.
      body.etapa = 'aprovacao_criativo'
    } else body.statusPorAcao = valor.acao === 'agendar' ? 'agendar' : 'salvar'
    const r = await fetch('/api/posts', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then(async x => (x.ok ? x.json() : null)).catch(() => null)
    setCriandoPost(false)
    if (!r?.post) {
      // Falhou: o editor continua aberto com o que foi digitado (antes fechava e perdia tudo).
      toast('Não foi possível salvar. O que você editou continua aqui; tente de novo.', 'erro')
      return
    }
    setEditandoPostId(null)
    setComposerPrefill(null)
    setComposerKey(k => k + 1)
    setAba(abaAntesComposer.current) // volta pra onde o editor foi aberto
    setPosts(ps => ps.map(p => p && p.id === r.post.id ? r.post : p))
    if (publicarAgora) {
      setCriandoPost(true)
      setRascunhoMsg(tr('dash.publicando-redes'))
      let recusa = ''
      fetch('/api/publicar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: idEditado }) })
        .then(async x => { if (!x.ok && x.status < 500) { const j = await x.json().catch(() => null); if (!j?.emAndamento) recusa = j?.error || 'não foi possível publicar' } })
        .catch(() => {})
      const pub = await acompanharPublicacao(idEditado, () => recusa)
      setRascunhoMsg(pub.ok ? tr('dash.publicado-sucesso') : tr('dash.falha-publicar-erro', { erro: pub.chaveErro ? tr(pub.chaveErro) : pub.error || '' }))
      const atual = await fetch(`/api/posts?id=${idEditado}`).then(x => x.json()).catch(() => null)
      if (atual && !atual.error) setPosts(ps => ps.map(p => p && p.id === idEditado ? atual : p))
      setCriandoPost(false)
      setTimeout(() => setRascunhoMsg(''), 8000)
      return
    }
    // Enviado para aprovação: pega o link ÚNICO do cliente e abre o modal para compartilhar.
    if (paraAprovacao && cliente) {
      const tk = await fetch('/api/aprovacao-link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clienteId: valor.clienteId }) }).then(x => x.json()).catch(() => null)
      const url = tk?.token ? `${window.location.origin}/aprovacoes/${tk.token}` : ''
      if (url) {
        if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).catch(() => {})
        setLinkAprovModal({ url, cliente: cliente.nome || 'cliente' })
      }
      toast(tr('dash.av-enviado-aprovacao'), 'sucesso')
    }
  }

  // Checklist do ajuste do cliente: marca cada alteração como resolvida.
  // P4 (03/12): a tela passa a usar o post que o SERVIDOR gravou. No reenvio ele troca a arte pela
  // versão nova e limpa as marcações; antes a tela seguia com a arte antiga e um salvamento
  // seguinte gravava a antiga por cima da nova.
  async function aplicarPatchPostPreview(id: string, patch: any) {
    setPostPreview(pp => (pp && pp.id === id ? { ...pp, ...patch } : pp) as any)
    setPosts(ps => ps.map(p => p && p.id === id ? { ...p, ...patch } as any : p))
    const r = await fetch('/api/posts', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, ...patch }) })
      .then(x => (x.ok ? x.json() : null)).catch(() => null)
    if (r?.post) {
      setPosts(ps => ps.map(p => p && p.id === id ? r.post : p))
      setPostPreview(pp => (pp && pp.id === id ? r.post : pp) as any)
    } else toast('Não foi possível salvar a alteração. Atualize a página e tente de novo.', 'erro')
  }
  // Marca UMA marcação sobre a lista atual do servidor: regravar a lista inteira da tela apagava
  // marcações que o cliente acrescentou depois de a tela carregar.
  async function marcarAnotacaoResolvida(post: Post, idx: number, valor: boolean) {
    const fresco = (await buscarPostFresco(post.id)) || post
    const anot = Array.isArray((fresco as any).anotacoes) ? [...(fresco as any).anotacoes] : []
    if (!anot[idx]) return
    anot[idx] = { ...anot[idx], resolvido: valor }
    await aplicarPatchPostPreview(post.id, { anotacoes: anot })
  }

  // Reenvia um post corrigido para aprovação do cliente (libera após tudo resolvido).
  async function reenviarAprovacao(post: Post) {
    aplicarPatchPostPreview(post.id, { status: 'aguardando_aprovacao', etapa: 'aprovacao_criativo' })
    const cliente = clientes.find(c => c.id === post.clienteId)
    const tk = await fetch('/api/aprovacao-link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clienteId: post.clienteId }) }).then(x => x.json()).catch(() => null)
    const url = tk?.token ? `${window.location.origin}/aprovacoes/${tk.token}` : ''
    if (url) {
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).catch(() => {})
      setLinkAprovModal({ url, cliente: cliente?.nome || 'cliente' })
    }
    toast(tr('dash.av-reenviado'), 'sucesso')
  }

  async function excluirPost(post: Post) {
    if (!(await confirmar(tr('dash.dlg-excluir-post-de', { de: post.clienteNome ? tr('dash.de-cliente', { nome: post.clienteNome }) : '' }), { titulo: tr('dash.excluir-post'), okLabel: tr('comum.excluir'), perigo: true }))) return
    setPosts(ps => ps.filter(p => p!.id !== post.id))
    const res = await fetch(`/api/posts?id=${post.id}`, { method: 'DELETE' })
    if (!res.ok) {
      fetch('/api/posts').then(r => r.json()).then(definirPostsDaRede)
      toast(tr('dash.av-falha-excluir-post'), 'erro')
    }
  }

  const [republicandoId, setRepublicandoId] = useState<string | null>(null)
  // "Programar novamente": remarcar data/hora direto na prévia, sem abrir o editor inteiro
  // Pauta que o Studio deve abrir ao receber a navegação (Solicitações de COPY)
  const [focoStudio, setFocoStudio] = useState<{ pautaId: string; clienteId?: string; planoId?: string; em: number } | null>(null)
  const [reprogramandoId, setReprogramandoId] = useState<string | null>(null)
  const [novaDataReprog, setNovaDataReprog] = useState('')
  const [calendarioReprog, setCalendarioReprog] = useState(false) // Mudança 1 (21/11): o mês do cliente ao remarcar
  const [salvandoReprog, setSalvandoReprog] = useState(false)
  async function republicarPost(post: Post) {
    setRepublicandoId(post.id)
    fetch('/api/publicar', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: post.id }),
    }).catch(() => {})
    const r = await acompanharPublicacao(post.id)
    setRepublicandoId(null)
    const atual = await fetch(`/api/posts?id=${post.id}`).then(x => x.json()).catch(() => null)
    if (atual && !atual.error) setPosts(ps => ps.map(p => p && p.id === post.id ? atual : p))
    if (!r.ok) toast(tr('dash.publicar-demorou', { erro: r.chaveErro ? tr(r.chaveErro) : r.error || '' }), 'erro')
    else { setPostPreview(null); toast(tr('dash.av-publicado'), 'sucesso') }
  }

  function alternarSelecaoPost(id: string) {
    setBibSelecionados(lista => lista.includes(id) ? lista.filter(x => x !== id) : [...lista, id])
  }

  async function excluirPostDireto(id: string) {
    setPosts(ps => ps.filter(p => p!.id !== id))
    setBibSelecionados(lista => lista.filter(x => x !== id))
    const res = await fetch(`/api/posts?id=${id}`, { method: 'DELETE' })
    if (!res.ok) { fetch('/api/posts').then(r => r.json()).then(definirPostsDaRede); toast(tr('dash.av-falha-excluir-post'), 'erro') }
  }

  async function excluirSelecionados() {
    const ids = [...bibSelecionados]
    if (ids.length === 0) return
    if (!(await confirmar(tr('dash.dlg-mover-lixeira', { n: ids.length }), { titulo: tr('dash.tit-excluir-posts'), okLabel: tr('dash.ok-lixeira'), perigo: true }))) return
    setPosts(ps => ps.filter(p => !ids.includes(p!.id)))
    setBibSelecionados([])
    const resultados = await Promise.all(ids.map(id => fetch(`/api/posts?id=${id}`, { method: 'DELETE' })))
    // estado já atualizado de forma otimista; só ressincroniza se algum DELETE falhar
    if (resultados.some(r => !r.ok)) fetch('/api/posts').then(r => r.json()).then(definirPostsDaRede)
  }

  async function salvarVinculos() {
    setVinculando(true)
    for (const [pageId, clienteId] of Object.entries(vinculos)) {
      if (!clienteId) continue
      const page = metaPages.find(p => p.pageId === pageId)
      if (!page) continue
      // Página sem Instagram vincula só o Facebook (dono, 30/10: "é o FACEBOOK QUE EU QUERO!!").
      const r = await fetch('/api/clientes/conectar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clienteId,
          facebookPageId: pageId,
          facebookPageToken: page.pageToken,
          instagramBusinessId: page.instagram?.id,
          instagramUsername: page.instagram?.username,
          igToken: page.igToken,
          igUserId: page.igUserId,
        }),
      }).catch(() => null)
      if (!r?.ok) { const d = await r?.json().catch(() => null); toast(`${page.pageName}: ${d?.error || 'não foi possível vincular.'}`, 'erro') }
    }
    setVinculando(false)
    setMetaPages([])
    setVinculos({})
    setMetaClienteAlvo('')
    fetch('/api/clientes').then(r => r.json()).then(setClientes)
  }

  // Vincula UMA página (Facebook + Instagram) diretamente ao cliente-alvo da conexão
  async function vincularPaginaACliente(page: MetaPage, clienteId: string) {
    // Página sem Instagram vincula só o Facebook (dono, 30/10: "é o FACEBOOK QUE EU QUERO!!").
    setVinculandoPagina(page.pageId)
    const r = await fetch('/api/clientes/conectar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clienteId,
        facebookPageId: page.pageId,
        facebookPageToken: page.pageToken,
        instagramBusinessId: page.instagram?.id,
        instagramUsername: page.instagram?.username,
        igToken: page.igToken,
        igUserId: page.igUserId,
        // Adicionar como perfil extra (contas[]) quando a conexão partiu do
        // botão "Adicionar perfil"; senão, sobrescreve a conta principal.
        ...(metaComoNova ? { comoNovaConta: true, contaNome: page.instagram?.username ? `@${page.instagram.username}` : page.pageName } : {}),
      }),
    }).catch(() => null)
    if (!r?.ok) {
      const d = await r?.json().catch(() => null)
      toast(d?.error || 'Não foi possível vincular a página.', 'erro')
      setVinculandoPagina('')
      return
    }
    toast(page.instagram ? 'Facebook e Instagram vinculados.' : 'Facebook vinculado. Esta página não tem Instagram; o Instagram do cliente continua como estava.', 'sucesso')
    setVinculandoPagina('')
    setMetaPages([])
    setVinculos({})
    setMetaClienteAlvo('')
    setMetaComoNova(false)
    fetch('/api/clientes').then(r => r.json()).then(setClientes)
  }

  async function desconectarInstagram(clienteId: string) {
    await fetch('/api/clientes/conectar', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clienteId }),
    })
    fetch('/api/clientes').then(r => r.json()).then(setClientes)
  }

  async function criarCliente() {
    setErroCliente('')
    setCredenciaisGeradas(null)
    if (novoCliente.nome.trim().length < 2) { setErroCliente(tr('dash.informe-nome-cliente')); return }
    if (novoCliente.instagram.trim().length < 2) { setErroCliente('Informe o @instagram do cliente.'); return }
    if (novoCliente.loginEmail.trim() && !emailValido(novoCliente.loginEmail)) { setErroCliente('O e-mail de acesso informado não é válido.'); return }
    const res = await fetch('/api/clientes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(novoCliente),
    })
    const data = await res.json()
    if (!res.ok) {
      setErroCliente(data?.error || tr('dash.erro-criar-cliente'))
      return
    }
    if (data?.cliente?.loginEmail && data?.senhaGerada) {
      setCredenciaisGeradas({ nome: data.cliente.nome, email: data.cliente.loginEmail, senha: data.senhaGerada })
    }
    fetch('/api/clientes').then(r => r.json()).then(setClientes)
    setNovoCliente({ nome: '', instagram: '', loginEmail: '', corPrimaria: '#ffc00f', corSecundaria: '#111111', tipo: 'cliente', entregaveis: [], postsMensais: 12, receitasAvulsas: [] })
  }

  async function uploadLogoNovoCliente(arquivo: File) {
    setEnviandoLogoNovoCliente(true)
    const url = await enviarImagem(arquivo)
    if (url) setNovoCliente(c => ({ ...c, logo: url }))
    setEnviandoLogoNovoCliente(false)
  }

  async function criarUsuario() {
    setErroUsuario('')
    if (novoUsuario.nome.trim().length < 2) { setErroUsuario(tr('dash.informe-nome-colaborador')); return }
    if (!emailValido(novoUsuario.email)) { setErroUsuario('Informe um e-mail válido.'); return }
    if (novoUsuario.senha.trim().length < 6) { setErroUsuario(tr('dash.senha-curta')); return }
    if (!novoUsuario.role) { setErroUsuario(tr('dash.selecione-nivel')); return }
    const res = await fetch('/api/usuarios', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(novoUsuario),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => null)
      setErroUsuario(data?.error || tr('dash.erro-add-colaborador'))
      return
    }
    fetch('/api/usuarios').then(r => r.json()).then(setUsuarios)
    setNovoUsuario({ nome: '', email: '', senha: '', role: 'gerente', cargo: '', custoHora: 0, salarioFixo: 0, valorPorProjeto: 0, qtdProjetos: 0 })
    setMostrarFormUsuario(false)
    setVerSenhaNovo(false)
  }

  async function enviarImagem(arquivo: File): Promise<string | null> {
    setProgImagem(0)
    try {
      const ext = arquivo.name.split('.').pop() || 'bin'
      const blob = await upload(`midia/${uuid()}.${ext}`, arquivo, {
        access: 'public',
        handleUploadUrl: '/api/upload',
        contentType: arquivo.type,
        clientPayload: arquivo.type,
        onUploadProgress: ({ percentage }) => setProgImagem(percentage),
      })
      return blob.url
    } catch {
      return null
    } finally {
      setProgImagem(null)
    }
  }

  async function salvarConfigAgencia() {
    setSalvandoConfig(true)
    setConfigMsg('')
    const res = await fetch('/api/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(configAgencia),
    })
    setSalvandoConfig(false)
    if (res.ok) {
      setConfigMsg(tr('dash.config-salvas'))
      setTimeout(() => setConfigMsg(''), 3000)
    } else {
      setConfigMsg(tr('dash.erro-salvar-config'))
    }
  }

  async function salvarSaldoIA() {
    setSalvandoSaldoIA(true); setSaldoIAMsg('')
    const res = await fetch('/api/anthropic-saldo', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ saldo: Number(saldoIA.saldo) || 0, limite: Number(saldoIA.limite) || 0 }),
    })
    const d = await res.json().catch(() => null)
    setSalvandoSaldoIA(false)
    if (res.ok && d) { setSaldoIA(d); setSaldoIAMsg(tr('dash.saldo-atualizado')); setTimeout(() => setSaldoIAMsg(''), 3000) }
    else setSaldoIAMsg(tr('dash.erro-salvar'))
  }

  async function uploadLogoAgencia(arquivo: File) {
    setEnviandoLogoAgencia(true)
    const url = await enviarImagem(arquivo)
    if (url) setConfigAgencia(c => ({ ...c, logo: url }))
    setEnviandoLogoAgencia(false)
  }

  async function resetarSenhaCliente(clienteId: string, nome: string) {
    if (!(await confirmar(tr('dash.dlg-nova-senha'), { titulo: tr('dash.tit-resetar-senha-cliente'), okLabel: tr('dash.ok-resetar-senha') }))) return
    const r = await fetch('/api/clientes/senha', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clienteId }) }).then(x => x.json()).catch(() => null)
    if (!r || r.error) { toast(r?.error || tr('dash.falha-resetar-senha'), 'erro'); return }
    setCredenciaisGeradas({ nome, email: r.email, senha: r.senha })
  }

  function iniciarEdicaoCliente(c: Cliente) {
    setEditandoCliente(c.id)
    setEdicaoCliente({ id: c.id, nome: c.nome, instagram: c.instagram, logo: c.logo, corPrimaria: c.corPrimaria || '#ffc00f', corSecundaria: c.corSecundaria || '#111111', tipo: c.tipo || 'cliente', entregaveis: c.entregaveis || [], postsMensais: c.postsMensais || 0,
      contratoValor: (c as any).contratoValor, contratoInicio: (c as any).contratoInicio, contratoRenovacao: (c as any).contratoRenovacao, contratoCiclo: (c as any).contratoCiclo, diaVencimento: (c as any).diaVencimento, receitasAvulsas: (c as any).receitasAvulsas || [],
      permissoes: (c as any).permissoes || {}, handoffVendas: (c as any).handoffVendas || '', squad: (c as any).squad || [], squadPapeis: (c as any).squadPapeis || {}, contas: (c as any).contas || [], modulos: (c as any).modulos || {} } as any)
  }

  async function uploadLogoCliente(arquivo: File) {
    setEnviandoLogoCliente(true)
    const url = await enviarImagem(arquivo)
    if (url) setEdicaoCliente(c => ({ ...c, logo: url }))
    setEnviandoLogoCliente(false)
  }

  async function uploadFotoCliente(clienteId: string, arquivo: File) {
    setFotoClienteId(clienteId)
    const url = await enviarImagem(arquivo)
    if (url) {
      await fetch('/api/clientes', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: clienteId, logo: url }),
      })
      fetch('/api/clientes').then(r => r.json()).then(setClientes)
    }
    setFotoClienteId(null)
  }

  async function salvarEdicaoCliente(id: string) {
    await fetch('/api/clientes', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...edicaoCliente }),
    })
    setEditandoCliente(null)
    fetch('/api/clientes').then(r => r.json()).then(setClientes)
  }

  // Cobrança recorrente via Stripe: cria/reaproveita a assinatura mensal e abre o checkout.
  async function cobrarStripe(clienteId: string) {
    const r = await fetch('/api/stripe/cobrar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clienteId }) }).then(x => x.json()).catch(() => null)
    if (r?.url) window.open(r.url, '_blank')
    else toast(r?.error || tr('dash.falha-cobranca'), 'erro')
  }

  // ---- Brands Board ----
  async function salvarBrand() {
    if (!verComoClienteId) return
    // Trava anti-sobrescrita: nao deixa gravar um Brand Board totalmente vazio por cima
    // de dados que ja existem (evita perda acidental por form carregado vazio).
    const formVazio = !['segmento', 'palavrasChave', 'descricao', 'publicoAlvo', 'tomDeVoz', 'preferencias'].some(k => (brandForm as any)[k]?.trim?.()) && !(brandForm.documentoMarca || '').trim()
    const clienteAtual: any = clientes.find(c => c.id === verComoClienteId)
    const tinhaDados = !!(clienteAtual && (clienteAtual.segmento || clienteAtual.palavrasChave || clienteAtual.descricao || clienteAtual.publicoAlvo || clienteAtual.tomDeVoz || clienteAtual.preferencias || clienteAtual.documentoMarca))
    if (formVazio && tinhaDados) {
      if (!(await confirmar(tr('dash.dlg-brand-vazio'), { titulo: tr('dash.tit-brand-vazio'), okLabel: tr('dash.ok-salvar-assim'), perigo: true }))) return
    }
    setSalvandoBrand(true); setBrandMsg('')
    const r = await fetch('/api/clientes', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: verComoClienteId, ...brandForm }),
    }).then(x => x.json()).catch(() => null)
    setSalvandoBrand(false)
    if (!r || r.error) { setBrandMsg(r?.error ? `Erro ao salvar: ${r.error}` : tr('dash.erro-salvar-tente')); setTimeout(() => setBrandMsg(''), 6000); return }
    // Atualiza a lista local imediatamente (nao depende do cache) para nao "sumir"
    setClientes(cs => cs.map((c: any) => c.id === verComoClienteId ? { ...c, ...brandForm } : c))
    setBrandMsg(tr('dash.identidade-salva'))
    setBrandModo('card')
    setTimeout(() => setBrandMsg(''), 4000)
  }

  async function excluirBrand() {
    if (!verComoClienteId) return
    if (!(await confirmar(tr('dash.dlg-excluir-brand'), { titulo: tr('dash.excluir-brand-board'), okLabel: tr('comum.excluir'), perigo: true }))) return
    const vazio = { segmento: '', palavrasChave: '', descricao: '', publicoAlvo: '', tomDeVoz: '', preferencias: '', documentos: [], documentoMarca: '', documentoMarcaGeradoEm: '' }
    await fetch('/api/clientes', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: verComoClienteId, ...vazio }),
    })
    setBrandForm(vazio)
    await fetch('/api/clientes').then(r => r.json()).then(setClientes)
    setBrandModo('editar')
  }

  async function enviarDocBrand(arquivo: File) {
    setEnviandoDoc(true)
    const url = await enviarImagem(arquivo) // mesmo fluxo de upload (aceita documentos)
    if (url) setBrandForm((b: any) => ({ ...b, documentos: [...(b.documentos || []), { nome: arquivo.name, url }] }))
    setEnviandoDoc(false)
  }

  async function gerarDocumentoIA() {
    if (!verComoClienteId) return
    // Regenerar consome créditos da IA — confirmar antes
    if (brandForm.documentoMarca && !(await confirmar(tr('dash.dlg-regerar-doc'), { titulo: tr('dash.tit-regerar-doc'), okLabel: tr('dash.ok-continuar') }))) return
    // Garante que o Brand Board atual está salvo antes de gerar
    await salvarBrand()
    setGerandoDocIA(true); setDocIAMsg(tr('dash.pesquisando-nicho'))
    try {
      const r = await fetch('/api/brand/gerar-documento', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clienteId: verComoClienteId }),
      })
      // Erro antes de começar (sem permissão, sem chave) ainda vem como JSON.
      if (!r.ok) { setDocIAMsg((await r.json().catch(() => null))?.error || tr('dash.falha-gerar-doc')); return }
      // Daqui em diante o documento CHEGA ESCRITO AOS POUCOS: mostra na tela
      // enquanto a IA escreve, em vez de deixar a pessoa minutos no escuro.
      const { dados } = await lerStreamDeTexto<{ ok?: boolean; erro?: string; documentoMarca?: string; documentoMarcaGeradoEm?: string }>(
        r.body, t => setDocIAPreview(t),
      )
      setDocIAPreview('')
      if (!dados || dados.erro) { setDocIAMsg(dados?.erro || tr('dash.falha-gerar-doc')); return }
      const data = dados
      await fetch('/api/clientes').then(res => res.json()).then(setClientes)
      setDocIAMsg(tr('dash.doc-gerado'))
      setTimeout(() => setDocIAMsg(''), 5000)
    } catch {
      setDocIAMsg(tr('dash.erro-conexao-doc'))
    } finally {
      setGerandoDocIA(false)
    }
  }

  function removerDocBrand(idx: number) {
    setBrandForm((b: any) => ({ ...b, documentos: (b.documentos || []).filter((_: any, i: number) => i !== idx) }))
  }

  async function carregarListening() {
    if (!verComoClienteId) return
    setListeningLoading(true); setListeningData(null)
    const data = await fetch(`/api/social-listening?clienteId=${verComoClienteId}`).then(r => r.json()).catch(() => null)
    setListeningData(data)
    setListeningLoading(false)
  }

  async function excluirCliente(id: string, nome: string) {
    if (!(await confirmar(tr('dash.dlg-excluir-cliente', { nome }), { titulo: tr('dash.tit-excluir-cliente'), okLabel: tr('comum.excluir'), perigo: true }))) return
    await fetch('/api/clientes', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    })
    fetch('/api/clientes').then(r => r.json()).then(setClientes)
  }

  // Arquivar/Restaurar cliente: some das listas/seletores e do Planner/Studio/Tarefas
  // (o servidor esconde o conteúdo de cliente arquivado) + corta o acesso ao portal.
  // Reversível — restaurar traz tudo de volta. Nada é apagado.
  async function arquivarCliente(id: string, nome: string, arquivar: boolean) {
    if (arquivar && !(await confirmar(`Arquivar "${nome}"? Ele some das listas, dos seletores e do Planner/Studio/Tarefas, e o acesso ao portal dele é cortado. Você pode restaurar depois — nada é apagado.`, { titulo: tr('dash.tit-arquivar-cliente'), okLabel: tr('dash.ok-arquivar') }))) return
    await fetch('/api/clientes', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, arquivado: arquivar, arquivadoEm: arquivar ? new Date().toISOString() : '' }) })
    setEditandoCliente(null)
    fetch('/api/clientes').then(r => r.json()).then(setClientes)
    fetch('/api/clientes?arquivados=1').then(r => r.json()).then(d => setClientesArquivados(Array.isArray(d) ? d : [])).catch(() => {})
    toast(arquivar ? tr('dash.cliente-arquivado') : tr('dash.cliente-restaurado'), 'sucesso')
  }

  function iniciarEdicaoUsuario(u: any) {
    setEditandoUsuario(u.email)
    setEdicaoUsuario({ nome: u.nome, role: u.role, novaSenha: '', cargo: u.cargo || '', funcaoVendas: (u as any).funcaoVendas || '', areaSaude: (u as any).areaSaude || '', corAgenda: (u as any).corAgenda || '', permissoes: (u as any).permissoes, permissoesGranular: (u as any).permissoesGranular, foto: u.foto || '', clienteId: u.clienteId || '', lojaId: (u as any).lojaId || '', custoHora: u.custoHora || 0, salarioFixo: u.salarioFixo || 0, valorPorProjeto: (u as any).valorPorProjeto || 0, qtdProjetos: (u as any).qtdProjetos || 0 } as any)
    setVerSenhaEdicao(false)
  }

  async function salvarEdicaoUsuario(email: string) {
    await fetch('/api/usuarios', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, nome: edicaoUsuario.nome, role: edicaoUsuario.role, cargo: edicaoUsuario.cargo, funcaoVendas: (edicaoUsuario as any).funcaoVendas || '', areaSaude: (edicaoUsuario as any).areaSaude ?? '', corAgenda: (edicaoUsuario as any).corAgenda ?? '', recebeAgenda: (edicaoUsuario as any).recebeAgenda ?? !!(edicaoUsuario as any).areaSaude, permissoes: (edicaoUsuario as any).permissoes ?? null, permissoesGranular: (edicaoUsuario as any).permissoesGranular ?? null, foto: edicaoUsuario.foto, clienteId: (edicaoUsuario as any).clienteId || '', lojaId: (edicaoUsuario as any).lojaId ?? '', custoHora: edicaoUsuario.custoHora || 0, salarioFixo: edicaoUsuario.salarioFixo || 0, valorPorProjeto: edicaoUsuario.valorPorProjeto || 0, qtdProjetos: edicaoUsuario.qtdProjetos || 0, tipoTurismo: (edicaoUsuario as any).tipoTurismo ?? '', cnh: (edicaoUsuario as any).cnh ?? '', telefone: (edicaoUsuario as any).telefone ?? '', novaSenha: edicaoUsuario.novaSenha || undefined }),
    })
    setEditandoUsuario(null)
    fetch('/api/usuarios').then(r => r.json()).then(setUsuarios)
  }

  async function excluirUsuario(email: string, nome: string) {
    if (!(await confirmar(tr('dash.dlg-excluir-colaborador', { nome }), { titulo: tr('dash.tit-excluir-colaborador'), okLabel: tr('comum.excluir'), perigo: true }))) return
    await fetch('/api/usuarios', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    })
    fetch('/api/usuarios').then(r => r.json()).then(setUsuarios)
  }

  // Validação do formulário de novo cliente — não deixa confirmar com dados incompletos/incorretos
  const clienteNomeValido = novoCliente.nome.trim().length >= 2
  const clienteInstagramValido = novoCliente.instagram.trim().length >= 2
  const clienteEmailValido = !novoCliente.loginEmail.trim() || emailValido(novoCliente.loginEmail)
  const clienteFormValido = clienteNomeValido && clienteInstagramValido && clienteEmailValido
  // Foto do usuário logado (para o avatar do cluster) — usa o cadastro ou a imagem da sessão
  const minhaFoto = (usuarios.find((u: any) => u.email === (session?.user as any)?.email) as any)?.foto || (session?.user as any)?.image || ''

  // Item de menu com ícone — mostra só o ícone quando a sidebar está recolhida
  function NavBtn({ chave, label, onClick, badge, fontSize = 14 }: { chave: string; label: string; onClick?: () => void; badge?: number; fontSize?: number }) {
    // Permissão detalhada por aba (esconde a tela para quem não pode vê-la).
    if (ABAS_PERM.some(a => a.key === chave) && !podeAbaDash(chave)) return null
    // Modo clínica: telas de agência somem para TODOS, admin incluso
    if (ocultas.includes(chave)) return null
    // O nome da área vem do dicionário quando existe: um lugar só decide como cada tela se
    // chama, em qualquer idioma (lib/i18n). O `label` da chamada é o reserva.
    const texto = TEXTOS[`nav.${chave}`] ? area(chave) : label
    const ativo = aba === chave
    // Ao clicar com a sidebar recolhida, expande automaticamente
    const aoClicar = () => { if (onClick) onClick(); else setAba(chave as any); if (recolhida) { setRecolhida(false); try { localStorage.setItem('sidebarRecolhida', '0') } catch {} } }
    return (
      <button title={recolhida ? texto : undefined} onClick={aoClicar} className={ativo ? 'v2-nav on' : 'v2-nav'}
        style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: recolhida ? 'center' : 'space-between', gap: 11, width: '100%', padding: recolhida ? '10px 0' : '9px 10px', border: 'none', borderRadius: 10, cursor: 'pointer', textAlign: 'left', fontWeight: ativo ? 500 : 400, color: ativo ? 'var(--v2-amber)' : 'var(--v2-ink2)', background: ativo ? 'var(--v2-amber-bg)' : 'transparent', fontSize, fontFamily: 'var(--v2-font)', transition: 'background 120ms, color 120ms' }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <span style={{ display: 'flex', flexShrink: 0, color: ativo ? 'var(--v2-amber)' : 'var(--v2-ink3)', opacity: ativo ? 1 : 0.85 }}><Icon size={17}><path d={ICONE_ABA[chave] || ICONE_ABA.default} /></Icon></span>
          {!recolhida && <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{texto}</span>}
        </span>
        {!recolhida && !!badge && <span style={{ fontSize: 11.5, fontWeight: 500, color: ativo ? 'var(--v2-amber)' : 'var(--v2-ink3)', fontVariantNumeric: 'tabular-nums' }}>{badge > 99 ? '99+' : badge}</span>}
        {recolhida && !!badge && <span style={{ position: 'absolute', top: 7, right: 12, width: 7, height: 7, borderRadius: '50%', background: 'var(--v2-amber-on)' }} />}
      </button>
    )
  }

  // Validação do formulário de novo usuário — nome, e-mail, senha e nível de acesso obrigatórios
  const usuarioNomeValido = novoUsuario.nome.trim().length >= 2
  const usuarioEmailValido = emailValido(novoUsuario.email)
  const usuarioSenhaValida = novoUsuario.senha.trim().length >= 6
  const usuarioRoleValido = !!novoUsuario.role
  const usuarioFormValido = usuarioNomeValido && usuarioEmailValido && usuarioSenhaValida && usuarioRoleValido

  if (status === 'loading') return splash
    ? <SplashRegra pronto={false} onFim={() => setSplash(false)} tema={tema} />
    : <div style={{ display: 'flex', height: '100vh', alignItems: 'center', justifyContent: 'center' }}><p>{tr('conta.carregando')}</p></div>

  // RAIZ DO PAINEL — tema escuro de VERDADE (tokens), sem o antigo filter:invert.
  // O filtro criava containing block para ~80 elementos position:fixed e estourava
  // o layout; agora cada cor lê var(--v2-*) e o tema troca no <html> (efeito acima),
  // então portais (modais no body) também acompanham.
  return (
    <div className="soma10-v2" data-theme={tema === 'escuro' ? 'dark' : 'light'} style={{ minHeight: '100vh', background: 'var(--v2-ground)', color: 'var(--v2-ink)', fontFamily: 'var(--v2-font)' }}>
      <style jsx global>{`
        /* Rail do layout novo (escopo PRÓPRIO — nunca em .soma10-v2, que é só tokens) */
        .v2-rail::-webkit-scrollbar { display: none; }
        .v2-rail .v2-nav:hover { background: var(--v2-surface2) !important; color: var(--v2-ink) !important; }
        .v2-rail .v2-nav.on:hover { background: var(--v2-amber-bg) !important; color: var(--v2-amber) !important; }
        .v2-rail select { font-family: var(--v2-font); }
        @keyframes shimmer {
          0% { opacity: 1; }
          50% { opacity: 0.4; }
          100% { opacity: 1; }
        }
      `}</style>
      {splash && <SplashRegra pronto={true} onFim={() => setSplash(false)} tema={tema} />}
      {/* Controles flutuantes (topo-direito) — substitui a antiga barra preta */}
      <div ref={clusterTopoRef} className="soma10-v2 soma10-no-invert" data-theme={tema === 'escuro' ? 'dark' : 'light'} style={{ position: 'fixed', top: mobile ? 'calc(12px + env(safe-area-inset-top))' : 14, right: mobile ? 12 : 18, zIndex: 120, display: 'flex', alignItems: 'center', background: 'var(--v2-surface)', color: 'var(--v2-ink)', borderRadius: 999, padding: '6px 12px', boxShadow: '0 6px 20px rgba(0,0,0,0.12)', border: '1px solid var(--v2-rule)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          {/* Alternar modo claro/escuro */}
          <button onClick={alternarTema} title={tema === 'escuro' ? tr('dash.mudar-claro') : tr('dash.mudar-escuro')} style={{
            background: 'none', border: 'none', cursor: 'pointer', color: 'var(--v2-ink2)',
            width: 34, height: 34, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            {tema === 'escuro' ? <IconSun size={18} /> : <IconMoon size={18} />}
          </button>

          {/* Sininho de notificações — popup dropdown */}
          <div style={{ position: 'relative' }}>
            <button onClick={() => setInboxAberto(v => { const novo = !v; if (novo && notificacoes.some(n => !n.lida)) marcarTodasNotificacoesLidas(); return novo })} title={tr('dash.notificacoes')} style={{
              position: 'relative', background: 'none', border: 'none', cursor: 'pointer', fontSize: 18, color: 'var(--v2-ink2)',
              width: 34, height: 34, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <IconBell size={18} />
              {notificacoes.some(n => !n.lida) && (
                <span style={{
                  position: 'absolute', top: 2, right: 2, minWidth: 16, height: 16, borderRadius: 999, background: 'var(--v2-hot)',
                  color: 'var(--v2-surface)', fontSize: 10, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 4px', border: '2px solid var(--v2-surface)',
                }}>
                  {notificacoes.filter(n => !n.lida).length > 9 ? '9+' : notificacoes.filter(n => !n.lida).length}
                </span>
              )}
            </button>

            {inboxAberto && (
              <>
                <div onClick={fecharFora(() => setInboxAberto(false), { perguntar: false })} style={{ position: 'fixed', inset: 0, zIndex: 199 }} />
                <div style={{ position: 'absolute', top: 44, right: 0, width: 360, maxHeight: 460, overflowY: 'auto', background: 'var(--v2-surface)', borderRadius: 14, boxShadow: '0 12px 36px rgba(0,0,0,0.18)', border: '1px solid var(--v2-rule)', zIndex: 200 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderBottom: '1px solid var(--v2-rule)', position: 'sticky', top: 0, background: 'var(--v2-surface)' }}>
                    <span style={{ fontWeight: 800, fontSize: 14, color: 'var(--v2-ink)' }}>{tr('dash.notificacoes')}</span>
                    <button onClick={() => { setInboxAberto(false); setAba('inbox' as any) }} style={{ background: 'none', border: 'none', color: 'var(--v2-info)', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>{tr('dash.ver-todas')}</button>
                  </div>
                  {notificacoes.length === 0 ? (
                    <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--v2-ink3)', fontSize: 13 }}>{tr('dash.nenhuma-notificacao')}</div>
                  ) : (
                    notificacoes.slice(0, 12).map(n => (
                      <div key={n.id} onClick={() => {
                        if (!n.lida) marcarNotificacaoLida(n.id)
                        if (n.tarefaId) { setInboxAberto(false); abrirTarefaPorId(n.tarefaId) }
                        else if (n.postId) { const p = posts.find((x: any) => x.id === n.postId); if (p) { setInboxAberto(false); setPostPreview(p) } }
                        else if (n.tipo?.startsWith('tarefa_')) { setInboxAberto(false); setAba('tarefas' as any) }
                        else if (n.tipo === 'mensagem_privada') { setInboxAberto(false); setAba('mensagens' as any) }
                      }} style={{ padding: '12px 16px', borderBottom: '1px solid var(--v2-surface1)', cursor: 'pointer', background: n.lida ? 'var(--v2-surface)' : 'var(--v2-amber-bg)', display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                        <span style={{ width: 8, height: 8, borderRadius: '50%', background: n.lida ? 'transparent' : 'var(--v2-amber-on)', marginTop: 5, flexShrink: 0 }} />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: 'var(--v2-ink)' }}>{n.titulo}</p>
                          <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--v2-ink3)', lineHeight: 1.4 }}>{n.mensagem}</p>
                          <p style={{ margin: '4px 0 0', fontSize: 11, color: 'var(--v2-ink3)' }}>{new Date(n.criadoEm).toLocaleString(localeDe(idioma), { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>
                        </div>
                        <button onClick={e => { e.stopPropagation(); excluirNotificacao(n.id) }} title={tr('comum.excluir')} style={{ background: 'none', border: 'none', color: 'var(--v2-ink3)', cursor: 'pointer', fontSize: 16, lineHeight: 1, padding: 2, flexShrink: 0 }}>×</button>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </div>

          {role === 'admin' && !mobile && (
            <select value={verComoPapel ? `papel:${verComoPapel}` : ''} onChange={e => {
              const v = e.target.value
              if (v === '_reset') { setVerComoClienteId(''); setVerComoPapel(''); return }
              // Prever a visão de um PAPEL (colaborador) — só muda a navegação, não as capacidades
              if (v.startsWith('papel:')) { setVerComoPapel(v.replace('papel:', '') as any); setAba('home'); return }
            }} style={{ padding: '4px 8px', borderRadius: 8, border: `1px solid ${verComoPapel ? 'var(--v2-amber-on)' : 'var(--v2-rule)'}`, background: verComoPapel ? 'var(--v2-amber-bg)' : 'var(--v2-surface)', color: 'var(--v2-ink2)', fontSize: 11, cursor: 'pointer' }}>
              <option value="">{tr('topo.ver-como')}</option>
              {(verComoPapel || verComoClienteId) && <option value="_reset">{tr('dash.voltar-minha-visao')}</option>}
              <optgroup label="Colaboradores (papel)">
                <option value="papel:gerente">{tr('dash.como-gerente')}</option>
                <option value="papel:usuario">{tr('dash.como-usuario')}</option>
              </optgroup>
            </select>
          )}
          <button onClick={() => setAba('minha-conta' as any)} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'none', border: 'none', cursor: 'pointer', padding: 0 }} title={tr('dash.minha-conta')}>
            <div style={{ width: 30, height: 30, borderRadius: '50%', overflow: 'hidden', background: minhaFoto ? 'var(--v2-surface2)' : 'var(--v2-amber-on)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              {minhaFoto
                ? <img src={minhaFoto} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                : <span style={{ color: 'var(--v2-ink)', fontSize: 12, fontWeight: 800 }}>{session?.user?.name?.[0]?.toUpperCase()}</span>}
            </div>
            {!mobile && <span style={{ fontSize: 13, color: 'var(--v2-ink2)', fontWeight: 600 }}>{session?.user?.name}</span>}
          </button>
          {!mobile && <span style={{ background: 'var(--v2-amber-on)', color: '#17150E', borderRadius: 12, padding: '2px 10px', fontSize: 11, fontWeight: 700 }}>{role}</span>}
          <button onClick={() => signOut()} style={{ background: 'none', border: '1.5px solid var(--v2-rule)', borderRadius: 8, padding: '4px 12px', cursor: 'pointer', fontSize: 12, fontWeight: 600, color: 'var(--v2-ink2)' }}>{tr('topo.sair')}</button>
        </div>
      </div>

      {/* PRÓXIMAS TAREFAS (dono, 20/10) — na faixa do topo que o conteúdo já reserva (70px),
          entre o menu e o cluster do topo-direito. Clicar abre a tarefa aqui mesmo. */}
      {(() => {
        const esquerda = mobile ? 62 : (recolhida ? 66 : 232) + 28
        const direita = clusterTopoLarg + (mobile ? 12 : 18) + 12
        return (
          <BarraProximasTarefas onAbrir={abrirTarefaPorId} tema={tema === 'escuro' ? 'escuro' : 'claro'} estilo={{
            position: 'fixed', top: mobile ? 'calc(12px + env(safe-area-inset-top))' : 14, left: esquerda,
            width: `calc(100vw - ${esquerda + direita}px)`, zIndex: 119,
          }} />
        )
      })()}

      {/* Menu hamburguer (mobile) — abre o drawer da sidebar */}
      {mobile && !menuMobile && (
        <button onClick={() => setMenuMobile(true)} aria-label={tr('dash.menu')} className="soma10-no-invert"
          style={{ position: 'fixed', top: 'calc(12px + env(safe-area-inset-top))', left: 12, zIndex: 120, width: 40, height: 40, borderRadius: 12, background: 'var(--v2-surface)', border: '1px solid var(--v2-rule)', boxShadow: '0 6px 20px rgba(0,0,0,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--v2-ink)" strokeWidth="2.2" strokeLinecap="round"><path d="M3 6h18M3 12h18M3 18h18"/></svg>
        </button>
      )}
      {/* Backdrop do drawer (mobile) */}
      {mobile && menuMobile && (
        <div onClick={fecharFora(() => setMenuMobile(false), { perguntar: false })} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 150 }} />
      )}

      <div style={{ display: 'flex', alignItems: 'flex-start', ...(mobile ? {} : { height: '100vh', overflow: 'hidden' }) }}>
        {/* Sidebar */}
        <aside className="soma10-v2 soma10-no-invert v2-rail" data-theme={tema === 'escuro' ? 'dark' : 'light'} style={mobile ? {
          width: 264, background: 'var(--v2-surface)', color: 'var(--v2-ink)', fontFamily: 'var(--v2-font)', borderRight: '1px solid var(--v2-rule)', boxSizing: 'border-box',
          padding: 'calc(22px + env(safe-area-inset-top)) 16px calc(22px + env(safe-area-inset-bottom))',
          position: 'fixed', top: 0, left: 0, height: '100vh', overflowY: 'auto', zIndex: 200,
          transform: menuMobile ? 'translateX(0)' : 'translateX(-100%)', transition: 'transform 0.25s ease',
          boxShadow: menuMobile ? '2px 0 16px rgba(0,0,0,0.18)' : 'none',
        } : {
          width: recolhida ? 66 : 232, flexShrink: 0, background: 'var(--v2-surface)', color: 'var(--v2-ink)', fontFamily: 'var(--v2-font)', borderRight: '1px solid var(--v2-rule)',
          height: '100vh', overflowY: 'auto', padding: recolhida ? '22px 10px' : '24px 16px', boxSizing: 'border-box', transition: 'width 0.18s', scrollbarWidth: 'none',
        }}>
          {/* Logo no topo — wordmark quando expandida, ícone quando recolhida */}
          <div onClick={() => { if (!ehCliente) setVerComoClienteId(''); setAba(ehCliente ? 'aprovacoes' : 'home'); setPostPreview(null); setInboxAberto(false) }} style={{ display: 'flex', alignItems: 'center', justifyContent: recolhida ? 'center' : 'flex-start', cursor: 'pointer', padding: '4px 6px 16px', marginBottom: 4, borderBottom: '1px solid var(--v2-surface1)' }} title={tr('dash.ir-inicio')}>
            {recolhida
              ? <div style={{ background: 'var(--v2-ink)', borderRadius: 10, width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}><img src="/logo.svg" alt="Soma10" style={{ width: 24, height: 24, objectFit: 'contain' }} /></div>
              : <img src={tema === 'escuro' ? '/soma10-logo-dark.png' : '/soma10-logo.png'} alt="Soma10" style={{ height: 28, width: 'auto', maxWidth: 160, objectFit: 'contain' }} />}
          </div>
          {/* PAINEL DO CLIENTE — nav simplificada */}
          {ehCliente && clienteEmVisualizacao && (
            <div style={{ marginBottom: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', marginBottom: 10 }}>
                <span style={{ width: 32, height: 32, borderRadius: '50%', overflow: 'hidden', background: 'var(--v2-surface2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 13, color: 'var(--v2-ink)', flexShrink: 0 }}>
                  <AvatarCliente logo={clienteEmVisualizacao.logo} nome={clienteEmVisualizacao.nome} />
                </span>
                <div>
                  <p style={{ margin: 0, fontWeight: 700, fontSize: 14, color: 'var(--v2-ink)' }}>{clienteEmVisualizacao.nome}</p>
                  <p style={{ margin: '2px 0 0', fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('dash.painel-cliente')}</p>
                </div>
              </div>
              <nav style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {(['aprovacoes', 'playbook'] as const).map(a => (
                  <button key={a} onClick={() => setAba(a as any)} style={{
                    padding: '11px 14px', border: 'none', borderRadius: 10, cursor: 'pointer', textAlign: 'left',
                    fontWeight: aba === a ? 500 : 400, color: aba === a ? 'var(--v2-amber)' : 'var(--v2-ink2)',
                    background: aba === a ? 'var(--v2-amber-bg)' : 'transparent', fontSize: 14, fontFamily: 'var(--v2-font)',
                  }}>
                    {area(a === 'aprovacoes' ? 'aprovacoes' : 'playbook')}
                  </button>
                ))}
              </nav>
            </div>
          )}

          {/* Seletor de visualização por cliente — primeira coisa exibida (equipe).
              Oculto no turismo, na clínica e na cidadania: essas instâncias não têm
              "clientes" de agência (sub-accounts) — a aba clientes já é oculta nos
              três perfis. Na cidadania o cliente é PESSOA (contato do CRM) e o que
              se acompanha é o Processo, não uma sub-conta de marca. */}
          {/* Seletor de loja do varejo (telefonia) — Todas (rede) + cada unidade.
              Reaproveita o lugar do sub-account; operador travado não tem seletor. */}
          {podeTrocarLoja && !recolhida && (
            <div style={{ marginBottom: 20 }}>
              <label style={{ display: 'block', fontSize: 10.5, fontWeight: 500, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.14em', marginBottom: 6, padding: '0 10px' }}>{tr('dash.ver-loja')}</label>
              <select value={verComoLojaId} onChange={e => setVerComoLojaId(e.target.value)} style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: `1.5px solid ${verComoLojaId ? 'var(--v2-amber-on)' : 'var(--v2-rule)'}`, background: verComoLojaId ? 'var(--v2-amber-bg)' : 'var(--v2-surface)', color: 'var(--v2-ink)', fontSize: 13, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer' }}>
                <option value="">{tr('dash.todas-rede')}</option>
                {lojasTel.map(l => <option key={l.id} value={l.id}>{l.nome}</option>)}
              </select>
            </div>
          )}
          {/* Seletor "Acessar sub-account" REMOVIDO da sidebar (decisão do dono, 06/09:
              não era produtivo). O modo "ver como cliente" continua existindo por
              outros caminhos; aqui só fica o cartão de SAÍDA quando ele está ativo. */}
          {!!verComoClienteId && !ehCliente && !ehVendas && !recolhida && !perfilTurismo && !perfilClinica && !perfilCidadania && !perfilTelefonia && <div style={{ marginBottom: 20 }}>
            <label style={{ display: 'block', fontSize: 10.5, fontWeight: 500, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.14em', marginBottom: 6, padding: '0 10px' }}>
              {verComoClienteId ? tr('dash.vendo-como-cliente') : tr('dash.cliente')}
            </label>
            {verComoClienteId ? (
              // Cliente travado: cada cliente é único, sem opção de trocar para outro
              <div style={{ background: 'var(--v2-amber-bg)', border: '1px solid var(--v2-amber-on)', borderRadius: 12, padding: '10px 12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <span style={{ width: 28, height: 28, borderRadius: '50%', overflow: 'hidden', background: 'var(--v2-amber-on)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 12, color: '#17150E', flexShrink: 0, border: '1px solid var(--v2-amber-bg)' }}>
                    <AvatarCliente logo={clienteEmVisualizacao?.logo} nome={clienteEmVisualizacao?.nome} />
                  </span>
                  <p style={{ margin: 0, fontSize: 13, fontWeight: 500, color: 'var(--v2-ink)' }}>
                    {clienteEmVisualizacao?.nome || tr('dash.cliente')}
                  </p>
                </div>
                <button onClick={() => { setVerComoClienteId('') }} style={{
                  background: 'none', border: 'none', color: 'var(--v2-amber)', fontWeight: 500, fontSize: 11.5, fontFamily: 'inherit',
                  cursor: 'pointer', textDecoration: 'underline', padding: 0, display: 'inline-flex', alignItems: 'center', gap: 5,
                }}>
                  <IconBack size={13} /> Voltar ao Painel
                </button>
              </div>
            ) : (
              <div>
                {/* Cabecalho colapsavel — clique para abrir a busca/lista */}
                <button onClick={() => setClientesAberto(v => !v)} style={{
                  width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderRadius: 10,
                  border: '1.5px solid var(--v2-rule)', background: 'var(--v2-surface2)', cursor: 'pointer', fontFamily: 'inherit',
                }}>
                  <span style={{ color: 'var(--v2-ink3)', display: 'flex' }}><IconSearch size={14} /></span>
                  <span style={{ flex: 1, textAlign: 'left', fontSize: 13, fontWeight: 600, color: clienteEmVisualizacao ? 'var(--v2-ink)' : 'var(--v2-ink3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {clienteEmVisualizacao ? clienteEmVisualizacao.nome : 'Acessar cliente (sub-account)'}
                  </span>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--v2-ink3)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ transform: clientesAberto ? 'rotate(180deg)' : 'none', transition: 'transform .2s', flexShrink: 0 }}><path d="M6 9l6 6 6-6" /></svg>
                </button>

                {clientesAberto && (
                  <>
                    <div style={{ position: 'relative', marginTop: 6 }}>
                      <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--v2-ink3)', pointerEvents: 'none', display: 'flex' }}><IconSearch size={14} /></span>
                      <input
                        value={buscaCliente}
                        onChange={e => setBuscaCliente(e.target.value)}
                        placeholder={tr('dash.buscar-cliente')}
                        autoFocus
                        style={{
                          width: '100%', padding: '10px 12px 10px 34px', borderRadius: 10, border: '1.5px solid var(--v2-rule)',
                          fontSize: 13, fontWeight: 600, background: 'var(--v2-surface)', color: 'var(--v2-ink)', fontFamily: 'inherit', boxSizing: 'border-box',
                        }}
                      />
                    </div>
                    <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 2, maxHeight: 260, overflowY: 'auto' }}>
                      <button onClick={() => { setVerComoClienteId(''); setBuscaCliente(''); setClientesAberto(false) }} style={{
                        textAlign: 'left', padding: '8px 10px', borderRadius: 8, border: 'none', cursor: 'pointer',
                        background: 'transparent', color: 'var(--v2-ink3)', fontSize: 12, fontWeight: 700,
                      }}>
                        Visão da agência (todos)
                      </button>
                      {clientes
                        .filter(c => c.nome.toLowerCase().includes(buscaCliente.toLowerCase()))
                        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt', { sensitivity: 'base' }))
                        .map(c => (
                          <button key={c.id} onClick={() => {
                            // Acessa a sub-account no portal. O portal carrega o Brand Board do
                            // proprio cliente por id — nao pre-popular aqui (evita misturar clientes).
                            setViewAsClient(false); setBuscaCliente(''); setClientesAberto(false); router.push(`/cliente/${c.id}`)
                          }} style={{
                            textAlign: 'left', padding: '7px 10px', borderRadius: 8, border: 'none', cursor: 'pointer',
                            background: 'transparent', color: 'var(--v2-ink)', fontSize: 13, fontWeight: 600,
                            display: 'flex', alignItems: 'center', gap: 8,
                          }}>
                            <span style={{ width: 24, height: 24, borderRadius: '50%', overflow: 'hidden', background: c.corPrimaria || '#eee', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 11, color: c.corSecundaria || '#111' }}>
                              <AvatarCliente logo={c.logo} nome={c.nome} clienteId={c.id} />
                            </span>
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.nome}</span>
                          </button>
                        ))}
                      {buscaCliente && clientes.filter(c => c.nome.toLowerCase().includes(buscaCliente.toLowerCase())).length === 0 && (
                        <p style={{ margin: '4px 10px', fontSize: 12, color: 'var(--v2-ink3)' }}>{tr('dash.nenhum-cliente-encontrado')}</p>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>}

          {!ehCliente && !ehVendas && <div style={{ height: 1, background: 'var(--v2-surface2)', margin: '0 0 16px' }} />}

          {/* NIVEL VENDAS — papel isolado: so CRM, Meu dia, Personal list, Mensagens */}
          {ehVendas && (
            <nav style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {!recolhida && <span style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: '0 0 6px', padding: '0 4px' }}>{tr('dash.vendas')}</span>}
              {abasDoComercial(perfilInstancia).includes('seu-dia') && <NavBtn chave="seu-dia" label={tr('nav.seu-dia')} />}
              <NavBtn chave="crm" label="CRM" />
              {abasDoComercial(perfilInstancia).includes('agenda') && <NavBtn chave="agenda" label={tr('nav.agenda')} />}
              {perfilClinica && <NavBtn chave="metas" label="Metas" />}
              <NavBtn chave="conversao" label="Conversão & Retenção" />
              <NavBtn chave="meu-card" label="Meu perfil" onClick={() => router.push('/equipe/me')} />
              {abasDoComercial(perfilInstancia).includes('funcoes') && <NavBtn chave="funcoes" label={tr('nav.funcoes')} />}
              <NavBtn chave="lista-pessoal" label="Personal list" />
              <NavBtn chave="mensagens" label="Chat interno" onClick={() => { setAba('mensagens' as any); setChatNaoLidas(0) }} badge={chatNaoLidas} />
            </nav>
          )}

          {/* NIVEL AGENCIA — oculto na visao de cliente e de vendas */}
          {!verComoClienteId && !ehVendas && (
            <>
              {/* Telefonia: menu na ORDEM pedida pelo dono (Painel · Meu dia · Personal
                  list · Produtos · PDV · CRM · Tarefas); o resto segue abaixo normal. */}
              {perfilTelefonia && (
                <nav style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <NavBtn chave="home" label="Painel" />
                  <NavBtn chave="meu-card" label="Meu perfil" onClick={() => router.push('/equipe/me')} />
                  <NavBtn chave="lista-pessoal" label="Personal list" />
                  {podeGrupo('crm') && <><NavBtn chave="produtos" label="Produtos" /><NavBtn chave="vendas" label="Vendas (PDV)" /><NavBtn chave="crm" label="CRM" /></>}
                  {podeGrupo('producao') && !ocultas.includes('tarefas') && <NavBtn chave="tarefas" label="Tarefas" />}
                </nav>
              )}
              {([
                { titulo: '', grupo: '', itens: (perfilTelefonia ? [] : [['home', 'Painel'], ['meu-card', tr('dash.meu-perfil')], ...(role === 'admin' ? [['equipe', 'Equipe']] : []), ...(perfilClinica ? [['funcoes', tr('nav.funcoes')]] : []), ['lista-pessoal', 'Personal list']]) as [string, string][] },
                { titulo: 'Produção', grupo: 'producao', itens: (perfilTelefonia ? [['agentes', 'Agentes de IA'], ['documentos', 'Documentos'], ['mapas', tr('nav.mapas')]] : [['tarefas', 'Tarefas'], ['studio', 'Studio'], ['agenda', 'Agenda'], ['planner', 'Planner'], ['agentes', 'Agentes de IA'], ['documentos', 'Documentos'], ['mapas', tr('nav.mapas')]]) as [string, string][] },
              ] as { titulo: string; grupo: string; itens: [string, string][] }[]).filter(g => (!g.grupo || podeGrupo(g.grupo)) && g.itens.length > 0 && !g.itens.every(([a]) => ocultas.includes(a))).map((grupo, gi) => (
                <nav key={gi} style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: gi === 0 ? 0 : 18 }}>
                  {grupo.titulo && !recolhida && <span style={{ display: 'block', fontSize: 10.5, fontWeight: 500, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.14em', margin: '0 0 6px', padding: '0 10px' }}>{tituloGrupo(grupo.grupo, grupo.titulo)}</span>}
                  {grupo.itens.map(([a, label]) => <NavBtn key={a} chave={a} label={label} onClick={a === 'meu-card' ? () => router.push('/equipe/me') : a === 'equipe' ? () => router.push('/equipe') : undefined} />)}
                </nav>
              ))}
              {/* Operação (turismo) — viagens, ônibus, reservas (adicionadas por brick) */}
              {perfilTurismo && podeGrupo('crm') && (
                <nav style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 12 }}>
                  {!recolhida && <span style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: '0 0 6px', padding: '0 4px' }}>{tr('dash.operacao')}</span>}
                  <NavBtn chave="viagens" label="Viagens" />
                  <NavBtn chave="calendario-viagens" label="Calendário" />
                  <NavBtn chave="reservas" label="Reservas" />
                  {/* Frota é CADASTRO, não trabalho do dia: o lugar dela é o hub de
                      Configurações (pedido do dono, 15/11). Fica aqui para quem NÃO
                      entra em Configurações — a aba é só de admin, e tirar o item
                      daqui para todos arrancaria a Frota do gerente. */}
                  {role !== 'admin' && <NavBtn chave="frota" label="Frota" />}
                </nav>
              )}
              {/* Clínica — catálogo de procedimentos e métodos (brick do perfil clínica) */}
              {perfilClinica && podeGrupo('crm') && (
                <nav style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 12 }}>
                  {!recolhida && <span style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: '0 0 6px', padding: '0 4px' }}>{tr('dash.clinica')}</span>}
                  <NavBtn chave="procedimentos" label="Procedimentos e Métodos" />
                </nav>
              )}
              {/* Assessoria (cidadania) — esteira de processos (brick do perfil cidadania) */}
              {perfilCidadania && podeGrupo('crm') && (
                <nav style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 12 }}>
                  {!recolhida && <span style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: '0 0 6px', padding: '0 4px' }}>{tr('dash.assessoria')}</span>}
                  <NavBtn chave="processos" label="Processos" />
                </nav>
              )}
              {/* Comunicação — acima de Estratégia */}
              <nav style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 12 }}>
                {!recolhida && <span style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: '0 0 6px', padding: '0 4px' }}>{tr('dash.comunicacao')}</span>}
                <NavBtn chave="inbox" label="Inbox" onClick={() => { setAba('inbox' as any); marcarTodasNotificacoesLidas() }} badge={notificacoes.filter(n => !n.lida).length} />
                <NavBtn chave="mensagens" label="Chat interno" onClick={() => { setAba('mensagens' as any); setChatNaoLidas(0) }} badge={chatNaoLidas} />
                <NavBtn chave="solicitacoes" label="Solicitações do cliente" onClick={() => setAba('solicitacoes' as any)} />
              </nav>
              {([
                { titulo: 'Estratégia', grupo: 'estrategia', itens: [['playbook', 'Playbook'], ['campanhas', 'Campanhas'], ['modelos', 'Modelos'], ['automacoes', 'Automações']] },
                { titulo: 'Vendas', grupo: 'crm', itens: (perfilTelefonia ? [] : [['crm', 'CRM'], ...(perfilClinica ? [['metas', 'Metas']] : []), ['conversao', 'Conversão & Retenção']]) as [string, string][] },
              ] as { titulo: string; grupo: string; itens: [string, string][] }[]).filter(g => podeGrupo(g.grupo) && g.itens.length > 0 && !g.itens.every(([a]) => ocultas.includes(a))).map((grupo) => (
                <nav key={grupo.grupo} style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 12 }}>
                  {grupo.titulo && !recolhida && <span style={{ display: 'block', fontSize: 10.5, fontWeight: 500, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.14em', margin: '0 0 6px', padding: '0 10px' }}>{tituloGrupo(grupo.grupo, grupo.titulo)}</span>}
                  {grupo.itens.map(([a, label]) => <NavBtn key={a} chave={a} label={label} onClick={a === 'meu-card' ? () => router.push('/equipe/me') : a === 'equipe' ? () => router.push('/equipe') : undefined} />)}
                </nav>
              ))}
              {(roleView === 'admin' || podeGrupo('financeiro') || podeGrupo('clientes')) && (recolhida ? (
                <>
                  <div style={{ height: 1, background: 'var(--v2-surface2)', margin: '10px 0' }} />
                  {podeGrupo('financeiro') && <NavBtn chave="rentabilidade" label="Financeiro" fontSize={13} />}
                  {(roleView === 'admin' || roleView === 'gerente') && <NavBtn chave="saude" label="Saúde dos clientes" fontSize={13} />}
                  {roleView === 'admin' && (<>
                    <NavBtn chave="carga" label="Carga da equipe" fontSize={13} />
                    <NavBtn chave="usuarios" label={tr('dash.colaboradores')} fontSize={13} />
                    <NavBtn chave="reunioes" label="Reuniões internas" fontSize={13} />
                    <NavBtn chave="candidaturas" label="Candidaturas" fontSize={13} />
                    <NavBtn chave="recrutamento" label="Trabalhe Conosco" fontSize={13} />
                  </>)}
                  {podeGrupo('clientes') && <NavBtn chave="clientes" label={tr('dash.clientes')} fontSize={13} />}
                  {roleView === 'admin' && <NavBtn chave="config" label="Configurações" fontSize={13} />}
                </>
              ) : (
                <>
                  {podeGrupo('financeiro') && (<>
                    <div style={{ height: 1, background: 'var(--v2-surface2)', margin: '12px 0' }} />
                    <span style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: '0 0 6px', padding: '0 4px' }}>{tr('dash.gestao')}</span>
                    <nav style={{ display: 'flex', flexDirection: 'column', gap: 2, marginBottom: 12 }}>
                      {(roleView === 'admin' || roleView === 'gerente') && <NavBtn chave="saude" label="Saúde dos clientes" fontSize={13} />}
                      <NavBtn chave="rentabilidade" label="Financeiro" fontSize={13} />
                    </nav>
                  </>)}
                  {roleView === 'admin' && (<>
                    {/* Pessoas e Cultura (inclui Carga da equipe) */}
                    <div style={{ height: 1, background: 'var(--v2-surface2)', margin: '12px 0' }} />
                    <span style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: '0 0 6px', padding: '0 4px' }}>{tr('dash.pessoas-cultura')}</span>
                    <nav style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <NavBtn chave="carga" label="Carga da equipe" fontSize={13} />
                      <NavBtn chave="usuarios" label={tr('dash.colaboradores')} fontSize={13} />
                      <NavBtn chave="reunioes" label="Reuniões internas" fontSize={13} />
                      <NavBtn chave="candidaturas" label="Candidaturas" fontSize={13} />
                      <NavBtn chave="recrutamento" label={tr('dash.pagina-trabalhe-conosco')} fontSize={13} />
                    </nav>
                  </>)}
                  {(roleView === 'admin' || podeGrupo('clientes')) && (<>
                    {/* Configurações — por último */}
                    <div style={{ height: 1, background: 'var(--v2-surface2)', margin: '12px 0' }} />
                    <button onClick={() => setConfigAberto(v => !v)} style={{
                      width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 4px', margin: '0 0 6px',
                      background: 'none', border: 'none', cursor: 'pointer',
                    }}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{tr('nav.config')}</span>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--v2-ink3)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ transform: configAberto ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }}><path d="M6 9l6 6 6-6" /></svg>
                    </button>
                    {configAberto && (
                    <nav style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      {roleView === 'admin' && <NavBtn chave="config" label="Geral" fontSize={13} />}
                      {podeGrupo('clientes') && <NavBtn chave="clientes" label={tr('dash.clientes')} fontSize={13} />}
                    </nav>
                    )}
                  </>)}
                </>
              ))}
            </>
          )}

          {/* NIVEL CLIENTE — so na visualizacao como cliente (equipe vendo como) */}
          {verComoClienteId && !ehCliente && (
            <div>
              {!recolhida && <>
                <p style={{ margin: '0 0 4px', padding: '0 4px', fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{tr('dash.cliente')}</p>
                <p style={{ margin: '0 0 8px', padding: '0 4px', fontSize: 11, color: 'var(--v2-ok)' }}>Vendo como: {clienteEmVisualizacao?.nome}</p>
              </>}
              <nav style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {([['planner', 'Planner'], ['aprovacoes', 'Aprovações'], ['marca', 'Marca (Brand Board)'], ['listening', 'Social Listening'], ['analytics', 'Analytics']] as [string, string][]).map(([a, label]) => (
                  <NavBtn key={a} chave={a} label={label} onClick={() => setAba(a as any)} />
                ))}
              </nav>
            </div>
          )}

        </aside>

        {/* Botão recolher/expandir — flutuante (desktop; no mobile o menu é o hamburguer) */}
        {!ehCliente && !mobile && (
          <button onClick={alternarRecolhida} title={recolhida ? tr('dash.expandir-menu') : tr('dash.recolher-menu')} className="soma10-v2 soma10-no-invert" data-theme={tema === 'escuro' ? 'dark' : 'light'}
            style={{ position: 'fixed', left: recolhida ? 17 : 196, bottom: 18, zIndex: 130, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--v2-surface)', color: 'var(--v2-ink2)', border: '1px solid var(--v2-rule)', borderRadius: 999, padding: '8px', cursor: 'pointer', boxShadow: '0 4px 14px rgba(0,0,0,0.2)', transition: 'left 0.18s' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ transform: recolhida ? 'none' : 'rotate(180deg)' }}><path d="M9 18l6-6-6-6" /></svg>
          </button>
        )}

        {/* Barra inferior do celular (Mudança 2, 21/11/2026): Início · Programador · Tarefas ·
            Chat · Menu, cada aba só se a pessoa pode vê-la (mesma regra do NavBtn). "Meu perfil"
            foi para o Menu. Componente compartilhado com o hub do cliente (BarraInferior). */}
        {mobile && !ehCliente && (() => {
          const visivel = (k: string) => !(ABAS_PERM.some(a => a.key === k) && !podeAbaDash(k)) && !ocultas.includes(k)
          const itens: ItemBarra[] = ([['home', tr('dash.inicio')], ['planner', tr('dash.barra-programador')], ['tarefas', tr('dash.barra-tarefas')], ['mensagens', tr('dash.chat')]] as const)
            .filter(([k]) => visivel(k))
            .map(([k, rotulo]) => ({ chave: k, rotulo, icone: ICONE_ABA[k] || ICONE_ABA.default, ativo: aba === k && !menuMobile, onClick: () => { setAba(k as any); setInboxAberto(false); setMenuMobile(false) } }))
          itens.push({ chave: 'menu', rotulo: tr('dash.menu'), icone: ICONE_MENU, ativo: menuMobile, onClick: () => setMenuMobile(v => !v) })
          return <BarraInferior itens={itens} />
        })()}

        {/* Conteúdo principal — o topo reserva a faixa do cluster flutuante. No
            mobile o cluster fica em (12px + safe-area) + ~46px de altura; em
            aparelho com notch a safe-area cresce e o título passava POR BAIXO do
            cluster. Por isso o topo acompanha a mesma safe-area (não é 64px fixo). */}
        <div ref={abaAnimRef} className="anim-aba" style={{ flex: 1, minWidth: 0, ...(mobile ? { ['--folga-inferior' as any]: 'calc(var(--barra-inferior) + var(--safe-bottom))', ['--folga-superior' as any]: 'calc(60px + var(--safe-top))' } : {}), padding: mobile ? 'calc(68px + env(safe-area-inset-top)) 14px calc(var(--barra-inferior) + 14px + var(--safe-bottom))' : '70px 28px 28px', ...(mobile ? {} : { height: '100vh', overflowY: 'auto', boxSizing: 'border-box' }) }}>

        {/* Faixa: admin visualizando como um papel (colaborador) */}
        {previewPapel && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--v2-amber-bg)', border: '1px solid var(--v2-amber-bg)', borderRadius: 10, padding: '10px 14px', marginBottom: 16 }}>
            <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--v2-amber)' }}>{tr('dash.vendo-como-papel', { papel: tr(verComoPapel === 'gerente' ? 'dash.gerente' : 'dash.usuario') })}</span>
            <span style={{ flex: 1 }} />
            <button onClick={() => setVerComoPapel('')} style={{ padding: '6px 12px', background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{tr('dash.voltar-minha-visao')}</button>
          </div>
        )}

        {/* Faixa indicando visualizacao filtrada por cliente (so para equipe, nao para o cliente logado) */}
        {clienteEmVisualizacao && !ehCliente && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: 10, background: 'var(--v2-amber-bg)', border: '1px solid var(--v2-amber-bg)',
            borderRadius: 12, padding: '10px 16px', marginBottom: 20,
          }}>
            <span style={{ width: 28, height: 28, borderRadius: '50%', overflow: 'hidden', background: 'var(--v2-amber-on)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 12, color: '#17150E', flexShrink: 0, border: '1px solid var(--v2-amber-bg)' }}>
              <AvatarCliente logo={clienteEmVisualizacao.logo} nome={clienteEmVisualizacao.nome} />
            </span>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--v2-amber)' }}>
              Você está visualizando o painel como o cliente <strong>{clienteEmVisualizacao.nome}</strong> (@{clienteEmVisualizacao.instagram?.replace(/^@/, '')}) — somente o conteúdo dele é exibido.
            </p>
            <button onClick={() => { setVerComoClienteId('') }} style={{ marginLeft: 'auto', background: 'none', border: 'none', color: 'var(--v2-amber)', fontWeight: 700, fontSize: 12, cursor: 'pointer', textDecoration: 'underline', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <IconBack size={13} /> Voltar ao Painel
            </button>
          </div>
        )}

        {/* POSTS */}
        {aba === 'posts' && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
              <h2 style={{ margin: 0, fontSize: 18, color: 'var(--v2-ink)' }}>{clienteEmVisualizacao ? `Posts de ${clienteEmVisualizacao.nome}` : tr('dash.todos-posts')}</h2>
              <div style={{ display: 'flex', gap: 4, background: 'var(--v2-surface2)', borderRadius: 10, padding: 4 }}>
                {(['lista', 'calendario', 'fluxo'] as const).map(v => (
                  <button key={v} onClick={() => setVisualizacaoPosts(v)} style={{
                    padding: '7px 16px', border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 12, fontWeight: 700,
                    background: visualizacaoPosts === v ? 'var(--v2-ink)' : 'transparent',
                    color: visualizacaoPosts === v ? 'var(--v2-amber-on)' : 'var(--v2-ink3)',
                    display: 'inline-flex', alignItems: 'center', gap: 6,
                  }}>
                    {v === 'lista' ? <IconList size={14} /> : v === 'calendario' ? <IconCalendar size={14} /> : <IconFlow size={14} />}
                    {tr(v === 'lista' ? 'dash.lista' : v === 'calendario' ? 'dash.calendario' : 'dash.fluxo')}
                  </button>
                ))}
              </div>
            </div>

            {/* Aviso de falhas de publicação */}
            {!avisoFalhaOculto && postsView.some(p => p.status === 'falha_publicacao') && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--v2-hot-bg)', border: '1px solid var(--v2-hot-bg)', borderRadius: 12, padding: '12px 16px', marginBottom: 16 }}>
                <span style={{ color: 'var(--v2-hot)', display: 'flex' }}><IconAlert size={18} /></span>
                <p style={{ margin: 0, fontSize: 13, color: 'var(--v2-hot)', flex: 1 }}>
                  {postsView.filter(p => p.status === 'falha_publicacao').length === 1
                    ? tr('dash.post-falhou')
                    : `Há ${postsView.filter(p => p.status === 'falha_publicacao').length} posts que falharam ao publicar. Verifique e tente novamente.`}
                </p>
                <button onClick={() => setAvisoFalhaOculto(true)} title={tr('dash.dispensar')} style={{ background: 'none', border: 'none', color: 'var(--v2-hot)', cursor: 'pointer', fontSize: 18, lineHeight: 1, padding: 2 }}>×</button>
              </div>
            )}

            {postsView.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 60, color: 'var(--v2-ink3)' }}>
                <p>Nenhum post {clienteEmVisualizacao ? 'para este cliente ainda' : 'criado ainda. Clique em "Novo Post" para começar'}.</p>
              </div>
            ) : visualizacaoPosts === 'calendario' ? (
              <Calendar posts={postsView as any} onSelectPost={(p: any) => setPostPreview(p)} onAddPost={novoPostNoDia} onMovePost={moverPostData} />
            ) : visualizacaoPosts === 'fluxo' ? (
              <div style={{ display: 'flex', gap: 14, overflowX: 'auto', paddingBottom: 8 }}>
                {(['rascunho', 'aguardando_aprovacao', 'corrigir', 'aprovado', 'reprovado', 'publicado', 'falha_publicacao'] as const).map(st => {
                  const itens = postsView.filter(p => p.status === st)
                  return (
                    <div key={st} style={{ flex: '0 0 240px', background: 'var(--v2-surface1)', borderRadius: 14, border: '1px solid var(--v2-rule)', display: 'flex', flexDirection: 'column', maxHeight: 640 }}>
                      <div style={{ padding: '12px 14px', borderBottom: '1px solid var(--v2-rule)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: 'var(--v2-ink)' }}>
                          <span style={{ width: 10, height: 10, borderRadius: '50%', background: STATUS_COLOR[st] || 'var(--v2-surface2)', display: 'inline-block', border: '1px solid rgba(0,0,0,0.08)' }} />
                          {rotuloStatus(st, tr)}
                        </span>
                        <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', background: 'var(--v2-surface)', borderRadius: 999, padding: '2px 8px', border: '1px solid var(--v2-rule)' }}>{itens.length}</span>
                      </div>
                      <div style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8, overflowY: 'auto' }}>
                        {itens.length === 0 ? (
                          <p style={{ margin: '8px 4px', fontSize: 12, color: 'var(--v2-ink3)', textAlign: 'center' }}>{tr('dash.nenhum-post')}</p>
                        ) : itens.map(post => (
                          <div key={post.id} onClick={() => router.push(`/aprovar/${post.id}`)} style={{
                            background: 'var(--v2-surface)', border: '1px solid var(--v2-rule)', borderRadius: 10, padding: 10, cursor: 'pointer', display: 'flex', gap: 10, alignItems: 'center',
                          }}>
                            <PostThumb src={(post as any).thumbnail || post.imagens?.[0]} size={38} radius={8} />
                            <div style={{ minWidth: 0 }}>
                              <p style={{ margin: 0, fontSize: 12, fontWeight: 700, color: 'var(--v2-ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{post.clienteNome}</p>
                              <p style={{ margin: 0, fontSize: 11, color: 'var(--v2-ink3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{post.legenda}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {postsView.map(post => (
                  <div key={post.id} style={{ background: 'var(--v2-surface)', borderRadius: 14, padding: 16, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', display: 'flex', gap: 16, alignItems: 'center' }}>
                    <PostThumb src={(post as any).thumbnail || post.imagens?.[0]} size={60} radius={10} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 4 }}>
                        <span style={{ width: 22, height: 22, borderRadius: '50%', overflow: 'hidden', background: 'var(--v2-amber-on)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 10, color: '#17150E', flexShrink: 0 }}>
                          {(() => {
                            const cli = clientes.find(c => c.id === post.clienteId || c.nome === post.clienteNome)
                            return <AvatarCliente logo={cli?.logo} nome={post.clienteNome} />
                          })()}
                        </span>
                        <span style={{ fontWeight: 700, fontSize: 14, color: 'var(--v2-ink)' }}>{post.clienteNome}</span>
                        <span style={{ background: STATUS_COLOR[post.status] || 'var(--v2-surface2)', borderRadius: 12, padding: '2px 10px', fontSize: 11, fontWeight: 700, color: STATUS_TEXT[post.status] || 'var(--v2-ink2)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          {post.status === 'falha_publicacao' && <IconAlert size={12} />}{rotuloStatus(post.status, tr)}
                        </span>
                        {(post as any).rascunhoInterno && (
                          <span style={{ background: 'var(--v2-info-bg)', color: '#4338ca', borderRadius: 12, padding: '2px 10px', fontSize: 11, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <IconLock size={12} /> Interno (cliente não vê)
                          </span>
                        )}
                      </div>
                      <p style={{ margin: 0, fontSize: 13, color: 'var(--v2-ink2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{post.legenda}</p>
                      {post.dataAgendada && <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--v2-ink3)' }}>{new Date(post.dataAgendada).toLocaleDateString(localeDe(idioma))}</p>}
                      {post.status === 'falha_publicacao' && post.erroPublicacao && (
                        <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--v2-hot)' }}>Erro: {post.erroPublicacao}</p>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                      {post.status === 'falha_publicacao' && (
                        <button onClick={() => republicarPost(post)} disabled={republicandoId === post.id} style={{
                          padding: '8px 14px', background: 'var(--v2-amber-on)', border: 'none', borderRadius: 8, fontWeight: 800, fontSize: 12, color: '#17150E', cursor: republicandoId === post.id ? 'not-allowed' : 'pointer',
                        }}>
                          {republicandoId === post.id ? tr('dash.publicando') : tr('dash.tentar-novamente')}
                        </button>
                      )}
                      <button onClick={() => iniciarEdicaoPost(post)} style={{
                        padding: '8px 14px', background: 'var(--v2-surface1)', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 12, color: 'var(--v2-ink)', cursor: 'pointer',
                      }}>
                        Editar
                      </button>
                      <button onClick={() => router.push(`/aprovar/${post.id}`)} style={{
                        padding: '8px 14px', background: 'var(--v2-ink)', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 12, color: 'var(--v2-amber-on)', cursor: 'pointer',
                      }}>
                        Ver
                      </button>
                      {role !== 'cliente' && (
                        <button onClick={() => {
                          const url = `${window.location.origin}/aprovar/${post.id}${(post as any).codigo ? `?c=${(post as any).codigo}` : ''}`
                          if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).then(() => toast(tr('dash.av-link-aprovacao-copiado'), 'sucesso')).catch(() => toast(url, 'info'))
                          else toast(url, 'info')
                        }} title={tr('dash.copiar-link-publico-aprovacao')} style={{
                          padding: '8px 14px', background: 'var(--v2-surface)', border: '1px solid var(--v2-rule)', borderRadius: 8, fontWeight: 700, fontSize: 12, color: 'var(--v2-ink)', cursor: 'pointer',
                        }}>
                          Copiar link
                        </button>
                      )}
                      {role !== 'cliente' && (
                        <button onClick={() => excluirPost(post)} title={tr('dash.excluir-post')} style={{
                          padding: '8px 10px', background: 'var(--v2-surface)', border: '1px solid var(--v2-hot-bg)', borderRadius: 8, color: 'var(--v2-hot)', cursor: 'pointer',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                        }}>
                          <IconTrash size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* PLANNER — cabeçalho (Novo Post + alternância Lista/Calendário) */}
        {aba === 'planner' && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 18 }}>
            <h2 style={{ margin: 0, fontSize: 18, color: 'var(--v2-ink)' }}>{area('planner')}{clienteEmVisualizacao ? ` — ${clienteEmVisualizacao.nome}` : ''}</h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', width: mobile ? '100%' : undefined }}>
              <div style={{ display: 'flex', background: 'var(--v2-surface2)', borderRadius: 10, padding: 3, overflowX: 'auto', maxWidth: '100%', flex: mobile ? '1 1 100%' : undefined }}>
                {(['lista', 'calendario', 'fila'] as const).map(v => {
                  const naFila = v === 'fila' ? postsView.filter(p => estadoNaFila(p as any)).length : 0
                  return (
                  <button key={v} onClick={() => setPlannerView(v)} style={{
                    padding: '7px 14px', border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0, minHeight: mobile ? 40 : undefined, flex: mobile ? '1 0 auto' : undefined,
                    background: plannerView === v ? 'var(--v2-surface)' : 'transparent', color: plannerView === v ? 'var(--v2-ink)' : 'var(--v2-ink3)',
                    boxShadow: plannerView === v ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
                  }}>{v === 'fila' ? `Fila de programação${naFila ? ` (${naFila})` : ''}` : tr(v === 'lista' ? 'dash.lista' : 'dash.calendario')}</button>
                  )
                })}
              </div>
              <button onClick={() => setLoteAberto(true)} title="Vários posts de uma vez: cada um com a sua legenda, dia, horário e colab" style={{ display: 'inline-flex', alignItems: 'center', gap: 7, background: 'var(--v2-surface)', color: 'var(--v2-ink)', border: '1.5px solid var(--v2-rule)', borderRadius: 10, padding: '8px 14px', fontSize: 14, fontWeight: 800, cursor: 'pointer' }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" /></svg> Subir em massa
              </button>
              <button onClick={() => { if (editandoPostId) { setEditandoPostId(null); setComposerPrefill(null); setComposerKey(k => k + 1) } setAba('novo-post') }} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'var(--v2-amber-on)', color: '#17150E', border: 'none', borderRadius: 10, padding: '9px 18px', fontSize: 14, fontWeight: 800, cursor: 'pointer' }}>
                <span style={{ fontSize: 16, lineHeight: 1 }}>+</span> Novo Post
              </button>
            </div>
          </div>
        )}

        {loteAberto && (
          <SubirEmMassa clientes={clientes as any} clienteFixo={verComoClienteId || undefined} onFechar={() => setLoteAberto(false)} postsExistentes={posts as any[]}
            onConcluido={novos => setPosts(ps => [...novos, ...ps.filter(p => !novos.some((n: any) => n.id === p.id))])} />
        )}

        {/* Status/barra de progresso ao publicar/agendar/salvar */}
        {aba === 'planner' && (criandoPost || rascunhoMsg) && (
          <div style={{ background: 'var(--v2-info-bg)', border: '1px solid #bfdbfe', borderRadius: 12, padding: '12px 16px', marginBottom: 18, fontSize: 13, color: 'var(--v2-info)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {criandoPost && <span style={{ width: 14, height: 14, border: '2px solid #bfdbfe', borderTopColor: 'var(--v2-info)', borderRadius: '50%', display: 'inline-block', animation: 'soma-girar 0.8s linear infinite', flexShrink: 0 }} />}
              <span>{rascunhoMsg || tr('dash.processando')}</span>
            </div>
            {criandoPost && (
              <div style={{ position: 'relative', height: 4, borderRadius: 999, background: 'var(--v2-info-bg)', overflow: 'hidden', marginTop: 10 }}>
                <div style={{ position: 'absolute', top: 0, bottom: 0, background: 'var(--v2-info)', borderRadius: 999, animation: 'barraInd 1.2s ease-in-out infinite' }} />
              </div>
            )}
            <style>{`@keyframes barraInd{0%{left:-40%;width:40%}50%{left:30%;width:50%}100%{left:100%;width:40%}}`}</style>
          </div>
        )}

        {/* FILA DE PROGRAMAÇÃO (dono, 13/11/2026): peças entregues pela produção para revisar e enviar ao cliente. */}
        {aba === 'planner' && plannerView === 'fila' && (
          <FilaProgramacao posts={postsView as any} filtroCliente={bibCliente || undefined}
            onAbrir={(p: any) => setPostPreview(p)}
            onIrSolicitacoes={() => setAba('solicitacoes' as any)}
            onMudou={() => { fetch('/api/posts').then(r => r.json()).then(d => { if (Array.isArray(d)) setPosts(d) }).catch(() => {}) }} />
        )}

        {/* CALENDÁRIO (avulso ou dentro do Planner) */}
        {(aba === 'calendario' || (aba === 'planner' && plannerView === 'calendario')) && (
          <div>
            {aba !== 'planner' && <h2 style={{ margin: '0 0 20px', fontSize: 18, color: 'var(--v2-ink)' }}>{tr('dash.calendario-conteudo')}</h2>}
            {/* Filtro de cliente — mesma seleção da Lista (persiste ao atualizar) */}
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
              <select value={bibCliente} onChange={e => setBibCliente(e.target.value)}
                style={{ minWidth: 220, padding: '10px 14px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit', background: 'var(--v2-surface)' }}>
                <option value="">{tr('dash.todos-clientes')}</option>
                {clientes.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </div>
            <Calendar posts={(bibCliente ? postsView.filter(p => doClienteFiltrado(p)) : postsView) as any} onSelectPost={(p: any) => setPostPreview(p)} onAddPost={novoPostNoDia} onMovePost={moverPostData} />
          </div>
        )}

        {/* BIBLIOTECA / LISTA do Planner */}
        {(aba === 'biblioteca' || (aba === 'planner' && plannerView === 'lista')) && (
          <div>
            {aba !== 'planner' && <h2 style={{ margin: '0 0 16px', fontSize: 18, color: 'var(--v2-ink)' }}>{tr('dash.biblioteca-conteudo')}</h2>}

            {/* Filtros */}
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 20 }}>
              <input value={bibBusca} onChange={e => setBibBusca(e.target.value)} placeholder={tr('dash.buscar-por-legenda')}
                style={{ flex: 1.5, minWidth: 200, padding: '10px 14px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }} />
              <select value={bibCliente} onChange={e => setBibCliente(e.target.value)}
                style={{ flex: 1, minWidth: 160, padding: '10px 14px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }}>
                <option value="">{tr('dash.todos-clientes')}</option>
                {clientes.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
              <select value={bibStatus} onChange={e => setBibStatus(e.target.value)}
                style={{ flex: 1, minWidth: 160, padding: '10px 14px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }}>
                <option value="">{tr('dash.todos-status')}</option>
                {STATUS_ORDEM.map(s => <option key={s} value={s}>{rotuloStatus(s, tr)}</option>)}
              </select>
            </div>

            {(() => {
              const fmtData = (iso?: string) => {
                if (!iso) return ''
                const d = new Date(iso)
                if (isNaN(d.getTime())) return ''
                return d.toLocaleString(localeDe(idioma), { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' })
              }
              // ORDEM POR DATA DE POSTAGEM (dono, 09/09): o que vale é `dataAgendada`, não a
              // hora em que alguém mexeu na peça — regra e testes em lib/plannerFiltro.
              const filtrados = ordenarPorPostagem(postsView
                .filter(p =>
                  (!bibBusca || p.legenda?.toLowerCase().includes(bibBusca.toLowerCase())) &&
                  (!bibCliente || doClienteFiltrado(p)) &&
                  (!bibStatus || p.status === bibStatus)
                ) as any[])
              if (filtrados.length === 0) {
                return (
                  <div style={{ textAlign: 'center', padding: 60, color: 'var(--v2-ink3)', background: 'var(--v2-surface)', borderRadius: 14, border: '1px solid var(--v2-rule)' }}>
                    <p>{tr('dash.nenhum-conteudo-encontrado-ess')}</p>
                  </div>
                )
              }
              return (
                <>
                {bibSelecionados.length > 0 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14, padding: '10px 16px', background: 'var(--v2-surface)', border: '1px solid var(--v2-rule)', borderRadius: 10 }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--v2-ink)' }}>{bibSelecionados.length} selecionado(s)</span>
                    <button onClick={() => setBibSelecionados(filtrados.map(p => p.id))} style={{ background: 'none', border: '1px solid var(--v2-rule)', borderRadius: 8, padding: '6px 12px', fontSize: 12, color: 'var(--v2-ink2)', cursor: 'pointer' }}>{tr('dash.selecionar-todos')}</button>
                    <button onClick={() => setBibSelecionados([])} style={{ background: 'none', border: '1px solid var(--v2-rule)', borderRadius: 8, padding: '6px 12px', fontSize: 12, color: 'var(--v2-ink2)', cursor: 'pointer' }}>{tr('dash.limpar')}</button>
                    <button onClick={excluirSelecionados} style={{ marginLeft: 'auto', background: 'var(--v2-hot)', color: 'var(--v2-surface)', border: 'none', borderRadius: 8, padding: '7px 16px', fontSize: 12, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}><IconTrash size={13} />{tr('dash.apagar-selecionados')}</button>
                  </div>
                )}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 12 }}>
                  {filtrados.map(post => {
                    // UM card por post (P5/D1, 03/12): o card por rede fazia o post de Instagram +
                    // Facebook aparecer duas vezes e parecia duplicação. As redes viram selos no card.
                    const redesDoPost = ((post as any).redes || []).filter((r: any) => r === 'instagram' || r === 'facebook') as ('instagram' | 'facebook')[]
                    const dataMostrar = post.status === 'agendado' ? (post.dataAgendada || post.criadoEm) : (post.atualizadoEm || post.criadoEm)
                    const capa = capaDoPost(post)
                    return (
                    <div key={post.id} onClick={() => setPostPreview(post)} style={{
                      background: 'var(--v2-surface)', borderRadius: 12, overflow: 'hidden', cursor: 'pointer',
                      border: bibSelecionados.includes(post.id) ? '2px solid #1877f2' : '1px solid var(--v2-surface2)',
                    }}>
                      <div style={{ width: '100%', aspectRatio: post.formato === 'story' || post.formato === 'reel' ? '9/16' : '4/5', background: 'var(--v2-surface1)', position: 'relative', overflow: 'hidden' }}>
                        {capa ? (
                          <ImagemComFallback src={capa} />
                        ) : (
                          <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--v2-ink3)', fontSize: 11, gap: 4, flexDirection: 'column' }}>
                            <IconImageOff size={18} />
                            Sem imagem
                          </div>
                        )}

                        {/* Caixinha de seleção — canto superior esquerdo */}
                        <span onClick={(e) => { e.stopPropagation(); alternarSelecaoPost(post.id) }}
                          style={{
                            position: 'absolute', top: 6, left: 6, width: 20, height: 20, borderRadius: 5, cursor: 'pointer',
                            background: bibSelecionados.includes(post.id) ? '#1877f2' : 'rgba(255,255,255,0.9)',
                            border: bibSelecionados.includes(post.id) ? '1px solid #1877f2' : '1px solid var(--v2-rule2)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--v2-surface)', fontSize: 13, fontWeight: 800,
                          }}>{bibSelecionados.includes(post.id) ? <IconCheck size={13} /> : null}</span>

                        {/* Lixeira — canto inferior direito */}
                        <button onClick={async (e) => { e.stopPropagation(); if (await confirmar(tr('dash.dlg-excluir-post'), { titulo: tr('dash.excluir-post'), okLabel: tr('comum.excluir'), perigo: true })) excluirPostDireto(post.id) }} title={tr('comum.excluir')}
                          style={{
                            position: 'absolute', bottom: 6, right: 6, width: 24, height: 24, borderRadius: '50%', cursor: 'pointer',
                            background: 'rgba(0,0,0,0.6)', border: 'none', color: 'var(--v2-surface)', display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1,
                          }}><IconTrash size={13} /></button>

                        {post.imagens?.length > 1 && (
                          <span style={{ position: 'absolute', top: 6, right: 6, background: 'rgba(0,0,0,0.55)', color: 'var(--v2-surface)', fontSize: 10, fontWeight: 600, borderRadius: 999, padding: '1px 7px' }}>
                            {post.imagens.length}
                          </span>
                        )}
                        {redesDoPost.length > 0 && (
                          <span style={{ position: 'absolute', bottom: 6, left: 6, display: 'flex', gap: 4, flexWrap: 'wrap', maxWidth: 'calc(100% - 42px)' }}>
                            {redesDoPost.map(r => <RedeBadge key={r} rede={r} />)}
                          </span>
                        )}
                      </div>
                      <div style={{ padding: 9 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 5 }}>
                          <span style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
                            {(() => { const cli = clientes.find(c => c.id === post.clienteId || c.nome === post.clienteNome); return (
                              <span style={{ width: 18, height: 18, borderRadius: '50%', overflow: 'hidden', flexShrink: 0, background: cli?.corPrimaria || '#ffc00f', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 9, color: cli?.corSecundaria || '#111' }}>
                                <AvatarCliente logo={cli?.logo} nome={post.clienteNome} />
                              </span>
                            )})()}
                            <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--v2-ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{post.clienteNome}</span>
                          </span>
                          <span style={{ background: STATUS_COLOR[post.status] || 'var(--v2-surface2)', color: STATUS_TEXT[post.status] || 'var(--v2-ink2)', borderRadius: 999, padding: '2px 8px', fontSize: 9, fontWeight: 700, flexShrink: 0, whiteSpace: 'nowrap' }}>
                            {rotuloStatus(post.status, tr)}
                          </span>
                        </div>
                        <p style={{ margin: '0 0 5px', fontSize: 10, color: 'var(--v2-ink3)', display: 'flex', alignItems: 'center', gap: 4 }}>
                          {post.status === 'agendado' ? <IconCalendar size={11} /> : null}{fmtData(dataMostrar)}
                        </p>
                        <p style={{
                          margin: 0, fontSize: 11, color: 'var(--v2-ink3)', lineHeight: 1.35,
                          display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
                        }}>
                          {post.legenda}
                        </p>
                      </div>
                    </div>
                  )})}
                </div>
                </>
              )
            })()}
          </div>
        )}

        {/* Modal de preview do post (vale para a lista e o calendário) */}
        {postPreview && (
              <div onClick={fecharFora(() => setPostPreview(null), { perguntar: false })} style={{
                position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex',
                alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20,
              }}>
                <div onClick={e => e.stopPropagation()} style={{
                  background: 'var(--v2-surface)', borderRadius: 16, maxWidth: 420, width: '100%', overflowY: 'auto', maxHeight: '92vh', display: 'flex', flexDirection: 'column',
                }}>
                  {/* Cabeçalho estilo Instagram */}
                  {(() => { const clientePreview = clientes.find(c => c.id === postPreview.clienteId || c.nome === postPreview.clienteNome); return (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px', borderBottom: '1px solid var(--v2-rule)' }}>
                    <div style={{ width: 32, height: 32, borderRadius: '50%', overflow: 'hidden', background: clientePreview?.corPrimaria || '#ffc00f', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 12, color: clientePreview?.corSecundaria || '#111', flexShrink: 0 }}>
                      <AvatarCliente logo={clientePreview?.logo} nome={postPreview.clienteNome} />
                    </div>
                    <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--v2-ink)' }}>{postPreview.clienteNome}</span>
                    <span style={{ marginLeft: 'auto', background: STATUS_COLOR[postPreview.status] || 'var(--v2-surface2)', borderRadius: 999, padding: '3px 10px', fontSize: 11, fontWeight: 600, color: STATUS_TEXT[postPreview.status] || 'var(--v2-ink)', cursor: postPreview.erroPublicacao ? 'pointer' : 'default' }}
                      onClick={() => { if (postPreview.erroPublicacao) toast(postPreview.erroPublicacao, 'erro', tr('dash.motivo-falha-titulo')) }}
                      title={postPreview.erroPublicacao || ''}>
                      {rotuloStatus(postPreview.status, tr)}
                    </span>
                  </div>
                  ) })()}

                  {/* Motivo da falha */}
                  {postPreview.erroPublicacao && (
                    <div style={{ padding: '10px 16px', background: 'var(--v2-hot-bg)', borderBottom: '1px solid var(--v2-hot-bg)', fontSize: 12, color: 'var(--v2-hot)', lineHeight: 1.5 }}>
                      <strong style={{ display: 'block', marginBottom: 4 }}>{tr('dash.motivo-falha-titulo')}</strong>
                      {postPreview.erroPublicacao}
                    </div>
                  )}

                  {/* Mídia principal (imagem ou vídeo/Reel) */}
                  {postPreview.imagens?.[0] && (() => {
                    const imgs = postPreview.imagens
                    const sidx = Math.min(postPreviewSlide, imgs.length - 1)
                    const m = imgs[sidx]
                    const ehVideo = /\.(mp4|mov|m4v)(\?|$)/i.test(m)
                    // Mostra o criativo no FORMATO REAL: o wrapper inline-block se ajusta
                    // à imagem (sem recorte), então os pinos das marcações caem no ponto certo.
                    return (
                      <div style={{ position: 'relative', width: '100%', background: 'var(--v2-ink)', display: 'flex', justifyContent: 'center', flexShrink: 0 }}>
                        <div style={{ position: 'relative', display: 'inline-block', lineHeight: 0, maxWidth: '100%' }}>
                        {ehVideo
                          ? <video src={m} poster={(postPreview as any).capasVideo?.[m]} controls playsInline muted style={{ display: 'block', maxWidth: '100%', maxHeight: '58vh' }} />
                          : <img src={m} alt="" style={{ display: 'block', maxWidth: '100%', maxHeight: '58vh' }} />}
                        {imgs.length > 1 && (
                          <>
                            {sidx > 0 && (
                              <button type="button" onClick={() => setPostPreviewSlide(sidx - 1)} aria-label={tr('dash.anterior')}
                                style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', width: 30, height: 30, borderRadius: '50%', border: 'none', background: 'rgba(255,255,255,0.85)', color: 'var(--v2-ink)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', boxShadow: '0 1px 4px rgba(0,0,0,0.25)' }}>
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
                              </button>
                            )}
                            {sidx < imgs.length - 1 && (
                              <button type="button" onClick={() => setPostPreviewSlide(sidx + 1)} aria-label={tr('dash.proxima')}
                                style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', width: 30, height: 30, borderRadius: '50%', border: 'none', background: 'rgba(255,255,255,0.85)', color: 'var(--v2-ink)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', boxShadow: '0 1px 4px rgba(0,0,0,0.25)' }}>
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18l6-6-6-6" /></svg>
                              </button>
                            )}
                            <div style={{ position: 'absolute', top: 8, right: 8, background: 'rgba(0,0,0,0.55)', color: 'var(--v2-surface)', fontSize: 11, fontWeight: 700, borderRadius: 999, padding: '2px 8px' }}>{sidx + 1}/{imgs.length}</div>
                            <div style={{ position: 'absolute', bottom: 8, left: 0, right: 0, display: 'flex', justifyContent: 'center', gap: 5 }}>
                              {imgs.map((_, i) => (
                                <span key={i} onClick={() => setPostPreviewSlide(i)} style={{ width: 6, height: 6, borderRadius: '50%', background: i === sidx ? 'var(--v2-surface)' : 'rgba(255,255,255,0.5)', boxShadow: '0 0 2px rgba(0,0,0,0.4)', cursor: 'pointer' }} />
                              ))}
                            </div>
                          </>
                        )}
                        {/* Marcações do cliente sobre a imagem (pinos numerados = itens da lista abaixo) */}
                        {!ehVideo && Array.isArray((postPreview as any).anotacoes) && (postPreview as any).anotacoes.map((a: any, i: number) => (
                          (typeof a?.x === 'number' && typeof a?.y === 'number' && ((a.img ?? 0) === sidx))
                            ? <div key={i} title={a.text || a.texto} style={{ position: 'absolute', left: `${a.x}%`, top: `${a.y}%`, transform: 'translate(-50%,-50%)', zIndex: 6, width: 24, height: 24, borderRadius: '50%', background: 'var(--v2-amber-on)', color: '#17150E', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 800, boxShadow: '0 2px 8px rgba(0,0,0,0.3)', border: '2px solid var(--v2-surface)' }}>{i + 1}</div>
                            : null
                        ))}
                        </div>
                      </div>
                    )
                  })()}

                  <div style={{ padding: 16 }}>
                    {postLegendaExpandida ? (
                      <p style={{ margin: '0 0 10px', fontSize: 13.5, color: 'var(--v2-ink)', lineHeight: 1.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                        <strong>{postPreview.clienteNome}</strong>{' '}{postPreview.legenda}
                      </p>
                    ) : (
                      <div style={{ margin: '0 0 10px' }}>
                        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--v2-ink)', lineHeight: 1.5, wordBreak: 'break-word', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                          <strong>{postPreview.clienteNome}</strong>{' '}{postPreview.legenda}
                        </p>
                        {(postPreview.legenda || '').length > 80 && (
                          <button onClick={() => setPostLegendaExpandida(true)} style={{ background: 'none', border: 'none', padding: 0, marginTop: 2, color: '#8e8e8e', fontSize: 13.5, cursor: 'pointer' }}>{tr('dash.mais')}</button>
                        )}
                      </div>
                    )}
                    {postPreview.dataAgendada && (
                      <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--v2-ink3)' }}>
                        {tr('dash.agendado-para', { quando: new Date(postPreview.dataAgendada).toLocaleString(localeDe(idioma)) })}
                      </p>
                    )}
                    {/* PROGRAMAR NOVAMENTE — remarca data/hora aqui mesmo. O caminho
                        antigo era abrir o editor inteiro só para trocar a data (é também
                        onde o cliente cai vindo de "Ver no planner", nas Solicitações). */}
                    {role !== 'cliente' && !['publicado', 'publicando'].includes(postPreview.status) && (
                      reprogramandoId === postPreview.id ? (
                        <div style={{ margin: '0 0 10px', background: 'var(--v2-surface1)', border: '1px solid var(--v2-rule2)', borderRadius: 10, padding: '10px 12px' }}>
                          <label style={{ display: 'block', fontSize: 11, fontWeight: 800, color: 'var(--v2-ink2)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 5 }}>{tr('dash.nova-data-hora')}</label>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <input type="datetime-local" value={novaDataReprog} onChange={ev => setNovaDataReprog(ev.target.value)} autoFocus
                              style={{ flex: 1, minWidth: 0, boxSizing: 'border-box', padding: '9px 10px', borderRadius: 9, border: '1.5px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit', background: 'var(--v2-surface)' }} />
                            {postPreview.clienteId && (
                              <button type="button" onClick={() => setCalendarioReprog(true)} title="Ver o que já está programado e escolher o dia"
                                style={{ flexShrink: 0, padding: '0 12px', borderRadius: 9, border: '1.5px solid var(--v2-rule)', background: 'var(--v2-surface)', color: 'var(--v2-ink)', fontWeight: 700, fontSize: 12.5, fontFamily: 'inherit', cursor: 'pointer' }}>Calendário</button>
                            )}
                          </div>
                          {calendarioReprog && postPreview.clienteId && (
                            <SeletorDataAgenda clienteId={postPreview.clienteId} valor={novaDataReprog} ignorarPostId={postPreview.id}
                              onEscolher={setNovaDataReprog} onClose={() => setCalendarioReprog(false)} />
                          )}
                          <p style={{ margin: '6px 0 0', fontSize: 11.5, color: 'var(--v2-ink2)', lineHeight: 1.45 }}>
                            {postPreview.status === 'aprovado'
                              ? tr('dash.material-aprovado-fila')
                              : postPreview.status === 'agendado'
                              ? tr('dash.ja-na-fila')
                              : tr('dash.remarcar-ajuda')}
                          </p>
                          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                            <button onClick={() => reprogramarPost(postPreview, novaDataReprog)} disabled={salvandoReprog} className="soma10-no-invert"
                              style={{ flex: 1, padding: '9px 0', background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', borderRadius: 9, fontWeight: 800, fontSize: 12.5, cursor: salvandoReprog ? 'not-allowed' : 'pointer' }}>
                              {salvandoReprog ? tr('dash.salvando') : tr('dash.salvar-programacao')}
                            </button>
                            <button onClick={() => setReprogramandoId(null)} disabled={salvandoReprog}
                              style={{ padding: '9px 16px', background: 'var(--v2-surface)', color: 'var(--v2-ink2)', border: '1px solid var(--v2-rule)', borderRadius: 9, fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>
                              Cancelar
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button onClick={() => { setNovaDataReprog(paraDatetimeLocal(postPreview.dataAgendada)); setReprogramandoId(postPreview.id) }}
                          title={tr('dash.remarcar-data-hora-sem-abrir-e')}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, margin: '0 0 10px', padding: '7px 13px', background: 'var(--v2-info-bg)', color: 'var(--v2-info)', border: '1px solid var(--v2-info-bg)', borderRadius: 9, fontWeight: 700, fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit' }}>
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></svg>
                          {postPreview.dataAgendada ? tr('dash.programar-novamente') : tr('dash.programar')}
                        </button>
                      )
                    )}
                    {((postPreview as any).motivoReprovacao || (postPreview as any).ajusteCriativo || (postPreview as any).ajusteCopy || (Array.isArray((postPreview as any).anotacoes) && (postPreview as any).anotacoes.length > 0)) && (() => {
                      const anot: any[] = Array.isArray((postPreview as any).anotacoes) ? (postPreview as any).anotacoes : []
                      // Texto do ajuste: link único grava em motivoReprovacao; portal em ajusteCriativo/ajusteCopy.
                      const textoAjuste = (postPreview as any).motivoReprovacao || (postPreview as any).ajusteCriativo || (postPreview as any).ajusteCopy || ''
                      const temMotivo = !!textoAjuste
                      const total = anot.length + (temMotivo ? 1 : 0)
                      const feitos = anot.filter(a => a.resolvido).length + (temMotivo && (postPreview as any).motivoResolvido ? 1 : 0)
                      const tudo = total > 0 && feitos === total
                      const podeReenviar = tudo && ['rascunho', 'corrigir', 'reprovado'].includes(postPreview.status)
                      const Check = ({ on }: { on: boolean }) => (
                        <span style={{ flexShrink: 0, width: 18, height: 18, borderRadius: 5, border: on ? '1.5px solid var(--v2-ok)' : '1.5px solid #d6c48f', background: on ? 'var(--v2-ok)' : 'var(--v2-surface)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: 1, cursor: 'pointer' }}>
                          {on && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--v2-surface)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>}
                        </span>
                      )
                      return (
                        <div style={{ margin: '0 0 10px', fontSize: 12.5, color: 'var(--v2-amber)', background: 'var(--v2-amber-bg)', border: '1px solid var(--v2-amber-bg)', borderRadius: 8, padding: '10px 12px', lineHeight: 1.5 }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                            <strong>{postPreview.status === 'reprovado' ? tr('dash.motivo-reprovacao') : tr('dash.ajuste-solicitado')}</strong>
                            {total > 0 && <span style={{ fontSize: 11, fontWeight: 800, color: tudo ? 'var(--v2-ok)' : 'var(--v2-amber)', whiteSpace: 'nowrap' }}>{feitos}/{total} resolvido{total > 1 ? 's' : ''}</span>}
                          </div>
                          <p style={{ margin: '2px 0 6px', fontSize: 10.5, color: '#b98a2e' }}>{tr('dash.marque-cada-item-ao-resolver-a')}</p>
                          {temMotivo && (
                            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 7, padding: '3px 0' }}>
                              <span onClick={() => aplicarPatchPostPreview(postPreview.id, { motivoResolvido: !(postPreview as any).motivoResolvido })}><Check on={!!(postPreview as any).motivoResolvido} /></span>
                              <span style={{ flex: 1, whiteSpace: 'pre-wrap', textDecoration: (postPreview as any).motivoResolvido ? 'line-through' : 'none', opacity: (postPreview as any).motivoResolvido ? 0.55 : 1 }}>{textoAjuste}</span>
                            </div>
                          )}
                          {anot.map((a, i) => {
                            const temPonto = typeof a?.x === 'number' && typeof a?.y === 'number'
                            const done = !!a.resolvido
                            return (
                              <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 7, padding: '3px 0' }}>
                                <span onClick={() => marcarAnotacaoResolvida(postPreview, i, !done)}><Check on={done} /></span>
                                <span onClick={() => temPonto && setPostPreviewSlide(a.img ?? 0)} title={temPonto ? tr('dash.ver-ponto-imagem') : ''} style={{ flexShrink: 0, width: 18, height: 18, borderRadius: '50%', background: temPonto ? 'var(--v2-amber-on)' : '#e5d5a8', color: 'var(--v2-ink)', fontSize: 10, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: 1, cursor: temPonto ? 'pointer' : 'default' }}>{i + 1}</span>
                                <span style={{ flex: 1, textDecoration: done ? 'line-through' : 'none', opacity: done ? 0.55 : 1 }}>{a.text || a.texto}{temPonto && (postPreview.imagens?.length || 0) > 1 ? <em style={{ color: '#c99a3a' }}> · slide {(a.img ?? 0) + 1}</em> : null}</span>
                              </div>
                            )
                          })}
                          {podeReenviar && (
                            <button onClick={() => reenviarAprovacao(postPreview)} className="soma10-no-invert" style={{ marginTop: 10, width: '100%', padding: '10px 0', background: 'var(--v2-ok)', color: 'var(--v2-surface)', border: 'none', borderRadius: 9, fontWeight: 800, fontSize: 12.5, cursor: 'pointer' }}>{tr('dash.tudo-resolvido-reenviar-aprova')}</button>
                          )}
                          {tudo && !podeReenviar && <div style={{ marginTop: 8, fontSize: 11.5, color: 'var(--v2-ok)', fontWeight: 700 }}>{tr('dash.todas-alteracoes-resolvidas')}</div>}
                        </div>
                      )
                    })()}
                    {/* RODADA DE AJUSTE (lib/rodadaAjuste): versão nova do designer esperando a
                        revisão. O reenvio daqui aplica a versão nova (regra única no servidor). */}
                    {role !== 'cliente' && (postPreview as any).versaoNova && ['corrigir', 'reprovado'].includes(postPreview.status) && (
                      <div style={{ margin: '0 0 10px', fontSize: 12.5, color: 'var(--v2-info)', background: 'var(--v2-info-bg)', borderRadius: 8, padding: '9px 12px', lineHeight: 1.5 }}>
                        <strong>Nova versão entregue pelo designer</strong> ({(postPreview as any).versaoNova.imagens?.length || 0} arquivo(s)). O cliente ainda vê a arte atual; ao reenviar, a nova entra no lugar e a anterior fica guardada. Revise e reenvie em Solicitações do cliente ou no Studio.
                      </div>
                    )}
                    {/* SUSPENDER / REATIVAR (post inteiro ou uma rede) — lib/suspenderPost */}
                    {role !== 'cliente' && podeNivelDash('producao', 'editar') && (
                      <SuspensaoPost post={postPreview} onAtualizado={(p: any) => {
                        setPostPreview(p)
                        setPosts(ps => ps.map(x => x && x.id === p.id ? p : x))
                      }} />
                    )}
                    {postPreview.status === 'falha_publicacao' && postPreview.erroPublicacao && (
                      <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--v2-hot)', background: 'var(--v2-hot-bg)', borderRadius: 8, padding: '8px 10px' }}>Erro: {postPreview.erroPublicacao}</p>
                    )}
                    {postPreview.status === 'falha_publicacao' && (
                      <button onClick={() => republicarPost(postPreview)} disabled={republicandoId === postPreview.id} className="soma10-no-invert" style={{ width: '100%', padding: '11px 0', background: 'var(--v2-amber-on)', color: '#17150E', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 13, cursor: republicandoId === postPreview.id ? 'not-allowed' : 'pointer', marginBottom: 8 }}>
                        {republicandoId === postPreview.id ? tr('dash.publicando') : tr('dash.tentar-publicar')}
                      </button>
                    )}
                    {role !== 'cliente' && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 12, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 11.5, color: 'var(--v2-ink3)', fontWeight: 600 }}>{tr('dash.reaproveitar-como')}</span>
                        {(['feed', 'reel', 'story'] as const).map(f => (
                          <button key={f} onClick={() => reaproveitar(postPreview, f)} style={{ padding: '6px 12px', background: 'var(--v2-info-bg)', color: 'var(--v2-info)', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: 'pointer', textTransform: 'capitalize' }}>{f}</button>
                        ))}
                      </div>
                    )}
                    {/* VOLTAR da aprovação (equipe): tira do link/portal do cliente sem excluir —
                        material que subiu como teste/engano. Vive AQUI e no Studio (decisão do
                        dono, 13/08: nunca no link público). Mesma rota do Studio. */}
                    {role !== 'cliente' && (postPreview.status === 'aguardando_aprovacao' || postPreview.status === 'corrigir' || (postPreview as any).etapa === 'aprovacao_copy' || (postPreview as any).etapa === 'aprovacao_criativo') && (
                      <button onClick={async () => {
                        if (!(await confirmar(tr('dash.dlg-voltar-producao'), { titulo: tr('dash.tit-voltar-producao'), okLabel: tr('dash.ok-voltar-producao') }))) return
                        const r = await fetch('/api/posts/voltar-aprovacao', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: postPreview.id }) }).then(x => x.json()).catch(() => null)
                        if (!r?.ok) { toast(r?.error || tr('dash.falha-voltar-material'), 'erro'); return }
                        toast(tr('dash.av-fora-aprovacao'), 'sucesso')
                        setPostPreview(null)
                        fetch('/api/posts').then(x => x.json()).then(definirPostsDaRede)
                      }} title={tr('dash.tira-aprovacao-cliente-sem-exc')}
                        style={{ width: '100%', marginTop: 12, padding: '10px 0', background: 'var(--v2-surface)', color: 'var(--v2-amber)', border: '1px dashed #fcd34d', borderRadius: 10, fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>
                        Voltar da aprovação (tirar do cliente)
                      </button>
                    )}
                    <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                      <button onClick={() => iniciarEdicaoPost(postPreview)} style={{ flex: 1, padding: '10px 0', background: 'var(--v2-surface1)', color: 'var(--v2-ink)', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
                        Editar
                      </button>
                      <button onClick={() => setPostPreview(null)} style={{ padding: '10px 18px', background: 'var(--v2-surface1)', color: 'var(--v2-ink2)', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
                        Fechar
                      </button>
                      {role !== 'cliente' && (
                        <button onClick={() => { excluirPost(postPreview); setPostPreview(null) }} title={tr('dash.excluir-post')} style={{
                          padding: '10px 14px', background: 'var(--v2-surface)', border: '1px solid var(--v2-hot-bg)', borderRadius: 10, color: 'var(--v2-hot)', cursor: 'pointer',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                        }}>
                          <IconTrash size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

        {/* MARCA — Brands Board */}
        {aba === 'marca' && (
          <div style={{ maxWidth: 820 }}>
            <h2 style={{ margin: '0 0 4px', fontSize: 18, color: 'var(--v2-ink)' }}>{area('marca')}{clienteEmVisualizacao ? ` · ${clienteEmVisualizacao.nome}` : ''}</h2>
            <p style={{ margin: '0 0 20px', fontSize: 13, color: 'var(--v2-ink3)' }}>{tr('dash.identidade-dna-cliente-isso-al')}</p>

            {/* BLOCO FECHADO */}
            {brandModo === 'card' && (
              <div style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 22, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
                <div style={{ width: 46, height: 46, borderRadius: '50%', overflow: 'hidden', background: clienteEmVisualizacao?.corPrimaria || '#eee', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 16, color: clienteEmVisualizacao?.corSecundaria || '#111', flexShrink: 0 }}>
                  <AvatarCliente logo={clienteEmVisualizacao?.logo} nome={clienteEmVisualizacao?.nome} />
                </div>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <h3 style={{ margin: 0, fontSize: 15, color: 'var(--v2-ink)' }}>Brand Board · {clienteEmVisualizacao?.nome || ''}</h3>
                  <p style={{ margin: '3px 0 0', fontSize: 12, color: 'var(--v2-ink3)' }}>
                    {brandForm.segmento || tr('dash.identidade-preenchida')}{brandForm.documentoMarca ? ' · Documento gerado' : ''}
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                  <button onClick={() => setBrandModo('ver')} style={{ padding: '9px 16px', background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', borderRadius: 9, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>{tr('dash.abrir')}</button>
                  <button onClick={() => setBrandModo('editar')} style={{ padding: '9px 16px', background: 'var(--v2-surface1)', color: 'var(--v2-ink)', border: 'none', borderRadius: 9, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>{tr('comum.editar')}</button>
                  <button onClick={excluirBrand} title={tr('dash.excluir-brand-board')} style={{ padding: '9px 14px', background: 'var(--v2-surface)', border: '1px solid var(--v2-hot-bg)', borderRadius: 9, color: 'var(--v2-hot)', cursor: 'pointer', display: 'flex', alignItems: 'center' }}><IconTrash size={14} /></button>
                </div>
              </div>
            )}

            {/* Ativos da marca — SEMPRE visível (não fica escondido no modo editar) */}
            {verComoClienteId && (
              <div style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 22, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', marginTop: 16 }}>
                <ReferenciasVisuais clienteId={verComoClienteId} />
              </div>
            )}

            {/* Tipografia e vibe da marca — alimenta o motor de criativos */}
            {verComoClienteId && (
              <div style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 22, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', marginTop: 16 }}>
                <FontesMarca clienteId={verComoClienteId} />
              </div>
            )}

            {/* VISUALIZAÇÃO (somente leitura) */}
            {brandModo === 'ver' && (
              <div style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <h3 style={{ margin: 0, fontSize: 16, color: 'var(--v2-ink)', flex: 1 }}>Brand Board · {clienteEmVisualizacao?.nome || ''}</h3>
                  <button onClick={() => setBrandModo('editar')} style={{ padding: '8px 16px', background: 'var(--v2-amber-on)', border: 'none', borderRadius: 9, fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>{tr('comum.editar')}</button>
                  <button onClick={() => setBrandModo('card')} style={{ padding: '8px 16px', background: 'var(--v2-surface1)', color: 'var(--v2-ink2)', border: 'none', borderRadius: 9, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>{tr('comum.fechar')}</button>
                </div>
                {([
                  [tr('dash.segmento-nicho'), brandForm.segmento],
                  [tr('dash.palavras-chave'), brandForm.palavrasChave],
                  [tr('dash.descricao-empresa'), brandForm.descricao],
                  [tr('dash.publico-alvo'), brandForm.publicoAlvo],
                  [tr('dash.tom-voz'), brandForm.tomDeVoz],
                  [tr('dash.preferencias-que-evitar'), brandForm.preferencias],
                ] as [string, string][]).map(([l, v]) => v ? (
                  <div key={l}>
                    <p style={{ margin: '0 0 2px', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)' }}>{l}</p>
                    <p style={{ margin: 0, fontSize: 14, color: 'var(--v2-ink)', whiteSpace: 'pre-wrap' }}>{v}</p>
                  </div>
                ) : null)}
                {(brandForm.documentos || []).length > 0 && (
                  <div>
                    <p style={{ margin: '0 0 4px', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)' }}>{tr('dash.documentos')}</p>
                    {(brandForm.documentos || []).map((d: any, i: number) => (
                      <a key={i} href={d.url} target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--v2-info)' }}><IconDoc size={14} /> {d.nome}</a>
                    ))}
                  </div>
                )}
                <div style={{ borderTop: '1px solid var(--v2-rule)', paddingTop: 14 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 8 }}>
                    <h3 style={{ margin: 0, fontSize: 15, color: 'var(--v2-ink)', flex: 1, minWidth: 200 }}>{tr('dash.documento-marca-ia')}</h3>
                    <button onClick={gerarDocumentoIA} disabled={gerandoDocIA} style={{ padding: '9px 18px', background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', borderRadius: 9, fontWeight: 700, fontSize: 13, cursor: 'pointer', opacity: gerandoDocIA ? 0.6 : 1 }}>
                      {gerandoDocIA ? tr('dash.gerando') : (brandForm.documentoMarca ? tr('dash.tit-regerar-doc') : tr('dash.gerar-doc'))}
                    </button>
                  </div>
                  {docIAMsg && <p style={{ fontSize: 13, color: docIAMsg.toLowerCase().includes('erro') || docIAMsg.toLowerCase().includes('falha') ? 'var(--v2-hot)' : 'var(--v2-ok)', fontWeight: 600, margin: '0 0 8px' }}>{docIAMsg}</p>}
                  {gerandoDocIA && <TextoChegando texto={docIAPreview} rotulo={tr('dash.pesquisando-nicho')} />}
                  {brandForm.documentoMarca ? (
                    <div>
                      {brandForm.documentoMarcaGeradoEm && <p style={{ fontSize: 12, color: 'var(--v2-ink3)', margin: '0 0 8px' }}>{tr('dash.gerado-em', { quando: new Date(brandForm.documentoMarcaGeradoEm).toLocaleString(localeDe(idioma)) })}</p>}
                      <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontFamily: 'inherit', fontSize: 13, lineHeight: 1.6, color: 'var(--v2-ink)', background: 'var(--v2-surface1)', border: '1px solid var(--v2-rule)', borderRadius: 12, padding: 18, maxHeight: 520, overflow: 'auto', margin: 0 }}>{brandForm.documentoMarca}</pre>
                    </div>
                  ) : (
                    <p style={{ fontSize: 13, color: 'var(--v2-ink3)', margin: 0 }}>{tr('dash.ainda-nao-ha-documento-gerado')}</p>
                  )}
                </div>
              </div>
            )}

            {/* FORMULÁRIO (edição) */}
            {brandModo === 'editar' && (
            <div style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--v2-ink2)', marginBottom: 6 }}>{tr('dash.segmento-nicho')}</label>
                  <input value={brandForm.segmento || ''} onChange={e => setBrandForm((b: any) => ({ ...b, segmento: e.target.value }))} placeholder={tr('dash.ex-cardiologia-restaurante-tur')}
                    style={{ width: '100%', padding: '11px 14px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 14, fontFamily: 'inherit', boxSizing: 'border-box' }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--v2-ink2)', marginBottom: 6 }}>{tr('dash.palavras-chave-virgula')}</label>
                  <input value={brandForm.palavrasChave || ''} onChange={e => setBrandForm((b: any) => ({ ...b, palavrasChave: e.target.value }))} placeholder={tr('dash.saude-coracao-exames-prevencao')}
                    style={{ width: '100%', padding: '11px 14px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 14, fontFamily: 'inherit', boxSizing: 'border-box' }} />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--v2-ink2)', marginBottom: 6 }}>{tr('dash.descricao-empresa')}</label>
                <textarea lang="pt-BR" value={brandForm.descricao || ''} onChange={e => setBrandForm((b: any) => ({ ...b, descricao: e.target.value }))} placeholder={tr('dash.que-empresa-faz-diferenciais-s')}
                  style={{ width: '100%', padding: '11px 14px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 14, minHeight: 80, resize: 'vertical', fontFamily: 'inherit', boxSizing: 'border-box' }} />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--v2-ink2)', marginBottom: 6 }}>{tr('dash.publico-alvo')}</label>
                  <textarea lang="pt-BR" value={brandForm.publicoAlvo || ''} onChange={e => setBrandForm((b: any) => ({ ...b, publicoAlvo: e.target.value }))} placeholder={tr('dash.quem-cliente-ideal')}
                    style={{ width: '100%', padding: '11px 14px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 14, minHeight: 70, resize: 'vertical', fontFamily: 'inherit', boxSizing: 'border-box' }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--v2-ink2)', marginBottom: 6 }}>{tr('dash.tom-voz')}</label>
                  <textarea lang="pt-BR" value={brandForm.tomDeVoz || ''} onChange={e => setBrandForm((b: any) => ({ ...b, tomDeVoz: e.target.value }))} placeholder={tr('dash.formal-acolhedor-descontraido')}
                    style={{ width: '100%', padding: '11px 14px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 14, minHeight: 70, resize: 'vertical', fontFamily: 'inherit', boxSizing: 'border-box' }} />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--v2-ink2)', marginBottom: 6 }}>{tr('dash.preferencias-que-evitar')}</label>
                <textarea lang="pt-BR" value={brandForm.preferencias || ''} onChange={e => setBrandForm((b: any) => ({ ...b, preferencias: e.target.value }))} placeholder={tr('dash.hashtags-padrao-temas-evitar-r')}
                  style={{ width: '100%', padding: '11px 14px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 14, minHeight: 70, resize: 'vertical', fontFamily: 'inherit', boxSizing: 'border-box' }} />
              </div>

              {/* Documentos */}
              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--v2-ink2)', marginBottom: 6 }}>{tr('dash.documentos-briefing-manual-mar')}</label>
                {(brandForm.documentos || []).length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
                    {(brandForm.documentos || []).map((d: any, i: number) => (
                      <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--v2-surface1)', borderRadius: 8, padding: '8px 12px' }}>
                        <span style={{ display: 'flex', color: 'var(--v2-ink3)' }}><IconDoc size={15} /></span>
                        <a href={d.url} target="_blank" rel="noreferrer" style={{ flex: 1, fontSize: 13, color: 'var(--v2-info)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.nome}</a>
                        <button onClick={() => removerDocBrand(i)} style={{ background: 'none', border: 'none', color: 'var(--v2-hot)', cursor: 'pointer', fontSize: 15 }}>×</button>
                      </div>
                    ))}
                  </div>
                )}
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', background: 'var(--v2-surface1)', borderRadius: 8, padding: '8px 14px', fontSize: 13, fontWeight: 600, color: 'var(--v2-ink2)' }}>
                  {enviandoDoc ? tr('dash.enviando') : '+ Adicionar documento'}
                  <input type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,audio/*" style={{ display: 'none' }} disabled={enviandoDoc}
                    onChange={e => { if (e.target.files?.[0]) enviarDocBrand(e.target.files[0]); e.target.value = '' }} />
                </label>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <button onClick={salvarBrand} disabled={salvandoBrand}
                  style={{ padding: '12px 28px', background: 'var(--v2-amber-on)', border: 'none', borderRadius: 12, fontWeight: 800, fontSize: 14, cursor: 'pointer', opacity: salvandoBrand ? 0.6 : 1 }}>
                  {salvandoBrand ? tr('dash.salvando') : tr('dash.salvar-identidade')}
                </button>
                <button onClick={() => setBrandModo('card')}
                  style={{ padding: '12px 22px', background: 'var(--v2-surface1)', color: 'var(--v2-ink2)', border: 'none', borderRadius: 12, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
                  Voltar
                </button>
                {brandMsg && <span style={{ fontSize: 13, color: brandMsg.toLowerCase().includes('erro') ? 'var(--v2-hot)' : 'var(--v2-ok)', fontWeight: 600 }}>{brandMsg}</span>}
              </div>

              {/* Playbook da marca — regras operacionais curadas por humano (agentes de IA leem) */}
              <div style={{ borderTop: '1px solid var(--v2-rule)', paddingTop: 18, marginTop: 4 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <div style={{ flex: 1, minWidth: 240 }}>
                    <h3 style={{ margin: 0, fontSize: 15, color: 'var(--v2-ink)' }}>{tr('dash.playbook-marca')}</h3>
                    <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--v2-ink3)' }}>
                      Regras de operação (o que funciona, do&apos;s &amp; don&apos;ts, restrições) que os agentes de IA seguem ao produzir para este cliente.
                    </p>
                  </div>
                  {verComoClienteId && <PlaybookBotao clienteId={verComoClienteId} clienteNome={(clientes.find((c: any) => c.id === verComoClienteId) as any)?.nome} />}
                </div>
              </div>


              {/* Documento de marca gerado por IA */}
              <div style={{ borderTop: '1px solid var(--v2-rule)', paddingTop: 18, marginTop: 4 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 10 }}>
                  <div style={{ flex: 1, minWidth: 240 }}>
                    <h3 style={{ margin: 0, fontSize: 15, color: 'var(--v2-ink)' }}>{tr('dash.documento-marca-ia')}</h3>
                    <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--v2-ink3)' }}>
                      A IA estuda todas as informações e pesquisa o nicho na internet para gerar uma referência editorial completa.
                    </p>
                  </div>
                  <button onClick={gerarDocumentoIA} disabled={gerandoDocIA}
                    style={{ padding: '10px 20px', background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer', opacity: gerandoDocIA ? 0.6 : 1 }}>
                    {gerandoDocIA ? tr('dash.gerando') : (brandForm.documentoMarca ? tr('dash.tit-regerar-doc') : tr('dash.gerar-doc'))}
                  </button>
                </div>
                {docIAMsg && <p style={{ fontSize: 13, color: docIAMsg.toLowerCase().includes('erro') || docIAMsg.toLowerCase().includes('falha') ? 'var(--v2-hot)' : 'var(--v2-ok)', fontWeight: 600, margin: '0 0 10px' }}>{docIAMsg}</p>}
                {gerandoDocIA && <TextoChegando texto={docIAPreview} rotulo={tr('dash.pesquisando-nicho')} />}
                {brandForm.documentoMarca && (
                  <div>
                    {brandForm.documentoMarcaGeradoEm && (
                      <p style={{ fontSize: 12, color: 'var(--v2-ink3)', margin: '0 0 8px' }}>
                        {tr('dash.gerado-em', { quando: new Date(brandForm.documentoMarcaGeradoEm).toLocaleString(localeDe(idioma)) })}
                      </p>
                    )}
                    <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontFamily: 'inherit', fontSize: 13, lineHeight: 1.6, color: 'var(--v2-ink)', background: 'var(--v2-surface1)', border: '1px solid var(--v2-rule)', borderRadius: 12, padding: 18, maxHeight: 520, overflow: 'auto', margin: 0 }}>{brandForm.documentoMarca}</pre>
                  </div>
                )}
              </div>
            </div>
            )}
          </div>
        )}

        {/* SOCIAL LISTENING */}
        {aba === 'listening' && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 6 }}>
              <h2 style={{ margin: 0, fontSize: 18, color: 'var(--v2-ink)' }}>{area('listening')}{clienteEmVisualizacao ? ` · ${clienteEmVisualizacao.nome}` : ''}</h2>
              <button onClick={carregarListening} disabled={listeningLoading}
                style={{ background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', borderRadius: 8, padding: '8px 16px', fontSize: 13, fontWeight: 600, cursor: 'pointer', opacity: listeningLoading ? 0.6 : 1, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                {listeningLoading ? tr('dash.buscando') : (<><IconRefresh size={14} />{tr('dash.atualizar')}</>)}
              </button>
            </div>
            <p style={{ margin: '0 0 18px', fontSize: 13, color: 'var(--v2-ink3)' }}>{tr('dash.tendencias-conteudos-alta-sobr')}</p>

            {listeningLoading && <div style={{ padding: 50, textAlign: 'center', color: 'var(--v2-ink3)' }}>{tr('dash.buscando-tendencias-nicho')}</div>}

            {!listeningLoading && listeningData?.semNicho && (
              <div style={{ background: 'var(--v2-amber-bg)', border: '1px solid var(--v2-amber-bg)', borderRadius: 12, padding: 20, color: 'var(--v2-amber)', fontSize: 14 }}>
                {listeningData.mensagem} <button onClick={() => setAba('marca')} style={{ marginLeft: 8, background: 'none', border: 'none', color: 'var(--v2-amber)', fontWeight: 700, textDecoration: 'underline', cursor: 'pointer' }}>{tr('dash.ir-brand-board')}</button>
              </div>
            )}

            {!listeningLoading && listeningData && !listeningData.semNicho && (
              <>
                <p style={{ margin: '0 0 16px', fontSize: 12, color: 'var(--v2-ink3)' }}>{tr('dash.termos-nicho')}<strong style={{ color: 'var(--v2-ink2)' }}>{(listeningData.termos || []).join(', ')}</strong></p>
                <div style={{ display: 'grid', gridTemplateColumns: mobile ? '1fr' : 'minmax(0, 1.6fr) minmax(0, 1fr)', gap: 18, alignItems: 'start' }}>
                  {/* YouTube */}
                  <div style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 20, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
                    <h3 style={{ margin: '0 0 14px', fontSize: 15, color: 'var(--v2-ink)', display: 'flex', alignItems: 'center', gap: 8 }}>
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="#ff0000"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg>
                      {tr('dash.youtube-shorts')}
                    </h3>
                    {!listeningData.youtubeConfigurado && (
                      <p style={{ fontSize: 13, color: 'var(--v2-amber)', background: 'var(--v2-amber-bg)', borderRadius: 8, padding: 12 }}>{tr('dash.chave-youtube-youtube-api-key')}</p>
                    )}
                    {listeningData.youtubeConfigurado && (listeningData.youtube || []).length === 0 && (
                      <p style={{ fontSize: 13, color: 'var(--v2-ink3)' }}>{tr('dash.nenhum-video-encontrado-esses')}</p>
                    )}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      {(listeningData.youtube || []).map((v: any) => (
                        <a key={v.id} href={v.url} target="_blank" rel="noreferrer" style={{ display: 'flex', gap: 12, textDecoration: 'none', color: 'inherit' }}>
                          <img src={v.thumb} alt="" style={{ width: 120, height: 68, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }} />
                          <div style={{ minWidth: 0 }}>
                            <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: 'var(--v2-ink)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{v.titulo}</p>
                            <p style={{ margin: '3px 0 0', fontSize: 12, color: 'var(--v2-ink3)' }}>{v.canal}</p>
                            <p style={{ margin: '2px 0 0', fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('dash.views-curtidas', { views: v.views.toLocaleString(idioma === 'pt' ? 'pt-BR' : idioma === 'es' ? 'es-ES' : 'en-US'), curtidas: v.curtidas.toLocaleString(idioma === 'pt' ? 'pt-BR' : idioma === 'es' ? 'es-ES' : 'en-US') })}</p>
                          </div>
                        </a>
                      ))}
                    </div>
                  </div>

                  {/* Google Trends */}
                  <div style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 20, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
                    <h3 style={{ margin: '0 0 14px', fontSize: 15, color: 'var(--v2-ink)', display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontWeight: 800, color: '#4285f4' }}>G</span> Google Trends — em alta (BR, 7 dias)
                    </h3>
                    {(listeningData.trends || []).length === 0 ? (
                      <p style={{ fontSize: 13, color: 'var(--v2-ink3)' }}>{tr('dash.sem-buscas-relacionadas-alta-m')}</p>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {(listeningData.trends || []).map((t: any, i: number) => (
                          <a key={i} href={t.link} target="_blank" rel="noreferrer" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '9px 12px', background: 'var(--v2-surface1)', borderRadius: 8, textDecoration: 'none' }}>
                            <span style={{ fontSize: 13, color: 'var(--v2-ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.termo}</span>
                            <span style={{ display: 'flex', alignItems: 'center', color: 'var(--v2-ok)', flexShrink: 0 }}>{typeof t.valor === 'number' ? <IconTrend size={13} /> : <span style={{ fontSize: 11, fontWeight: 700 }}>{t.valor}</span>}</span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* TikTok — Creative Center */}
                <div style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 20, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', marginTop: 18 }}>
                  <h3 style={{ margin: '0 0 4px', fontSize: 15, color: 'var(--v2-ink)', display: 'flex', alignItems: 'center', gap: 8 }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="var(--v2-ink)"><path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/></svg>
                    TikTok — hashtags em alta (Brasil)
                    <span style={{ fontSize: 11, color: 'var(--v2-ink3)', fontWeight: 500 }}>{tr('dash.creative-center')}</span>
                  </h3>
                  <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--v2-ink3)' }}>{tr('dash.tiktok-ajuda', { verdes: tr('dash.verdes') })}</p>
                  {!listeningData.tiktokOk ? (
                    <p style={{ fontSize: 13, color: 'var(--v2-ink3)' }}>{tr('dash.nao-foi-possivel-carregar-tend')}</p>
                  ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {(listeningData.tiktok || []).map((h: any, i: number) => (
                        <a key={i} href={h.url} target="_blank" rel="noreferrer"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 12px', borderRadius: 20, textDecoration: 'none',
                            background: h.relevante ? 'var(--v2-ok-bg)' : 'var(--v2-surface1)', border: h.relevante ? '1px solid var(--v2-ok-bg)' : '1px solid var(--v2-surface2)' }}>
                          <span style={{ fontSize: 13, fontWeight: 600, color: h.relevante ? 'var(--v2-ok)' : 'var(--v2-ink)' }}>#{h.nome}</span>
                          {h.posts > 0 && <span style={{ fontSize: 11, color: 'var(--v2-ink3)' }}>{h.posts.toLocaleString(localeDe(idioma))} posts</span>}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* ANALYTICS */}
        {aba === 'analytics' && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
              <IconChart size={20} />
              <h2 style={{ margin: 0, fontSize: 18, color: 'var(--v2-ink)' }}>Desempenho {clienteEmVisualizacao ? `de ${clienteEmVisualizacao.nome}` : ''}</h2>
            </div>

            {/* Filtros */}
            <div style={{ background: 'var(--v2-surface)', borderRadius: 14, padding: 18, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', marginBottom: 18, display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'flex-end' }}>
              {!clienteEmVisualizacao && role !== 'cliente' && (
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 6 }}>{tr('dash.cliente')}</label>
                  <select value={analyticsClienteId} onChange={e => { setAnalyticsClienteId(e.target.value); setAnalyticsData(null); setAnalyticsErro('') }}
                    style={{ padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit', minWidth: 220 }}>
                    <option value="">{tr('dash.selecione')}</option>
                    {clientes.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                  </select>
                </div>
              )}
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 6 }}>{tr('dash.de')}</label>
                <input type="date" value={analyticsDesde} onChange={e => setAnalyticsDesde(e.target.value)}
                  style={{ padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }} />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 6 }}>{tr('dash.ate')}</label>
                <input type="date" value={analyticsAte} onChange={e => setAnalyticsAte(e.target.value)}
                  style={{ padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }} />
              </div>
              <button onClick={buscarAnalytics} disabled={analyticsLoading || !analyticsClienteId} style={{
                padding: '11px 22px', background: 'var(--v2-ink)', color: 'var(--v2-amber-on)', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 13,
                cursor: (analyticsLoading || !analyticsClienteId) ? 'not-allowed' : 'pointer', opacity: (analyticsLoading || !analyticsClienteId) ? 0.5 : 1,
              }}>
                {analyticsLoading ? tr('conta.carregando') : tr('dash.buscar-dados')}
              </button>
              {analyticsData && (
                <button onClick={exportarAnalyticsPdf} disabled={exportandoPdf} style={{
                  padding: '11px 18px', background: 'var(--v2-surface)', color: 'var(--v2-ink)', border: '1.5px solid var(--v2-rule)', borderRadius: 10, fontWeight: 700, fontSize: 13,
                  cursor: exportandoPdf ? 'not-allowed' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8,
                }}>
                  <IconDownload size={14} /> {exportandoPdf ? tr('dash.gerando-pdf') : tr('dash.exportar-pdf')}
                </button>
              )}
              {analyticsData && (
                <button onClick={gerarRelatorioMensalPdf} disabled={gerandoRelatorio} className="soma10-no-invert" style={{
                  padding: '11px 18px', background: 'var(--v2-amber-on)', color: '#17150E', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 13,
                  cursor: gerandoRelatorio ? 'not-allowed' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8,
                }}>
                  <IconDownload size={14} /> {tr(gerandoRelatorio ? 'dash.gerando' : 'dash.relatorio-mensal')}
                </button>
              )}
            </div>

            {analyticsErro && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--v2-hot-bg)', border: '1px solid var(--v2-hot-bg)', borderRadius: 12, padding: '12px 16px', marginBottom: 18, color: 'var(--v2-hot)', fontSize: 13 }}>
                <IconAlert size={16} /> {analyticsErro}
              </div>
            )}

            {!analyticsData && !analyticsErro && !analyticsLoading && (
              <div style={{ textAlign: 'center', padding: 60, color: 'var(--v2-ink3)' }}>
                <IconChart size={32} />
                <p style={{ marginTop: 10 }}>{tr('dash.selecione-cliente-periodo-depo')}</p>
              </div>
            )}

            {analyticsData && (
              <>
                {/* Cartões de totais */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 14, marginBottom: 20 }}>
                  {(() => {
                    const ant = analyticsData.totaisAnterior || {}
                    return [
                      { label: tr('dash.card-posts'), valor: analyticsData.totais?.posts, anterior: ant.posts },
                      { label: tr('dash.card-curtidas'), valor: analyticsData.totais?.curtidas, anterior: ant.curtidas },
                      { label: tr('dash.card-comentarios'), valor: analyticsData.totais?.comentarios, anterior: ant.comentarios },
                      { label: tr('dash.card-alcance'), valor: analyticsData.totais?.alcance, anterior: ant.alcance },
                      { label: tr('dash.card-visualizacoes'), valor: analyticsData.totais?.impressoes, anterior: ant.impressoes },
                      { label: tr('dash.card-salvamentos'), valor: analyticsData.totais?.salvamentos, anterior: ant.salvamentos },
                      { label: tr('dash.card-compartilhamentos'), valor: analyticsData.totais?.compartilhamentos, anterior: ant.compartilhamentos },
                    ].map(card => {
                      const v = card.valor ?? 0
                      const a = card.anterior ?? 0
                      const diff = a > 0 ? Math.round(((v - a) / a) * 100) : (v > 0 ? 100 : 0)
                      return (
                        <div key={card.label} style={{ background: 'var(--v2-surface)', borderRadius: 14, padding: '16px 18px', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
                          <p style={{ margin: '0 0 6px', fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{card.label}</p>
                          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                            <p style={{ margin: 0, fontSize: 24, fontWeight: 800, color: 'var(--v2-ink)' }}>{v.toLocaleString(localeDe(idioma))}</p>
                            {a > 0 && (
                              <span style={{ fontSize: 12, fontWeight: 700, color: diff > 0 ? 'var(--v2-ok)' : diff < 0 ? 'var(--v2-hot)' : 'var(--v2-ink3)' }}>
                                {diff > 0 ? '+' : ''}{diff}%
                              </span>
                            )}
                          </div>
                          {a > 0 && <p style={{ margin: '4px 0 0', fontSize: 10, color: 'var(--v2-ink3)' }}>Anterior: {a.toLocaleString(localeDe(idioma))}</p>}
                        </div>
                      )
                    })
                  })()}
                  {analyticsData.perfil?.followers_count != null && (
                    <div style={{ background: 'var(--v2-surface)', borderRadius: 14, padding: '16px 18px', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
                      <p style={{ margin: '0 0 6px', fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{tr('dash.seguidores')}</p>
                      <p style={{ margin: 0, fontSize: 24, fontWeight: 800, color: 'var(--v2-ink)' }}>{Number(analyticsData.perfil.followers_count).toLocaleString(localeDe(idioma))}</p>
                    </div>
                  )}
                </div>

                {/* Série de alcance/visitas ao perfil por dia */}
                {Array.isArray(analyticsData.insightsConta) && analyticsData.insightsConta.length > 0 && (
                  <div style={{ background: 'var(--v2-surface)', borderRadius: 14, padding: 20, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', marginBottom: 20 }}>
                    <p style={{ margin: '0 0 14px', fontSize: 13, fontWeight: 700, color: 'var(--v2-ink)' }}>{tr('dash.evolucao-diaria')}</p>
                    {analyticsData.insightsConta.map((serie: any) => {
                      const valores = (serie.values || []).map((v: any) => Number(v.value) || 0)
                      const max = Math.max(1, ...valores)
                      return (
                        <div key={serie.name} style={{ marginBottom: 16 }}>
                          <p style={{ margin: '0 0 8px', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', textTransform: 'capitalize' }}>
                            {serie.name === 'reach' ? tr('dash.card-alcance') : serie.name === 'profile_views' ? tr('dash.visitas-perfil') : serie.name}
                          </p>
                          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 70 }}>
                            {(serie.values || []).map((v: any, i: number) => (
                              <div key={i} title={`${new Date(v.end_time).toLocaleDateString(localeDe(idioma))}: ${v.value}`} style={{
                                flex: 1, minWidth: 4, borderRadius: '3px 3px 0 0', background: 'var(--v2-amber-on)',
                                height: `${Math.max(4, (Number(v.value) / max) * 100)}%`,
                              }} />
                            ))}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
                {analyticsData.erroMidias && (
                  <p style={{ fontSize: 12, color: 'var(--v2-ink3)', margin: '-12px 0 16px' }}>Métricas por post: a Meta respondeu “{analyticsData.erroMidias}”</p>
                )}
                {analyticsData.erroInsightsConta && (
                  <p style={{ fontSize: 12, color: 'var(--v2-ink3)', margin: '-12px 0 16px' }}>Série diária indisponível: {analyticsData.erroInsightsConta}</p>
                )}

                {/* Demografia */}
                {(analyticsData.demografia?.genero || analyticsData.demografia?.idade) && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, marginBottom: 20 }}>
                    {analyticsData.demografia.genero && (
                      <div style={{ flex: '1 1 260px', background: 'var(--v2-surface)', borderRadius: 14, padding: 20, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
                        <p style={{ margin: '0 0 12px', fontSize: 13, fontWeight: 700, color: 'var(--v2-ink)' }}>{tr('dash.genero-seguidores')}</p>
                        {analyticsData.demografia.genero.map((g: any) => {
                          const total = analyticsData.demografia.genero.reduce((a: number, x: any) => a + (Number(x.value) || 0), 0) || 1
                          const pct = Math.round((Number(g.value) / total) * 100)
                          return (
                            <div key={g.dimension_values?.[0]} style={{ marginBottom: 8 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--v2-ink2)', marginBottom: 4 }}>
                                <span style={{ textTransform: 'capitalize' }}>{g.dimension_values?.[0]}</span>
                                <span style={{ fontWeight: 700 }}>{pct}%</span>
                              </div>
                              <div style={{ height: 8, background: 'var(--v2-surface2)', borderRadius: 999 }}>
                                <div style={{ height: 8, width: `${pct}%`, background: 'var(--v2-amber-on)', borderRadius: 999 }} />
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                    {analyticsData.demografia.idade && (
                      <div style={{ flex: '1 1 260px', background: 'var(--v2-surface)', borderRadius: 14, padding: 20, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
                        <p style={{ margin: '0 0 12px', fontSize: 13, fontWeight: 700, color: 'var(--v2-ink)' }}>{tr('dash.faixa-etaria-seguidores')}</p>
                        {analyticsData.demografia.idade.map((g: any) => {
                          const total = analyticsData.demografia.idade.reduce((a: number, x: any) => a + (Number(x.value) || 0), 0) || 1
                          const pct = Math.round((Number(g.value) / total) * 100)
                          return (
                            <div key={g.dimension_values?.[0]} style={{ marginBottom: 8 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--v2-ink2)', marginBottom: 4 }}>
                                <span>{g.dimension_values?.[0]}</span>
                                <span style={{ fontWeight: 700 }}>{pct}%</span>
                              </div>
                              <div style={{ height: 8, background: 'var(--v2-surface2)', borderRadius: 999 }}>
                                <div style={{ height: 8, width: `${pct}%`, background: 'var(--v2-ink)', borderRadius: 999 }} />
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Tabela de posts no período */}
                <div style={{ background: 'var(--v2-surface)', borderRadius: 14, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', overflow: 'hidden' }}>
                  <p style={{ margin: 0, padding: '16px 20px', fontSize: 13, fontWeight: 700, color: 'var(--v2-ink)', borderBottom: '1px solid var(--v2-rule)' }}>
                    Posts por relevancia — melhor desempenho no topo ({analyticsData.posts?.length || 0})
                  </p>
                  {(!analyticsData.posts || analyticsData.posts.length === 0) ? (
                    <p style={{ margin: 0, padding: '30px 20px', textAlign: 'center', color: 'var(--v2-ink3)', fontSize: 13 }}>{tr('dash.nenhum-post-encontrado-periodo')}</p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                      {analyticsData.posts.map((p: any) => (
                        <a key={p.id} href={p.link} target="_blank" rel="noreferrer" style={{
                          display: 'flex', gap: 14, alignItems: 'center', padding: '12px 20px', borderBottom: '1px solid var(--v2-surface1)', textDecoration: 'none', color: 'inherit',
                        }}>
                          <PostThumb src={p.midiaUrl} size={48} radius={8} />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <p style={{ margin: 0, fontSize: 13, color: 'var(--v2-ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.legenda || '(sem legenda)'}</p>
                            <p style={{ margin: '2px 0 0', fontSize: 11, color: 'var(--v2-ink3)' }}>{p.publicadoEm ? new Date(p.publicadoEm).toLocaleDateString(localeDe(idioma)) : ''}</p>
                          </div>
                          <div style={{ display: 'flex', gap: 16, flexShrink: 0, fontSize: 12, color: 'var(--v2-ink2)' }}>
                            <span>{tr('dash.n-curtidas', { n: p.curtidas })}</span>
                            <span>{tr('dash.n-comentarios', { n: p.comentarios })}</span>
                            <span>{tr('dash.n-alcance', { n: p.alcance })}</span>
                            <span>{tr('dash.n-views', { n: p.impressoes })}</span>
                          </div>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* NOVO POST */}
        {aba === 'novo-post' && (
          <div style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: mobile ? 14 : 28, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
            <button onClick={fecharComposer} title={tr('dash.volta-salvando-que-ja-foi-pree')} style={{ background: 'none', border: 'none', color: 'var(--v2-ink3)', fontWeight: 700, fontSize: 13, cursor: 'pointer', padding: 0, marginBottom: 14, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <IconBack size={14} /> {tr('comum.voltar')}
            </button>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
              <h2 style={{ margin: 0, fontSize: 18, color: 'var(--v2-ink)' }}>{tr(editandoPostId ? 'composer.titulo-editar' : 'composer.titulo-novo')}</h2>
              {editandoPostId && (
                <button onClick={cancelarEdicaoPost} style={{ background: 'none', border: 'none', color: 'var(--v2-ink3)', fontWeight: 700, fontSize: 12, cursor: 'pointer', textDecoration: 'underline' }}>
                  Cancelar edição
                </button>
              )}
            </div>

            {rascunhoMsg && (
              <div style={{ background: 'var(--v2-info-bg)', border: '1px solid #bfdbfe', borderRadius: 12, padding: '12px 16px', marginBottom: 20, fontSize: 13, color: 'var(--v2-info)' }}>
                {rascunhoMsg}
              </div>
            )}

            {!editandoPostId && !String(composerPrefill?.legenda || '').trim() && !(composerPrefill?.imagens || []).length && (() => {
              const r: any = rascunhoParaContinuar(posts as any[], rascunhoRecente, Date.now())
              if (!r || (verComoClienteId && r.clienteId !== verComoClienteId)) return null
              return (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', background: 'var(--v2-surface1)', border: '1px solid var(--v2-rule2)', borderRadius: 12, padding: '12px 14px', marginBottom: 18, fontSize: 13, color: 'var(--v2-ink2)' }}>
                  <span style={{ flex: '1 1 260px', minWidth: 0 }}>
                    Você saiu de um post há pouco e ele ficou guardado como rascunho: <strong style={{ color: 'var(--v2-ink)' }}>{r.clienteNome}</strong>, “{trechoLegenda(r.legenda)}”.
                  </span>
                  <button type="button" onClick={() => { guardarRascunhoRecente(null); iniciarEdicaoPost(r) }}
                    style={{ background: 'var(--v2-amber-on)', color: '#17150E', border: 'none', borderRadius: 9, padding: '8px 14px', fontSize: 12.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>Continuar o rascunho</button>
                  <button type="button" onClick={() => guardarRascunhoRecente(null)}
                    style={{ background: 'none', border: '1px solid var(--v2-rule)', borderRadius: 9, padding: '7px 12px', fontSize: 12.5, fontWeight: 700, color: 'var(--v2-ink2)', cursor: 'pointer', fontFamily: 'inherit' }}>Fazer outro post</button>
                </div>
              )
            })()}

            <PostComposer
              key={composerKey}
              clientes={clientes}
              valorInicial={composerPrefill || (verComoClienteId ? { clienteId: verComoClienteId } : undefined)}
              onSubmit={editandoPostId ? salvarEdicaoPost : criarPost}
              aoMudar={v => { composerValor.current = v }}
              salvandoRascunho={salvandoRascunho}
              enviando={criandoPost}
              travarCliente={!!verComoClienteId}
              modoEdicao={!!editandoPostId}
              textoBotao={tr(editandoPostId ? 'dash.salvar-alteracoes' : 'comum.salvar')}
            />
          </div>
        )}

        {/* PAINEL HOME */}
        {aba === 'home' && (
          // Home NOVA (Soma10 Noturno) só no perfil agência. Clínica, turismo,
          // telefonia e cidadania seguem na Home atual até terem a sua — e a
          // antiga fica a uma linha de distância para voltar.
          (!perfilClinica && !perfilTurismo && !perfilTelefonia && !perfilCidadania)
            ? <DashboardHomeV2 tema={tema} meuEmail={(session?.user as any)?.email || ''} onIr={(a: string) => setAba(a as any)} onVerCliente={(id: string) => router.push(`/cliente/${id}`)} />
            : <DashboardHome clientes={clientes as any} posts={posts as any} perfilClinica={perfilClinica} perfilTurismo={perfilTurismo} perfilTelefonia={perfilTelefonia} lojaAtiva={verComoLojaId} onVerCliente={(id: string) => router.push(`/cliente/${id}`)} onIr={(a: string) => setAba(a as any)} />
        )}

        {/* CLIENTES */}
        {conectarRedesCliente !== null && (
          <ConectarRedesModal
            clienteId={conectarRedesCliente || null}
            clienteNome={clientes.find(c => c.id === conectarRedesCliente)?.nome}
            comoNovaConta={conectarComoNova}
            onClose={() => { setConectarRedesCliente(null); setConectarComoNova(false) }}
          />
        )}

        {aba === 'studio' && (
          <StudioMes clientes={clientes} clienteFixo={verComoClienteId || undefined} podeEditar={podeNivelDash('producao', 'editar')} podeExcluir={podeNivelDash('producao', 'excluir')} podeGerarIA={podeAcaoDash('gerar_ia')} podeEnviarCliente={podeAcaoDash('enviar_cliente')}
            postsGlobais={posts as any} usuariosEquipe={usuarios.map((u: any) => ({ nome: u.nome, email: u.email }))} meuEmail={(session?.user as any)?.email || ''}
            foco={focoStudio || undefined}
            onAbrirComposer={(pauta: any) => {
            setComposerPrefill({ clienteId: pauta.clienteId, anexosTarefa: (pauta as any).anexosTarefa || [], legenda: pauta.legenda || '', imagens: pauta.imagens || [], formato: pauta.formato || 'feed', colaboradores: pauta.colaboradores || [], capasVideo: pauta.capasVideo || {}, redes: pauta.redes || ['instagram', 'facebook'], ...camposYouTube(pauta) })
            setEditandoPostId(pauta.id)
            setAba('novo-post')
          }} />
        )}

        {/* Agenda (clínicas/serviços) — grupo Produção */}
        {aba === 'agenda' && role !== 'cliente' && (
          <Agenda
            usuarios={usuarios.filter((u: any) => u.role !== 'cliente').map((u: any) => ({ nome: u.nome, email: u.email, areaSaude: u.areaSaude, corAgenda: u.corAgenda, recebeAgenda: u.recebeAgenda, role: u.role }))}
            meuEmail={(session?.user as any)?.email || ''}
            perfilClinica={perfilClinica}
            // Comercial da clínica marca, remarca e cancela consulta (lib/abasComercial).
            // O papel dele não passa pela matriz de módulos, por isso a exceção aqui.
            podeEditar={(ehVendas && abasDoComercial(perfilInstancia).includes('agenda')) || podeNivelDash('producao', 'editar')}
            // Prontuário só para quem atende e para o admin (lib/prontuario; o servidor também trava).
            podeProntuario={!perfilClinica || podeLerProntuario({ ...(usuarios.find((u: any) => u.email === (session?.user as any)?.email) || {}), role })}
          />
        )}

        {/* Clínica — catálogo de Procedimentos e Métodos */}
        {aba === 'procedimentos' && perfilClinica && role !== 'cliente' && (
          <Procedimentos podeEditar={role === 'admin' || role === 'gerente'} />
        )}

        {/* Operação turismo — Viagens / Ônibus */}
        {aba === 'viagens' && perfilTurismo && role !== 'cliente' && (
          <Viagens podeEditar={podeNivelDash('crm', 'editar')} podeExcluir={podeNivelDash('crm', 'excluir')} />
        )}
        {aba === 'calendario-viagens' && perfilTurismo && role !== 'cliente' && (
          <CalendarioViagens onAbrirViagem={() => setAba('viagens' as any)} />
        )}
        {aba === 'reservas' && perfilTurismo && role !== 'cliente' && (
          <Reservas podeEditar={podeNivelDash('crm', 'editar')} podeExcluir={podeNivelDash('crm', 'excluir')} meuEmail={(session?.user as any)?.email || ''} meuNome={session?.user?.name || ''} />
        )}
        {aba === 'frota' && perfilTurismo && role !== 'cliente' && (
          <Frota podeEditar={podeNivelDash('crm', 'editar')} podeExcluir={podeNivelDash('crm', 'excluir')} />
        )}

        {/* Varejo telefonia — Produtos/Estoque */}
        {aba === 'produtos' && perfilTelefonia && role !== 'cliente' && (
          <Produtos podeEditar={podeNivelDash('crm', 'editar')} podeExcluir={podeNivelDash('crm', 'excluir')} lojaAtiva={verComoLojaId} podeGerirLojas={role === 'admin'} />
        )}

        {/* Varejo telefonia — PDV (vendas) */}
        {aba === 'vendas' && perfilTelefonia && role !== 'cliente' && (
          <Vendas lojaAtiva={verComoLojaId} bloqueado={podeTrocarLoja && !verComoLojaId} podeEditar={role === 'vendas' || podeNivelDash('crm', 'editar')} />
        )}

        {/* Assessoria cidadania — esteira de Processos */}
        {aba === 'processos' && perfilCidadania && role !== 'cliente' && (
          <Processos podeEditar={podeNivelDash('crm', 'editar')} podeExcluir={podeNivelDash('crm', 'excluir')} />
        )}

        {/* Reuniões internas — Pessoas e Cultura (admin) */}
        {aba === 'reunioes' && role === 'admin' && (
          <Reunioes usuarios={usuarios.filter((u: any) => u.role !== 'cliente').map((u: any) => ({ nome: u.nome, email: u.email }))} podeEditar />
        )}

        {aba === 'aprovacoes' && (
          <AprovacoesCli posts={verComoClienteId ? posts.filter(p => p.clienteId === verComoClienteId) : posts} clientes={clientes} onAtualizado={() => fetch('/api/posts').then(r => r.json()).then(definirPostsDaRede)} />
        )}

        {aba === 'inbox' && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
              <h2 style={{ margin: 0, fontSize: 18, color: 'var(--v2-ink)' }}>{area('inbox')}</h2>
              {notificacoes.length > 0 && (
                <button onClick={limparNotificacoes} style={{ padding: '8px 16px', background: 'var(--v2-hot-bg)', border: '1px solid var(--v2-hot-bg)', borderRadius: 8, fontSize: 12, fontWeight: 600, color: 'var(--v2-hot)', cursor: 'pointer' }}>{tr('dash.limpar-todas')}</button>
              )}
            </div>
            {notificacoes.length === 0 ? (
              <div style={{ background: 'var(--v2-surface)', borderRadius: 14, padding: '60px 20px', textAlign: 'center', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--v2-rule2)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ marginBottom: 12 }}><path d="M22 17H2a3 3 0 0 0 3-3V9a7 7 0 0 1 14 0v5a3 3 0 0 0 3 3zm-8.27 4a2 2 0 0 1-3.46 0"/></svg>
                <p style={{ margin: 0, fontSize: 14, color: 'var(--v2-ink3)', fontWeight: 500 }}>{tr('dash.nenhuma-notificacao-por-enquan')}</p>
                <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--v2-ink3)' }}>{tr('dash.voce-sera-notificado-sobre-tar')}</p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {notificacoes.map(n => {
                  const icones: Record<string, { cor: string; path: string }> = {
                    tarefa_atribuida: { cor: 'var(--v2-info)', path: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM19 8v6M22 11h-6' },
                    tarefa_alterada: { cor: 'var(--v2-amber)', path: 'M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z' },
                    tarefa_mencao: { cor: '#7c3aed', path: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 6a4 4 0 1 1 0 8 4 4 0 0 1 0-8z' },
                    tarefa_prazo_proximo: { cor: '#ea580c', path: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 6v4l3 3' },
                    tarefa_vencida: { cor: 'var(--v2-hot)', path: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 6v4l3 3' },
                    mensagem_privada: { cor: '#0891b2', path: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z' },
                    post_aprovado: { cor: '#059669', path: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11' },
                    post_corrigir: { cor: 'var(--v2-amber)', path: 'M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z' },
                    post_publicado: { cor: '#059669', path: 'M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z' },
                    post_falha_publicacao: { cor: 'var(--v2-hot)', path: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 6v4m0 4h.01' },
                    aprovacao_atrasada: { cor: '#ea580c', path: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 6v4l3 3' },
                    contrato_renovacao: { cor: '#7c3aed', path: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11' },
                    briefing_solicitado: { cor: '#0891b2', path: 'M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2zM14 2v6h6M9 13h6M9 17h4' },
                    candidatura: { cor: '#059669', path: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z' },
                    geral: { cor: 'var(--v2-ink3)', path: 'M22 17H2a3 3 0 0 0 3-3V9a7 7 0 0 1 14 0v5a3 3 0 0 0 3 3zm-8.27 4a2 2 0 0 1-3.46 0' },
                  }
                  const ic = icones[n.tipo] || icones.geral
                  return (
                    <div key={n.id} onClick={() => {
                      if (!n.lida) marcarNotificacaoLida(n.id)
                      // Com destino (tarefa/post): vai direto. Sem destino: abre o detalhe da notificacao.
                      const temDestino = n.tarefaId || (n.postId && posts.some((x: any) => x.id === n.postId))
                      if (temDestino) abrirItemNotificacao(n)
                      else setNotifAberta(n)
                    }} style={{
                      display: 'flex', gap: 14, padding: '14px 18px', background: n.lida ? 'var(--v2-surface)' : 'var(--v2-amber-bg)', borderRadius: 12,
                      boxShadow: '0 1px 4px rgba(0,0,0,0.06)', cursor: 'pointer', alignItems: 'flex-start',
                      border: n.lida ? '1px solid var(--v2-rule)' : '1px solid var(--v2-amber-bg)', transition: 'all 0.15s',
                    }}>
                      <div style={{ width: 36, height: 36, borderRadius: 10, background: `${ic.cor}12`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={ic.cor} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={ic.path} /></svg>
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
                          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--v2-ink)' }}>{n.titulo}</span>
                          {!n.lida && <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--v2-amber-on)', flexShrink: 0 }} />}
                        </div>
                        <p style={{ margin: '0 0 4px', fontSize: 12.5, color: 'var(--v2-ink2)', lineHeight: 1.4 }}>{n.mensagem}</p>
                        <span style={{ fontSize: 11, color: 'var(--v2-ink3)' }}>{new Date(n.criadoEm).toLocaleString(localeDe(idioma), { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                      </div>
                      <button onClick={e => { e.stopPropagation(); excluirNotificacao(n.id) }} title={tr('comum.excluir')} style={{ background: 'none', border: 'none', color: 'var(--v2-ink3)', cursor: 'pointer', fontSize: 18, lineHeight: 1, padding: 4, flexShrink: 0 }}>x</button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* Modal da notificacao aberta (abre dentro do Inbox, sem navegar) */}
        {notifAberta && (
          <div onClick={fecharFora(() => setNotifAberta(null), { perguntar: false })} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
            <div onClick={e => e.stopPropagation()} style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 24, maxWidth: 460, width: '100%', boxShadow: '0 8px 40px rgba(0,0,0,0.2)' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
                <h3 style={{ margin: 0, fontSize: 17, color: 'var(--v2-ink)', lineHeight: 1.3 }}>{notifAberta.titulo}</h3>
                <button onClick={() => setNotifAberta(null)} style={{ background: 'none', border: 'none', color: 'var(--v2-ink3)', cursor: 'pointer', fontSize: 22, lineHeight: 1, padding: 0, flexShrink: 0 }}>×</button>
              </div>
              <p style={{ margin: '0 0 14px', fontSize: 14, color: 'var(--v2-ink2)', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{notifAberta.mensagem}</p>
              <span style={{ fontSize: 12, color: 'var(--v2-ink3)' }}>{new Date(notifAberta.criadoEm).toLocaleString(localeDe(idioma), { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
              {(notifAberta.tarefaId || notifAberta.postId || notifAberta.tipo?.startsWith('tarefa_') || notifAberta.tipo === 'mensagem_privada') && (
                <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end' }}>
                  <button onClick={() => abrirItemNotificacao(notifAberta)} className="soma10-no-invert" style={{ padding: '10px 18px', background: 'var(--v2-amber-on)', color: '#17150E', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>
                    {notifAberta.tarefaId ? tr('dash.abrir-tarefa') : tr('dash.abrir-relacionado')}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Carregando a tarefa de uma notificação */}
        {carregandoTarefaNotif && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.25)', zIndex: 1500, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ background: 'var(--v2-surface)', borderRadius: 12, padding: '16px 22px', fontSize: 13, fontWeight: 700, color: 'var(--v2-ink2)', boxShadow: '0 8px 30px rgba(0,0,0,0.2)' }}>{tr('dash.abrindo-tarefa')}</div>
          </div>
        )}

        {/* Tarefa aberta a partir de uma notificação (sobreposto, sem trocar de aba) */}
        {/* Modal de compartilhamento do link de aprovação (após "Enviar para aprovação") */}
        {linkAprovModal && (
          <div onClick={fecharFora(() => setLinkAprovModal(null), { perguntar: false })} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1200, padding: 20 }}>
            <div onClick={e => e.stopPropagation()} className="soma10-no-invert" style={{ background: 'var(--v2-surface)', borderRadius: 16, maxWidth: 460, width: '100%', padding: 22 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <span style={{ width: 30, height: 30, borderRadius: '50%', background: 'var(--v2-ok-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--v2-ok)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
                </span>
                <h3 style={{ margin: 0, fontSize: 16.5, color: 'var(--v2-ink)' }}>Link de aprovação — {linkAprovModal.cliente}</h3>
              </div>
              <p style={{ margin: '0 0 14px', fontSize: 12.5, color: 'var(--v2-ink3)', lineHeight: 1.5 }}>{tr('dash.compartilhe-este-link-cliente')}</p>
              <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                <input readOnly value={linkAprovModal.url} onFocus={e => e.currentTarget.select()} style={{ flex: 1, minWidth: 0, padding: '10px 12px', borderRadius: 9, border: '1px solid var(--v2-rule)', fontSize: 12.5, color: 'var(--v2-ink)', background: 'var(--v2-surface1)', fontFamily: 'inherit' }} />
                <button onClick={() => { if (navigator.clipboard?.writeText) navigator.clipboard.writeText(linkAprovModal.url).then(() => toast(tr('dash.av-link-copiado'), 'sucesso')).catch(() => {}) }}
                  style={{ padding: '10px 16px', background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', borderRadius: 9, fontWeight: 700, fontSize: 12.5, cursor: 'pointer', whiteSpace: 'nowrap' }}>{tr('dash.copiar')}</button>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(tr('dash.mensagem-aprovacao') + linkAprovModal.url)}`, '_blank')}
                  style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, padding: '11px 0', background: '#25d366', color: 'var(--v2-surface)', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.5 15.3L2 22l4.8-1.4A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.4c-.2-.1-1.4-.7-1.6-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.6 0a6.6 6.6 0 0 1-2-1.2 7.4 7.4 0 0 1-1.3-1.7c-.2-.3 0-.4.1-.5l.4-.5.3-.4v-.4l-.8-1.9c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2c0 1.3 1 2.6 1.1 2.7s1.9 3 4.6 4.1c2.3 1 2.3.6 2.7.6.4 0 1.4-.6 1.6-1.1.2-.6.2-1 .1-1.1z" /></svg>
                  WhatsApp
                </button>
                <button onClick={() => window.open(linkAprovModal.url, '_blank')} style={{ padding: '11px 18px', background: 'var(--v2-surface)', color: 'var(--v2-ink2)', border: '1px solid var(--v2-rule)', borderRadius: 10, fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>{tr('dash.abrir')}</button>
                <button onClick={() => setLinkAprovModal(null)} style={{ padding: '11px 18px', background: 'var(--v2-surface2)', color: 'var(--v2-ink2)', border: 'none', borderRadius: 10, fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>{tr('comum.fechar')}</button>
              </div>
            </div>
          </div>
        )}

        {tarefaNotif && (
          <TarefaModalNotif
            key={tarefaNotif.id}
            tarefa={tarefaNotif}
            clientes={clientes as any}
            usuarios={usuarios as any}
            onClose={() => setTarefaNotif(null)}
            onSalvo={() => setTarefaNotif(null)}
            onRecarregar={(t: any) => setTarefaNotif(t)}
            onExcluir={async () => { await fetch(`/api/tarefas?id=${tarefaNotif.id}`, { method: 'DELETE' }).catch(() => {}); setTarefaNotif(null) }}
          />
        )}

        {aba === 'tarefas' && (
          <GestaoTarefas clientes={clientes as any} usuarios={usuarios as any} perfilClinica={perfilClinica} perfilTurismo={perfilTurismo} perfilCidadania={perfilCidadania} perfilTelefonia={perfilTelefonia} abrirTarefaId={tarefaAbrirId} onAbriuTarefa={() => setTarefaAbrirId(null)} podeEditar={podeNivelDash('producao', 'editar')} podeExcluir={podeNivelDash('producao', 'excluir')} />
        )}

        {aba === 'campanhas' && (
          <Briefings clientes={clientes as any} />
        )}

        {aba === 'crm' && role !== 'cliente' && (
          <CRM usuarios={usuarios as any} perfilClinica={perfilClinica} perfilTurismo={perfilTurismo} perfilCidadania={perfilCidadania} perfilTelefonia={perfilTelefonia} lojaAtiva={verComoLojaId} podeTrocarLoja={podeTrocarLoja} onIrAgenda={() => setAba('agenda' as any)} onIrProcessos={() => setAba('processos' as any)} podeEditar={role === 'vendas' || podeNivelDash('crm', 'editar')} podeExcluir={role === 'vendas' || podeNivelDash('crm', 'excluir')} onClienteCriado={() => fetch('/api/clientes').then(r => r.json()).then(d => { if (Array.isArray(d)) setClientes(d) }).catch(() => {})} />
        )}

        {aba === 'candidaturas' && role === 'admin' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
              <button onClick={() => {
                const url = `${window.location.origin}/trabalhe-conosco`
                const nav: any = navigator
                if (nav.share) { nav.share({ title: 'Trabalhe conosco — Grupo 10+', url }).catch(() => {}) }
                else { navigator.clipboard?.writeText(url); toast(tr('dash.av-link-copiado-area'), 'sucesso') }
              }} className="soma10-no-invert" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', borderRadius: 10, padding: '9px 16px', fontSize: 13, fontWeight: 800, cursor: 'pointer' }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" /></svg>
                Compartilhar link da candidatura
              </button>
            </div>
            <Candidaturas />
          </div>
        )}

        {aba === 'minha-conta' && (
          <MinhaConta />
        )}

        {aba === 'playbook' && (
          <Playbook clientes={clientes as any} podeEditar={podeNivelDash('estrategia', 'editar')} podeExcluir={podeNivelDash('estrategia', 'excluir')} />
        )}

        {aba === 'mensagens' && (
          <ChatInterno meuEmail={(session?.user as any)?.email || ''} />
        )}

        {aba === 'clientes' && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
              <h2 style={{ margin: 0, fontSize: 18, color: 'var(--v2-ink)' }}>{tr('dash.clientes')}</h2>
              {role === 'admin' && (
                <button onClick={() => setConectarRedesCliente('')} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '9px 18px', background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', borderRadius: 8, fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>
                  <span style={{ fontSize: 16, lineHeight: 1 }}>+</span>
                  Conectar redes sociais
                </button>
              )}
            </div>

            {/* Erro OAuth */}
            {metaErro && (
              <div style={{ background: 'var(--v2-hot-bg)', border: '1px solid var(--v2-hot-bg)', borderRadius: 10, padding: '12px 16px', marginBottom: 16, fontSize: 13, color: 'var(--v2-hot)' }}>
                {metaErro}
                <button onClick={() => setMetaErro('')} style={{ marginLeft: 12, background: 'none', border: 'none', color: 'var(--v2-hot)', cursor: 'pointer', fontSize: 16, lineHeight: 1 }}>×</button>
              </div>
            )}

            {/* Painel de páginas encontradas via OAuth */}
            {metaPages.length > 0 && (
              <div style={{ background: 'var(--v2-surface)', borderRadius: 14, border: '1px solid var(--v2-rule)', marginBottom: 20, overflow: 'hidden' }}>
                <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--v2-rule)', background: 'var(--v2-surface1)' }}>
                  {metaClienteAlvo ? (
                    <>
                      <p style={{ margin: '0 0 2px', fontWeight: 700, fontSize: 14, color: 'var(--v2-ink)' }}>
                        Vincular ao cliente {clientes.find(c => c.id === metaClienteAlvo)?.nome || ''}
                      </p>
                      <p style={{ margin: 0, fontSize: 12, color: 'var(--v2-ink3)' }}>{tr('dash.escolha-qual-pagina-facebook-c')}</p>
                    </>
                  ) : (
                    <>
                      <p style={{ margin: '0 0 2px', fontWeight: 700, fontSize: 14, color: 'var(--v2-ink)' }}>{metaPages.length} {metaPages.length === 1 ? 'conta encontrada' : 'contas encontradas'}</p>
                      <p style={{ margin: 0, fontSize: 12, color: 'var(--v2-ink3)' }}>{tr('dash.selecione-qual-cliente-cada-co')}</p>
                    </>
                  )}
                </div>
                <div style={{ padding: '12px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {metaPages.map(page => (
                    <div key={page.pageId} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 0', borderBottom: '1px solid var(--v2-surface1)' }}>
                      {page.instagram?.profilePic && (
                        <img src={page.instagram.profilePic} alt="" style={{ width: 42, height: 42, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
                      )}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ margin: 0, fontWeight: 600, fontSize: 13, color: 'var(--v2-ink)' }}>{page.pageName}</p>
                        {page.instagram ? (
                          <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--v2-ink3)' }}>@{page.instagram.username}</p>
                        ) : (
                          <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--v2-ink3)' }}>{tr('dash.sem-instagram-vinculado')}</p>
                        )}
                      </div>
                      {(
                        metaClienteAlvo ? (
                          <button onClick={() => vincularPaginaACliente(page, metaClienteAlvo)} disabled={!!vinculandoPagina}
                            style={{ padding: '8px 16px', background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer', opacity: vinculandoPagina ? 0.6 : 1, flexShrink: 0 }}>
                            {vinculandoPagina === page.pageId ? tr('dash.vinculando') : page.instagram ? tr('dash.vincular') : tr('dash.vincular-facebook')}
                          </button>
                        ) : (
                          <select
                            value={vinculos[page.pageId] || ''}
                            onChange={e => setVinculos(v => ({ ...v, [page.pageId]: e.target.value }))}
                            style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, background: 'var(--v2-surface)', fontFamily: 'inherit', minWidth: 180 }}
                          >
                            <option value="">{tr('dash.selecionar-cliente')}</option>
                            {clientes.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                          </select>
                        )
                      )}
                    </div>
                  ))}
                </div>
                <div style={{ padding: '14px 20px', borderTop: '1px solid var(--v2-rule)', display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                  <button onClick={() => { setMetaPages([]); setVinculos({}); setMetaClienteAlvo('') }}
                    style={{ padding: '9px 18px', background: 'var(--v2-surface1)', border: 'none', borderRadius: 8, fontSize: 13, color: 'var(--v2-ink2)', cursor: 'pointer' }}>
                    Cancelar
                  </button>
                  {!metaClienteAlvo && (
                    <button onClick={salvarVinculos} disabled={vinculando || Object.values(vinculos).every(v => !v)}
                      style={{ padding: '9px 20px', background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 13, cursor: 'pointer', opacity: vinculando ? 0.6 : 1 }}>
                      {vinculando ? tr('dash.salvando') : tr('dash.salvar-vinculos')}
                    </button>
                  )}
                </div>
              </div>
            )}

            {role === 'admin' && (
              <div style={{ marginBottom: 20 }}>
                <button onClick={() => setMostrarFormCliente(v => !v)} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '11px 20px', background: 'var(--v2-amber-on)', color: '#17150E', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 14, cursor: 'pointer' }}>
                  {tr(mostrarFormCliente ? 'comum.fechar' : 'dash.cadastrar-cliente')}
                </button>
                {mostrarFormCliente && (
                <div style={{ background: 'var(--v2-surface)', borderRadius: 14, padding: 20, marginTop: 12, border: '1px solid var(--v2-rule)' }}>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <input value={novoCliente.nome} onChange={e => setNovoCliente(p => ({ ...p, nome: e.target.value }))} placeholder={tr('dash.nome-cliente')}
                    style={{ flex: 1, minWidth: 160, padding: '10px 14px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }} />
                  <input value={novoCliente.instagram} onChange={e => setNovoCliente(p => ({ ...p, instagram: e.target.value }))} placeholder={tr('crm.arroba-cliente')}
                    style={{ flex: 1, minWidth: 140, padding: '10px 14px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }} />
                  <select value={novoCliente.tipo || 'cliente'} onChange={e => setNovoCliente(p => ({ ...p, tipo: e.target.value }))}
                    style={{ padding: '10px 14px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit', background: 'var(--v2-surface)' }}>
                    <option value="cliente">{tr('dash.cliente')}</option>
                    <option value="interno">{tr('dash.projeto-interno')}</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 8 }}>{tr('dash.entregaveis')}</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {ENTREGAVEIS_OPCOES.map(op => {
                      const ativo = (novoCliente.entregaveis || []).includes(op.key)
                      return (
                        <button key={op.key} type="button" onClick={() => setNovoCliente(p => ({ ...p, entregaveis: ativo ? (p.entregaveis || []).filter(e => e !== op.key) : [...(p.entregaveis || []), op.key] }))}
                          style={{ padding: '6px 12px', borderRadius: 8, border: ativo ? '1.5px solid var(--v2-amber-on)' : '1px solid var(--v2-rule)', background: ativo ? 'var(--v2-amber-bg)' : 'var(--v2-surface)', fontSize: 12, fontWeight: ativo ? 700 : 500, color: ativo ? 'var(--v2-amber)' : 'var(--v2-ink2)', cursor: 'pointer' }}>
                          {tr(op.rotulo)}
                        </button>
                      )
                    })}
                  </div>
                  {(novoCliente.entregaveis || []).includes('social_media') && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10 }}>
                      <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)' }}>{tr('dash.posts-mensais')}</label>
                      <input type="number" min="0" value={novoCliente.postsMensais || 12} onChange={e => setNovoCliente(p => ({ ...p, postsMensais: Number(e.target.value) }))}
                        style={{ width: 70, padding: '6px 10px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }} />
                    </div>
                  )}
                  {/* Contrato */}
                  <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px dashed var(--v2-rule)' }}>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 8 }}>{tr('dash.contrato-opcional')}</label>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                      <input type="number" min="0" placeholder="Valor (R$)" value={novoCliente.contratoValor ?? ''} onChange={e => setNovoCliente(p => ({ ...p, contratoValor: Number(e.target.value) }))}
                        style={{ width: 120, padding: '8px 10px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }} />
                      <label style={{ fontSize: 11, color: 'var(--v2-ink3)', display: 'flex', flexDirection: 'column', gap: 2 }}>Início
                        <input type="date" value={novoCliente.contratoInicio || ''} onChange={e => setNovoCliente(p => ({ ...p, contratoInicio: e.target.value }))}
                          style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }} /></label>
                      <label style={{ fontSize: 11, color: 'var(--v2-ink3)', display: 'flex', flexDirection: 'column', gap: 2 }}>Renovação
                        <input type="date" value={novoCliente.contratoRenovacao || ''} onChange={e => setNovoCliente(p => ({ ...p, contratoRenovacao: e.target.value }))}
                          style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }} /></label>
                      <select value={novoCliente.contratoCiclo || ''} onChange={e => setNovoCliente(p => ({ ...p, contratoCiclo: e.target.value }))}
                        style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit', background: 'var(--v2-surface)' }}>
                        <option value="">{tr('dash.ciclo')}</option>
                        <option value="mensal">{tr('dash.mensal')}</option>
                        <option value="trimestral">{tr('dash.trimestral')}</option>
                        <option value="semestral">{tr('dash.semestral')}</option>
                        <option value="anual">{tr('dash.anual')}</option>
                      </select>
                    </div>
                    {/* Cobranças avulsas / modulares */}
                    <div style={{ marginTop: 12, width: '100%' }}>
                      <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 6 }}>{tr('dash.cobrancas-avulsas-modulares-po')}</label>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 6 }}>
                        <input type="month" value={avMes} onChange={e => setAvMes(e.target.value)} style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 12, fontFamily: 'inherit' }} />
                        <input type="number" min="0" placeholder="Valor R$" value={avValor} onChange={e => setAvValor(e.target.value)} style={{ width: 100, padding: '7px 10px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 12, fontFamily: 'inherit' }} />
                        <input placeholder={tr('dash.descricao')} value={avDesc} onChange={e => setAvDesc(e.target.value)} style={{ flex: 1, minWidth: 120, padding: '7px 10px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 12, fontFamily: 'inherit' }} />
                        <button type="button" onClick={() => { if (!avMes || !(Number(avValor) > 0)) return; const nova = { id: Math.random().toString(36).slice(2), mes: avMes, valor: Number(avValor), descricao: avDesc.trim() }; setNovoCliente(p => ({ ...p, receitasAvulsas: [...((p.receitasAvulsas) || []), nova] })); setAvValor(''); setAvDesc('') }} style={{ padding: '7px 12px', background: (avMes && Number(avValor) > 0) ? 'var(--v2-ink)' : 'var(--v2-surface2)', color: (avMes && Number(avValor) > 0) ? 'var(--v2-surface)' : 'var(--v2-ink3)', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>{tr('dash.adicionar-2')}</button>
                      </div>
                      {((novoCliente.receitasAvulsas) || []).length > 0 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                          {(novoCliente.receitasAvulsas || []).map((r) => (
                            <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--v2-ink2)', padding: '4px 8px', background: 'var(--v2-surface1)', borderRadius: 6 }}>
                              <span style={{ fontWeight: 700, color: 'var(--v2-ink)' }}>{Number(r.valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</span>
                              <span style={{ color: 'var(--v2-ink3)' }}>{r.mes}</span>
                              <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.descricao}</span>
                              <button type="button" onClick={() => setNovoCliente(p => ({ ...p, receitasAvulsas: (p.receitasAvulsas || []).filter(x => x.id !== r.id) }))} style={{ background: 'none', border: 'none', color: 'var(--v2-ink3)', cursor: 'pointer', fontSize: 14 }}>×</button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Identidade visual do cliente */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 14, flexWrap: 'wrap' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                    <div style={{ width: 40, height: 40, borderRadius: '50%', overflow: 'hidden', background: 'var(--v2-surface1)', border: '1.5px solid var(--v2-rule)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      {novoCliente.logo ? <img src={novoCliente.logo} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span style={{ fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('dash.logo')}</span>}
                    </div>
                    <span style={{ fontSize: 12, color: 'var(--v2-ink2)', textDecoration: 'underline' }}>{enviandoLogoNovoCliente ? tr('dash.enviando') : tr('dash.enviar-logo')}</span>
                    <input type="file" accept="image/*" style={{ display: 'none' }}
                      onChange={e => { if (e.target.files?.[0]) uploadLogoNovoCliente(e.target.files[0]); e.target.value = '' }} />
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--v2-ink2)' }}>
                    Cor primária
                    <input type="color" value={novoCliente.corPrimaria || '#ffc00f'} onChange={e => setNovoCliente(p => ({ ...p, corPrimaria: e.target.value }))}
                      style={{ width: 36, height: 32, border: '1px solid var(--v2-rule)', borderRadius: 8, cursor: 'pointer', padding: 2 }} />
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--v2-ink2)' }}>
                    Cor secundária
                    <input type="color" value={novoCliente.corSecundaria || '#111111'} onChange={e => setNovoCliente(p => ({ ...p, corSecundaria: e.target.value }))}
                      style={{ width: 36, height: 32, border: '1px solid var(--v2-rule)', borderRadius: 8, cursor: 'pointer', padding: 2 }} />
                  </label>
                  <button onClick={criarCliente} disabled={!clienteFormValido} style={{
                    marginLeft: 'auto', padding: '10px 18px', background: clienteFormValido ? 'var(--v2-amber-on)' : 'var(--v2-surface2)', border: 'none', borderRadius: 8,
                    fontWeight: 700, fontSize: 13, cursor: clienteFormValido ? 'pointer' : 'not-allowed', color: clienteFormValido ? 'var(--v2-ink)' : 'var(--v2-ink3)',
                  }}>Adicionar cliente</button>
                </div>
                <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--v2-ink3)' }}>
                  Informe o e-mail para gerar automaticamente um login e senha para o cliente acessar o portal de aprovação.
                </p>

                {erroCliente && (
                  <div style={{ marginTop: 14, background: '#fff5f5', border: '1px solid var(--v2-hot-bg)', borderRadius: 8, padding: '10px 14px', fontSize: 13, color: 'var(--v2-hot)' }}>
                    {erroCliente}
                  </div>
                )}

                {credenciaisGeradas && (
                  <div style={{ marginTop: 14, background: 'var(--v2-amber-bg)', border: '1px solid var(--v2-amber-bg)', borderRadius: 10, padding: '14px 16px' }}>
                    <p style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 700, color: 'var(--v2-amber)' }}>
                      Acesso criado para {credenciaisGeradas.nome} — copie e envie ao cliente:
                    </p>
                    <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', fontSize: 13 }}>
                      <span style={{ color: 'var(--v2-ink2)' }}>Portal: <strong>{typeof window !== 'undefined' ? window.location.origin : ''}/login</strong></span>
                      <span style={{ color: 'var(--v2-ink2)' }}>E-mail: <strong>{credenciaisGeradas.email}</strong></span>
                      <span style={{ color: 'var(--v2-ink2)' }}>Senha: <strong>{credenciaisGeradas.senha}</strong></span>
                    </div>
                    <button onClick={() => {
                      const texto = `Acesso ao portal de aprovação:\n${typeof window !== 'undefined' ? window.location.origin : ''}/login\nE-mail: ${credenciaisGeradas.email}\nSenha: ${credenciaisGeradas.senha}`
                      navigator.clipboard?.writeText(texto)
                    }} style={{ marginTop: 10, padding: '7px 14px', background: 'var(--v2-ink)', color: 'var(--v2-amber-on)', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
                      Copiar dados de acesso
                    </button>
                  </div>
                )}
                </div>
                )}
              </div>
            )}
            {/* Busca + filtros + toggle de visualização */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
              <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--v2-ink3)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>
                <input value={clienteBusca} onChange={e => setClienteBusca(e.target.value)} placeholder={tr('dash.buscar-por-nome-ou-mail')} style={{ width: '100%', padding: '9px 34px 9px 36px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box' }} />
                {clienteBusca && <button onClick={() => setClienteBusca('')} aria-label={tr('dash.limpar-busca')} style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--v2-ink3)', fontSize: 17, lineHeight: 1, padding: 4 }}>×</button>}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {([['todos', 'Todos'], ['renovar', tr('dash.a-renovar')], ['sem_conexao', tr('dash.sem-conexao')], ['com_addon', 'Com add-on'], ['suspenso', tr('dash.suspensos')], ['arquivado', tr('dash.arquivados')]] as const).map(([k, label]) => (
                  <button key={k} onClick={() => setClienteFiltro(k)}
                    style={{ padding: '7px 13px', borderRadius: 999, border: clienteFiltro === k ? '1.5px solid var(--v2-ink)' : '1px solid var(--v2-surface2)', background: clienteFiltro === k ? 'var(--v2-ink)' : 'var(--v2-surface)', color: clienteFiltro === k ? 'var(--v2-surface)' : 'var(--v2-ink3)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{label}</button>
                ))}
              </div>
              <div style={{ display: 'inline-flex', background: 'var(--v2-surface2)', borderRadius: 9, padding: 3 }}>
                {(['lista', 'blocos'] as const).map(v => (
                  <button key={v} onClick={() => { setClientesView(v); try { localStorage.setItem('clientesView', v) } catch {} }}
                    style={{ padding: '6px 16px', border: 'none', borderRadius: 7, cursor: 'pointer', fontSize: 12.5, fontWeight: 700, textTransform: 'capitalize', background: clientesView === v ? 'var(--v2-surface)' : 'transparent', color: clientesView === v ? 'var(--v2-ink)' : 'var(--v2-ink3)', boxShadow: clientesView === v ? '0 1px 3px rgba(0,0,0,0.12)' : 'none' }}>{v}</button>
                ))}
              </div>
            </div>

            {(() => {
              const q = clienteBusca.trim().toLowerCase()
              const match = (c: any) => {
                if (q && !(`${c.nome || ''} ${c.instagram || ''} ${c.loginEmail || ''}`.toLowerCase().includes(q))) return false
                if (clienteFiltro === 'com_addon') return totalMensalModulos(c.modulos) > 0
                if (clienteFiltro === 'suspenso') return !!c.inadimplente
                if (clienteFiltro === 'sem_conexao') return !c.facebookPageId && !c.instagramConectado && !c.instagramUserId
                if (clienteFiltro === 'renovar') { if (!c.contratoRenovacao) return false; return Math.ceil((new Date(c.contratoRenovacao).getTime() - Date.now()) / 86400000) <= 30 }
                return true
              }
              const fonteClientes = clienteFiltro === 'arquivado' ? clientesArquivados : clientes
              const grupos = [{ titulo: tr('dash.clientes'), lista: fonteClientes.filter(c => (c as any).tipo !== 'interno' && match(c)) }, { titulo: tr('dash.projetos-internos'), lista: fonteClientes.filter(c => (c as any).tipo === 'interno' && match(c)) }]
              if (grupos.every(g => g.lista.length === 0)) return (
                <div style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--v2-ink3)', fontSize: 14, background: 'var(--v2-surface)', borderRadius: 14, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>Nenhum cliente encontrado{(clienteBusca || clienteFiltro !== 'todos') ? ' com esse filtro.' : '.'}</div>
              )
              return grupos.map(g => g.lista.length === 0 ? null : (
              <div key={g.titulo} style={{ marginBottom: 24 }}>
                <h3 style={{ margin: '0 0 10px', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{g.titulo} <span style={{ color: 'var(--v2-ink3)' }}>({g.lista.length})</span></h3>
                <div style={clientesView === 'blocos' ? { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))', gap: 12 } : { display: 'flex', flexDirection: 'column', gap: 10 }}>
              {g.lista.map(c => (
                <div key={c.id} className="cliente-card" style={{ background: 'var(--v2-surface)', borderRadius: 14, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', height: 'fit-content' }}>
                  <div onClick={() => iniciarEdicaoCliente(c)} style={{ padding: '16px 18px', display: 'flex', alignItems: 'flex-start', gap: 14, cursor: 'pointer' }}>
                    <div style={{ width: 40, height: 40, borderRadius: '50%', overflow: 'hidden', background: c.corPrimaria || '#f5f5f5', border: '1px solid #eee', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <AvatarCliente logo={c.logo} nome={c.nome} clienteId={c.id} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ margin: 0, fontWeight: 700, color: 'var(--v2-ink)', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        {c.nome}
                        <span style={{ fontSize: 10, fontWeight: 700, borderRadius: 999, padding: '1px 8px', background: (c as any).tipo === 'interno' ? 'var(--v2-info-bg)' : 'var(--v2-ok-bg)', color: (c as any).tipo === 'interno' ? 'var(--v2-info)' : 'var(--v2-ok)' }}>{tr((c as any).tipo === 'interno' ? 'dash.projeto-interno' : 'dash.cliente')}</span>
                        {(c as any).inadimplente && <span style={{ fontSize: 10, fontWeight: 700, borderRadius: 999, padding: '1px 8px', background: 'var(--v2-hot-bg)', color: 'var(--v2-hot)', border: '1px solid var(--v2-hot-bg)' }}>{tr('dash.suspenso')}</span>}
                        {(c as any).arquivado && <span style={{ fontSize: 10, fontWeight: 700, borderRadius: 999, padding: '1px 8px', background: 'var(--v2-surface2)', color: 'var(--v2-ink2)', border: '1px solid var(--v2-rule2)' }}>{tr('dash.arquivado')}</span>}
                        {clientesView !== 'blocos' && (() => { const cc = c as any; const temBrand = !!(cc.segmento || cc.palavrasChave || cc.descricao || cc.publicoAlvo || cc.tomDeVoz || cc.preferencias || cc.documentoMarca); return temBrand ? (
                          <span style={{ fontSize: 10, fontWeight: 700, borderRadius: 999, padding: '1px 8px', background: '#f3e8ff', color: '#7c3aed' }}>Brand Board{cc.documentoMarca ? ' + IA' : ''}</span>
                        ) : null })()}
                      </p>
                      {/* Na visualizacao em BLOCO, o tile mostra so a previa (nome + tipo). O resto (contato, renovacao, status) fica na Lista e na ficha. */}
                      {clientesView !== 'blocos' && (
                        <>
                          <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--v2-ink3)' }}>@{c.instagram?.replace(/^@/, '')}</p>
                          {c.loginEmail && (
                            <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--v2-ok)' }}>Acesso ao portal: {c.loginEmail}</p>
                          )}
                          {(c as any).contratoRenovacao && (() => {
                            const dias = Math.ceil((new Date((c as any).contratoRenovacao).getTime() - Date.now()) / (24 * 60 * 60 * 1000))
                            const venceu = dias < 0
                            const perto = dias >= 0 && dias <= 30
                            return (
                              <p style={{ margin: '4px 0 0', fontSize: 12, fontWeight: perto || venceu ? 700 : 500, color: venceu ? 'var(--v2-hot)' : perto ? '#ea580c' : 'var(--v2-ink3)' }}>
                                Renovação: {new Date((c as any).contratoRenovacao).toLocaleDateString(localeDe(idioma))}{venceu ? ' (vencido)' : perto ? ` (em ${dias} dia(s))` : ''}
                              </p>
                            )
                          })()}
                        </>
                      )}
                    </div>
                    {clientesView !== 'blocos' && (() => {
                      const temFB = !!c.facebookPageId
                      const temIG = !!(c.instagramConectado || c.instagramUserId)
                      const nPosts = posts.filter(p => p.clienteNome === c.nome).length
                      const dotS: React.CSSProperties = { width: 7, height: 7, borderRadius: '50%', display: 'inline-block', flexShrink: 0 }
                      return (
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8, flexShrink: 0 }}>
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#cbd0d6" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6" /></svg>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}>
                            {(temIG || temFB) ? (
                              <span style={{ display: 'inline-flex', gap: 3 }} title={tr('dash.rede-conectada', { redes: `${temIG ? 'Instagram ' : ''}${temFB ? 'Facebook ' : ''}`.trim() })}>
                                {temIG && <span style={{ ...dotS, background: '#c2185b' }} />}
                                {temFB && <span style={{ ...dotS, background: '#1877f2' }} />}
                              </span>
                            ) : (
                              <span style={{ ...dotS, background: 'var(--v2-surface2)' }} title={tr('dash.sem-redes-conectadas')} />
                            )}
                            <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--v2-ink3)' }}>{nPosts} {nPosts === 1 ? 'post' : 'posts'}</span>
                          </div>
                        </div>
                      )
                    })()}
                  </div>

                  {/* Ficha completa do cliente — modal com todas as informações */}
                  {editandoCliente === c.id && (() => {
                    const temFB = !!c.facebookPageId
                    const temIG = !!(c.instagramConectado || c.instagramUserId)
                    const nPosts = posts.filter(p => p.clienteNome === c.nome).length
                    const mbtn: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 7, background: 'var(--v2-surface)', border: '1px solid var(--v2-rule)', borderRadius: 9, padding: '8px 13px', fontSize: 12.5, fontWeight: 600, color: 'var(--v2-ink2)', cursor: 'pointer', lineHeight: 1, whiteSpace: 'nowrap' }
                    const mchip: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 6, borderRadius: 999, padding: '5px 11px', fontSize: 12, fontWeight: 600, lineHeight: 1 }
                    const secLabel: React.CSSProperties = { display: 'block', fontSize: 11, fontWeight: 800, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 10 }
                    const secDiv: React.CSSProperties = { marginTop: 16, paddingTop: 16, borderTop: '1px dashed var(--v2-rule)' }
                    const igIcon = <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8z"/></svg>
                    const fbIcon = <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
                    return (
                    <div onClick={fecharFora(() => setEditandoCliente(null))} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', zIndex: 1200, padding: '5vh 16px', overflowY: 'auto' }}>
                      <div onClick={e => e.stopPropagation()} style={{ background: 'var(--v2-surface)', borderRadius: 18, maxWidth: 800, width: '100%', boxShadow: '0 24px 70px rgba(0,0,0,0.35)', display: 'flex', flexDirection: 'column', maxHeight: '90vh', overflow: 'hidden' }}>
                        {/* Cabeçalho do modal */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '18px 22px', borderBottom: '1px solid var(--v2-rule)', flexShrink: 0 }}>
                          <div style={{ width: 44, height: 44, borderRadius: '50%', overflow: 'hidden', background: c.corPrimaria || '#f5f5f5', border: '1px solid #eee', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                            <AvatarCliente logo={c.logo} nome={c.nome} clienteId={c.id} />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <p style={{ margin: 0, fontWeight: 800, fontSize: 17, color: 'var(--v2-ink)' }}>{c.nome}</p>
                            <p style={{ margin: '2px 0 0', fontSize: 12.5, color: 'var(--v2-ink3)' }}>Ficha do cliente{c.loginEmail ? ' · ' + c.loginEmail : ''}</p>
                          </div>
                          <button onClick={() => setEditandoCliente(null)} aria-label={tr('comum.fechar')} style={{ width: 34, height: 34, borderRadius: 9, border: '1px solid var(--v2-rule)', background: 'var(--v2-surface)', color: 'var(--v2-ink3)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
                          </button>
                        </div>
                        {/* Corpo rolável */}
                        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '18px 22px' }}>
                          {c.tipo !== 'interno' && (
                            <div>
                              <span style={secLabel}>{tr('dash.compartilhar-cliente')}</span>
                              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                <button onClick={() => abrirResumo(c.id)} title={tr('dash.gerar-resumo-semana-enviar-ao')} style={mbtn}>
                                  <svg width="13" height="13" viewBox="0 0 24 24" fill="#25D366"><path d="M12 2a10 10 0 0 0-8.6 15l-1.4 5 5.2-1.4A10 10 0 1 0 12 2zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .1-1.7-.1-.4-.1-.9-.3-1.6-.6-2.8-1.2-4.6-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.8 0-1.3.7-2 .9-2.2.2-.2.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 1.9c.1.1.1.3 0 .5l-.4.5-.2.2c-.1.1-.3.3-.1.5.1.3.7 1.1 1.4 1.8.96.85 1.7 1.1 2 1.2.2.1.4.1.5-.1l.7-.8c.2-.2.4-.2.6-.1l1.8.9c.2.1.4.2.4.3.1.1.1.6-.1 1.2z" /></svg>
                                  Resumo semanal
                                </button>
                                <button onClick={() => statusPublico(c.id)} title={tr('dash.copiar-link-publico-status-sem')} style={mbtn}>
                                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--v2-ink3)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.5 1.5" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.5-1.5" /></svg>
                                  Status público
                                </button>
                                <button onClick={() => revogarLinkStatus(c.id)} title={tr('dash.revoga-link-status-atual-funci')} style={{ ...mbtn, color: 'var(--v2-hot)', borderColor: 'var(--v2-hot-bg)' }}>
                                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9 9 0 0 0-6.5 2.8L3 8" /><path d="M3 3v5h5" /></svg>
                                  Revogar status
                                </button>
                                <button onClick={() => linkAprovacao(c.id)} title={tr('dash.copiar-link-unico-aprovacao-se')} style={{ ...mbtn, background: 'var(--v2-ink)', border: '1px solid var(--v2-ink)', color: 'var(--v2-surface)' }}>
                                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                                  Link de aprovação
                                </button>
                                <button onClick={() => revogarLinkAprovacao(c.id, c.nome)} title={tr('dash.revoga-link-atual-funcionar-ge')} style={{ ...mbtn, color: 'var(--v2-hot)', borderColor: 'var(--v2-hot-bg)' }}>
                                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9 9 0 0 0-6.5 2.8L3 8" /><path d="M3 3v5h5" /></svg>
                                  Revogar link
                                </button>
                              </div>
                            </div>
                          )}
                          <div style={c.tipo !== 'interno' ? secDiv : undefined}>
                            <span style={secLabel}>{tr('dash.conexoes')}</span>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                              {temIG && <span style={{ ...mchip, background: '#fdecf3', color: '#c2185b' }}>{igIcon}Instagram{c.instagramUsername ? ' · @' + c.instagramUsername : ''}</span>}
                              {temFB && <span style={{ ...mchip, background: '#e7f0fd', color: '#1877f2' }}>{fbIcon}Facebook</span>}
                              {role === 'admin' ? (
                                <>
                                  {!temIG && <a href={`/api/instagram/oauth?cliente=${c.id}`} style={{ ...mbtn, textDecoration: 'none', color: '#c2185b' }}>{igIcon} Conectar Instagram</a>}
                                  {!temFB && <a href={`/api/meta/oauth?cliente=${c.id}`} style={{ ...mbtn, textDecoration: 'none', color: '#1877f2' }}>{fbIcon} Conectar Facebook</a>}
                                  {(temFB || temIG) && <button onClick={async () => { if (await confirmar(`Desconectar as redes sociais de ${c.nome}? O perfil perdera o acesso para publicacao ate ser reconectado.`, { titulo: tr('dash.tit-desconectar-redes'), okLabel: tr('dash.ok-desconectar'), perigo: true })) desconectarInstagram(c.id) }} style={{ ...mbtn, color: 'var(--v2-ink3)' }}>{tr('dash.desconectar')}</button>}
                                </>
                              ) : (!temFB && !temIG) ? <span style={{ ...mchip, background: '#fff7ed', color: 'var(--v2-amber)' }}>{tr('dash.nao-conectado')}</span> : null}
                              <span style={{ ...mchip, marginLeft: 'auto', background: 'var(--v2-surface2)', color: 'var(--v2-ink3)' }}>{nPosts} {nPosts === 1 ? 'post' : 'posts'}</span>
                            </div>
                          </div>
                          <span style={{ ...secLabel, marginTop: 16, paddingTop: 16, borderTop: '1px dashed var(--v2-rule)' }}>{tr('dash.dados-cliente')}</span>
                      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                        <input value={edicaoCliente.nome || ''} onChange={e => setEdicaoCliente(p => ({ ...p, nome: e.target.value }))} placeholder={tr('crm.nome')}
                          style={{ flex: 1, minWidth: 160, padding: '10px 14px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }} />
                        <input value={edicaoCliente.instagram || ''} onChange={e => setEdicaoCliente(p => ({ ...p, instagram: e.target.value }))} placeholder={tr('crm.arroba-cliente')}
                          style={{ flex: 1, minWidth: 140, padding: '10px 14px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }} />
                        <select value={(edicaoCliente as any).tipo || 'cliente'} onChange={e => setEdicaoCliente(p => ({ ...p, tipo: e.target.value as 'cliente' | 'interno' }))}
                          style={{ padding: '10px 14px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit', background: 'var(--v2-surface)' }}>
                          <option value="cliente">{tr('dash.cliente')}</option>
                          <option value="interno">{tr('dash.projeto-interno')}</option>
                        </select>
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 8 }}>{tr('dash.entregaveis')}</label>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {ENTREGAVEIS_OPCOES.map(op => {
                            const ativo = ((edicaoCliente as any).entregaveis || []).includes(op.key)
                            return (
                              <button key={op.key} type="button" onClick={() => setEdicaoCliente(p => ({ ...p, entregaveis: ativo ? ((p as any).entregaveis || []).filter((e: string) => e !== op.key) : [...((p as any).entregaveis || []), op.key] }))}
                                style={{ padding: '5px 10px', borderRadius: 8, border: ativo ? '1.5px solid var(--v2-amber-on)' : '1px solid var(--v2-rule)', background: ativo ? 'var(--v2-amber-bg)' : 'var(--v2-surface)', fontSize: 11, fontWeight: ativo ? 700 : 500, color: ativo ? 'var(--v2-amber)' : 'var(--v2-ink2)', cursor: 'pointer' }}>
                                {tr(op.rotulo)}
                              </button>
                            )
                          })}
                        </div>
                        {((edicaoCliente as any).entregaveis || []).includes('social_media') && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
                            <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)' }}>{tr('dash.posts-mensais')}</label>
                            <input type="number" min="0" value={(edicaoCliente as any).postsMensais || 0} onChange={e => setEdicaoCliente(p => ({ ...p, postsMensais: Number(e.target.value) }))}
                              style={{ width: 70, padding: '5px 10px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }} />
                          </div>
                        )}
                        {/* Contrato */}
                        <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px dashed var(--v2-rule)' }}>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 8 }}>{tr('dash.contrato')}</label>
                          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                            <input type="number" min="0" placeholder="Valor (R$)" value={(edicaoCliente as any).contratoValor ?? ''} onChange={e => setEdicaoCliente(p => ({ ...p, contratoValor: Number(e.target.value) }))}
                              style={{ width: 120, padding: '8px 10px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }} />
                            <label style={{ fontSize: 11, color: 'var(--v2-ink3)', display: 'flex', flexDirection: 'column', gap: 2 }}>Início
                              <input type="date" value={(edicaoCliente as any).contratoInicio || ''} onChange={e => setEdicaoCliente(p => ({ ...p, contratoInicio: e.target.value }))}
                                style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }} /></label>
                            <label style={{ fontSize: 11, color: 'var(--v2-ink3)', display: 'flex', flexDirection: 'column', gap: 2 }}>Renovação
                              <input type="date" value={(edicaoCliente as any).contratoRenovacao || ''} onChange={e => setEdicaoCliente(p => ({ ...p, contratoRenovacao: e.target.value }))}
                                style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }} /></label>
                            <select value={(edicaoCliente as any).contratoCiclo || ''} onChange={e => setEdicaoCliente(p => ({ ...p, contratoCiclo: e.target.value as any }))}
                              style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit', background: 'var(--v2-surface)' }}>
                              <option value="">{tr('dash.ciclo')}</option>
                              <option value="mensal">{tr('dash.mensal')}</option>
                              <option value="trimestral">{tr('dash.trimestral')}</option>
                              <option value="semestral">{tr('dash.semestral')}</option>
                              <option value="anual">{tr('dash.anual')}</option>
                            </select>
                            <label style={{ fontSize: 11, color: 'var(--v2-ink3)', display: 'flex', flexDirection: 'column', gap: 2 }}>Dia de vencimento
                              <input type="number" min="1" max="31" value={(edicaoCliente as any).diaVencimento || ''} onChange={e => setEdicaoCliente(p => ({ ...p, diaVencimento: Number(e.target.value) || undefined } as any))} placeholder={tr('dash.ex-10')}
                                style={{ width: 90, padding: '7px 10px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }} /></label>
                          </div>
                          <p style={{ margin: '6px 0 0', fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('dash.valor-mensal-recorrente-projet')}</p>

                          {/* Cobranças avulsas / modulares (pontual ou valor por mês) */}
                          <div style={{ marginTop: 12 }}>
                            <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 6 }}>{tr('dash.cobrancas-avulsas-modulares-po')}</label>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 6 }}>
                              <input type="month" value={avMes} onChange={e => setAvMes(e.target.value)} style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 12, fontFamily: 'inherit' }} />
                              <input type="number" min="0" placeholder="Valor R$" value={avValor} onChange={e => setAvValor(e.target.value)} style={{ width: 100, padding: '7px 10px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 12, fontFamily: 'inherit' }} />
                              <input placeholder={tr('dash.descricao-ex-landing-page')} value={avDesc} onChange={e => setAvDesc(e.target.value)} style={{ flex: 1, minWidth: 120, padding: '7px 10px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 12, fontFamily: 'inherit' }} />
                              <button type="button" onClick={() => {
                                if (!avMes || !(Number(avValor) > 0)) return
                                const nova = { id: Math.random().toString(36).slice(2), mes: avMes, valor: Number(avValor), descricao: avDesc.trim() }
                                setEdicaoCliente(p => ({ ...p, receitasAvulsas: [...(((p as any).receitasAvulsas) || []), nova] } as any))
                                setAvValor(''); setAvDesc('')
                              }} style={{ padding: '7px 12px', background: (avMes && Number(avValor) > 0) ? 'var(--v2-ink)' : 'var(--v2-surface2)', color: (avMes && Number(avValor) > 0) ? 'var(--v2-surface)' : 'var(--v2-ink3)', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>{tr('dash.adicionar-2')}</button>
                            </div>
                            {(((edicaoCliente as any).receitasAvulsas) || []).length > 0 && (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                                {((edicaoCliente as any).receitasAvulsas as any[]).map((r) => (
                                  <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--v2-ink2)', padding: '4px 8px', background: 'var(--v2-surface1)', borderRadius: 6 }}>
                                    <span style={{ fontWeight: 700, color: 'var(--v2-ink)' }}>{Number(r.valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</span>
                                    <span style={{ color: 'var(--v2-ink3)' }}>{r.mes}</span>
                                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.descricao}</span>
                                    <button type="button" onClick={() => setEdicaoCliente(p => ({ ...p, receitasAvulsas: (((p as any).receitasAvulsas) || []).filter((x: any) => x.id !== r.id) } as any))} style={{ background: 'none', border: 'none', color: 'var(--v2-ink3)', cursor: 'pointer', fontSize: 14 }}>×</button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                      {/* Passagem de bastão (vendas → gestão) — vem da conversão do CRM */}
                      {'handoffVendas' in edicaoCliente && (
                        <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px dashed var(--v2-rule)' }}>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 2 }}>{tr('dash.passagem-bastao-vendas-onboard')}</label>
                          <p style={{ margin: '0 0 8px', fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('dash.contexto-venda-transmitido-pel')}</p>
                          <textarea lang="pt-BR" value={(edicaoCliente as any).handoffVendas || ''} onChange={e => setEdicaoCliente(p => ({ ...p, handoffVendas: e.target.value } as any))} placeholder={tr('dash.sem-passagem-bastao-registrada')}
                            style={{ width: '100%', minHeight: 110, padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box', resize: 'vertical', whiteSpace: 'pre-wrap' }} />
                        </div>
                      )}

                      {/* Papéis do squad — quem faz O QUÊ neste cliente */}
                      <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px dashed var(--v2-rule)' }}>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 2 }}>{tr('dash.papeis-squad')}</label>
                        <p style={{ margin: '0 0 8px', fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('dash.quem-ocupa-cada-funcao-neste-c')}</p>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8, marginBottom: 14 }}>
                          {PAPEIS_SQUAD.map(p => (
                            <div key={p.chave}>
                              <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 4 }} title={p.descricao}>{p.label}</label>
                              <select value={((edicaoCliente as any).squadPapeis || {})[p.chave] || ''}
                                onChange={e => setEdicaoCliente(prev => ({ ...prev, squadPapeis: { ...((prev as any).squadPapeis || {}), [p.chave]: e.target.value } } as any))}
                                style={{ width: '100%', padding: '9px 10px', borderRadius: 8, border: '1.5px solid var(--v2-rule)', fontSize: 12.5, fontFamily: 'inherit', background: 'var(--v2-surface)', boxSizing: 'border-box' }}>
                                <option value="">{tr('dash.definir')}</option>
                                {usuarios.filter((u: any) => u.role !== 'cliente').map((u: any) => <option key={u.email} value={u.email}>{u.nome || u.email}</option>)}
                              </select>
                            </div>
                          ))}
                        </div>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 2 }}>{tr('dash.squad-cliente')}</label>
                        <p style={{ margin: '0 0 8px', fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('dash.quem-mais-acompanha-este-clien')}</p>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                          {usuarios.filter((u: any) => u.role !== 'cliente').map((u: any) => {
                            const sel = ((edicaoCliente as any).squad || []).includes(u.email)
                            return (
                              <button key={u.email} type="button" onClick={() => setEdicaoCliente(p => { const cur = (((p as any).squad || []) as string[]); return { ...p, squad: sel ? cur.filter(e => e !== u.email) : [...cur, u.email] } as any })}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '7px 12px', borderRadius: 999, border: sel ? '1.5px solid var(--v2-info)' : '1.5px solid var(--v2-rule)', background: sel ? 'var(--v2-info-bg)' : 'var(--v2-surface)', color: sel ? 'var(--v2-info)' : 'var(--v2-ink3)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                                <span style={{ width: 8, height: 8, borderRadius: '50%', background: sel ? 'var(--v2-info)' : 'var(--v2-rule2)' }} />
                                {u.nome || u.email}
                              </button>
                            )
                          })}
                          {usuarios.filter((u: any) => u.role !== 'cliente').length === 0 && <span style={{ fontSize: 12, color: 'var(--v2-ink3)' }}>{tr('dash.nenhum-colaborador-cadastrado')}</span>}
                        </div>
                      </div>

                      {/* Perfis conectados — vários Instagram/Facebook por cliente (filiais) */}
                      {edicaoCliente.id && (() => {
                        const contasCli = ((edicaoCliente as any).contas || []) as { id: string; nome: string; logo?: string; temInstagram?: boolean; temFacebook?: boolean }[]
                        return (
                          <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px dashed var(--v2-rule)' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
                              <div>
                                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)' }}>{tr('dash.perfis-conectados')}</label>
                                <p style={{ margin: '2px 0 0', fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('dash.cliente-mais-loja-perfil-adici')}</p>
                              </div>
                              <button type="button" onClick={() => { setConectarComoNova(true); setConectarRedesCliente(edicaoCliente.id!) }}
                                style={{ flexShrink: 0, padding: '8px 14px', background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', borderRadius: 10, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{tr('dash.adicionar-perfil')}</button>
                            </div>
                            {contasCli.length === 0
                              ? <p style={{ margin: 0, fontSize: 12.5, color: 'var(--v2-ink3)' }}>{tr('dash.nenhum-perfil-conectado-ainda')}</p>
                              : (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                  {contasCli.map(conta => (
                                    <div key={conta.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderRadius: 10, border: '1px solid var(--v2-rule)', background: 'var(--v2-surface1)' }}>
                                      <span style={{ width: 26, height: 26, borderRadius: '50%', overflow: 'hidden', flexShrink: 0, background: 'var(--marca,var(--v2-amber-on))', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink)' }}>
                                        <AvatarCliente logo={conta.logo} nome={conta.nome} />
                                      </span>
                                      <span style={{ flex: 1, fontSize: 13, fontWeight: 600, color: 'var(--v2-ink)' }}>{conta.nome}
                                        {conta.id === 'principal' && <span style={{ marginLeft: 8, fontSize: 10, fontWeight: 700, color: 'var(--v2-info)', background: 'var(--v2-info-bg)', borderRadius: 999, padding: '2px 8px' }}>{tr('dash.principal')}</span>}
                                      </span>
                                      <span style={{ fontSize: 11, color: 'var(--v2-ink3)', whiteSpace: 'nowrap' }}>{[conta.temInstagram ? 'IG' : null, conta.temFacebook ? 'FB' : null].filter(Boolean).join(' · ') || 'sem rede'}</span>
                                      {conta.id !== 'principal' && (
                                        <button type="button" onClick={async () => {
                                          if (!(await confirmar(tr('dash.dlg-desconectar-perfil', { nome: conta.nome }), { titulo: tr('dash.tit-desconectar-perfil'), okLabel: tr('dash.ok-desconectar'), perigo: true }))) return
                                          const r = await fetch('/api/clientes/conectar', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clienteId: edicaoCliente.id, contaId: conta.id }) }).then(x => x.json()).catch(() => null)
                                          if (r?.ok) { setEdicaoCliente(p => ({ ...p, contas: r.contas } as any)); fetch('/api/clientes').then(x => x.json()).then(setClientes) }
                                          else toast(tr('dash.av-falha-desconectar'), 'erro')
                                        }} style={{ flexShrink: 0, background: 'none', border: 'none', color: 'var(--v2-hot)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{tr('dash.desconectar')}</button>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                          </div>
                        )
                      })()}

                      {/* Módulos & assinatura (plano modular) */}
                      <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px dashed var(--v2-rule)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)' }}>{tr('dash.modulos-assinatura')}</label>
                          <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--v2-ok)' }}>{totalMensalModulos((edicaoCliente as any).modulos).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}/mês</span>
                        </div>
                        <p style={{ margin: '0 0 8px', fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('dash.nucleo-gratis-vem-incluido-tod')}</p>

                        {/* Núcleo — grátis, pré-definido (sempre incluído) */}
                        <p style={{ margin: '4px 0 6px', fontSize: 10.5, fontWeight: 800, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{tr('dash.incluido-nucleo-gratis')}</p>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
                          {MODULOS.filter(m => m.gratuito).map(m => (
                            <div key={m.key} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', background: 'var(--v2-surface1)', border: '1px solid var(--v2-rule)', borderRadius: 10 }}>
                              <span style={{ flexShrink: 0, width: 22, height: 22, borderRadius: '50%', background: 'var(--v2-ok)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--v2-surface)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                              </span>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: 'var(--v2-ink)' }}>{m.label}</p>
                                <p style={{ margin: 0, fontSize: 11, color: 'var(--v2-ink3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.descricao}</p>
                              </div>
                              <span style={{ flexShrink: 0, fontSize: 11, fontWeight: 700, color: 'var(--v2-ok)', background: 'var(--v2-ok-bg)', border: '1px solid var(--v2-ok-bg)', borderRadius: 999, padding: '3px 10px' }}>{tr('dash.incluido')}</span>
                            </div>
                          ))}
                        </div>

                        {/* Add-ons — pagos, a selecionar */}
                        <p style={{ margin: '0 0 6px', fontSize: 10.5, fontWeight: 800, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{tr('dash.add-ons-opcionais')}</p>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {MODULOS_PAGOS.map(m => {
                            const mod = ((edicaoCliente as any).modulos || {})[m.key] || {}
                            const ativo = !!mod.ativo
                            const valor = typeof mod.valor === 'number' ? mod.valor : m.valorPadrao
                            const set = (patch: any) => setEdicaoCliente(p => ({ ...p, modulos: { ...((p as any).modulos || {}), [m.key]: { ...(((p as any).modulos || {})[m.key] || {}), ...patch } } } as any))
                            return (
                              <div key={m.key} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', background: ativo ? 'var(--v2-ok-bg)' : 'var(--v2-surface1)', border: `1px solid ${ativo ? 'var(--v2-ok-bg)' : 'var(--v2-surface2)'}`, borderRadius: 10 }}>
                                <button type="button" onClick={() => set({ ativo: !ativo, ...(!ativo && !mod.desde ? { desde: new Date().toISOString() } : {}) })} aria-label={ativo ? tr('dash.desativar') : tr('dash.ativar')} style={{ flexShrink: 0, width: 38, height: 22, borderRadius: 999, border: 'none', cursor: 'pointer', background: ativo ? 'var(--v2-ok)' : 'var(--v2-rule)', position: 'relative' }}>
                                  <span style={{ position: 'absolute', top: 3, left: ativo ? 19 : 3, width: 16, height: 16, borderRadius: '50%', background: 'var(--v2-surface)', transition: 'left .15s' }} />
                                </button>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: 'var(--v2-ink)' }}>{m.label}</p>
                                  <p style={{ margin: 0, fontSize: 11, color: 'var(--v2-ink3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.descricao}</p>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 3, flexShrink: 0, opacity: ativo ? 1 : 0.5 }}>
                                  <span style={{ fontSize: 12, color: 'var(--v2-ink3)' }}>R$</span>
                                  <input type="number" min="0" value={valor} disabled={!ativo} onChange={e => set({ valor: Number(e.target.value) || 0 })} style={{ width: 64, padding: '5px 7px', borderRadius: 7, border: '1px solid var(--v2-rule)', fontSize: 12, fontFamily: 'inherit' }} />
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      </div>

                      {/* Cobrança / acesso — suspensão por inadimplência */}
                      {(() => {
                        const suspenso = !!(edicaoCliente as any).inadimplente
                        return (
                          <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px dashed var(--v2-rule)' }}>
                            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 2 }}>{tr('dash.cobranca-acesso')}</label>
                            <p style={{ margin: '0 0 8px', fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('dash.suspender-por-inadimplencia-bl')}</p>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, background: suspenso ? 'var(--v2-hot-bg)' : 'var(--v2-surface1)', border: `1px solid ${suspenso ? 'var(--v2-hot-bg)' : 'var(--v2-surface2)'}` }}>
                              <button type="button" onClick={() => setEdicaoCliente(p => ({ ...p, inadimplente: !suspenso, suspensoDesde: !suspenso ? new Date().toISOString() : undefined } as any))} aria-label={suspenso ? tr('dash.reativar-acesso') : tr('dash.suspender-acesso')}
                                style={{ flexShrink: 0, width: 38, height: 22, borderRadius: 999, border: 'none', cursor: 'pointer', background: suspenso ? 'var(--v2-hot)' : 'var(--v2-rule)', position: 'relative' }}>
                                <span style={{ position: 'absolute', top: 3, left: suspenso ? 19 : 3, width: 16, height: 16, borderRadius: '50%', background: 'var(--v2-surface)', transition: 'left .15s' }} />
                              </button>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: suspenso ? 'var(--v2-hot)' : 'var(--v2-ink)' }}>{suspenso ? tr('dash.acesso-suspenso') : tr('dash.acesso-liberado')}</p>
                                <p style={{ margin: 0, fontSize: 11, color: 'var(--v2-ink3)' }}>{suspenso ? (((edicaoCliente as any).suspensoDesde) ? `Suspenso desde ${new Date((edicaoCliente as any).suspensoDesde).toLocaleDateString(localeDe(idioma))}` : tr('dash.cliente-sem-acesso')) : tr('dash.cliente-acessa-normal')}</p>
                              </div>
                            </div>
                            {stripeOn && (
                              <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                                <button type="button" onClick={() => cobrarStripe(c.id)} style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '8px 14px', background: '#635bff', color: 'var(--v2-surface)', border: 'none', borderRadius: 9, fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>
                                  {(c as any).stripeCustomerId ? tr('dash.nova-cobranca') : tr('dash.cobrar-stripe')}
                                </button>
                                {(c as any).stripeCustomerId && <span style={{ fontSize: 11.5, fontWeight: 700, color: (c as any).assinaturaStatus === 'active' ? 'var(--v2-ok)' : 'var(--v2-amber)' }}>Assinatura vinculada{(c as any).assinaturaStatus ? ` · ${(c as any).assinaturaStatus}` : ''}</span>}
                              </div>
                            )}
                          </div>
                        )
                      })()}

                      {/* Permissoes do portal do cliente */}
                      <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px dashed var(--v2-rule)' }}>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 2 }}>{tr('dash.permissoes-portal')}</label>
                        <p style={{ margin: '0 0 8px', fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('dash.que-este-cliente-ve-faz-portal')}</p>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                          {([['entregas', tr('dash.entregas')], ['aprovacoes', tr('dash.aprovacoes')], ['aprovar', tr('dash.aprovar-reprovar')], ['solicitar', tr('dash.solicitar-conteudo')]] as [string, string][]).map(([chave, rotulo]) => {
                            const ligado = (edicaoCliente as any).permissoes?.[chave] !== false
                            return (
                              <button key={chave} type="button" onClick={() => setEdicaoCliente(p => ({ ...p, permissoes: { ...((p as any).permissoes || {}), [chave]: ((p as any).permissoes?.[chave] !== false) ? false : true } } as any))}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '7px 12px', borderRadius: 999, border: ligado ? '1.5px solid var(--v2-ok)' : '1.5px solid var(--v2-rule)', background: ligado ? 'var(--v2-ok-bg)' : 'var(--v2-surface)', color: ligado ? 'var(--v2-ok)' : 'var(--v2-ink3)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                                <span style={{ width: 8, height: 8, borderRadius: '50%', background: ligado ? 'var(--v2-ok)' : 'var(--v2-rule2)' }} />
                                {rotulo}
                              </button>
                            )
                          })}
                        </div>
                      </div>

                      <span style={{ display: 'block', fontSize: 11, fontWeight: 800, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.05em', marginTop: 16, paddingTop: 16, borderTop: '1px dashed var(--v2-rule)', marginBottom: 10 }}>{tr('dash.identidade-visual')}</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                          <div style={{ width: 40, height: 40, borderRadius: '50%', overflow: 'hidden', background: 'var(--v2-surface1)', border: '1.5px solid var(--v2-rule)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                            {edicaoCliente.logo ? <img src={edicaoCliente.logo} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span style={{ fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('dash.logo')}</span>}
                          </div>
                          <span style={{ fontSize: 12, color: 'var(--v2-ink2)', textDecoration: 'underline' }}>{enviandoLogoCliente ? tr('dash.enviando') : tr('dash.trocar-logo')}</span>
                          <input type="file" accept="image/*" style={{ display: 'none' }}
                            onChange={e => { if (e.target.files?.[0]) uploadLogoCliente(e.target.files[0]); e.target.value = '' }} />
                        </label>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--v2-ink2)' }}>
                          Cor primária
                          <input type="color" value={edicaoCliente.corPrimaria || '#ffc00f'} onChange={e => setEdicaoCliente(p => ({ ...p, corPrimaria: e.target.value }))}
                            style={{ width: 36, height: 32, border: '1px solid var(--v2-rule)', borderRadius: 8, cursor: 'pointer', padding: 2 }} />
                        </label>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--v2-ink2)' }}>
                          Cor secundária
                          <input type="color" value={edicaoCliente.corSecundaria || '#111111'} onChange={e => setEdicaoCliente(p => ({ ...p, corSecundaria: e.target.value }))}
                            style={{ width: 36, height: 32, border: '1px solid var(--v2-rule)', borderRadius: 8, cursor: 'pointer', padding: 2 }} />
                        </label>
                      </div>
                        <LgpdCliente clienteId={c.id} clienteNome={c.nome} onApagado={() => { setEditandoCliente(null); setClientes(cs => cs.filter((x: any) => x.id !== c.id)) }} />
                        </div>
                        {/* Rodapé fixo do modal */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '14px 22px', borderTop: '1px solid var(--v2-rule)', flexShrink: 0, flexWrap: 'wrap', background: 'var(--v2-surface)' }}>
                          <button onClick={() => excluirCliente(c.id, c.nome)} style={{ display: 'inline-flex', alignItems: 'center', gap: 7, background: 'var(--v2-surface)', border: '1px solid var(--v2-hot-bg)', borderRadius: 9, padding: '9px 14px', fontSize: 12.5, fontWeight: 700, color: 'var(--v2-hot)', cursor: 'pointer' }}>
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
                            Excluir cliente
                          </button>
                          <button onClick={() => arquivarCliente(c.id, c.nome, !(c as any).arquivado)} title={(c as any).arquivado ? tr('dash.restaurar-cliente') : tr('dash.arquivar-ajuda')} style={{ display: 'inline-flex', alignItems: 'center', gap: 7, background: 'var(--v2-surface)', border: '1px solid var(--v2-rule)', borderRadius: 9, padding: '9px 14px', fontSize: 12.5, fontWeight: 700, color: (c as any).arquivado ? 'var(--v2-ok)' : 'var(--v2-amber)', cursor: 'pointer' }}>
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="4" rx="1" /><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4" /></svg>
                            {tr((c as any).arquivado ? 'dash.restaurar' : 'dash.arquivar')}
                          </button>
                          <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            {(c as any).loginEmail && <button onClick={() => resetarSenhaCliente(c.id, c.nome)} title={tr('dash.gera-nova-senha-acesso-cliente')} style={{ padding: '9px 14px', background: 'var(--v2-surface)', color: 'var(--v2-amber)', border: '1px solid var(--v2-amber-bg)', borderRadius: 9, fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>{tr('dash.resetar-senha')}</button>}
                            <button onClick={() => setEditandoCliente(null)} style={{ padding: '9px 16px', background: 'var(--v2-surface2)', border: 'none', borderRadius: 9, fontSize: 13, color: 'var(--v2-ink2)', fontWeight: 600, cursor: 'pointer' }}>{tr('comum.cancelar')}</button>
                            <button onClick={() => salvarEdicaoCliente(c.id)} style={{ padding: '9px 20px', background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', borderRadius: 9, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>{tr('dash.salvar-alteracoes')}</button>
                          </div>
                        </div>
                      </div>
                    </div>
                    )
                  })()}
                </div>
              ))}
                </div>
              </div>
              ))
            })()}
          </div>
        )}

        {/* USUÁRIOS (admin only) */}
        {aba === 'usuarios' && role === 'admin' && (
          <div>
            <h2 style={{ margin: '0 0 20px', fontSize: 18, color: 'var(--v2-ink)' }}>{tr('dash.colaboradores')}</h2>

            {/* Permissões por papel — padrão do papel (Ver/Editar/Excluir por módulo) */}
            <div style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 24, marginBottom: 20, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
              <h3 style={{ margin: 0, fontSize: 15 }}>{tr('dash.permissoes-por-papel')}</h3>
              <p style={{ margin: '4px 0 16px', fontSize: 12.5, color: 'var(--v2-ink3)' }}>{tr('dash.papeis-explicacao', { admin: tr('dash.admin'), vendas: tr('dash.vendas'), cliente: tr('dash.cliente') })}</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {(['gerente', 'usuario'] as const).map(papel => (
                  <div key={papel}>
                    <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--v2-ink)' }}>{tr(papel === 'gerente' ? 'dash.gerente' : 'dash.usuario')}</span>
                    {matrizNiveis(papel, permPapel[papel] || {}, (novoPerm: any) => setPermPapelNivel(papel, novoPerm), 'papel', '')}
                  </div>
                ))}
              </div>
            </div>

            {/* Permissões detalhadas por papel — liga/desliga CADA tela e ação
                para todo gerente/usuário (o cadastro individual sobrepõe). */}
            <div style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 24, marginBottom: 20, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
              <h3 style={{ margin: 0, fontSize: 15 }}>{tr('dash.funcionalidades-por-papel-tela')}</h3>
              <p style={{ margin: '4px 0 16px', fontSize: 12.5, color: 'var(--v2-ink3)' }}>{tr('dash.permissoes-explicacao', { admin: tr('dash.admin') })}</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {(['gerente', 'usuario'] as const).map(papel => (
                  <div key={papel}>
                    <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--v2-ink)' }}>{tr(papel === 'gerente' ? 'dash.gerente' : 'dash.usuario')}</span>
                    {renderGranular(papel, permGranular?.[papel] || {}, (novoPerm: any) => setPermGranularPapel(papel, novoPerm), 'papel')}
                  </div>
                ))}
              </div>
            </div>

            <div style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 24, marginBottom: 20, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <h3 style={{ margin: 0, fontSize: 15 }}>{tr('dash.adicionar-colaborador')}</h3>
                <button onClick={() => { setMostrarFormUsuario(v => !v); setErroUsuario(''); setVerSenhaNovo(false) }} style={{
                  padding: '9px 18px', background: mostrarFormUsuario ? 'var(--v2-surface2)' : 'var(--v2-amber-on)', border: 'none', borderRadius: 10,
                  fontWeight: 700, fontSize: 13, cursor: 'pointer', color: 'var(--v2-ink)',
                }}>{tr(mostrarFormUsuario ? 'comum.fechar' : 'dash.cadastrar-usuario')}</button>
              </div>
              {mostrarFormUsuario && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 18 }}>
                  <div style={{ display: 'flex', gap: 10 }}>
                    <input value={novoUsuario.nome} onChange={e => setNovoUsuario(p => ({ ...p, nome: e.target.value }))} placeholder={tr('crm.nome')}
                      style={{ flex: 1, padding: '10px 14px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 14, fontFamily: 'inherit' }} />
                    <input value={novoUsuario.email} onChange={e => setNovoUsuario(p => ({ ...p, email: e.target.value }))} placeholder={tr('crm.email')}
                      style={{ flex: 1, padding: '10px 14px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 14, fontFamily: 'inherit' }} />
                  </div>
                  <input value={novoUsuario.cargo} onChange={e => setNovoUsuario(p => ({ ...p, cargo: e.target.value }))} placeholder={perfilClinica ? tr('dash.cargo-clinica') : perfilCidadania ? tr('dash.cargo-cidadania') : perfilTurismo ? tr('dash.cargo-turismo') : tr('dash.cargo-agencia')}
                    style={{ padding: '10px 14px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 14, fontFamily: 'inherit' }} />
                  {perfilTurismo && (
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', background: 'var(--v2-surface1)', border: '1px solid var(--v2-rule)', borderRadius: 10, padding: 12 }}>
                      <div>
                        <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 4 }}>{tr('dash.tipo-turismo')}</label>
                        <select value={(novoUsuario as any).tipoTurismo || 'equipe'} onChange={e => setNovoUsuario(p => ({ ...p, tipoTurismo: e.target.value } as any))}
                          style={{ padding: '10px 14px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 14, background: 'var(--v2-surface)', fontFamily: 'inherit' }}>
                          <option value="equipe">{tr('dash.equipe')}</option>
                          <option value="motorista">{tr('dash.motorista')}</option>
                          <option value="guia">{tr('dash.guia')}</option>
                          <option value="parceiro">{tr('dash.parceiro')}</option>
                        </select>
                      </div>
                      <div style={{ flex: 1, minWidth: 160 }}>
                        <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 4 }}>{tr('crm.telefone')}</label>
                        <input value={(novoUsuario as any).telefone || ''} onChange={e => setNovoUsuario(p => ({ ...p, telefone: e.target.value } as any))} placeholder="(00) 00000-0000"
                          style={{ width: '100%', padding: '10px 14px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 14, fontFamily: 'inherit', boxSizing: 'border-box' }} />
                      </div>
                      {(novoUsuario as any).tipoTurismo === 'motorista' && (
                        <div style={{ flex: 1, minWidth: 140 }}>
                          <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 4 }}>{tr('dash.cnh')}</label>
                          <input value={(novoUsuario as any).cnh || ''} onChange={e => setNovoUsuario(p => ({ ...p, cnh: e.target.value } as any))} placeholder={tr('dash.cnh-2')}
                            style={{ width: '100%', padding: '10px 14px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 14, fontFamily: 'inherit', boxSizing: 'border-box' }} />
                        </div>
                      )}
                    </div>
                  )}
                  {perfilClinica && novoUsuario.role !== 'vendas' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, background: 'var(--v2-surface1)', border: '1px solid var(--v2-rule)', borderRadius: 10, padding: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--v2-ink2)' }}>{tr('dash.disponibilidade-agenda')}</span>
                        <div style={{ display: 'inline-flex', gap: 3, background: 'var(--v2-surface2)', borderRadius: 9, padding: 3 }}>
                          {([[true, tr('dash.sim-recebe-pacientes')], [false, tr('dash.nao-so-eventos')]] as const).map(([v, lab]) => {
                            const ativo = ((novoUsuario as any).recebeAgenda ?? true) === v
                            return (
                              <button key={String(v)} type="button" onClick={() => setNovoUsuario(p => ({ ...p, recebeAgenda: v } as any))}
                                style={{ padding: '6px 12px', borderRadius: 7, border: 'none', background: ativo ? 'var(--v2-surface)' : 'transparent', fontWeight: ativo ? 700 : 500, fontSize: 12, cursor: 'pointer', color: ativo ? 'var(--v2-ink)' : 'var(--v2-ink3)', boxShadow: ativo ? '0 1px 3px rgba(0,0,0,0.1)' : 'none' }}>{lab}</button>
                            )
                          })}
                        </div>
                      </div>
                      {((novoUsuario as any).recebeAgenda ?? true) && (
                        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                          <input value={(novoUsuario as any).areaSaude || ''} onChange={e => setNovoUsuario(p => ({ ...p, areaSaude: e.target.value } as any))} placeholder={tr('dash.area-atendimento-ex-estetica-d')}
                            style={{ flex: 1, minWidth: 200, padding: '10px 14px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 14, fontFamily: 'inherit' }} />
                          <label title={tr('dash.cor-agenda')} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--v2-ink2)', fontWeight: 600 }}>
                            Cor na agenda
                            <input type="color" value={(novoUsuario as any).corAgenda || '#7c3aed'} onChange={e => setNovoUsuario(p => ({ ...p, corAgenda: e.target.value } as any))} style={{ width: 34, height: 30, border: '1px solid #e0e0e0', borderRadius: 8, cursor: 'pointer', padding: 2 }} />
                          </label>
                        </div>
                      )}
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 4 }}>Custo/hora (R$)</label>
                      <input type="number" min="0" value={novoUsuario.custoHora || ''} onChange={e => setNovoUsuario(p => ({ ...p, custoHora: Number(e.target.value) || 0 }))} placeholder={tr('dash.ex-50')}
                        style={{ width: 130, padding: '10px 14px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 14, fontFamily: 'inherit' }} />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 4 }}>Salário fixo (R$/mês)</label>
                      <input type="number" min="0" value={novoUsuario.salarioFixo || ''} onChange={e => setNovoUsuario(p => ({ ...p, salarioFixo: Number(e.target.value) || 0 }))} placeholder={tr('dash.ex-2500')}
                        style={{ width: 140, padding: '10px 14px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 14, fontFamily: 'inherit' }} />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 4 }}>Valor/projeto (R$)</label>
                      <input type="number" min="0" value={novoUsuario.valorPorProjeto || ''} onChange={e => setNovoUsuario(p => ({ ...p, valorPorProjeto: Number(e.target.value) || 0 }))} placeholder={tr('dash.ex-200')}
                        style={{ width: 120, padding: '10px 14px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 14, fontFamily: 'inherit' }} />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 4 }}>{tr('dash.projetos')}</label>
                      <input type="number" min="0" value={novoUsuario.qtdProjetos || ''} onChange={e => setNovoUsuario(p => ({ ...p, qtdProjetos: Number(e.target.value) || 0 }))} placeholder={tr('dash.ex-10')}
                        style={{ width: 110, padding: '10px 14px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 14, fontFamily: 'inherit' }} />
                    </div>
                    <div style={{ alignSelf: 'flex-end', padding: '0 0 10px' }}>
                      <span style={{ fontSize: 11, color: 'var(--v2-ink3)' }}>Variável = </span>
                      <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--v2-ok)' }}>{((novoUsuario.valorPorProjeto || 0) * (novoUsuario.qtdProjetos || 0)).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 10 }}>
                    <div style={{ flex: 1, position: 'relative' }}>
                      <input type={verSenhaNovo ? 'text' : 'password'} value={novoUsuario.senha} onChange={e => setNovoUsuario(p => ({ ...p, senha: e.target.value }))} placeholder={tr('conta.senha')}
                        style={{ width: '100%', padding: '10px 42px 10px 14px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 14, fontFamily: 'inherit', boxSizing: 'border-box' }} />
                      <button type="button" onClick={() => setVerSenhaNovo(v => !v)} title={verSenhaNovo ? tr('dash.ocultar-senha') : tr('dash.mostrar-senha')}
                        style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--v2-ink3)', display: 'flex', padding: 0 }}>
                        {verSenhaNovo ? <IconEyeOff size={17} /> : <IconEye size={17} />}
                      </button>
                    </div>
                    <select value={novoUsuario.role} onChange={e => setNovoUsuario(p => ({ ...p, role: e.target.value }))}
                      style={{ flex: 1, padding: '10px 14px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 14, background: 'var(--v2-surface)', fontFamily: 'inherit' }}>
                      {perfilTelefonia ? (<>
                        <option value="usuario">{tr('dash.estoquista')}</option>
                        <option value="vendas">{tr('dash.vendedor')}</option>
                        <option value="gerente">{tr('dash.gerente')}</option>
                        <option value="admin">{tr('dash.admin')}</option>
                      </>) : (<>
                        <option value="gerente">{tr('dash.gerente')}</option>
                        <option value="usuario">{tr('dash.usuario')}</option>
                        <option value="admin">{tr('dash.admin')}</option>
                        <option value="vendas">{perfilClinica ? tr('dash.comercial') : 'Vendas'}</option>
                        {!perfilClinica && <option value="cliente">{tr('dash.cliente')}</option>}
                      </>)}
                    </select>
                    {novoUsuario.role === 'vendas' && !perfilClinica && !perfilTelefonia && (
                      <select value={(novoUsuario as any).funcaoVendas || ''} onChange={e => setNovoUsuario(p => ({ ...p, funcaoVendas: e.target.value }))}
                        style={{ flex: 1, padding: '10px 14px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 14, background: 'var(--v2-surface)', fontFamily: 'inherit' }}>
                        <option value="">{tr('dash.funcao')}</option>
                        <option value="sdr">{tr('dash.sdr-bdr')}</option>
                        <option value="closer">{tr('dash.closer')}</option>
                      </select>
                    )}
                    {novoUsuario.role === 'cliente' && (
                      <select value={(novoUsuario as any).clienteId || ''} onChange={e => setNovoUsuario(p => ({ ...p, clienteId: e.target.value }))}
                        style={{ flex: 1, padding: '10px 14px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 14, background: 'var(--v2-surface)', fontFamily: 'inherit' }}>
                        <option value="">{tr('dash.vincular-qual-cliente')}</option>
                        {clientes.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                      </select>
                    )}
                    {perfilTelefonia && novoUsuario.role !== 'admin' && novoUsuario.role !== 'cliente' && (
                      <select value={(novoUsuario as any).lojaId || ''} onChange={e => setNovoUsuario(p => ({ ...p, lojaId: e.target.value } as any))}
                        style={{ flex: 1, padding: '10px 14px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 14, background: 'var(--v2-surface)', fontFamily: 'inherit' }}>
                        <option value="">{novoUsuario.role === 'gerente' ? 'Loja (vazio = toda a rede)' : tr('dash.vincular-loja')}</option>
                        {lojasTel.map(l => <option key={l.id} value={l.id}>{l.nome}</option>)}
                      </select>
                    )}
                    <button onClick={criarUsuario} disabled={!usuarioFormValido} style={{
                      padding: '10px 20px', background: usuarioFormValido ? 'var(--v2-amber-on)' : 'var(--v2-surface2)', border: 'none', borderRadius: 10,
                      fontWeight: 700, cursor: usuarioFormValido ? 'pointer' : 'not-allowed', color: usuarioFormValido ? 'var(--v2-ink)' : 'var(--v2-ink3)',
                    }}>{tr('dash.adicionar')}</button>
                  </div>
                  {renderPermissoes(novoUsuario.role, (novoUsuario as any).permissoes, (p: any) => setNovoUsuario(u => ({ ...u, permissoes: p } as any)))}
                  {renderGranular(novoUsuario.role, (novoUsuario as any).permissoesGranular, (p: any) => setNovoUsuario(u => ({ ...u, permissoesGranular: p } as any)))}
                  {erroUsuario && (
                    <p style={{ margin: 0, fontSize: 12, color: 'var(--v2-hot)' }}>{erroUsuario}</p>
                  )}
                  {!erroUsuario && (novoUsuario.nome || novoUsuario.email || novoUsuario.senha) && !usuarioFormValido && (
                    <p style={{ margin: 0, fontSize: 12, color: 'var(--v2-ink3)' }}>
                      Preencha nome, e-mail válido, senha (mín. 6 caracteres) e nível de acesso para continuar.
                    </p>
                  )}
                </div>
              )}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {[...usuarios].sort((a, b) => {
                const ordem: Record<string, number> = { admin: 0, gerente: 1, cliente: 2 }
                return (ordem[a.role] ?? 9) - (ordem[b.role] ?? 9) || a.nome.localeCompare(b.nome, 'pt', { sensitivity: 'base' })
              }).map(u => (
                <div key={u.id} style={{ background: 'var(--v2-surface)', borderRadius: 14, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', overflow: 'hidden' }}>
                  <div style={{ padding: '14px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                    <div style={{ width: 36, height: 36, borderRadius: '50%', overflow: 'hidden', background: 'var(--v2-surface2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 14, color: 'var(--v2-ink3)', flexShrink: 0 }}>
                      {(u as any).foto ? <img src={(u as any).foto} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : u.nome[0]?.toUpperCase()}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ margin: 0, fontWeight: 700, color: 'var(--v2-ink)' }}>{u.nome}{(u as any).cargo ? <span style={{ fontWeight: 500, fontSize: 13, color: 'var(--v2-ink3)' }}> · {(u as any).cargo}</span> : null}</p>
                      <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--v2-ink3)' }}>{u.email}</p>
                      {u.role === 'cliente' && u.clienteId && (() => { const c = clientes.find(x => x.id === u.clienteId); return c ? <p style={{ margin: '2px 0 0', fontSize: 11, color: 'var(--v2-ok)' }}>Vinculado a: {c.nome}</p> : null })()}
                    </div>
                    <span style={{ background: u.role === 'admin' ? 'var(--v2-amber-bg)' : u.role === 'cliente' ? 'var(--v2-info-bg)' : 'var(--v2-surface2)', borderRadius: 12, padding: '4px 12px', fontSize: 12, fontWeight: 700, color: u.role === 'cliente' ? 'var(--v2-info)' : 'var(--v2-ink)' }}>{u.role}</span>
                    <button onClick={() => editandoUsuario === u.email ? setEditandoUsuario(null) : iniciarEdicaoUsuario(u)}
                      style={{ background: 'none', border: '1px solid var(--v2-rule)', borderRadius: 8, padding: '5px 12px', fontSize: 12, color: 'var(--v2-ink2)', cursor: 'pointer' }}>
                      {tr(editandoUsuario === u.email ? 'comum.fechar' : 'comum.editar')}
                    </button>
                    <button onClick={() => excluirUsuario(u.email, u.nome)}
                      style={{ background: 'none', border: '1px solid var(--v2-hot-bg)', borderRadius: 8, padding: '5px 12px', fontSize: 12, color: 'var(--v2-hot)', cursor: 'pointer' }}>
                      Excluir
                    </button>
                  </div>
                  {editandoUsuario === u.email && (
                    <div style={{ borderTop: '1px solid var(--v2-rule)', padding: '16px 18px', background: 'var(--v2-surface1)', display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <label style={{ cursor: 'pointer', flexShrink: 0 }}>
                          <div style={{ width: 44, height: 44, borderRadius: '50%', overflow: 'hidden', background: 'var(--v2-surface2)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1.5px solid var(--v2-rule)' }}>
                            {edicaoUsuario.foto ? <img src={edicaoUsuario.foto} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span style={{ fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('dash.foto')}</span>}
                          </div>
                          <input type="file" accept="image/*" style={{ display: 'none' }} onChange={async e => {
                            if (!e.target.files?.[0]) return
                            const url = await enviarImagem(e.target.files[0])
                            if (url) setEdicaoUsuario(p => ({ ...p, foto: url }))
                            e.target.value = ''
                          }} />
                        </label>
                        <span style={{ fontSize: 11, color: 'var(--v2-ink3)' }}>Clique para alterar a foto</span>
                      </div>
                      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                        <input value={edicaoUsuario.nome} onChange={e => setEdicaoUsuario(p => ({ ...p, nome: e.target.value }))} placeholder={tr('crm.nome')}
                          style={{ flex: 1, minWidth: 160, padding: '10px 14px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }} />
                        <input value={edicaoUsuario.cargo} onChange={e => setEdicaoUsuario(p => ({ ...p, cargo: e.target.value }))} placeholder="Função / Cargo"
                          style={{ flex: 1, minWidth: 160, padding: '10px 14px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }} />
                        <input type="number" min="0" value={edicaoUsuario.custoHora || ''} onChange={e => setEdicaoUsuario(p => ({ ...p, custoHora: Number(e.target.value) || 0 }))} placeholder="Custo/hora R$"
                          style={{ width: 110, padding: '10px 14px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }} />
                        <input type="number" min="0" value={edicaoUsuario.salarioFixo || ''} onChange={e => setEdicaoUsuario(p => ({ ...p, salarioFixo: Number(e.target.value) || 0 }))} placeholder="Salário fixo R$"
                          style={{ width: 120, padding: '10px 14px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }} />
                        <input type="number" min="0" value={edicaoUsuario.valorPorProjeto || ''} onChange={e => setEdicaoUsuario(p => ({ ...p, valorPorProjeto: Number(e.target.value) || 0 }))} placeholder="Valor/projeto R$"
                          style={{ width: 110, padding: '10px 14px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }} />
                        <input type="number" min="0" value={edicaoUsuario.qtdProjetos || ''} onChange={e => setEdicaoUsuario(p => ({ ...p, qtdProjetos: Number(e.target.value) || 0 }))} placeholder="Nº projetos"
                          style={{ width: 100, padding: '10px 14px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }} />
                        <span style={{ alignSelf: 'center', fontSize: 12, color: 'var(--v2-ink3)' }}>Variável: <strong style={{ color: 'var(--v2-ok)' }}>{((edicaoUsuario.valorPorProjeto || 0) * (edicaoUsuario.qtdProjetos || 0)).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</strong></span>
                        <select value={edicaoUsuario.role} onChange={e => setEdicaoUsuario(p => ({ ...p, role: e.target.value }))}
                          style={{ flex: 1, minWidth: 140, padding: '10px 14px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, background: 'var(--v2-surface)', fontFamily: 'inherit' }}>
                          {perfilTelefonia ? (<>
                            <option value="usuario">{tr('dash.estoquista')}</option>
                            <option value="vendas">{tr('dash.vendedor')}</option>
                            <option value="gerente">{tr('dash.gerente')}</option>
                            <option value="admin">{tr('dash.admin')}</option>
                          </>) : (<>
                            <option value="gerente">{tr('dash.gerente')}</option>
                            <option value="usuario">{tr('dash.usuario')}</option>
                            <option value="admin">{tr('dash.admin')}</option>
                            <option value="vendas">{perfilClinica ? tr('dash.comercial') : 'Vendas'}</option>
                            {!perfilClinica && <option value="cliente">{tr('dash.cliente')}</option>}
                          </>)}
                        </select>
                        {edicaoUsuario.role === 'vendas' && !perfilClinica && !perfilTelefonia && (
                          <select value={(edicaoUsuario as any).funcaoVendas || ''} onChange={e => setEdicaoUsuario(p => ({ ...p, funcaoVendas: e.target.value }))}
                            style={{ flex: 1, minWidth: 140, padding: '10px 14px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, background: 'var(--v2-surface)', fontFamily: 'inherit' }}>
                            <option value="">{tr('dash.funcao')}</option>
                            <option value="sdr">{tr('dash.sdr-bdr')}</option>
                            <option value="closer">{tr('dash.closer')}</option>
                          </select>
                        )}
                        {edicaoUsuario.role === 'cliente' && !perfilClinica && (
                          <select value={(edicaoUsuario as any).clienteId || ''} onChange={e => setEdicaoUsuario(p => ({ ...p, clienteId: e.target.value }))}
                            style={{ flex: 1, minWidth: 140, padding: '10px 14px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, background: 'var(--v2-surface)', fontFamily: 'inherit' }}>
                            <option value="">{tr('dash.vincular-qual-cliente')}</option>
                            {clientes.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                          </select>
                        )}
                        {perfilTelefonia && edicaoUsuario.role !== 'admin' && edicaoUsuario.role !== 'cliente' && (
                          <select value={(edicaoUsuario as any).lojaId || ''} onChange={e => setEdicaoUsuario(p => ({ ...p, lojaId: e.target.value } as any))}
                            style={{ flex: 1, minWidth: 140, padding: '10px 14px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, background: 'var(--v2-surface)', fontFamily: 'inherit' }}>
                            <option value="">{edicaoUsuario.role === 'gerente' ? 'Loja (vazio = toda a rede)' : tr('dash.vincular-loja')}</option>
                            {lojasTel.map(l => <option key={l.id} value={l.id}>{l.nome}</option>)}
                          </select>
                        )}
                        <div style={{ flex: 1, minWidth: 160, position: 'relative' }}>
                          <input type={verSenhaEdicao ? 'text' : 'password'} value={edicaoUsuario.novaSenha} onChange={e => setEdicaoUsuario(p => ({ ...p, novaSenha: e.target.value }))} placeholder="Redefinir senha (vazio = manter)"
                            style={{ width: '100%', padding: '10px 40px 10px 14px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box' }} />
                          <button type="button" onClick={() => setVerSenhaEdicao(v => !v)} title={verSenhaEdicao ? tr('dash.ocultar-senha') : tr('dash.mostrar-senha')}
                            style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--v2-ink3)', display: 'flex', padding: 0 }}>
                            {verSenhaEdicao ? <IconEyeOff size={16} /> : <IconEye size={16} />}
                          </button>
                        </div>
                      </div>
                      {perfilTurismo && (
                        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', background: 'var(--v2-surface1)', border: '1px solid var(--v2-rule)', borderRadius: 8, padding: 12 }}>
                          <div>
                            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 4 }}>{tr('dash.tipo-turismo')}</label>
                            <select value={(edicaoUsuario as any).tipoTurismo || 'equipe'} onChange={e => setEdicaoUsuario(p => ({ ...p, tipoTurismo: e.target.value } as any))}
                              style={{ padding: '10px 14px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, background: 'var(--v2-surface)', fontFamily: 'inherit' }}>
                              <option value="equipe">{tr('dash.equipe')}</option>
                              <option value="motorista">{tr('dash.motorista')}</option>
                              <option value="guia">{tr('dash.guia')}</option>
                              <option value="parceiro">{tr('dash.parceiro')}</option>
                            </select>
                          </div>
                          <div style={{ flex: 1, minWidth: 150 }}>
                            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 4 }}>{tr('crm.telefone')}</label>
                            <input value={(edicaoUsuario as any).telefone || ''} onChange={e => setEdicaoUsuario(p => ({ ...p, telefone: e.target.value } as any))} placeholder="(00) 00000-0000"
                              style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box' }} />
                          </div>
                          {(edicaoUsuario as any).tipoTurismo === 'motorista' && (
                            <div style={{ flex: 1, minWidth: 130 }}>
                              <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 4 }}>{tr('dash.cnh')}</label>
                              <input value={(edicaoUsuario as any).cnh || ''} onChange={e => setEdicaoUsuario(p => ({ ...p, cnh: e.target.value } as any))} placeholder={tr('dash.cnh-2')}
                                style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box' }} />
                            </div>
                          )}
                        </div>
                      )}
                      {perfilClinica && edicaoUsuario.role !== 'vendas' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, background: 'var(--v2-surface1)', border: '1px solid var(--v2-rule)', borderRadius: 8, padding: 12 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--v2-ink2)' }}>{tr('dash.disponibilidade-agenda')}</span>
                            <div style={{ display: 'inline-flex', gap: 3, background: 'var(--v2-surface2)', borderRadius: 9, padding: 3 }}>
                              {([[true, tr('dash.sim-recebe-pacientes')], [false, tr('dash.nao-so-eventos')]] as const).map(([v, lab]) => {
                                const ativo = ((edicaoUsuario as any).recebeAgenda ?? !!(edicaoUsuario as any).areaSaude) === v
                                return (
                                  <button key={String(v)} type="button" onClick={() => setEdicaoUsuario(p => ({ ...p, recebeAgenda: v } as any))}
                                    style={{ padding: '6px 12px', borderRadius: 7, border: 'none', background: ativo ? 'var(--v2-surface)' : 'transparent', fontWeight: ativo ? 700 : 500, fontSize: 12, cursor: 'pointer', color: ativo ? 'var(--v2-ink)' : 'var(--v2-ink3)', boxShadow: ativo ? '0 1px 3px rgba(0,0,0,0.1)' : 'none' }}>{lab}</button>
                                )
                              })}
                            </div>
                          </div>
                          {((edicaoUsuario as any).recebeAgenda ?? !!(edicaoUsuario as any).areaSaude) && (
                            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                              <input value={(edicaoUsuario as any).areaSaude || ''} onChange={e => setEdicaoUsuario(p => ({ ...p, areaSaude: e.target.value } as any))} placeholder="Área de atendimento (ex.: Estética)"
                                style={{ flex: 1, minWidth: 180, padding: '10px 14px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }} />
                              <label title={tr('dash.cor-agenda')} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--v2-ink2)', fontWeight: 600 }}>
                                Cor
                                <input type="color" value={(edicaoUsuario as any).corAgenda || '#7c3aed'} onChange={e => setEdicaoUsuario(p => ({ ...p, corAgenda: e.target.value } as any))} style={{ width: 32, height: 28, border: '1px solid #e0e0e0', borderRadius: 8, cursor: 'pointer', padding: 2 }} />
                              </label>
                            </div>
                          )}
                        </div>
                      )}
                      {renderPermissoes(edicaoUsuario.role, (edicaoUsuario as any).permissoes, (p: any) => setEdicaoUsuario(x => ({ ...x, permissoes: p } as any)))}
                      {renderGranular(edicaoUsuario.role, (edicaoUsuario as any).permissoesGranular, (p: any) => setEdicaoUsuario(x => ({ ...x, permissoesGranular: p } as any)))}
                      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', alignItems: 'center' }}>
                        {/* Recuperação de lockout: reseta o 2FA de quem perdeu o autenticador (auditado) */}
                        <button onClick={async () => {
                          if (!(await confirmar(tr('dash.dlg-resetar-2fa', { nome: u.nome }), { titulo: tr('dash.tit-resetar-2fa'), okLabel: tr('dash.ok-resetar'), perigo: true }))) return
                          const r = await fetch('/api/usuarios', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: u.email, resetar2FA: true }) }).then(x => x.json()).catch(() => null)
                          if (r && !r.error) toast(tr('dash.av-2fa-resetado'), 'sucesso')
                          else toast(r?.error || tr('dash.falha-resetar-2fa'), 'erro')
                        }} style={{ marginRight: 'auto', padding: '9px 14px', background: 'var(--v2-surface)', border: '1px solid var(--v2-hot-bg)', borderRadius: 8, fontSize: 12.5, fontWeight: 700, color: 'var(--v2-hot)', cursor: 'pointer' }}>
                          Resetar 2FA
                        </button>
                        <button onClick={() => setEditandoUsuario(null)} style={{ padding: '9px 16px', background: 'var(--v2-surface2)', border: 'none', borderRadius: 8, fontSize: 13, color: 'var(--v2-ink2)', cursor: 'pointer' }}>{tr('comum.cancelar')}</button>
                        <button onClick={() => salvarEdicaoUsuario(u.email)} style={{ padding: '9px 18px', background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>{tr('comum.salvar')}</button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* METAS — régua de vendas (perfil clínica). Equipe VÊ; só admin DEFINE. */}
        {aba === 'metas' && role !== 'cliente' && (role === 'vendas' || podeGrupo('crm')) && (
          <Metas podeEditar={role === 'admin'} clinica={perfilClinica} />
        )}

        {/* RENTABILIDADE (admin only) */}
        {/* SAÚDE DOS CLIENTES (Mudança 4, 22/11/2026): interno, admin e gerente. */}
        {aba === 'saude' && (role === 'admin' || role === 'gerente') && (
          <SaudeClientes onAbrirTarefa={id => { setTarefaAbrirId(id); setAba('tarefas') }} />
        )}
        {aba === 'rentabilidade' && podeGrupo('financeiro') && (
          <Rentabilidade clientes={clientes as any} usuarios={usuarios as any} />
        )}

        {/* MODELOS DE PROJETO (equipe) */}
        {aba === 'modelos' && role !== 'cliente' && (
          <Modelos clientes={clientes as any} usuarios={usuarios as any} podeEditar={podeNivelDash('estrategia', 'editar')} podeExcluir={podeNivelDash('estrategia', 'excluir')} perfil={perfilInstancia} />
        )}

        {/* AUTOMAÇÕES (equipe) */}
        {aba === 'automacoes' && role !== 'cliente' && (
          <Automacoes clientes={clientes.filter(c => (c as any).tipo !== 'interno').map(c => ({ id: c.id, nome: c.nome }))} />
        )}

        {aba === 'agentes' && role === 'admin' && (
          <Agentes />
        )}

        {aba === 'documentos' && role !== 'cliente' && (
          <Documentos clientes={clientes as any} />
        )}

        {aba === 'conversao' && (role === 'admin' || role === 'gerente' || role === 'vendas') && (
          <DashboardVendas />
        )}

        {aba === 'mapas' && role !== 'cliente' && (
          <MapasMentais clientes={clientes as any} />
        )}

        {aba === 'solicitacoes' && role !== 'cliente' && (
          <LogsCliente clientes={clientes} onAbrirPost={async (postId: string) => {
            // Abre o post da solicitação no editor (corrigir → "Enviar para aprovação" reenvia ao cliente).
            const p = await buscarPostFresco(postId)
            if (!p) { toast(tr('dash.av-post-sumiu'), 'erro'); return }
            // Pedido de COPY: a peça ainda não tem arte e vive no Studio. O composer
            // edita legenda/imagens, não headline/subtítulo/CTA — mandar para lá era
            // o destino errado.
            if (!apareceNoPlanner(p as any)) { abrirPautaNoStudio(p as any); return }
            iniciarEdicaoPost(p as any)
          }} onVerNoPlanner={async (postId: string) => {
            // Já resolvido: não há o que corrigir, só reencontrar a peça.
            const p = await buscarPostFresco(postId)
            if (!p) { toast(tr('dash.av-post-sumiu'), 'erro'); return }
            if (!apareceNoPlanner(p as any)) { abrirPautaNoStudio(p as any); return }
            setBibCliente(p.clienteNome || '')
            setPlannerView('lista')
            setAba('planner')
            setPostPreview(p as any)
          }} />
        )}

        {/* MEU DIA (equipe) */}
        {aba === 'lista-pessoal' && role !== 'cliente' && (
          <PersonalList />
        )}

        {/* SEU DIA (pedido do dono em 22/11/2026): na clínica, para quem tem Painel
            ele mora no topo do Painel; o Comercial, que não tem Painel, abre por aqui. */}
        {(aba as string) === 'seu-dia' && perfilClinica && role !== 'cliente' && (
          <div style={{ maxWidth: 1100 }}><SeuDia onIr={(a: string) => setAba(a as any)} /></div>
        )}

        {/* QUADRO DE FUNÇÕES (pedido do dono em 22/11/2026): a equipe toda vê, o admin edita. */}
        {(aba as string) === 'funcoes' && perfilClinica && role !== 'cliente' && (
          <QuadroFuncoes />
        )}


        {/* CARGA DA EQUIPE (equipe) */}
        {/* Todos os clientes em cards (vitrine) — o "Todos" da Home cai aqui; cada card abre o hub /cliente/[id] */}
        {aba === 'clientes-todos' && role !== 'cliente' && (
          <ClientesTodos onAbrir={(id: string) => router.push(`/cliente/${id}`)} onIr={(a: string) => setAba(a as any)} podeGerir={role === 'admin' || podeGrupo('clientes')} />
        )}
        {aba === 'carga' && role !== 'cliente' && (
          <CargaEquipe usuarios={usuarios as any} />
        )}

        {/* PÁGINA TRABALHE CONOSCO — personalização (admin only) */}
        {aba === 'recrutamento' && role === 'admin' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 760 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 18, color: 'var(--v2-ink)' }}>{tr('dash.pagina-trabalhe-conosco')}</h2>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--v2-ink3)' }}>{tr('dash.personalize-formulario-publico')}</p>
              </div>
              <button onClick={() => {
                const url = `${window.location.origin}/trabalhe-conosco`
                const nav: any = navigator
                if (nav.share) { nav.share({ title: 'Trabalhe conosco — Grupo 10+', url }).catch(() => {}) }
                else { navigator.clipboard?.writeText(url); setConfigMsg(tr('dash.link-copiado-com') + url); setTimeout(() => setConfigMsg(''), 4000) }
              }} className="soma10-no-invert" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', borderRadius: 10, padding: '10px 16px', fontSize: 13, fontWeight: 800, cursor: 'pointer' }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" /></svg>
                Compartilhar
              </button>
            </div>

            <div style={{ background: 'var(--v2-surface)', borderRadius: 14, padding: 20, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <a href="/trabalhe-conosco" target="_blank" rel="noreferrer" style={{ fontSize: 12.5, color: 'var(--v2-info)', fontWeight: 700, textDecoration: 'none' }}>{tr('dash.abrir-pagina-publica-nova-aba')}</a>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 6 }}>{tr('dash.logomarca-use-oficial-10')}</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  {configAgencia.recrutamentoLogo ? <img src={configAgencia.recrutamentoLogo} alt="" style={{ height: 40, maxWidth: 160, objectFit: 'contain', background: 'var(--v2-surface1)', borderRadius: 8, padding: 4 }} /> : <span style={{ fontSize: 12, color: 'var(--v2-ink3)' }}>{tr('dash.sem-logo-usara-nome-agencia')}</span>}
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', background: 'var(--v2-surface1)', borderRadius: 8, padding: '8px 14px', fontSize: 12, fontWeight: 600, color: 'var(--v2-ink2)' }}>
                    Enviar logo
                    <input type="file" accept="image/*" style={{ display: 'none' }} onChange={async e => { if (e.target.files?.[0]) { const url = await enviarImagem(e.target.files[0]); if (url) setConfigAgencia(c => ({ ...c, recrutamentoLogo: url })) } e.target.value = '' }} />
                  </label>
                  {configAgencia.recrutamentoLogo && <button onClick={() => setConfigAgencia(c => ({ ...c, recrutamentoLogo: '' }))} style={{ background: 'none', border: 'none', color: 'var(--v2-hot)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{tr('comum.remover')}</button>}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 6 }}>Título</label>
                  <input value={configAgencia.recrutamentoTitulo || ''} onChange={e => setConfigAgencia(c => ({ ...c, recrutamentoTitulo: e.target.value }))} placeholder="Ex: Quer entrar para o time?" style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box' }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 6 }}>Subtítulo</label>
                  <input value={configAgencia.recrutamentoSubtitulo || ''} onChange={e => setConfigAgencia(c => ({ ...c, recrutamentoSubtitulo: e.target.value }))} placeholder="Frase curta abaixo do título" style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box' }} />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 6 }}>Descrição da empresa (aparece em destaque no formulário)</label>
                <textarea lang="pt-BR" value={configAgencia.recrutamentoDescricao || ''} onChange={e => setConfigAgencia(c => ({ ...c, recrutamentoDescricao: e.target.value }))} placeholder="Conte sobre a empresa, cultura, plano de carreira..." style={{ width: '100%', minHeight: 110, padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box', resize: 'vertical' }} />
              </div>

              <div style={{ height: 1, background: 'var(--v2-surface2)' }} />
              <div>
                <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--v2-ink)' }}>Vagas / oportunidades</span>
                <p style={{ margin: '4px 0 10px', fontSize: 12, color: 'var(--v2-ink3)' }}>O candidato escolhe uma destas opções num menu. Se a lista ficar vazia, o formulário mostra um campo de texto livre.</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {(configAgencia.recrutamentoVagas || []).map((v, i) => (
                    <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <input value={v} onChange={e => setConfigAgencia(c => { const arr = [...(c.recrutamentoVagas || [])]; arr[i] = e.target.value; return { ...c, recrutamentoVagas: arr } })} placeholder="Ex: Social Media" style={{ flex: 1, padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box' }} />
                      <button onClick={() => setConfigAgencia(c => ({ ...c, recrutamentoVagas: (c.recrutamentoVagas || []).filter((_, j) => j !== i) }))} title={tr('comum.remover')} style={{ flexShrink: 0, padding: '8px 12px', background: 'var(--v2-surface)', color: 'var(--v2-hot)', border: '1px solid var(--v2-hot-bg)', borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>{tr('comum.remover')}</button>
                    </div>
                  ))}
                  <button onClick={() => setConfigAgencia(c => ({ ...c, recrutamentoVagas: [...(c.recrutamentoVagas || []), ''] }))} style={{ alignSelf: 'flex-start', padding: '8px 14px', background: 'var(--v2-surface1)', color: 'var(--v2-ink2)', border: '1px solid var(--v2-rule)', borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>+ Adicionar vaga</button>
                </div>
              </div>

              <div style={{ height: 1, background: 'var(--v2-surface2)' }} />
              <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--v2-ink)' }}>Mensagem final (após enviar)</span>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 6 }}>Título da confirmação</label>
                  <input value={configAgencia.recrutamentoMensagemFinalTitulo || ''} onChange={e => setConfigAgencia(c => ({ ...c, recrutamentoMensagemFinalTitulo: e.target.value }))} placeholder="Ex: Candidatura enviada!" style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box' }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 6 }}>Texto da confirmação</label>
                  <textarea lang="pt-BR" value={configAgencia.recrutamentoMensagemFinal || ''} onChange={e => setConfigAgencia(c => ({ ...c, recrutamentoMensagemFinal: e.target.value }))} placeholder="Mensagem que o candidato vê após enviar." style={{ width: '100%', minHeight: 70, padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box', resize: 'vertical' }} />
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <button onClick={salvarConfigAgencia} disabled={salvandoConfig} className="soma10-no-invert" style={{ padding: '11px 22px', background: 'var(--v2-amber-on)', color: '#17150E', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 14, cursor: salvandoConfig ? 'not-allowed' : 'pointer' }}>{salvandoConfig ? tr('dash.salvando') : tr('dash.salvar-pagina')}</button>
                {configMsg && <span style={{ fontSize: 13, color: configMsg.startsWith('Erro') ? 'var(--v2-hot)' : 'var(--v2-ok)', fontWeight: 600 }}>{configMsg}</span>}
              </div>
            </div>
          </div>
        )}

        {/* CONFIGURAÇÕES (admin only) */}
        {aba === 'config' && role === 'admin' && (
          <div className="soma10-v2 soma10-no-invert" data-theme={tema === 'escuro' ? 'dark' : 'light'} style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 760, color: 'var(--v2-ink)', fontFamily: 'var(--v2-font)' }}>
            <h2 style={{ margin: 0, fontSize: 22, fontWeight: 500, letterSpacing: '-0.01em', color: 'var(--v2-ink)' }}>{tr('nav.config')}</h2>

            {/* Hub de configurações — abas */}
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center', borderBottom: '1px solid var(--v2-rule)' }}>
              {([['geral', tr('dash.geral')], ['operacional', tr('dash.operacional')], ['notificacoes', tr('dash.notificacoes')], ['integracoes', tr('dash.integracoes')], ['permissoes', tr('dash.permissoes')], ['sistema', tr('dash.saude-sistema')], ['regras', tr('dash.regras-mes')], ['onboarding', tr('dash.onboarding')], ...(perfilClinica ? [['pontos' as any, tr('pts.programa')], ['importar' as any, tr('imp.titulo')]] : [])] as [typeof abaConfig, string][]).map(([k, l]) => (
                <button key={k} onClick={() => setAbaConfig(k)} style={{ padding: '9px 16px', border: 'none', borderBottom: abaConfig === k ? '2px solid var(--v2-amber-on)' : '2px solid transparent', background: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 13, color: abaConfig === k ? 'var(--v2-ink)' : 'var(--v2-ink3)', marginBottom: -1 }}>{l}</button>
              ))}
              <span style={{ width: 1, height: 20, background: 'var(--v2-rule)', margin: '0 6px' }} />
              {/* Atalhos para telas cheias. A Frota entra aqui no perfil turismo: é
                  cadastro de veículo e croqui, não trabalho do dia (pedido do dono). */}
              {([['clientes', tr('dash.clientes')], ['usuarios', tr('dash.colaboradores')], ['automacoes', tr('nav.automacoes')], ...(perfilTurismo ? [['frota', 'Frota'] as [string, string]] : [])] as [string, string][]).map(([k, l]) => (
                <button key={k} onClick={() => setAba(k as any)} title={tr('dash.abrir-tela', { tela: l })} style={{ padding: '9px 12px', border: 'none', background: 'none', cursor: 'pointer', fontWeight: 600, fontSize: 13, color: 'var(--v2-ink3)', display: 'inline-flex', alignItems: 'center', gap: 4, marginBottom: -1 }}>
                  {l} <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="var(--v2-ink3)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M7 17 17 7M9 7h8v8" /></svg>
                </button>
              ))}
            </div>

            {/* PROGRAMA DE PONTOS da paciente (pedido do dono em 22/11/2026; lib/pontos) — só na clínica. */}
            {(abaConfig as string) === 'pontos' && perfilClinica && (
            <div style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
              <h3 style={{ margin: '0 0 4px', fontSize: 15, color: 'var(--v2-ink)' }}>{tr('pts.programa')}</h3>
              <p style={{ margin: '0 0 14px', fontSize: 12.5, color: 'var(--v2-ink3)' }}>{tr('pts.programa-ajuda')}</p>
              <ProgramaPontosConfig />
            </div>
            )}

            {/* IMPORTAR DO SISTEMA ANTERIOR (pedido do dono em 22/11/2026; lib/importacao) — só na clínica. */}
            {(abaConfig as string) === 'importar' && perfilClinica && (
            <div style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
              <h3 style={{ margin: '0 0 10px', fontSize: 15, color: 'var(--v2-ink)' }}>{tr('imp.titulo')}</h3>
              <ImportarDados />
            </div>
            )}

            {abaConfig === 'operacional' && (
            <div style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
              <h3 style={{ margin: '0 0 4px', fontSize: 15, color: 'var(--v2-ink)' }}>{tr('dash.operacional')}</h3>
              <p style={{ margin: '0 0 14px', fontSize: 12.5, color: 'var(--v2-ink3)' }}>{tr('dash.prazos-padroes-dia-dia-antes-f')}</p>
              <OperacionalConfig />
            </div>
            )}

            {abaConfig === 'notificacoes' && (
            <div style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
              <h3 style={{ margin: '0 0 4px', fontSize: 15, color: 'var(--v2-ink)' }}>{tr('dash.notificacoes-sistema')}</h3>
              <p style={{ margin: '0 0 14px', fontSize: 12.5, color: 'var(--v2-ink3)' }}>Quais tipos o sistema envia. Desligar afeta todos; cada usuário ainda pode silenciar os seus em Minha Conta.</p>
              <NotificacoesConfig modo="admin" />
            </div>
            )}

            {abaConfig === 'permissoes' && (
            <div style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
              <h3 style={{ margin: '0 0 4px', fontSize: 15, color: 'var(--v2-ink)' }}>{tr('dash.permissoes-detalhadas')}</h3>
              <PermissoesGranular />
            </div>
            )}

            {abaConfig === 'regras' && (
              <div style={{ background: 'var(--v2-surface)', border: '1px solid var(--v2-rule)', borderRadius: 14, padding: 20 }}>
                <RegrasDoMes />
              </div>
            )}
            {abaConfig === 'onboarding' && (
              <div style={{ background: 'var(--v2-surface)', border: '1px solid var(--v2-rule)', borderRadius: 14, padding: 20 }}>
                {/* Veio do onboarding de um cliente? Volta garantida para o mesmo card (soma10-voltar-cliente). */}
                {voltarCliente && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 16, padding: '10px 14px', borderRadius: 12, background: 'var(--v2-amber-bg)', border: '1px solid var(--v2-amber)' }}>
                    <span style={{ flex: 1, fontSize: 13, color: 'var(--v2-ink)' }}>{tr('dash.veio-do-onboarding', { nome: voltarCliente.nome })}</span>
                    <button onClick={() => { try { sessionStorage.removeItem('soma10-voltar-cliente') } catch {}; router.push(voltarCliente.href) }} style={{ padding: '8px 14px', background: 'var(--v2-amber-on)', color: '#17150E', border: 0, borderRadius: 10, fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>{tr('dash.voltar-cliente')}</button>
                    <button onClick={() => { try { sessionStorage.removeItem('soma10-voltar-cliente') } catch {}; setVoltarCliente(null) }} style={{ background: 'none', border: 0, color: 'var(--v2-ink3)', fontSize: 12.5, cursor: 'pointer' }}>{tr('dash.ficar-aqui')}</button>
                  </div>
                )}
                <OnboardingConfig />
              </div>
            )}
            {abaConfig === 'sistema' && (
            <div style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
              <h3 style={{ margin: '0 0 4px', fontSize: 15, color: 'var(--v2-ink)' }}>{tr('dash.saude-sistema')}</h3>
              <p style={{ margin: '0 0 14px', fontSize: 12.5, color: 'var(--v2-ink3)' }}>{tr('dash.que-esta-ar-banco-integracoes')}</p>
              <SaudeSistema />
            </div>
            )}

            {abaConfig === 'geral' && (<>
            <div style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
              <h3 style={{ margin: '0 0 4px', fontSize: 15, color: 'var(--v2-ink)' }}>{tr('dash.perfil-instancia')}</h3>
              <p style={{ margin: '0 0 14px', fontSize: 12.5, color: 'var(--v2-ink3)' }}>{tr('dash.adapta-sistema-ao-tipo-negocio')}</p>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <select value={perfilInstancia || ''} onChange={async e => {
                  const novo = e.target.value || ''
                  if (novo === (perfilInstancia || '')) return
                  // TRAVA DE DUAS PORTAS. Este <select> reconfigura a instância inteira
                  // (menu, telas, cadastros, matriz de permissões) e mora no meio de
                  // opções corriqueiras — encostar nele sem querer já foi capaz de
                  // trocar o perfil de uma instância no ar. Sem estado local: negando
                  // qualquer uma das duas, o valor exibido volta sozinho (controlado).
                  const nome = (c: string) => PERFIS_INSTANCIA.find(p => p.chave === c)?.label || tr('dash.agencia-padrao')
                  const de = nome(perfilInstancia || ''), para = nome(novo)
                  const ok1 = await confirmar(
                    `O perfil define QUAIS TELAS a instância mostra — menu, cadastros e painel inicial mudam para toda a equipe, não só para você.\n\nDe: ${de}\nPara: ${para}`,
                    { titulo: tr('dash.tit-trocar-perfil'), okLabel: tr('dash.ok-continuar'), cancelLabel: tr('comum.cancelar') }
                  )
                  if (!ok1) return
                  const ok2 = await confirmar(
                    tr('dash.dlg-trocar-perfil-curto', { para }),
                    { titulo: tr('dash.tit-tem-certeza'), okLabel: `Sim, trocar para ${para}`, cancelLabel: `Não, manter ${de}`, perigo: true }
                  )
                  if (!ok2) return
                  const r = await fetch('/api/perfil-instancia', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ perfil: novo }) }).then(x => x.json()).catch(() => null)
                  if (r?.ok !== undefined ? r.ok : r) { setPerfilInstancia(novo || null); toast(tr('dash.perfil-alterado', { para }), 'sucesso') }
                  else toast(r?.error || tr('dash.falha-trocar-perfil'), 'erro')
                }} style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit', background: 'var(--v2-surface)', cursor: 'pointer' }}>
                  {/* Opções vindas do CATÁLOGO, nunca escritas à mão. Quando eram
                      fixas aqui, o perfil `cidadania` ficou de fora: o <select>
                      tinha value="cidadania" sem opção correspondente, o navegador
                      exibia a primeira ("Agência (padrão)") e a instância PARECIA
                      ser agência — pior, salvar o campo sem querer trocaria o
                      perfil de verdade. Perfil novo agora aparece sozinho. */}
                  <option value="">{tr('dash.agencia-padrao')}</option>
                  {PERFIS_INSTANCIA.map(p => <option key={p.chave} value={p.chave}>{p.label}</option>)}
                </select>
                <span style={{ fontSize: 11.5, color: 'var(--v2-ink3)' }}>{tr('dash.muda-so-experiencia-permissoes')}</span>
              </div>
            </div>
            <div style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
              <h3 style={{ margin: '0 0 4px', fontSize: 15, color: 'var(--v2-ink)' }}>{tr('dash.aparencia')}</h3>
              <p style={{ margin: '0 0 16px', fontSize: 12, color: 'var(--v2-ink3)' }}>{tr('dash.escolha-como-painel-exibido-vo')}</p>
              <div style={{ display: 'flex', gap: 10 }}>
                {(['claro', 'escuro'] as const).map(opcao => (
                  <button key={opcao} onClick={() => { if (tema !== opcao) alternarTema() }} style={{
                    flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                    padding: '14px 0', borderRadius: 12, cursor: 'pointer', fontWeight: 700, fontSize: 13,
                    border: tema === opcao ? '2px solid var(--v2-ink)' : '1.5px solid var(--v2-rule2)',
                    background: tema === opcao ? 'var(--v2-ink)' : 'var(--v2-surface)',
                    color: tema === opcao ? 'var(--v2-amber-on)' : 'var(--v2-ink3)',
                  }}>
                    {opcao === 'claro' ? <IconSun size={16} /> : <IconMoon size={16} />}
                    {opcao === 'claro' ? tr('dash.modo-claro') : tr('dash.modo-escuro')}
                  </button>
                ))}
              </div>
              <p style={{ margin: '12px 0 0', fontSize: 11, color: 'var(--v2-ink3)' }}>
                No modo escuro, as cores da interface são invertidas — fundo escuro e textos claros — enquanto fotos e vídeos continuam exibidos com as cores naturais.
              </p>
            </div>

            {/* Dados gerais da agência */}
            <div style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
              <h3 style={{ margin: '0 0 4px', fontSize: 15, color: 'var(--v2-ink)' }}>{tr('dash.dados-agencia')}</h3>
              <p style={{ margin: '0 0 16px', fontSize: 12, color: 'var(--v2-ink3)' }}>{tr('dash.informacoes-identidade-visual')}</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <input value={configAgencia.nomeAgencia || ''} onChange={e => setConfigAgencia(p => ({ ...p, nomeAgencia: e.target.value }))} placeholder={tr('dash.nome-agencia')}
                    style={{ flex: 1, minWidth: 200, padding: '10px 14px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }} />
                  <input value={configAgencia.emailContato || ''} onChange={e => setConfigAgencia(p => ({ ...p, emailContato: e.target.value }))} placeholder={tr('dash.mail-contato')} type="email"
                    style={{ flex: 1, minWidth: 200, padding: '10px 14px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit' }} />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                    <div style={{ width: 44, height: 44, borderRadius: 10, overflow: 'hidden', background: 'var(--v2-surface2)', border: '1.5px solid var(--v2-rule2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      {configAgencia.logo ? <img src={configAgencia.logo} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span style={{ fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('dash.logo')}</span>}
                    </div>
                    <span style={{ fontSize: 12, color: 'var(--v2-ink2)', textDecoration: 'underline' }}>{enviandoLogoAgencia ? tr('dash.enviando') : tr('dash.enviar-logo')}</span>
                    <input type="file" accept="image/*" style={{ display: 'none' }}
                      onChange={e => { if (e.target.files?.[0]) uploadLogoAgencia(e.target.files[0]); e.target.value = '' }} />
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--v2-ink2)' }}>
                    Cor primária
                    <input type="color" value={configAgencia.corPrimaria || '#ffc00f'} onChange={e => setConfigAgencia(p => ({ ...p, corPrimaria: e.target.value }))}
                      style={{ width: 36, height: 32, border: '1px solid var(--v2-rule)', borderRadius: 8, cursor: 'pointer', padding: 2 }} />
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--v2-ink2)' }}>
                    Cor secundária
                    <input type="color" value={configAgencia.corSecundaria || '#111111'} onChange={e => setConfigAgencia(p => ({ ...p, corSecundaria: e.target.value }))}
                      style={{ width: 36, height: 32, border: '1px solid var(--v2-rule)', borderRadius: 8, cursor: 'pointer', padding: 2 }} />
                  </label>
                  <button onClick={salvarConfigAgencia} disabled={salvandoConfig}
                    style={{ marginLeft: 'auto', padding: '10px 20px', background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 13, cursor: 'pointer', opacity: salvandoConfig ? 0.6 : 1 }}>
                    {salvandoConfig ? tr('dash.salvando') : tr('dash.salvar-alteracoes')}
                  </button>
                </div>
                {configMsg && (
                  <p style={{ margin: 0, fontSize: 12, color: configMsg.includes('sucesso') ? 'var(--v2-ok)' : 'var(--v2-hot)' }}>{configMsg}</p>
                )}
              </div>
            </div>

            {/* Créditos da IA (Anthropic) */}
            <div style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
              <h3 style={{ margin: '0 0 4px', fontSize: 15, color: 'var(--v2-ink)' }}>{tr('dash.creditos-ia-anthropic')}</h3>
              <p style={{ margin: '0 0 16px', fontSize: 12, color: 'var(--v2-ink3)' }}>
                Saldo estimado da API usada na geração de documentos. A Anthropic não informa o saldo real — cadastre aqui o valor atual (veja em console.anthropic.com) e o sistema desconta automaticamente a cada documento gerado, avisando só os ADMINs quando estiver acabando.
              </p>
              {saldoIA.saldo <= saldoIA.limite && (
                <div style={{ background: 'var(--v2-hot-bg)', border: '1px solid var(--v2-hot-bg)', borderRadius: 10, padding: '10px 14px', marginBottom: 14, fontSize: 13, color: 'var(--v2-hot)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <IconAlert size={16} /> Saldo estimado baixo (US$ {Number(saldoIA.saldo).toFixed(2)}). Adicione créditos e atualize o valor abaixo.
                </div>
              )}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-end' }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 6 }}>Saldo atual (US$)</label>
                  <input type="number" step="0.01" min="0" value={saldoIA.saldo}
                    onChange={e => setSaldoIA(s => ({ ...s, saldo: parseFloat(e.target.value) }))}
                    style={{ padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--v2-rule2)', fontSize: 13, width: 140, fontFamily: 'inherit' }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 6 }}>Avisar abaixo de (US$)</label>
                  <input type="number" step="0.01" min="0" value={saldoIA.limite}
                    onChange={e => setSaldoIA(s => ({ ...s, limite: parseFloat(e.target.value) }))}
                    style={{ padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--v2-rule2)', fontSize: 13, width: 140, fontFamily: 'inherit' }} />
                </div>
                <button onClick={salvarSaldoIA} disabled={salvandoSaldoIA}
                  style={{ padding: '10px 20px', background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 13, cursor: 'pointer', opacity: salvandoSaldoIA ? 0.6 : 1 }}>
                  {salvandoSaldoIA ? tr('dash.salvando') : tr('dash.salvar-saldo')}
                </button>
                {saldoIAMsg && <span style={{ fontSize: 12, color: saldoIAMsg.includes('Erro') ? 'var(--v2-hot)' : 'var(--v2-ok)', fontWeight: 600 }}>{saldoIAMsg}</span>}
              </div>
            </div>

            {/* Backup e segurança (admin) */}
            <div style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                <div>
                  <h3 style={{ margin: '0 0 4px', fontSize: 15, color: 'var(--v2-ink)' }}>{tr('dash.backup-dados')}</h3>
                  <p style={{ margin: 0, fontSize: 12, color: 'var(--v2-ink3)', lineHeight: 1.5 }}>{tr('dash.backup-ajuda')}</p>
                </div>
                <a href="/api/backup" title={tr('dash.baixa-json-todos-dados-cliente')}
                  style={{ flexShrink: 0, padding: '8px 14px', background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: 'pointer', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" /></svg>
                  Baixar backup agora
                </a>
              </div>
            </div>

            {/* Imagem de perfil dos clientes */}
            <div style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                <div>
                  <h3 style={{ margin: '0 0 4px', fontSize: 15, color: 'var(--v2-ink)' }}>{tr('dash.imagem-perfil-clientes')}</h3>
                  <p style={{ margin: '0 0 16px', fontSize: 12, color: 'var(--v2-ink3)' }}>{tr('dash.defina-foto-perfil-cada-client')}</p>
                </div>
                <button onClick={ressincronizarFotos} disabled={resyncFotos} title={tr('dash.rebusca-fotos-instagram-salva')}
                  style={{ flexShrink: 0, padding: '8px 14px', background: 'var(--v2-surface)', color: 'var(--v2-ink2)', border: '1px solid var(--v2-rule)', borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: resyncFotos ? 'default' : 'pointer' }}>
                  {resyncFotos ? 'Re-sincronizando...' : 'Re-sincronizar fotos do Instagram'}
                </button>
              </div>
              {clientes.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: 'var(--v2-ink3)' }}>{tr('dash.nenhum-cliente-cadastrado-aind')}</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {clientes.map(c => (
                    <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '10px 14px', background: 'var(--v2-surface2)', borderRadius: 10 }}>
                      <div style={{ width: 44, height: 44, borderRadius: '50%', overflow: 'hidden', background: 'var(--v2-surface2)', border: '1.5px solid var(--v2-rule2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontWeight: 800, color: 'var(--v2-ink3)', fontSize: 16 }}>
                        <AvatarCliente logo={c.logo} nome={c.nome} clienteId={c.id} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ margin: 0, fontWeight: 600, fontSize: 13, color: 'var(--v2-ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.nome}</p>
                        <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--v2-ink3)' }}>@{c.instagram?.replace(/^@/, '')}</p>
                      </div>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', background: 'var(--v2-ink)', color: 'var(--v2-surface)', borderRadius: 8, padding: '7px 14px', fontSize: 12, fontWeight: 600, flexShrink: 0, opacity: fotoClienteId === c.id ? 0.6 : 1 }}>
                        {fotoClienteId === c.id ? tr('dash.enviando') : (c.logo ? tr('dash.trocar-imagem') : tr('dash.enviar-imagem'))}
                        <input type="file" accept="image/*" style={{ display: 'none' }} disabled={fotoClienteId === c.id}
                          onChange={e => { if (e.target.files?.[0]) uploadFotoCliente(c.id, e.target.files[0]); e.target.value = '' }} />
                      </label>
                    </div>
                  ))}
                </div>
              )}
            </div>

            </>)}

            {abaConfig === 'integracoes' && (<>
            <div style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', marginBottom: 16 }}>
              <h3 style={{ margin: '0 0 4px', fontSize: 15, color: 'var(--v2-ink)' }}>WhatsApp (conexão){perfilTelefonia ? ' — por loja' : ''}</h3>
              <p style={{ margin: '0 0 16px', fontSize: 12, color: 'var(--v2-ink3)' }}>{perfilTelefonia ? tr('dash.whatsapp-por-loja') : tr('dash.whatsapp-qr-ajuda')}</p>
              {perfilTelefonia ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {lojasTel.length === 0 && <p style={{ fontSize: 12.5, color: 'var(--v2-amber)' }}>Cadastre as lojas em Produtos → Gerenciar lojas primeiro.</p>}
                  {lojasTel.map(l => {
                    const aberta = waLojaAberta === l.id
                    return (
                      <div key={l.id} style={{ border: '1px solid var(--v2-rule)', borderRadius: 12, overflow: 'hidden' }}>
                        <button onClick={() => setWaLojaAberta(aberta ? '' : l.id)} style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '12px 14px', background: aberta ? 'var(--v2-surface1)' : 'var(--v2-surface1)', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}>
                          <span style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--v2-ink)' }}>{l.nome}</span>
                          <span style={{ fontSize: 12, fontWeight: 700, color: l.evolutionInstance ? 'var(--v2-info)' : 'var(--v2-amber)' }}>{l.evolutionInstance ? tr(aberta ? 'dash.fechar-conexao' : 'dash.abrir-conexao') : tr('dash.defina-instancia')}</span>
                        </button>
                        {aberta && (
                          <div style={{ padding: 14, borderTop: '1px solid var(--v2-rule)' }}>
                            {l.evolutionInstance
                              ? <WhatsAppConexao instancia={l.evolutionInstance} />
                              : <p style={{ margin: 0, fontSize: 12, color: 'var(--v2-amber)' }}>Defina a “Instância WhatsApp” desta loja em Produtos → Gerenciar lojas para poder conectar.</p>}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              ) : <WhatsAppConexao />}
            </div>
            <div style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
              <h3 style={{ margin: '0 0 4px', fontSize: 15, color: 'var(--v2-ink)' }}>Integrações</h3>
              <p style={{ margin: '0 0 16px', fontSize: 12, color: 'var(--v2-ink3)' }}>Status das conexões usadas pelo sistema.</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', background: 'var(--v2-surface2)', borderRadius: 10 }}>
                  <div>
                    <p style={{ margin: 0, fontWeight: 600, fontSize: 13, color: 'var(--v2-ink)' }}>Meta (Facebook / Instagram)</p>
                    <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--v2-ink3)' }}>
                      {clientes.filter(c => c.metaConectado).length} de {clientes.length} cliente(s) com Instagram conectado
                    </p>
                  </div>
                  <button onClick={() => setAba('clientes')}
                    style={{ background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', borderRadius: 8, padding: '7px 14px', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                    Gerenciar conexões
                  </button>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', background: 'var(--v2-surface2)', borderRadius: 10 }}>
                  <div>
                    <p style={{ margin: 0, fontWeight: 600, fontSize: 13, color: 'var(--v2-ink)' }}>Armazenamento de mídia (Vercel Blob)</p>
                    <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--v2-ink3)' }}>Usado para upload direto de imagens e vídeos nos posts</p>
                  </div>
                  <span style={{ background: 'var(--v2-ok-bg)', color: 'var(--v2-ok)', borderRadius: 8, padding: '4px 12px', fontSize: 12, fontWeight: 700 }}>Ativo</span>
                </div>
              </div>
            </div>

            {/* Contas sociais conectadas */}
            <div style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 16 }}>
                <div>
                  <h3 style={{ margin: '0 0 4px', fontSize: 15, color: 'var(--v2-ink)' }}>{tr('dash.contas-sociais-conectadas')}</h3>
                  <p style={{ margin: 0, fontSize: 12, color: 'var(--v2-ink3)' }}>{tr('dash.perfis-facebook-instagram-vinc')}</p>
                </div>
                <button onClick={() => setConectarRedesCliente('')}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', borderRadius: 8, padding: '8px 14px', fontSize: 12, fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}>
                  <span style={{ fontSize: 15, lineHeight: 1 }}>+</span> Conectar redes
                </button>
              </div>

              {clientes.filter(c => c.metaConectado).length === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: 'var(--v2-ink3)' }}>{tr('dash.nenhuma-conta-conectada-ainda')}</p>
              ) : (
                <div style={{ border: '1px solid var(--v2-rule)', borderRadius: 12, overflowX: 'auto' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 44px', minWidth: 460, gap: 8, padding: '10px 14px', background: 'var(--v2-surface2)', fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                    <span>{tr('dash.conta-social')}</span><span>{tr('comum.status')}</span><span>{tr('comum.tipo')}</span><span></span>
                  </div>
                  {clientes.filter(c => c.metaConectado).flatMap(c => ([
                    ...(c.facebookPageId ? [{ c, rede: 'facebook' as const, label: c.nome, tipo: tr('dash.pagina-facebook'), sub: 'Facebook' }] : []),
                    ...((c.instagramConectado || c.instagramUserId || c.instagramUsername) ? [{ c, rede: 'instagram' as const, label: c.instagramUsername ? `@${c.instagramUsername}` : (c.instagram?.replace(/^@/, '') || c.nome), tipo: tr('dash.profissional'), sub: 'Instagram' }] : []),
                  ])).map((row, i) => (
                    <div key={row.c.id + row.rede} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 44px', minWidth: 460, gap: 8, alignItems: 'center', padding: '12px 14px', borderTop: '1px solid var(--v2-rule)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                        <span style={{ position: 'relative', width: 32, height: 32, borderRadius: '50%', overflow: 'hidden', background: 'var(--v2-surface2)', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, color: 'var(--v2-ink3)', fontSize: 13 }}>
                          <AvatarCliente logo={row.c.logo} nome={row.c.nome} />
                          <span style={{ position: 'absolute', bottom: -2, right: -2, width: 15, height: 15, borderRadius: '50%', background: row.rede === 'facebook' ? '#1877f2' : '#dc2743', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid var(--v2-surface)' }}>
                            <svg width="7" height="7" viewBox="0 0 24 24" fill="var(--v2-surface)">{row.rede === 'facebook'
                              ? <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
                              : <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8z"/>}</svg>
                          </span>
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: 'var(--v2-ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.label}</p>
                          <p style={{ margin: 0, fontSize: 11, color: 'var(--v2-ink3)' }}>{row.sub} · {row.c.nome}</p>
                        </div>
                      </div>
                      <span><span style={{ background: 'var(--v2-ok-bg)', color: 'var(--v2-ok)', borderRadius: 8, padding: '3px 10px', fontSize: 12, fontWeight: 600 }}>{tr('dash.conectado')}</span></span>
                      <span style={{ fontSize: 13, color: 'var(--v2-ink2)' }}>{row.tipo}</span>
                      {(row.rede === 'facebook' || !row.c.facebookPageId) ? (
                        <button onClick={async () => { if (await confirmar(tr('dash.dlg-desconectar-contas', { nome: row.c.nome }), { titulo: tr('dash.tit-desconectar-contas'), okLabel: tr('dash.ok-desconectar'), perigo: true })) desconectarInstagram(row.c.id) }} title={tr('dash.desconectar')}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--v2-hot)', padding: 4, display: 'flex', alignItems: 'center' }}><IconTrash size={15} /></button>
                      ) : <span />}
                    </div>
                  ))}
                </div>
              )}
            </div>

            </>)}

            {abaConfig === 'notificacoes' && (
            <div style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
              <h3 style={{ margin: '0 0 4px', fontSize: 15, color: 'var(--v2-ink)' }}>{tr('dash.notificacoes-por-mail')}</h3>
              <p style={{ margin: '0 0 16px', fontSize: 12, color: 'var(--v2-ink3)' }}>
                Envio automático de e-mails (ex: ao gerar link de aprovação) usa um servidor SMTP configurado nas variáveis de ambiente da Vercel.
              </p>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', background: 'var(--v2-surface2)', borderRadius: 10 }}>
                <div>
                  <p style={{ margin: 0, fontWeight: 600, fontSize: 13, color: 'var(--v2-ink)' }}>{tr('dash.servidor-smtp')}</p>
                  <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--v2-ink3)' }}>{tr('dash.alterar-host-usuario-ou-senha')}</p>
                </div>
                <span style={{ background: 'var(--v2-ok-bg)', color: 'var(--v2-ok)', borderRadius: 8, padding: '4px 12px', fontSize: 12, fontWeight: 700 }}>{tr('dash.configurado')}</span>
              </div>
            </div>
            )}
          </div>
        )}
        </div>
      </div>

      {/* Modal: resumo semanal do cliente */}
      {resumoCliente && (
        <div onClick={fecharFora(() => setResumoCliente(null), { perguntar: false })} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: 20 }}>
          <div onClick={e => e.stopPropagation()} className="soma10-no-invert" style={{ background: 'var(--v2-surface)', borderRadius: 16, width: '100%', maxWidth: 540, maxHeight: '90vh', overflowY: 'auto', padding: 22 }}>
            <h3 style={{ margin: '0 0 4px', fontSize: 16, color: 'var(--v2-ink)' }}>{tr('dash.resumo-semana')}</h3>
            <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--v2-ink3)' }}>{clientes.find(c => c.id === resumoCliente)?.nome}</p>
            {resumoCarregando ? <p style={{ color: 'var(--v2-ink3)' }}>{tr('dash.gerando')}</p> : (
              <>
                {resumoInfo && <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--v2-ink2)' }}>✅ {resumoInfo.publicados} publicados · ⏳ {resumoInfo.aguardando} aguardando · 📅 {resumoInfo.proximos} próximos</p>}
                {/* Predefinicoes (templates): aplica saudacao/fechamento personalizados */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                  <select value={resumoTemplateId} onChange={e => aplicarTemplateResumo(e.target.value)} style={{ flex: 1, padding: '9px 12px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 12.5, fontFamily: 'inherit', background: 'var(--v2-surface)' }}>
                    <option value="">{tr('dash.texto-padrao')}</option>
                    {resumoTemplates.map(t => <option key={t.id} value={t.id}>{t.nome}</option>)}
                  </select>
                  {(role === 'admin' || role === 'gerente') && (
                    <button onClick={() => setGerirPresets(v => !v)} style={{ flexShrink: 0, padding: '9px 14px', background: gerirPresets ? 'var(--v2-ink)' : 'var(--v2-surface1)', color: gerirPresets ? 'var(--v2-surface)' : 'var(--v2-ink2)', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>{tr('dash.predefinicoes')}</button>
                  )}
                </div>
                {gerirPresets && (role === 'admin' || role === 'gerente') && (
                  <div style={{ marginBottom: 12, padding: 14, background: 'var(--v2-surface1)', border: '1px solid var(--v2-rule)', borderRadius: 12 }}>
                    <p style={{ margin: '0 0 8px', fontSize: 11.5, color: 'var(--v2-ink3)' }}>{tr('dash.resumo-modelo-ajuda', { cliente: '{cliente}', periodo: '{periodo}' })}</p>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {resumoTemplates.map((t, i) => (
                        <div key={t.id} style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 10, background: 'var(--v2-surface)', border: '1px solid var(--v2-rule)', borderRadius: 10 }}>
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                            <input value={t.nome} onChange={e => setResumoTemplates(arr => arr.map((x, j) => j === i ? { ...x, nome: e.target.value } : x))} placeholder={tr('dash.nome-predefinicao')} style={{ flex: 1, padding: '7px 10px', borderRadius: 8, border: '1.5px solid var(--v2-rule)', fontSize: 12.5, fontWeight: 700, fontFamily: 'inherit', boxSizing: 'border-box' }} />
                            <button onClick={() => setResumoTemplates(arr => arr.filter((_, j) => j !== i))} title={tr('comum.remover')} style={{ flexShrink: 0, padding: '6px 10px', background: 'var(--v2-surface)', color: 'var(--v2-hot)', border: '1px solid var(--v2-hot-bg)', borderRadius: 8, fontWeight: 700, fontSize: 11.5, cursor: 'pointer' }}>{tr('comum.remover')}</button>
                          </div>
                          <textarea lang="pt-BR" value={t.intro} onChange={e => setResumoTemplates(arr => arr.map((x, j) => j === i ? { ...x, intro: e.target.value } : x))} placeholder="Saudação (ex: Oi {cliente}! Aqui está seu resumo de {periodo})" style={{ width: '100%', minHeight: 46, padding: '8px 10px', borderRadius: 8, border: '1.5px solid var(--v2-rule)', fontSize: 12.5, fontFamily: 'inherit', boxSizing: 'border-box', resize: 'vertical' }} />
                          <textarea lang="pt-BR" value={t.fechamento} onChange={e => setResumoTemplates(arr => arr.map((x, j) => j === i ? { ...x, fechamento: e.target.value } : x))} placeholder={tr('dash.fechamento-ex-qualquer-duvida')} style={{ width: '100%', minHeight: 40, padding: '8px 10px', borderRadius: 8, border: '1.5px solid var(--v2-rule)', fontSize: 12.5, fontFamily: 'inherit', boxSizing: 'border-box', resize: 'vertical' }} />
                        </div>
                      ))}
                    </div>
                    <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                      <button onClick={() => setResumoTemplates(arr => [...arr, { id: (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now())), nome: tr('dash.nova-predefinicao'), intro: '', fechamento: '' }])} style={{ padding: '8px 14px', background: 'var(--v2-surface)', color: 'var(--v2-ink2)', border: '1px solid var(--v2-rule)', borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>{tr('dash.adicionar-2')}</button>
                      <button onClick={salvarPresetsResumo} disabled={salvandoPresets} style={{ padding: '8px 16px', background: 'var(--v2-amber-on)', color: '#17150E', border: 'none', borderRadius: 8, fontWeight: 800, fontSize: 12, cursor: salvandoPresets ? 'not-allowed' : 'pointer' }}>{salvandoPresets ? tr('dash.salvando') : tr('dash.salvar-predefinicoes')}</button>
                    </div>
                  </div>
                )}
                <textarea lang="pt-BR" value={resumoTexto} onChange={e => setResumoTexto(e.target.value)} style={{ width: '100%', minHeight: 180, padding: '12px 14px', borderRadius: 12, border: '1.5px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box', resize: 'vertical', lineHeight: 1.5 }} />
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                  <a href={`https://wa.me/?text=${encodeURIComponent(resumoTexto)}`} target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '10px 16px', background: '#25D366', color: 'var(--v2-surface)', borderRadius: 10, fontWeight: 800, fontSize: 13, textDecoration: 'none' }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15l-1.4 5 5.2-1.4A10 10 0 1 0 12 2z" /></svg> Abrir no WhatsApp
                  </a>
                  {(resumoInfo?.aguardando || 0) > 0 && (
                    <a href={`https://wa.me/?text=${encodeURIComponent(`Olá! Você tem ${resumoInfo!.aguardando} conteúdo(s) aguardando a sua aprovação. Acesse o portal para aprovar: ${typeof window !== 'undefined' ? window.location.origin : ''}/login`)}`} target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '10px 16px', background: '#0ea5e9', color: 'var(--v2-surface)', borderRadius: 10, fontWeight: 800, fontSize: 13, textDecoration: 'none' }}>Cobrar aprovação ({resumoInfo!.aguardando})</a>
                  )}
                  <button onClick={() => { navigator.clipboard?.writeText(resumoTexto); setResumoMsg(tr('dash.copiado')) }} style={{ padding: '10px 16px', background: 'var(--v2-surface1)', color: 'var(--v2-ink)', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>{tr('dash.copiar')}</button>
                  <button onClick={enviarResumoEmail} disabled={enviandoResumo || !resumoInfo?.emailCliente} title={resumoInfo?.emailCliente ? `Enviar para ${resumoInfo.emailCliente}` : 'Cliente sem e-mail cadastrado'} style={{ padding: '10px 16px', background: resumoInfo?.emailCliente ? 'var(--v2-ink)' : 'var(--v2-surface2)', color: resumoInfo?.emailCliente ? 'var(--v2-surface)' : 'var(--v2-ink3)', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: resumoInfo?.emailCliente ? 'pointer' : 'not-allowed' }}>{enviandoResumo ? tr('dash.enviando') : 'Enviar por e-mail'}</button>
                  <button onClick={() => setResumoCliente(null)} style={{ marginLeft: 'auto', padding: '10px 16px', background: 'var(--v2-surface)', color: 'var(--v2-ink2)', border: '1.5px solid var(--v2-rule)', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>{tr('comum.fechar')}</button>
                </div>
                {resumoMsg && <p style={{ margin: '10px 0 0', fontSize: 12.5, color: resumoMsg.includes('Falha') || resumoMsg.includes('Não') ? 'var(--v2-hot)' : 'var(--v2-ok)', fontWeight: 600 }}>{resumoMsg}</p>}
              </>
            )}
          </div>
        </div>
      )}

      {relatorioEditor && <RelatorioMensalEditor cliente={relatorioEditor.cliente} inicial={relatorioEditor.modelo} onClose={() => setRelatorioEditor(null)} />}

      {/* Barra flutuante global de upload de imagem/logo/documento */}
      {progImagem !== null && (
        <div style={{ position: 'fixed', right: 20, bottom: 20, width: 280, background: 'var(--v2-surface)', borderRadius: 12, boxShadow: '0 10px 30px rgba(0,0,0,0.18)', padding: 14, zIndex: 3000 }} className="soma10-no-invert">
          <UploadProgress valor={progImagem} rotulo="Enviando arquivo..." />
        </div>
      )}
    </div>
  )
}
