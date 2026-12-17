'use client'
import { instantePassado } from '@/lib/calendarioPosts'
import { anexosParaCriativo } from '@/lib/producaoVinculo'
import { opcoesEtapas, separarValor, juntarValor, opcaoDoValorAtual, type MarcoOpcao } from '@/lib/etapaPlaybook'
import { pendenciasDoPost, pendenciasDaAcao, frasePendencias, minimoDatetimeLocal } from '@/lib/composerPendencias'
import { videoViraCapaNoFacebook } from '@/lib/carrosselFacebook'
import { tituloDoPost, conferirFormato, conferirAgendaYouTube, formatoDaMidia, CATEGORIAS_YOUTUBE, CATEGORIA_PADRAO, LIMITE_DESCRICAO, type FormatoYouTube, type VisibilidadeYouTube, type MidiaVideo } from '@/lib/youtubePost'
import { useT } from '@/app/components/Idioma'
import { useRef, useState, useEffect } from 'react'
import { upload } from '@vercel/blob/client'
import { v4 as uuid } from 'uuid'
import { confirmar } from '@/lib/toast'
import DriveButton from './DriveButton'
import AvatarCliente from './AvatarCliente'
import SeletorDataAgenda from './SeletorDataAgenda'
import { useIsMobile } from '@/lib/useIsMobile'
import { type ContaPublica } from '@/lib/contasSociais'
import { MAX_COLAB } from '@/lib/colab'
import { comprimirImagem } from '@/lib/midiaPost'
import { avisoVideoPesado, duracaoDoVideoLocal } from '@/lib/videoPesado'

type Cliente = { id: string; nome: string; instagram: string; logo?: string; contas?: ContaPublica[]; [k: string]: any }
type Midia = { url: string; tipo: 'imagem' | 'video'; capa?: string }
type EmEnvio = { id: string; nome: string; progresso: number }

export type ComposerValue = {
  clienteId: string
  marcoId?: string
  subetapaId?: string
  legenda: string
  imagens: string[]
  anexosTarefa?: { nome: string; url: string; tipo: string }[] // espelho dos anexos da tarefa de produção (lib/producaoVinculo)
  dataAgendada: string
  formato: 'feed' | 'reel' | 'story'
  colaboradores: string[]
  capasVideo: Record<string, string>
  redes: ('instagram' | 'facebook' | 'youtube')[]
  // YouTube: título próprio (lá o título é o que aparece na busca). Vazio = headline da pauta.
  youtubeTitulo?: string
  // Demais configurações do YouTube (lib/youtubePost). Vazio = padrão.
  youtubeDescricao?: string
  youtubeTags?: string[]
  youtubeFormato?: FormatoYouTube
  youtubeVisibilidade?: VisibilidadeYouTube
  youtubePublicarEm?: string // ISO; a tela converte para datetime-local e de volta
  youtubeCategoria?: string
  youtubeInfantil?: boolean
  youtubeMiniatura?: boolean
  contaIds?: string[] // perfis de destino (cliente com mais de um). Vazio = principal.
  acao?: 'publicar' | 'agendar' | 'rascunho' | 'salvar' | 'aprovacao'
}

type PerfilColab = { username: string; nome: string; foto: string; seguidores: number | null }

const FORMATOS: { key: ComposerValue['formato']; label: string }[] = [
  { key: 'feed', label: 'Feed' },
  { key: 'reel', label: 'Reel' },
  { key: 'story', label: 'Story' },
]

export default function PostComposer({
  clientes,
  valorInicial,
  onSubmit,
  onSalvarRascunho,
  aoMudar,
  enviando,
  salvandoRascunho,
  textoBotao = 'Salvar',
  travarCliente = false,
  modoEdicao = false,
}: {
  clientes: Cliente[]
  valorInicial?: Partial<ComposerValue>
  onSubmit: (valor: ComposerValue) => void
  onSalvarRascunho?: (valor: ComposerValue) => void
  // Espelha o que está na tela AGORA. Quem hospeda o compositor usa isto para
  // salvar sozinho ao fechar — trabalho começado não se perde por um clique no
  // "Voltar". Só reporta; não salva nada por conta própria.
  aoMudar?: (valor: ComposerValue) => void
  enviando?: boolean
  salvandoRascunho?: boolean
  textoBotao?: string
  travarCliente?: boolean
  modoEdicao?: boolean
}) {
  const tr = useT()
  const [clienteId, setClienteId] = useState(valorInicial?.clienteId || '')
  const mobile = useIsMobile()
  const [marcoId, setMarcoId] = useState(valorInicial?.marcoId || '')
  const [subetapaId, setSubetapaId] = useState((valorInicial as any)?.subetapaId || '')
  const [marcos, setMarcos] = useState<MarcoOpcao[]>([])
  const etapaRef = useRef<HTMLSelectElement>(null)
  useEffect(() => {
    if (!clienteId) { setMarcos([]); return }
    fetch(`/api/playbook?clienteId=${clienteId}`).then(r => r.json()).then(d => setMarcos(Array.isArray(d) ? d : [])).catch(() => {})
  }, [clienteId])
  const [legenda, setLegenda] = useState(valorInicial?.legenda || '')
  const [midias, setMidias] = useState<Midia[]>(
    (valorInicial?.imagens || []).map(url => ({
      url,
      tipo: /\.(mp4|mov)(\?|$)/i.test(url) ? 'video' as const : 'imagem' as const,
      capa: valorInicial?.capasVideo?.[url],
    }))
  )
  const [enviandoCapa, setEnviandoCapa] = useState<number | null>(null)
  const [frameModal, setFrameModal] = useState<{ idx: number; url: string } | null>(null)
  const [capturandoFrame, setCapturandoFrame] = useState(false)
  const videoFrameRef = useRef<HTMLVideoElement>(null)

  async function capturarFrameDoVideo() {
    if (!frameModal) return
    const video = videoFrameRef.current
    if (!video) return
    setErroUpload('')
    // Precisa de um frame decodificado: o usuário deve dar play e pausar antes
    if (!video.videoWidth || video.readyState < 2) {
      setErroUpload('Dê play e pause no momento desejado do vídeo antes de capturar o frame.')
      return
    }
    setCapturandoFrame(true)
    try {
      const canvas = document.createElement('canvas')
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('canvas')
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      let blob: Blob | null = null
      try {
        blob = await new Promise((res, rej) => canvas.toBlob(b => b ? res(b) : rej(new Error('frame')), 'image/jpeg', 0.9))
      } catch {
        // canvas "contaminado" por CORS — não é possível extrair a imagem
        throw new Error('Este vídeo não permite captura automática (restrição de origem). Envie uma capa manualmente em "Capa".')
      }
      const file = new File([blob], `frame-${uuid()}.jpg`, { type: 'image/jpeg' })
      const up = await upload(`midia/capa-${uuid()}.jpg`, file, { access: 'public', handleUploadUrl: '/api/upload', contentType: 'image/jpeg', clientPayload: 'image/jpeg' })
      const idx = frameModal.idx
      setMidias(m => m.map((mid, i) => i === idx ? { ...mid, capa: up.url } : mid))
      setFrameModal(null)
    } catch (e: any) {
      // Mantém o modal aberto para o usuário tentar de novo
      setErroUpload(e?.message || 'Não foi possível capturar o frame deste vídeo. Tente enviar uma capa manualmente.')
    } finally {
      setCapturandoFrame(false)
    }
  }
  const [redes, setRedes] = useState<('instagram' | 'facebook' | 'youtube')[]>(valorInicial?.redes || ['instagram', 'facebook'])
  const [youtubeTitulo, setYoutubeTitulo] = useState(valorInicial?.youtubeTitulo || '')
  const [ytDescricao, setYtDescricao] = useState(valorInicial?.youtubeDescricao || '')
  const [ytTags, setYtTags] = useState((valorInicial?.youtubeTags || []).join(', '))
  const [ytFormato, setYtFormato] = useState<FormatoYouTube>(valorInicial?.youtubeFormato || 'video')
  const [ytVisibilidade, setYtVisibilidade] = useState<VisibilidadeYouTube>(valorInicial?.youtubeVisibilidade || 'public')
  const [ytDataPropria, setYtDataPropria] = useState(!!valorInicial?.youtubePublicarEm)
  // O post guarda ISO; o campo da tela é datetime-local (fuso de quem usa).
  const [ytPublicarEm, setYtPublicarEm] = useState(() => {
    const d = valorInicial?.youtubePublicarEm ? new Date(valorInicial.youtubePublicarEm) : null
    return d && !isNaN(d.getTime()) ? minimoDatetimeLocal(d) : ''
  })
  const [ytCategoria, setYtCategoria] = useState(valorInicial?.youtubeCategoria || CATEGORIA_PADRAO)
  const [ytInfantil, setYtInfantil] = useState(!!valorInicial?.youtubeInfantil)
  const [ytMiniatura, setYtMiniatura] = useState(valorInicial?.youtubeMiniatura !== false)
  // Medidas do vídeo (duração e orientação), lidas do próprio arquivo no navegador, para
  // conferir se o que foi marcado (Short/Vídeo) é o que o YouTube vai fazer.
  const [ytMedida, setYtMedida] = useState<MidiaVideo | null>(null)
  const [modoAgendar, setModoAgendar] = useState(false)

  function alternarRede(rede: 'instagram' | 'facebook' | 'youtube') {
    setRedes(atual => atual.includes(rede) ? atual.filter(r => r !== rede) : [...atual, rede])
  }

  // Perfis do cliente atual (forma pública do GET: flags, sem token). Só vira
  // escolha quando há MAIS DE UM — cliente com um perfil só (a maioria) não vê
  // nada disso e o post não carrega contaIds.
  const clienteAtual = clientes.find(c => c.id === clienteId)
  const contas: ContaPublica[] = clienteAtual?.contas || []
  const multiPerfil = contas.length > 1
  const [contaIds, setContaIds] = useState<string[]>(valorInicial?.contaIds || [])
  // Ao entrar num cliente multi-perfil sem escolha prévia, marca todos por
  // padrão — o comportamento antigo era "vai para a conta do cliente".
  useEffect(() => {
    if (!multiPerfil) { setContaIds([]); return }
    setContaIds(prev => {
      const validos = prev.filter(id => contas.some(c => c.id === id))
      return validos.length ? validos : contas.map(c => c.id)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clienteId, contas.length])
  function alternarConta(id: string) {
    setContaIds(atual => atual.includes(id) ? atual.filter(c => c !== id) : [...atual, id])
  }
  const [dataAgendada, setDataAgendada] = useState(valorInicial?.dataAgendada || '')
  const [abaMobile, setAbaMobile] = useState<'editar' | 'previa'>('editar') // celular: o formulário e a prévia em abas
  const [vendoCalendario, setVendoCalendario] = useState(false) // Mudança 1 (21/11): o mês do cliente com o que já está programado
  const [formato, setFormato] = useState<ComposerValue['formato']>(valorInicial?.formato || 'feed')
  const [previewIdx, setPreviewIdx] = useState(0) // lamina atual no preview (estilo Instagram)
  const [colaboradores, setColaboradores] = useState<string[]>(valorInicial?.colaboradores || [])
  const [colabBusca, setColabBusca] = useState('')
  const [colabResultado, setColabResultado] = useState<PerfilColab | null>(null)
  const [colabBuscando, setColabBuscando] = useState(false)
  const [colabErro, setColabErro] = useState('')
  const colabTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [arrastando, setArrastando] = useState(false)
  const [emEnvio, setEmEnvio] = useState<EmEnvio[]>([])
  const [erroUpload, setErroUpload] = useState('')
  const [avisoVideo, setAvisoVideo] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const cliente = clientes.find(c => c.id === clienteId)

  // Compressão: lib/midiaPost.comprimirImagem (a mesma da subida em massa).

  async function enviarArquivos(arquivos: FileList | File[]) {
    setErroUpload('')
    setAvisoVideo('')
    // Ordena pelos numeros das laminas no nome (1, 2, 3... 10) — ordenacao natural,
    // para o carrossel seguir a numeracao dos arquivos independente da ordem de selecao.
    const ordenados = Array.from(arquivos).sort((a, b) => a.name.localeCompare(b.name, 'pt', { numeric: true, sensitivity: 'base' }))
    for (const original of ordenados) {
      // Verifica tamanho antes de tentar upload (limite: 200MB)
      if (original.size > 500 * 1024 * 1024) {
        setErroUpload(`O arquivo "${original.name}" tem ${(original.size / 1024 / 1024).toFixed(0)}MB e excede o limite de 500MB. Reduza o tamanho ou comprima o video antes de enviar.`)
        continue
      }
      // Vídeo pesado trava no celular do cliente (caso Eskimó 11/12): avisa e deixa subir.
      if (original.type.startsWith('video/')) {
        const aviso = avisoVideoPesado(original.name, original.size, await duracaoDoVideoLocal(original))
        if (aviso) setAvisoVideo(aviso)
      }
      const arquivo = await comprimirImagem(original)
      const id = uuid()
      const ext = arquivo.name.split('.').pop() || 'bin'
      setEmEnvio(lista => [...lista, { id, nome: arquivo.name, progresso: 0 }])
      try {
        const blob = await upload(`midia/${id}.${ext}`, arquivo, {
          access: 'public',
          handleUploadUrl: '/api/upload',
          contentType: arquivo.type,
          clientPayload: arquivo.type,
          onUploadProgress: ({ percentage }) => {
            setEmEnvio(lista => lista.map(e => e.id === id ? { ...e, progresso: percentage } : e))
          },
        })
        setMidias(m => [...m, { url: blob.url, tipo: arquivo.type.startsWith('video') ? 'video' : 'imagem' }])
      } catch (err: any) {
        setErroUpload(err?.message || 'Erro ao enviar arquivo. Tente novamente.')
        // (capa de vídeo é tratada em enviarCapa)
      } finally {
        setEmEnvio(lista => lista.filter(e => e.id !== id))
      }
    }
  }

  function removerMidia(idx: number) {
    setMidias(m => m.filter((_, i) => i !== idx))
  }

  // Reordenar mídias do carrossel (arrastar e soltar)
  const [dragMidia, setDragMidia] = useState<number | null>(null)
  const [overMidia, setOverMidia] = useState<number | null>(null)
  function moverMidia(de: number, para: number) {
    if (de === para || de < 0 || para < 0) return
    setMidias(arr => {
      const novo = [...arr]
      const [item] = novo.splice(de, 1)
      novo.splice(para, 0, item)
      return novo
    })
  }

  // Envia uma imagem de capa (thumbnail) para um vídeo específico
  async function enviarCapa(idx: number, arquivoOriginal: File) {
    setEnviandoCapa(idx)
    try {
      const arquivo = await comprimirImagem(arquivoOriginal)
      const ext = arquivo.name.split('.').pop() || 'jpg'
      const blob = await upload(`midia/capa-${uuid()}.${ext}`, arquivo, {
        access: 'public',
        handleUploadUrl: '/api/upload',
        contentType: arquivo.type,
        clientPayload: arquivo.type,
      })
      setMidias(m => m.map((mid, i) => i === idx ? { ...mid, capa: blob.url } : mid))
    } catch (err: any) {
      setErroUpload(err?.message || 'Erro ao enviar a capa. Tente novamente.')
    } finally {
      setEnviandoCapa(null)
    }
  }

  function montarCapasVideo(): Record<string, string> {
    const mapa: Record<string, string> = {}
    for (const m of midias) if (m.tipo === 'video' && m.capa) mapa[m.url] = m.capa
    return mapa
  }

  function buscarColab(termo: string) {
    setColabBusca(termo)
    setColabResultado(null)
    setColabErro('')
    if (colabTimer.current) clearTimeout(colabTimer.current)
    const limpo = termo.trim().replace(/^@/, '')
    if (limpo.length < 2) { setColabBuscando(false); return }
    if (!clienteId) { setColabBuscando(false); setColabErro('Selecione um cliente primeiro para buscar perfis.'); return }
    setColabBuscando(true)
    colabTimer.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/colab?clienteId=${encodeURIComponent(clienteId)}&username=${encodeURIComponent(limpo)}`)
        const data = await res.json()
        if (data.encontrado) {
          setColabResultado(data.perfil)
          setColabErro('')
        } else {
          setColabResultado(null)
          setColabErro(data.error || 'Perfil não encontrado.')
        }
      } catch {
        setColabErro('Erro ao buscar perfil. Tente novamente.')
      } finally {
        setColabBuscando(false)
      }
    }, 450)
  }

  function adicionarColab(username: string) {
    const limpo = username.trim().replace(/^@/, '')
    if (!limpo) return
    setColaboradores(lista => {
      if (lista.length >= MAX_COLAB || lista.some(c => c.toLowerCase() === limpo.toLowerCase())) return lista
      return [...lista, limpo]
    })
    setColabBusca('')
    setColabResultado(null)
    setColabErro('')
  }

  function removerColab(username: string) {
    setColaboradores(lista => lista.filter(c => c !== username))
  }

  function onColabKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (colabResultado) adicionarColab(colabResultado.username)
      else {
        const limpo = colabBusca.trim().replace(/^@/, '')
        if (/^[A-Za-z0-9._]{1,30}$/.test(limpo)) adicionarColab(limpo)
      }
    }
  }

  const videosSemCapa = midias.filter(m => m.tipo === 'video' && !m.capa).length
  // Story no IG nao usa legenda, capa nem collab — o backend ja ignora (lib/publicar.ts).
  const ehStory = formato === 'story'
  // O texto fica no estado (voltar para Feed/Reel o devolve), mas Story não grava legenda.
  const legendaGravada = ehStory ? '' : legenda

  // Redes independentes (dono, 27/09): o que é do Instagram/Facebook (formato Feed/Reel/Story,
  // collab, capa e legenda obrigatórias) só aparece e só trava quando uma delas está marcada.
  const temMeta = redes.includes('instagram') || redes.includes('facebook')
  const temYouTube = redes.includes('youtube')
  const soYouTube = temYouTube && !temMeta
  const clienteSemCanal = temYouTube && !!clienteAtual && !(clienteAtual.contas || []).some(c => c.temYoutube)

  // Lê duração e orientação do (primeiro) vídeo direto no navegador — só os metadados, sem
  // baixar o arquivo inteiro.
  const urlVideo = midias.find(m => m.tipo === 'video')?.url || ''
  useEffect(() => {
    setYtMedida(null)
    if (!urlVideo || !temYouTube) return
    const v = document.createElement('video')
    v.preload = 'metadata'
    v.muted = true
    const ok = () => setYtMedida({ url: urlVideo, duracaoS: isFinite(v.duration) ? v.duration : undefined, largura: v.videoWidth || undefined, altura: v.videoHeight || undefined })
    v.addEventListener('loadedmetadata', ok)
    v.src = urlVideo
    return () => { v.removeEventListener('loadedmetadata', ok); v.removeAttribute('src'); v.load() }
  }, [urlVideo, temYouTube])
  // Vídeo novo com cara de Short e ninguém escolheu ainda: já marca Short.
  const [ytFormatoTocado, setYtFormatoTocado] = useState(!!valorInicial?.youtubeFormato)
  useEffect(() => {
    if (!ytFormatoTocado && ytMedida) setYtFormato(formatoDaMidia(ytMedida))
  }, [ytMedida, ytFormatoTocado])
  const avisoFormatoYt = conferirFormato(ytFormato, ytMedida)
  const ytPublicarEmEfetivo = ytDataPropria && ytVisibilidade === 'public' ? ytPublicarEm : ''
  const avisoAgendaYt = temYouTube && ytPublicarEmEfetivo ? conferirAgendaYouTube(ytPublicarEmEfetivo, dataAgendada || undefined) : null

  // Configuração do YouTube que vai junto com o post. Sem YouTube marcado, não manda nada
  // (a configuração salva continua no post, caso a rede volte a ser marcada depois).
  function configYouTube(): Partial<ComposerValue> {
    if (!temYouTube) return {}
    return {
      youtubeTitulo: youtubeTitulo.trim(),
      youtubeDescricao: ytDescricao.trim(),
      youtubeTags: ytTags.split(',').map(t => t.trim().replace(/^#/, '')).filter(Boolean),
      youtubeFormato: ytFormato,
      youtubeVisibilidade: ytVisibilidade,
      // Vai em ISO (absoluto): o servidor roda em outro fuso. Vazio = "junto com o post".
      youtubePublicarEm: ytPublicarEmEfetivo ? new Date(ytPublicarEmEfetivo).toISOString() : '',
      youtubeCategoria: ytCategoria,
      youtubeInfantil: ytInfantil,
      youtubeMiniatura: ytMiniatura,
    }
  }

  // Reporta o estado atual a cada mudança (ver prop `aoMudar`).
  useEffect(() => {
    aoMudar?.({ clienteId, marcoId, subetapaId, legenda: legendaGravada, imagens: midias.map(m => m.url), dataAgendada, formato, colaboradores, capasVideo: montarCapasVideo(), redes, ...configYouTube(), ...(multiPerfil ? { contaIds } : {}) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clienteId, marcoId, subetapaId, legenda, midias, dataAgendada, formato, colaboradores, redes, contaIds, multiPerfil, youtubeTitulo, ytDescricao, ytTags, ytFormato, ytVisibilidade, ytDataPropria, ytPublicarEm, ytCategoria, ytInfantil, ytMiniatura])

  async function submeter(acao: ComposerValue['acao']) {
    // Capa é obrigatória para vídeos ao publicar ou agendar (rascunho pode salvar sem) —
    // exigência do Instagram/Facebook; post só de YouTube não precisa.
    if ((acao === 'publicar' || acao === 'agendar') && temMeta && !ehStory && videosSemCapa > 0) {
      setErroUpload(`Defina uma capa para ${videosSemCapa > 1 ? 'cada vídeo' : 'o vídeo'} (botão "Frame" ou "Capa") antes de publicar ou agendar.`)
      return
    }
    // Post que já existe pode trocar data e salvar/agendar sem etapa (lib/composerPendencias.pendenciasDaAcao).
    if (clienteId && !marcoId && (!modoEdicao || acao === 'aprovacao')) {
      setErroUpload('Vincule o post a uma etapa do Playbook do cliente antes de continuar.')
      return
    }
    // TRAVA DE SEGURANCA: se ha um horario FUTURO definido e o usuario clicou "Publicar agora",
    // confirma antes — evita postar imediatamente algo que deveria ser agendado.
    if (acao === 'publicar' && dataAgendada) {
      const dt = new Date(dataAgendada)
      if (!isNaN(dt.getTime()) && dt.getTime() > Date.now() + 60000) {
        const ok = await confirmar(
          `Você definiu o horário ${dt.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}. "Publicar agora" vai postar IMEDIATAMENTE, ignorando esse horário. Para publicar no horário definido, use "Agendar". Deseja mesmo publicar AGORA?`,
          { titulo: 'Publicar agora?', okLabel: 'Publicar agora', perigo: true }
        )
        if (!ok) return
      }
    }
    // Agendar com horário que já passou publica no minuto seguinte (P3, 03/12): pergunta antes,
    // com o mesmo texto do "Programar novamente". O "+" do Calendário em hoje vem com 09:00.
    if (acao === 'agendar' && dataAgendada && instantePassado(dataAgendada)) {
      const ok = await confirmar('Essa data já passou. Com o material agendado, o robô de publicação vai postar na próxima verificação (até 1 minuto). Confirma?', { titulo: 'Data no passado', okLabel: 'Agendar mesmo assim' })
      if (!ok) return
    }
    onSubmit({ clienteId, marcoId, subetapaId, legenda: legendaGravada, imagens: midias.map(m => m.url), dataAgendada, formato, colaboradores, capasVideo: montarCapasVideo(), redes, ...configYouTube(), ...(multiPerfil ? { contaIds } : {}), acao })
  }

  const enviandoArquivo = emEnvio.length > 0
  const marcoOk = !clienteId || !!marcoId
  // O que falta, ESCRITO (lib/composerPendencias): botão apagado sem motivo foi o que travou a
  // troca de data de um post agendado antes de a etapa do Playbook virar obrigatória (17/09).
  const totalVideos = midias.filter(m => m.tipo === 'video').length
  const pendencias = pendenciasDoPost({ clienteId, marcoId, multiPerfil, contaIds, ehStory, legenda, totalMidias: midias.length, redes, videosSemCapa, enviandoArquivo, totalVideos, ytAgenda: avisoAgendaYt })
  const faltaEtapa = pendencias.some(p => p.chave === 'etapa')
  // Cada botão com a SUA regra: editar a data de um post que já existe não trava pela etapa.
  const acaoPrincipal = dataAgendada ? 'agendar' as const : 'publicar' as const
  const pendSalvar = pendenciasDaAcao(pendencias, 'salvar', modoEdicao)
  const pendPrincipal = pendenciasDaAcao(pendencias, acaoPrincipal, modoEdicao)
  const pendAprovacao = pendenciasDaAcao(pendencias, 'aprovacao', modoEdicao)
  const podeSalvarEdicao = pendSalvar.length === 0 && !enviando
  const podePrincipal = pendPrincipal.length === 0 && !enviando
  const podeAprovacao = pendAprovacao.length === 0 && !enviando
  const textoPend = (lista: typeof pendencias) => lista.map(x => tr(`pend.${x.chave}`))
  const avisoPendencia = enviando ? '' : pendPrincipal.length
    ? frasePendencias(textoPend(pendPrincipal), tr(dataAgendada ? 'pend.prefixo-agendar' : 'pend.prefixo-publicar'), tr('comum.e'))
    : pendAprovacao.length ? frasePendencias(textoPend(pendAprovacao), tr('pend.prefixo-cliente'), tr('comum.e')) : ''
  const podeRascunho = !!clienteId && marcoOk && !enviando && !enviandoArquivo

  // Ações (Rascunho · Aprovação · Agendar/Publicar). No celular ficam numa barra FIXA embaixo,
  // visível nas duas abas (Editar e Prévia) — Mudança 2b, 21/11/2026.
  const acoes = (
    <div style={mobile ? { position: 'sticky', bottom: 'var(--folga-inferior, 0px)', zIndex: 6, background: 'var(--v2-surface)', borderTop: '1px solid var(--v2-rule)', margin: '0 -14px', padding: '10px 14px 12px', boxShadow: '0 -6px 16px rgba(0,0,0,0.06)' } : undefined}>
        {/* Acoes: Rascunho · Enviar para aprovacao · Publicar/Agendar */}
        <div style={{ display: 'flex', gap: mobile ? 6 : 10, flexWrap: mobile ? 'nowrap' : 'wrap' }}>
          <button onClick={() => submeter(modoEdicao ? 'salvar' : 'rascunho')} disabled={modoEdicao ? !podeSalvarEdicao : !podeRascunho} type="button"
            style={{ flex: mobile ? '1 1 0' : '1 1 110px', minWidth: 0, lineHeight: 1.2, padding: mobile ? '11px 4px' : '14px 0', background: 'var(--v2-surface)', color: 'var(--v2-ink)', border: '1.5px solid var(--v2-rule)', borderRadius: 12, fontWeight: 700, fontSize: 14, cursor: (modoEdicao ? podeSalvarEdicao : podeRascunho) ? 'pointer' : 'not-allowed', opacity: (modoEdicao ? podeSalvarEdicao : podeRascunho) ? 1 : 0.5 }}>
            {modoEdicao ? tr(enviando ? 'comum.salvando' : 'composer.salvar-alteracoes') : tr(salvandoRascunho ? 'comum.salvando' : 'composer.rascunho')}
          </button>
          <button onClick={() => submeter('aprovacao')} disabled={!podeAprovacao} type="button"
            style={{ flex: mobile ? '1 1 0' : '1 1 150px', minWidth: 0, lineHeight: 1.2, padding: mobile ? '11px 4px' : '14px 0', background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', borderRadius: 12, fontWeight: 800, fontSize: 14, cursor: podeAprovacao ? 'pointer' : 'not-allowed', opacity: podeAprovacao ? 1 : 0.5 }}>
            {tr(enviando ? 'comum.enviando' : 'composer.enviar-aprovacao')}
          </button>
          <button onClick={() => submeter(dataAgendada ? 'agendar' : 'publicar')} disabled={!podePrincipal} type="button"
            style={{ flex: mobile ? '1 1 0' : '1.3 1 150px', minWidth: 0, lineHeight: 1.2, padding: mobile ? '11px 4px' : '14px 0', background: 'var(--marca, var(--v2-amber-on))', color: 'var(--marca-texto, var(--v2-ink))', border: 'none', borderRadius: 12, fontWeight: 800, fontSize: 15, cursor: podePrincipal ? 'pointer' : 'not-allowed', opacity: podePrincipal ? 1 : 0.5 }}>
            {enviando
              ? tr(dataAgendada ? 'composer.agendando' : 'composer.publicando')
              : tr(dataAgendada ? 'composer.agendar' : 'composer.publicar-agora')}
          </button>
        </div>
        {avisoPendencia && (
          <p role="status" style={{ margin: '10px 0 0', fontSize: 12.5, fontWeight: 600, color: '#ea580c', lineHeight: 1.45 }}>
            {avisoPendencia}
            {faltaEtapa && (
              <button type="button" onClick={() => { etapaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); etapaRef.current?.focus() }}
                style={{ marginLeft: 6, padding: 0, background: 'none', border: 0, color: 'var(--v2-info)', fontWeight: 700, fontSize: 12.5, cursor: 'pointer', textDecoration: 'underline', fontFamily: 'inherit' }}>
                {tr('pend.ir-etapa')}
              </button>
            )}
          </p>
        )}
        {!mobile && <p style={{ margin: '8px 0 0', fontSize: 11, color: 'var(--v2-ink3)' }}>
          {tr(dataAgendada ? 'composer.rodape-agendar' : 'composer.rodape-publicar')}
        </p>}
    </div>
  )

  return (
    <>
    {mobile && (
      <div role="tablist" aria-label="Editar ou ver a prévia" style={{ position: 'sticky', top: 'var(--folga-superior, 0px)', zIndex: 6, display: 'flex', gap: 4, padding: 4, marginBottom: 12, background: 'var(--v2-surface2)', borderRadius: 12 }}>
        {(['editar', 'previa'] as const).map(k => (
          <button key={k} type="button" role="tab" aria-selected={abaMobile === k} onClick={() => setAbaMobile(k)}
            style={{ flex: 1, minHeight: 40, border: 0, borderRadius: 9, fontWeight: 700, fontSize: 14, fontFamily: 'inherit', cursor: 'pointer', background: abaMobile === k ? 'var(--v2-surface)' : 'transparent', color: abaMobile === k ? 'var(--v2-ink)' : 'var(--v2-ink3)', boxShadow: abaMobile === k ? '0 1px 3px rgba(0,0,0,0.12)' : 'none' }}>
            {k === 'editar' ? 'Editar' : tr('composer.previa')}
          </button>
        ))}
      </div>
    )}
    <div style={{ display: 'grid', gridTemplateColumns: mobile ? 'minmax(0, 1fr)' : 'minmax(0, 1.3fr) minmax(280px, 1fr)', gap: mobile ? 16 : 24, alignItems: 'start' }}>
      {/* Coluna esquerda: formulário/editor */}
      <div style={{ display: mobile && abaMobile !== 'editar' ? 'none' : 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
        {/* Cliente — dropdown na agência; travado na visão de cliente */}
        {!travarCliente && (
          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--v2-ink2)', marginBottom: 6 }}>{tr('comum.cliente')}</label>
            <select value={clienteId} onChange={e => { setClienteId(e.target.value); setMarcoId('') }}
              style={{ width: '100%', padding: '12px 14px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 14, background: 'var(--v2-surface)', fontFamily: 'inherit', boxSizing: 'border-box' }}>
              <option value="">{tr('composer.escolha-cliente')}</option>
              {clientes.map(c => <option key={c.id} value={c.id}>{c.nome} (@{c.instagram?.replace(/^@/, '')})</option>)}
            </select>
          </div>
        )}

        {/* Etapa do Playbook — vinculo obrigatorio */}
        {clienteId && (
          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--v2-ink2)', marginBottom: 6 }}>{tr('composer.etapa')} *</label>
            <select ref={etapaRef} value={juntarValor(marcoId, subetapaId)} onChange={e => { const v = separarValor(e.target.value); setMarcoId(v.marcoId); setSubetapaId(v.subetapaId) }}
              style={{ width: '100%', padding: '12px 14px', borderRadius: 10, border: `1.5px solid ${faltaEtapa ? '#ea580c' : 'var(--v2-rule)'}`, fontSize: 14, background: 'var(--v2-surface)', fontFamily: 'inherit', boxSizing: 'border-box' }}>
              <option value="">{marcos.length === 0 ? tr('composer.etapa-vazia') : tr('composer.etapa-escolha')}</option>
              {/* MARCO > ETAPA: as etapas de dentro também aparecem (dono, 09/09) — lib/etapaPlaybook */}
              {(() => { const a = opcaoDoValorAtual(opcoesEtapas(marcos, tr('etapa.marco-inteiro')), juntarValor(marcoId, subetapaId)); return a ? <option value={a.valor}>{a.rotulo}</option> : null })()}
              {opcoesEtapas(marcos, tr('etapa.marco-inteiro')).map(g => g.opcoes.length > 1 ? (
                <optgroup key={g.marcoId} label={g.titulo}>
                  {g.opcoes.map(o => <option key={o.valor} value={o.valor}>{o.ehMarco ? o.rotulo : `  └ ${o.rotulo}`}</option>)}
                </optgroup>
              ) : <option key={g.marcoId} value={g.marcoId}>{g.titulo}</option>)}
            </select>
            {faltaEtapa && marcos.length > 0 && <p style={{ margin: '6px 0 0', fontSize: 12, color: '#ea580c' }}>{tr(modoEdicao ? 'composer.etapa-aviso-edicao' : 'composer.etapa-aviso-novo')}</p>}
            {marcos.length === 0 && <p style={{ margin: '6px 0 0', fontSize: 12, color: '#ea580c' }}>{tr('composer.etapa-sem-playbook')}</p>}
          </div>
        )}

        {/* Perfis de destino — só aparece quando o cliente tem mais de um */}
        {multiPerfil && (
          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--v2-ink2)', marginBottom: 6 }}>{tr('composer.perfis')}</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {contas.map(conta => {
                const ativo = contaIds.includes(conta.id)
                const redesConta = [conta.temInstagram ? 'IG' : null, conta.temFacebook ? 'FB' : null, conta.temYoutube ? 'YT' : null].filter(Boolean).join(' · ')
                return (
                  <button key={conta.id} type="button" onClick={() => alternarConta(conta.id)}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '9px 13px', borderRadius: 10, cursor: 'pointer', fontFamily: 'inherit',
                      border: `1.5px solid ${ativo ? '#1877f2' : 'var(--v2-rule)'}`, background: ativo ? '#1877f210' : 'var(--v2-surface)' }}>
                    <span style={{ width: 16, height: 16, borderRadius: 5, border: `1.5px solid ${ativo ? '#1877f2' : 'var(--v2-rule2)'}`, background: ativo ? '#1877f2' : 'var(--v2-surface)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      {ativo && <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="var(--v2-surface)" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>}
                    </span>
                    <span style={{ width: 22, height: 22, borderRadius: '50%', overflow: 'hidden', flexShrink: 0, background: 'var(--marca, var(--v2-amber-on))', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: 'var(--v2-ink)' }}>
                      <AvatarCliente logo={conta.logo} nome={conta.nome} />
                    </span>
                    <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.2, textAlign: 'left' }}>
                      <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--v2-ink)' }}>{conta.nome}</span>
                      {redesConta && <span style={{ fontSize: 10.5, color: 'var(--v2-ink3)' }}>{redesConta}</span>}
                    </span>
                  </button>
                )
              })}
            </div>
            {contaIds.length === 0 && <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--v2-hot)' }}>{tr('composer.perfis-vazio')}</p>}
            <p style={{ margin: '6px 0 0', fontSize: 11.5, color: 'var(--v2-ink3)' }}>O mesmo conteúdo vai para os perfis marcados. As redes abaixo valem para cada um.</p>
          </div>
        )}

        {/* Redes onde publicar */}
        <div>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--v2-ink2)', marginBottom: 6 }}>{tr('composer.publicar-em')}</label>
          <div style={{ display: 'flex', gap: mobile ? 6 : 10, flexWrap: mobile ? 'wrap' : undefined }}>
            {([
              { key: 'instagram' as const, nome: 'Instagram', cor: '#dc2743' },
              { key: 'facebook' as const, nome: 'Facebook', cor: '#1877f2' },
              { key: 'youtube' as const, nome: 'YouTube', cor: '#ff0000' },
            ]).map(r => {
              const ativo = redes.includes(r.key)
              const sel = '#1877f2' // cor azul da seleção, igual para as duas redes
              return (
                <button key={r.key} type="button" onClick={() => alternarRede(r.key)}
                  style={{
                    flex: mobile ? '1 1 140px' : 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: mobile ? 8 : 10, padding: mobile ? '10px 12px' : '12px 14px', borderRadius: 10, cursor: 'pointer',
                    border: `1.5px solid ${ativo ? sel : 'var(--v2-rule)'}`, background: ativo ? `${sel}10` : 'var(--v2-surface)', fontFamily: 'inherit',
                  }}>
                  <span style={{
                    width: 18, height: 18, borderRadius: 5, border: `1.5px solid ${ativo ? sel : 'var(--v2-rule2)'}`, background: ativo ? sel : 'var(--v2-surface)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--v2-surface)', fontSize: 12, flexShrink: 0,
                  }}>{ativo ? <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--v2-surface)" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg> : null}</span>
                  <span style={{ width: 22, height: 22, borderRadius: '50%', background: r.cor, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="var(--v2-surface)">{r.key === 'youtube'
                      ? <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
                      : r.key === 'facebook'
                      ? <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
                      : <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8z"/>}</svg>
                  </span>
                  <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--v2-ink)' }}>{r.nome}</span>
                </button>
              )
            })}
          </div>
          {redes.length === 0 && <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--v2-hot)' }}>{tr('composer.redes-vazio')}</p>}
        </div>

        {/* YOUTUBE — configurações próprias (dono, 27/09). Título é o que aparece na busca;
            descrição própria ou a legenda; Short × vídeo; visibilidade; data própria (o
            YouTube agenda sozinho, sobe privado com publishAt); categoria; público infantil. */}
        {temYouTube && (() => {
          const rotulo: React.CSSProperties = { display: 'block', fontSize: 12.5, fontWeight: 600, color: 'var(--v2-ink2)', marginBottom: 6 }
          const campo: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '11px 12px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 14, fontFamily: 'inherit', background: 'var(--v2-surface)', color: 'var(--v2-ink)' }
          const ajuda: React.CSSProperties = { margin: '6px 0 0', fontSize: 11.5, color: 'var(--v2-ink3)', lineHeight: 1.45 }
          const pilula = (ativo: boolean): React.CSSProperties => ({
            padding: '8px 16px', borderRadius: 999, border: '1.5px solid', cursor: 'pointer', fontSize: 13, fontWeight: 700, fontFamily: 'inherit',
            borderColor: ativo ? 'var(--v2-ink)' : 'var(--v2-rule)', background: ativo ? 'var(--v2-ink)' : 'var(--v2-surface)', color: ativo ? 'var(--v2-amber-on)' : 'var(--v2-ink3)',
          })
          const aviso: React.CSSProperties = { margin: '8px 0 0', fontSize: 12, color: 'var(--v2-amber)', background: 'var(--v2-amber-bg)', borderRadius: 8, padding: '8px 12px', lineHeight: 1.45 }
          return (
            <div style={{ border: '1.5px solid var(--v2-rule)', borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ width: 22, height: 22, borderRadius: '50%', background: '#ff0000', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="#fff"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" /></svg>
                </span>
                <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--v2-ink)' }}>{tr('composer.yt-bloco')}</span>
              </div>
              {clienteSemCanal && <p style={{ ...aviso, margin: 0 }}>{tr('composer.yt-sem-canal')}</p>}

              {/* Tipo: Vídeo ou Short */}
              <div>
                <label style={rotulo}>{tr('composer.yt-tipo')}</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  {(['video', 'short'] as const).map(f => (
                    <button key={f} type="button" onClick={() => { setYtFormato(f); setYtFormatoTocado(true) }} style={pilula(ytFormato === f)}>
                      {tr(f === 'short' ? 'composer.yt-short' : 'composer.yt-video')}
                    </button>
                  ))}
                </div>
                <p style={ajuda}>{tr('composer.yt-tipo-ajuda')}</p>
                {avisoFormatoYt && <p style={aviso}>{tr(avisoFormatoYt === 'short-horizontal' ? 'composer.yt-aviso-short-horizontal' : avisoFormatoYt === 'short-longo' ? 'composer.yt-aviso-short-longo' : 'composer.yt-aviso-video-vira-short')}</p>}
              </div>

              {/* Título */}
              <div>
                <label style={rotulo}>{tr('composer.youtube-titulo')}</label>
                <input value={youtubeTitulo} onChange={e => setYoutubeTitulo(e.target.value.slice(0, 100))}
                  placeholder={tituloDoPost({ legenda: ytDescricao || legenda, clienteNome: clienteAtual?.nome })} style={campo} />
                <p style={ajuda}>
                  {tr('composer.youtube-titulo-ajuda')} {youtubeTitulo.length > 0 && <span style={{ fontWeight: 700 }}>{youtubeTitulo.length}/100</span>}
                </p>
              </div>

              {/* Descrição */}
              <div>
                <label style={rotulo}>{tr('composer.yt-descricao')}</label>
                <textarea lang="pt-BR" value={ytDescricao} onChange={e => setYtDescricao(e.target.value.slice(0, LIMITE_DESCRICAO))}
                  placeholder={soYouTube ? tr('composer.yt-descricao-placeholder') : (legenda || tr('composer.yt-descricao-placeholder'))}
                  style={{ ...campo, minHeight: 110, resize: 'vertical' }} />
                <p style={ajuda}>
                  {tr('composer.yt-descricao-ajuda')} {ytDescricao.length > 0 && <span style={{ fontWeight: 700 }}>{ytDescricao.length}/{LIMITE_DESCRICAO}</span>}
                </p>
              </div>

              {/* Tags */}
              <div>
                <label style={rotulo}>{tr('composer.yt-tags')}</label>
                <input value={ytTags} onChange={e => setYtTags(e.target.value)} placeholder="marketing, clínica, antes e depois" style={campo} />
                <p style={ajuda}>{tr('composer.yt-tags-ajuda')}</p>
              </div>

              {/* Visibilidade */}
              <div>
                <label style={rotulo}>{tr('composer.yt-visibilidade')}</label>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {([['public', 'composer.yt-publico'], ['unlisted', 'composer.yt-nao-listado'], ['private', 'composer.yt-privado']] as const).map(([v, k]) => (
                    <button key={v} type="button" onClick={() => setYtVisibilidade(v)} style={pilula(ytVisibilidade === v)}>{tr(k)}</button>
                  ))}
                </div>
              </div>

              {/* Programação */}
              <div>
                <label style={rotulo}>{tr('composer.yt-programacao')}</label>
                {ytVisibilidade !== 'public' ? (
                  <p style={{ ...ajuda, margin: 0 }}>{tr('composer.yt-sem-agenda')}</p>
                ) : (
                  <>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button type="button" onClick={() => setYtDataPropria(false)} style={pilula(!ytDataPropria)}>{tr('composer.yt-junto')}</button>
                      <button type="button" onClick={() => setYtDataPropria(true)} style={pilula(ytDataPropria)}>{tr('composer.yt-data-propria')}</button>
                    </div>
                    {ytDataPropria && (
                      <input type="datetime-local" value={ytPublicarEm} onChange={e => setYtPublicarEm(e.target.value)} min={minimoDatetimeLocal()}
                        style={{ ...campo, marginTop: 8, borderColor: avisoAgendaYt ? '#ea580c' : 'var(--v2-rule)' }} />
                    )}
                    <p style={ajuda}>{tr(ytDataPropria ? 'composer.yt-programacao-ajuda' : 'composer.youtube-agenda')}</p>
                    {avisoAgendaYt && <p style={{ ...ajuda, color: '#ea580c', fontWeight: 600 }}>{tr(`pend.${avisoAgendaYt}`)}</p>}
                  </>
                )}
              </div>

              {/* Categoria */}
              <div>
                <label style={rotulo}>{tr('composer.yt-categoria')}</label>
                <select value={ytCategoria} onChange={e => setYtCategoria(e.target.value)} style={campo}>
                  {CATEGORIAS_YOUTUBE.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </div>

              {/* Público infantil + miniatura */}
              <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
                <input type="checkbox" checked={ytInfantil} onChange={e => setYtInfantil(e.target.checked)} style={{ marginTop: 3 }} />
                <span>
                  <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--v2-ink)' }}>{tr('composer.yt-infantil')}</span>
                  <span style={{ display: 'block', ...ajuda, margin: '2px 0 0' }}>{tr('composer.yt-infantil-ajuda')}</span>
                </span>
              </label>
              <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
                <input type="checkbox" checked={ytMiniatura} onChange={e => setYtMiniatura(e.target.checked)} style={{ marginTop: 3 }} />
                <span>
                  <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--v2-ink)' }}>{tr('composer.yt-miniatura')}</span>
                  <span style={{ display: 'block', ...ajuda, margin: '2px 0 0' }}>{tr('composer.yt-miniatura-ajuda')}</span>
                </span>
              </label>
            </div>
          )
        })()}

        {/* Upload de mídia */}
        <div>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--v2-ink2)', marginBottom: 6 }}>{tr('composer.midia')}</label>
          {(() => {
            // Anexos que o designer subiu na TAREFA vinculada: um clique e viram mídia do post.
            const at = anexosParaCriativo(valorInicial?.anexosTarefa || []).filter(a => !midias.some(m => m.url === a.url))
            if (!at.length) return null
            return (
              <div style={{ margin: '0 0 10px', padding: '10px 12px', borderRadius: 10, border: '1px dashed var(--v2-rule2)', background: 'var(--v2-surface1)' }}>
                <p style={{ margin: '0 0 6px', fontSize: 12, fontWeight: 600, color: 'var(--v2-ink2)' }}>{tr('composer.anexos-tarefa')}</p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {at.map(a => <button key={a.url} type="button" onClick={() => setMidias(m => [...m, { url: a.url, tipo: (/\.(mp4|mov|m4v)(\?|$)/i.test(a.url) || (a.tipo || '').startsWith('video/')) ? 'video' as const : 'imagem' as const }])}
                    style={{ fontSize: 12, padding: '5px 10px', borderRadius: 999, border: '1px solid var(--v2-rule)', background: 'var(--v2-surface)', color: 'var(--v2-info)', cursor: 'pointer', fontFamily: 'inherit' }}>+ {a.nome}</button>)}
                </div>
              </div>
            )
          })()}
          <div
            onDragOver={e => { e.preventDefault(); setArrastando(true) }}
            onDragLeave={() => setArrastando(false)}
            onDrop={e => {
              e.preventDefault()
              setArrastando(false)
              if (e.dataTransfer.files?.length) enviarArquivos(e.dataTransfer.files)
            }}
            onClick={() => inputRef.current?.click()}
            style={{
              border: `1.5px dashed ${arrastando ? 'var(--v2-amber-on)' : 'var(--v2-rule)'}`,
              borderRadius: 12, padding: '24px 16px', textAlign: 'center', cursor: 'pointer',
              background: arrastando ? 'var(--v2-amber-bg)' : 'var(--v2-surface1)', transition: 'all .15s',
            }}
          >
            <input ref={inputRef} type="file" multiple accept="image/*,video/*" style={{ display: 'none' }}
              onChange={e => { if (e.target.files?.length) enviarArquivos(e.target.files); e.target.value = '' }} />
            <p style={{ margin: 0, fontSize: 13, color: 'var(--v2-ink3)' }}>
              {tr(enviandoArquivo ? 'composer.enviando-arquivo' : 'composer.arraste')}
            </p>
            <p style={{ margin: '4px 0 0', fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('composer.formatos-aceitos')}</p>
          </div>

          {/* Importar do Google Drive (Picker nativo — navega no Drive da conta) */}
          <div style={{ marginTop: 12, padding: 12, border: '1.5px solid var(--v2-rule)', borderRadius: 12, background: 'var(--v2-surface1)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#1a73e8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" /></svg>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--v2-ink2)' }}>{tr('composer.drive')}</span>
            </div>
            <DriveButton onArquivos={enviarArquivos} />
            <p style={{ margin: '6px 0 0', fontSize: 10.5, color: 'var(--v2-ink3)', lineHeight: 1.4 }}>{tr('composer.drive-ordem')}</p>
          </div>

          {emEnvio.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
              {emEnvio.map(e => (
                <div key={e.id}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--v2-ink3)', marginBottom: 4 }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '70%' }}>{e.nome}</span>
                    <span>{Math.round(e.progresso)}%</span>
                  </div>
                  <div style={{ height: 6, borderRadius: 999, background: 'var(--v2-surface2)', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${e.progresso}%`, background: 'var(--v2-amber-on)', transition: 'width .2s' }} />
                  </div>
                </div>
              ))}
            </div>
          )}

          {erroUpload && (
            <p style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--v2-hot)' }}>{erroUpload}</p>
          )}
          {avisoVideo && <p style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--v2-amber-on)', fontWeight: 600 }}>{avisoVideo}</p>}

          {midias.length > 1 && (
            <p style={{ margin: '12px 0 0', fontSize: 11, color: 'var(--v2-ink3)' }}>Arraste as mídias para reordenar o carrossel (a ordem abaixo é a ordem da publicação).</p>
          )}
          {videoViraCapaNoFacebook(redes, formato, midias.map(m => m.url)) && (
            <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--v2-amber-on)', fontWeight: 600 }}>No Facebook, os vídeos deste carrossel aparecem como imagem (a capa). No Instagram eles continuam em vídeo.</p>
          )}
          {midias.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 8 }}>
              {midias.map((m, i) => (
                <div key={i}
                  draggable={midias.length > 1}
                  onDragStart={() => setDragMidia(i)}
                  onDragOver={(e) => { if (dragMidia !== null) { e.preventDefault(); setOverMidia(i) } }}
                  onDragLeave={() => setOverMidia(o => (o === i ? null : o))}
                  onDrop={(e) => { e.preventDefault(); if (dragMidia !== null) moverMidia(dragMidia, i); setDragMidia(null); setOverMidia(null) }}
                  onDragEnd={() => { setDragMidia(null); setOverMidia(null) }}
                  style={{
                    position: 'relative', width: 84, height: 84, borderRadius: 10, overflow: 'hidden', background: 'var(--v2-surface2)',
                    cursor: midias.length > 1 ? 'grab' : 'default',
                    opacity: dragMidia === i ? 0.4 : 1,
                    outline: overMidia === i && dragMidia !== i ? '2px solid var(--v2-amber-on)' : 'none', outlineOffset: -2,
                  }}>
                  {m.tipo === 'video' ? (
                    m.capa
                      ? <img src={m.capa} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                      : <video src={m.url} style={{ width: '100%', height: '100%', objectFit: 'cover' }} muted />
                  ) : (
                    <img src={m.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                  )}
                  {midias.length > 1 && (
                    <span style={{ position: 'absolute', top: 4, left: 4, minWidth: 18, height: 18, padding: '0 5px', borderRadius: 999, background: 'rgba(0,0,0,0.6)', color: 'var(--v2-surface)', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{i + 1}</span>
                  )}
                  {midias.length > 1 && i > 0 && (
                    <button onClick={(e) => { e.stopPropagation(); moverMidia(i, i - 1) }} title={tr('composer.mover-esquerda')}
                      style={{ position: 'absolute', left: 2, top: '50%', transform: 'translateY(-50%)', width: 22, height: 22, borderRadius: '50%', background: 'rgba(0,0,0,0.6)', color: 'var(--v2-surface)', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
                    </button>
                  )}
                  {midias.length > 1 && i < midias.length - 1 && (
                    <button onClick={(e) => { e.stopPropagation(); moverMidia(i, i + 1) }} title={tr('composer.mover-direita')}
                      style={{ position: 'absolute', right: 2, top: '50%', transform: 'translateY(-50%)', width: 22, height: 22, borderRadius: '50%', background: 'rgba(0,0,0,0.6)', color: 'var(--v2-surface)', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18l6-6-6-6" /></svg>
                    </button>
                  )}
                  <button onClick={(e) => { e.stopPropagation(); removerMidia(i) }} style={{
                    position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: '50%',
                    background: 'rgba(0,0,0,0.6)', color: 'var(--v2-surface)', border: 'none', cursor: 'pointer', fontSize: 13, lineHeight: 1,
                  }}>×</button>
                  {m.tipo === 'video' && (
                    <div onClick={e => e.stopPropagation()} style={{ position: 'absolute', bottom: 0, left: 0, right: 0, display: 'flex', borderTop: '1px solid rgba(255,255,255,0.15)' }}>
                      <button onClick={() => { setErroUpload(''); setFrameModal({ idx: i, url: m.url }) }} title={tr('composer.frame-capa')}
                        style={{ flex: 1, background: 'rgba(0,0,0,0.65)', color: 'var(--v2-surface)', fontSize: 9, fontWeight: 700, border: 'none', padding: '4px 0', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M7 3v18M17 3v18M3 12h18" /></svg> Frame
                      </button>
                      <label title={tr('composer.enviar-capa')}
                        style={{ flex: 1, background: 'rgba(0,0,0,0.65)', color: 'var(--v2-surface)', fontSize: 9, fontWeight: 700, textAlign: 'center', padding: '4px 0', cursor: 'pointer', borderLeft: '1px solid rgba(255,255,255,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                        {enviandoCapa === i ? '...' : <><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="9" cy="9" r="2" /><path d="m21 15-3.5-3.5L5 21" /></svg> Capa</>}
                        <input type="file" accept="image/*" style={{ display: 'none' }} disabled={enviandoCapa !== null}
                          onChange={e => { if (e.target.files?.[0]) enviarCapa(i, e.target.files[0]); e.target.value = '' }} />
                      </label>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          {temMeta && !ehStory && videosSemCapa > 0 && (
            <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--v2-amber)', background: 'var(--v2-amber-bg)', border: '1px solid var(--v2-amber-bg)', borderRadius: 8, padding: '8px 12px' }}>
              {videosSemCapa > 1 ? `${videosSemCapa} ${tr('composer.videos-varios')}` : tr('composer.video-um')} {tr('composer.video-sem-capa')}
            </p>
          )}
        </div>

        {/* Legenda, formato e collab são do Instagram/Facebook. Post só de YouTube usa a
            descrição do bloco do YouTube e não vê nada disto. Story NÃO tem legenda (dono,
            06/10): o campo some e o texto não é gravado (legendaGravada). */}
        {temMeta && !ehStory && (
        <div>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--v2-ink2)', marginBottom: 6 }}>{tr('composer.legenda')}{temYouTube && <span style={{ fontWeight: 400, color: 'var(--v2-ink3)', marginLeft: 6 }}>· {tr('composer.meta-bloco')}</span>}</label>
          <textarea lang="pt-BR" value={legenda} onChange={e => setLegenda(e.target.value)}
            placeholder={tr('composer.legenda-placeholder')}
            style={{ width: '100%', padding: '12px 14px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 14, minHeight: 130, resize: 'vertical', fontFamily: 'inherit', boxSizing: 'border-box' }} />
        </div>
        )}

        {/* Formato */}
        {temMeta && (
        <div>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--v2-ink2)', marginBottom: 6 }}>{tr('composer.formato')}</label>
          <div style={{ display: 'flex', gap: 8 }}>
            {FORMATOS.map(f => (
              <button key={f.key} onClick={() => setFormato(f.key)} type="button" style={{
                padding: '8px 18px', borderRadius: 999, border: '1.5px solid', cursor: 'pointer', fontSize: 13, fontWeight: 700,
                borderColor: formato === f.key ? 'var(--v2-ink)' : 'var(--v2-rule)',
                background: formato === f.key ? 'var(--v2-ink)' : 'var(--v2-surface)',
                color: formato === f.key ? 'var(--v2-amber-on)' : 'var(--v2-ink3)',
              }}>
                {f.label}
              </button>
            ))}
          </div>
        </div>
        )}

        {/* Colaboração (collab) — não se aplica a Story (o IG não suporta collab em Stories) */}
        {temMeta && !ehStory && (
        <div>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--v2-ink2)', marginBottom: 6 }}>
            {tr('composer.colab')}
            <span style={{ fontWeight: 400, color: 'var(--v2-ink3)', marginLeft: 6 }}>({colaboradores.length}/{MAX_COLAB})</span>
          </label>

          {/* Tags já selecionadas */}
          {colaboradores.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
              {colaboradores.map(c => (
                <span key={c} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'var(--v2-ink)', color: 'var(--v2-amber-on)', borderRadius: 999, padding: '5px 6px 5px 12px', fontSize: 13, fontWeight: 700 }}>
                  @{c}
                  <button type="button" onClick={() => removerColab(c)} style={{ width: 18, height: 18, borderRadius: '50%', background: 'rgba(255,255,255,0.2)', color: 'var(--v2-surface)', border: 'none', cursor: 'pointer', fontSize: 12, lineHeight: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>×</button>
                </span>
              ))}
            </div>
          )}

          {colaboradores.length > MAX_COLAB && (
            <p style={{ margin: '0 0 8px', fontSize: 12, fontWeight: 600, color: 'var(--v2-hot)' }}>
              A Meta aceita até {MAX_COLAB} colabs por post: @{colaboradores.slice(MAX_COLAB).join(', @')} não {colaboradores.length - MAX_COLAB === 1 ? 'será convidado' : 'serão convidados'}. Tire {colaboradores.length - MAX_COLAB === 1 ? 'um' : 'alguns'} para escolher quem fica.
            </p>
          )}

          {colaboradores.length < MAX_COLAB && (
            <div style={{ position: 'relative' }}>
              <div style={{ display: 'flex', alignItems: 'center', border: '1.5px solid var(--v2-rule)', borderRadius: 10, background: 'var(--v2-surface)', padding: '0 14px', boxSizing: 'border-box' }}>
                <span style={{ fontSize: 14, color: 'var(--v2-ink3)' }}>@</span>
                <input value={colabBusca} onChange={e => buscarColab(e.target.value)} onKeyDown={onColabKeyDown}
                  placeholder={tr('composer.colab-buscar')}
                  style={{ flex: 1, padding: '12px 8px', border: 'none', outline: 'none', fontSize: 14, fontFamily: 'inherit', background: 'transparent' }} />
                {colabBuscando && <span style={{ fontSize: 11, color: 'var(--v2-ink3)' }}>buscando…</span>}
              </div>

              {/* Resultado da busca (Enter ou clique para selecionar) */}
              {colabResultado && (
                <div onClick={() => adicionarColab(colabResultado.username)}
                  style={{ position: 'absolute', top: '100%', left: 0, right: 0, marginTop: 4, background: 'var(--v2-surface)', border: '1.5px solid var(--v2-rule)', borderRadius: 10, padding: 10, display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', boxShadow: '0 4px 14px rgba(0,0,0,0.08)', zIndex: 5 }}>
                  {colabResultado.foto
                    ? <img src={colabResultado.foto} alt="" style={{ width: 36, height: 36, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
                    : <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'var(--v2-surface2)', flexShrink: 0 }} />}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: 'var(--v2-ink)' }}>@{colabResultado.username}</p>
                    <p style={{ margin: 0, fontSize: 11, color: 'var(--v2-ink3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {colabResultado.nome}{colabResultado.seguidores != null ? ` · ${colabResultado.seguidores.toLocaleString('pt-BR')} seguidores` : ''}
                    </p>
                  </div>
                  <span style={{ fontSize: 11, color: 'var(--v2-ink3)', flexShrink: 0 }}>Enter</span>
                </div>
              )}

              {/* Fallback: adicionar qualquer @ digitado (inclui contas pessoais, que a API do Meta não valida) */}
              {!colabResultado && !colabBuscando && /^[A-Za-z0-9._]{2,30}$/.test(colabBusca.trim().replace(/^@/, '')) && (
                <div onClick={() => adicionarColab(colabBusca)}
                  style={{ position: 'absolute', top: '100%', left: 0, right: 0, marginTop: 4, background: 'var(--v2-surface)', border: '1.5px solid var(--v2-rule)', borderRadius: 10, padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', boxShadow: '0 4px 14px rgba(0,0,0,0.08)', zIndex: 5 }}>
                  <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'var(--v2-surface2)', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--v2-ink3)', fontWeight: 800 }}>@</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: 'var(--v2-ink)' }}>Adicionar @{colabBusca.trim().replace(/^@/, '')}</p>
                    <p style={{ margin: 0, fontSize: 11, color: 'var(--v2-ink3)' }}>{colabErro ? colabErro : 'Perfil não verificado pela API — será marcado mesmo assim.'}</p>
                  </div>
                  <span style={{ fontSize: 11, color: 'var(--v2-ink3)', flexShrink: 0 }}>Enter</span>
                </div>
              )}
            </div>
          )}
        </div>
        )}

        {/* Data e horario — sempre visivel */}
        <div style={{ marginBottom: 14 }}>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--v2-ink2)', marginBottom: 6 }}>{tr('composer.data')} <span style={{ color: 'var(--v2-ink3)', fontWeight: 400 }}>({tr('comum.opcional')})</span></label>
          <div style={{ display: 'flex', gap: 8, alignItems: 'stretch' }}>
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', border: `1.5px solid ${dataAgendada ? 'var(--v2-ink)' : 'var(--v2-rule)'}`, borderRadius: 10, padding: '0 6px 0 14px', background: 'var(--v2-surface)', minWidth: 0 }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--v2-ink3)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, marginRight: 8 }}><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></svg>
              <input type="datetime-local" value={dataAgendada} onChange={e => setDataAgendada(e.target.value)} min={minimoDatetimeLocal()}
                style={{ flex: 1, padding: '14px 0', border: 'none', outline: 'none', fontSize: 15, fontFamily: 'inherit', background: 'transparent', minWidth: 0 }} />
            </div>
            <button type="button" onClick={() => setVendoCalendario(true)} disabled={!clienteId} title={clienteId ? 'Ver o que já está programado e escolher o dia' : 'Escolha o cliente primeiro'} aria-label="Ver calendário"
              style={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: mobile ? 0 : '0 14px', width: mobile ? 48 : undefined, background: 'var(--v2-surface)', color: 'var(--v2-ink)', border: '1.5px solid var(--v2-rule)', borderRadius: 10, fontWeight: 700, fontSize: 13, fontFamily: 'inherit', cursor: clienteId ? 'pointer' : 'not-allowed', opacity: clienteId ? 1 : 0.5, whiteSpace: 'nowrap' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01" /></svg>
              {!mobile && 'Ver calendário'}
            </button>
            {dataAgendada && (
              <button type="button" onClick={() => setDataAgendada('')} title={tr('composer.data-remover')}
                style={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', width: 34, background: 'transparent', color: 'var(--v2-ink3)', border: 'none', cursor: 'pointer' }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
              </button>
            )}
          </div>
          {vendoCalendario && clienteId && <SeletorDataAgenda clienteId={clienteId} valor={dataAgendada} onEscolher={setDataAgendada} onClose={() => setVendoCalendario(false)} />}
          <p style={{ margin: '6px 0 0', fontSize: 11, color: dataAgendada ? 'var(--v2-info)' : 'var(--v2-ink3)' }}>
            {tr(dataAgendada ? 'composer.data-com' : 'composer.data-sem')}
          </p>
        </div>

        {!mobile && acoes}
      </div>

      {/* Coluna direita: preview ao vivo */}
      <div style={mobile ? { display: abaMobile === 'previa' ? 'block' : 'none' } : { position: 'sticky', top: 16 }}>
        <p style={{ margin: '0 0 10px', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          {tr('composer.previa')}
        </p>
        <div style={{ background: 'var(--v2-surface)', border: '1px solid var(--v2-rule)', borderRadius: 14, overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px' }}>
            <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'var(--v2-amber-on)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 12, color: '#17150E', flexShrink: 0, overflow: 'hidden' }}>
              <AvatarCliente logo={cliente?.logo} nome={cliente?.nome} />
            </div>
            <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--v2-ink)' }}>
              {soYouTube
                ? (contas.find(c => c.temYoutube)?.youtubeChannelTitle || cliente?.nome || 'Canal')
                : (cliente ? (cliente.instagram || cliente.nome || '').replace(/^@/, '') : 'seu_cliente')}
              {!soYouTube && colaboradores.length > 0 && (
                <span style={{ fontWeight: 400, color: 'var(--v2-ink3)' }}> e {colaboradores.map(c => c).join(', ')}</span>
              )}
            </span>
            {(soYouTube || formato !== 'feed') && (
              <span style={{ marginLeft: 'auto', fontSize: 10, fontWeight: 700, color: 'var(--v2-ink3)', background: 'var(--v2-surface1)', borderRadius: 999, padding: '3px 9px', textTransform: 'uppercase' }}>
                {soYouTube ? (ytFormato === 'short' ? 'YouTube Short' : 'YouTube') : formato === 'reel' ? 'Reel' : 'Story'}
              </span>
            )}
          </div>

          {(() => {
            const idx = Math.min(previewIdx, Math.max(0, midias.length - 1))
            const m = midias[idx]
            return (
              <div style={{
                position: 'relative', width: '100%', aspectRatio: soYouTube ? (ytFormato === 'short' ? '9/16' : '16/9') : formato === 'story' || formato === 'reel' ? '9/16' : '4/5', background: 'var(--v2-surface1)', overflow: 'hidden',
              }}>
                {midias.length === 0 ? (
                  <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--v2-ink3)', fontSize: 13, textAlign: 'center', padding: 16 }}>
                    {tr('composer.previa-vazia')}
                  </div>
                ) : m.tipo === 'video'
                  ? <video src={m.url} poster={m.capa} style={{ width: '100%', height: '100%', objectFit: 'cover' }} muted controls />
                  : <img src={m.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}

                {midias.length > 1 && (
                  <>
                    {/* Seta esquerda */}
                    {idx > 0 && (
                      <button type="button" onClick={() => setPreviewIdx(idx - 1)} aria-label="Lâmina anterior"
                        style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', width: 30, height: 30, borderRadius: '50%', border: 'none', background: 'rgba(255,255,255,0.85)', color: 'var(--v2-ink)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', boxShadow: '0 1px 4px rgba(0,0,0,0.25)' }}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
                      </button>
                    )}
                    {/* Seta direita */}
                    {idx < midias.length - 1 && (
                      <button type="button" onClick={() => setPreviewIdx(idx + 1)} aria-label="Próxima lâmina"
                        style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', width: 30, height: 30, borderRadius: '50%', border: 'none', background: 'rgba(255,255,255,0.85)', color: 'var(--v2-ink)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', boxShadow: '0 1px 4px rgba(0,0,0,0.25)' }}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18l6-6-6-6" /></svg>
                      </button>
                    )}
                    {/* Contador 1/N */}
                    <div style={{ position: 'absolute', top: 8, right: 8, background: 'rgba(0,0,0,0.55)', color: 'var(--v2-surface)', fontSize: 11, fontWeight: 700, borderRadius: 999, padding: '2px 8px' }}>{idx + 1}/{midias.length}</div>
                    {/* Bolinhas */}
                    <div style={{ position: 'absolute', bottom: 8, left: 0, right: 0, display: 'flex', justifyContent: 'center', gap: 5 }}>
                      {midias.map((_, i) => (
                        <span key={i} onClick={() => setPreviewIdx(i)} style={{ width: 6, height: 6, borderRadius: '50%', background: i === idx ? 'var(--v2-surface)' : 'rgba(255,255,255,0.5)', boxShadow: '0 0 2px rgba(0,0,0,0.4)', cursor: 'pointer' }} />
                      ))}
                    </div>
                  </>
                )}
              </div>
            )
          })()}

          <div style={{ padding: 14 }}>
            {soYouTube ? (
              <>
                <p style={{ margin: 0, fontSize: 14, fontWeight: 700, color: 'var(--v2-ink)', lineHeight: 1.4, wordBreak: 'break-word' }}>
                  {tituloDoPost({ youtubeTitulo, legenda: ytDescricao || legenda, clienteNome: cliente?.nome })}
                </p>
                <p style={{ margin: '6px 0 0', fontSize: 12.5, color: 'var(--v2-ink2)', lineHeight: 1.55, whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: 140, overflow: 'hidden' }}>
                  {ytDescricao || legenda || <span style={{ color: 'var(--v2-ink3)' }}>{tr('composer.yt-descricao-placeholder')}</span>}
                </p>
              </>
            ) : (
              <p style={{ margin: 0, fontSize: 13, color: 'var(--v2-ink)', lineHeight: 1.6, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                <strong>{cliente ? (cliente.instagram || cliente.nome || '').replace(/^@/, '') : 'seu_cliente'}</strong>{' '}
                {!ehStory && (legenda || <span style={{ color: 'var(--v2-ink3)' }}>{tr('composer.legenda-previa')}</span>)}
              </p>
            )}
            {dataAgendada && (
              <p style={{ margin: '10px 0 0', fontSize: 11, color: 'var(--v2-ink3)' }}>
                Agendado para {new Date(dataAgendada).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
              </p>
            )}
            {temYouTube && ytPublicarEmEfetivo && (
              <p style={{ margin: '4px 0 0', fontSize: 11, color: 'var(--v2-ink3)' }}>
                YouTube: {new Date(ytPublicarEmEfetivo).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Modal: escolher um frame do vídeo como capa */}
      {frameModal && (
        <div onClick={() => !capturandoFrame && setFrameModal(null)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: 'var(--v2-surface)', borderRadius: 16, padding: 18, width: '100%', maxWidth: 480 }}>
            <h3 style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 700, color: 'var(--v2-ink)' }}>Escolher capa do vídeo</h3>
            <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--v2-ink3)' }}>Dê play e pause no momento que quiser — depois clique em "Usar este frame".</p>
            <video ref={videoFrameRef} src={`${frameModal.url}${frameModal.url.includes('?') ? '&' : '?'}cors=1`} crossOrigin="anonymous" controls playsInline muted
              style={{ width: '100%', borderRadius: 10, background: 'var(--v2-ink)', maxHeight: '60vh' }} />
            {erroUpload && <p style={{ margin: '10px 0 0', fontSize: 12.5, color: 'var(--v2-hot)', fontWeight: 600 }}>{erroUpload}</p>}
            {avisoVideo && <p style={{ margin: '10px 0 0', fontSize: 12.5, color: 'var(--v2-amber-on)', fontWeight: 600 }}>{avisoVideo}</p>}
            <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
              <button onClick={() => setFrameModal(null)} disabled={capturandoFrame}
                style={{ flex: 1, padding: '12px 0', background: 'var(--v2-surface)', color: 'var(--v2-ink2)', border: '1.5px solid var(--v2-rule)', borderRadius: 10, fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>
                Cancelar
              </button>
              <button onClick={capturarFrameDoVideo} disabled={capturandoFrame}
                style={{ flex: 1.4, padding: '12px 0', background: 'var(--v2-amber-on)', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 14, cursor: 'pointer', opacity: capturandoFrame ? 0.6 : 1 }}>
                {capturandoFrame ? 'Capturando...' : 'Usar este frame'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    {mobile && acoes}
    </>
  )
}
