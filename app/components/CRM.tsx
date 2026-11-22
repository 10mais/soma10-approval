'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PULSO_MS, REASSINAR_MS, chaveDoAviso } from '@/lib/waPresenca'
import { upload } from '@vercel/blob/client'
import { toast, confirmar } from '@/lib/toast'
import { frequenciaPaciente } from '@/lib/agenda'
import { fecharFora } from '@/lib/fecharModal'
import { consumirConversaWhatsApp, consumirFichaContato } from '@/lib/conversaInterna'
import { ORIGENS_CLINICA, pizzaOrigens, fatiaPath, fatiaUnica, deslocamentoFatia } from '@/lib/origensLead'
import PainelLead from './PainelLead'
import { telefoneWhatsApp, mesmoTelefone } from '@/lib/telefoneBR'
import { formatarCnpj, cnpjValido, soDigitosCnpj, formatarDoc, docValido, tipoDoc, soDigitosDoc } from '@/lib/cnpj'
import { resumoLinhagem, ascendenteLinhagem, type PessoaLinhagem } from '@/lib/linhagem'
import { sobrenomesOrdenados, temListaSobrenomes } from '@/lib/sobrenomesLinhagem'
import { useAutoScrollKanban } from '@/lib/autoScrollKanban'
import { metricasBarra, scrollDoCursor, esquerdaCentradaEm, pegouOCursor, type MetricasBarra } from '@/lib/barraArraste'
import { perfilVendeParaPessoa } from '@/lib/perfisInstanciaCatalogo'
import { parseContatosPlanilha } from '@/lib/contatosImport'

// O CRM recebe o perfil como três booleanos (herança das telas antigas); as
// regras compartilhadas com o servidor falam a chave do perfil. Converte aqui,
// num lugar só, em vez de reescrever a lista de perfis em cada condição.
function perfilAtual(p: { perfilClinica?: boolean; perfilTurismo?: boolean; perfilCidadania?: boolean; perfilTelefonia?: boolean }): string | null {
  return p.perfilClinica ? 'clinica' : p.perfilTurismo ? 'turismo' : p.perfilCidadania ? 'cidadania' : p.perfilTelefonia ? 'telefonia' : null
}
import BibliotecaVendasTela from './BibliotecaVendas'
import LimiteDeErro from './LimiteDeErro'
import { PainelSemanaClinica, FunilMesClinica } from './PainelClinica'
import { passaMesFunil } from '@/lib/painelClinica'
import { intervaloMes } from '@/lib/metas'
import EditorLinhagem from './EditorLinhagem'
import { useT, useArea, useIdioma } from '@/app/components/Idioma'
import { localeDe } from '@/lib/i18n'
import { procedimentosPorContato, casaProcedimento, opcoesFiltroProcedimento, type ProcedimentoFeito } from '@/lib/procedimentosPaciente'
import { CAMPOS_FICHA, CATEGORIAS_ANOTACAO, categoriaAnotacao, camposPreenchidos, alertaAlergia, type FichaClinica, type AnotacaoPaciente, type CategoriaAnotacao } from '@/lib/fichaPaciente'
import PontosPaciente from './PontosPaciente'

type Estagio = { id: string; nome: string; ordem: number; ganho?: boolean; perdido?: boolean; pipelineId?: string }
type Empresa = { id: string; nome: string; segmento?: string; site?: string; instagram?: string; telefone?: string; observacoes?: string }
type Interacao = { id: string; tipo: string; texto: string; autor: string; data: string; criadoEm: string }
type ProximoPasso = { id: string; titulo: string; quando: string; nota?: string; feito?: boolean; tarefaId?: string }
type Contato = { id: string; nome: string; telefone?: string; email?: string; empresa?: string; empresaId?: string; cargo?: string; areaAtuacao?: string; cpfCnpj?: string; profissionalAutonomo?: boolean; observacoes?: string; tipo?: string; nascimento?: string; preferenciasViagem?: string; etiquetas?: string[]; ativo?: boolean; historico?: Interacao[]; proximosPassos?: ProximoPasso[]; ultimoContato?: string; criadoEm?: string; ultimoProcedimento?: string; nuncaVeio?: boolean; fichaClinica?: FichaClinica; anotacoes?: AnotacaoPaciente[] }
type Atividade = { id: string; tipo: string; texto: string; autor: string; criadoEm: string }
type Negocio = {
  id: string; titulo: string; valor?: number; estagioId: string; pipelineId?: string; status: string
  dono?: string; donoNome?: string; contatoId?: string; origem?: string; previsaoFechamento?: string; proximoFollowUp?: string
  procedimentos?: string[] // clínica: o que foi vendido (vai para o financeiro)
  descricao?: string; atividades?: Atividade[]; criadoEm: string; atualizadoEm: string
  empresa?: string; segmento?: string; faturamentoEstimado?: string; instagram?: string; dores?: string; solucoes?: string
  paisInteresse?: string; ascendenteOrigem?: string; grauParentesco?: string; processoId?: string; linhagem?: PessoaLinhagem[]
  queixaPrincipal?: string
  viagemId?: string; destinoDesejado?: string; qtdPassageiros?: number; epocaDesejada?: string; preferencias?: string
  clienteId?: string; handoff?: { escopoVendido?: string; expectativas?: string; detalhes?: string; observacoes?: string }
  empresaId?: string
  agendamentos?: { id: string; quando: string; canal: string; titulo: string; nota?: string; feito?: boolean }[]
}

// Turismo: viagem cadastrada que a oportunidade referencia (interessados por viagem).
type ViagemLite = { id: string; titulo: string; dataIda?: string; status?: string; tipo?: string }
const fmtDataViagem = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s.slice(5).split('-').reverse().join('/') : '')

const fmtR$ = (v?: number) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const TIPOS_ATIV: [string, string][] = [['nota', 'crm.inter.nota'], ['ligacao', 'crm.inter.ligacao'], ['whatsapp', 'crm.inter.whatsapp'], ['email', 'crm.inter.email'], ['reuniao', 'crm.reuniao']]

export default function CRM({ usuarios = [], onClienteCriado, podeEditar = false, podeExcluir = false, perfilClinica = false, perfilTurismo = false, perfilCidadania = false, perfilTelefonia = false, lojaAtiva = '', podeTrocarLoja = false, onIrAgenda, onIrProcessos }: { usuarios?: any[]; onClienteCriado?: () => void; podeEditar?: boolean; podeExcluir?: boolean; perfilClinica?: boolean; perfilTurismo?: boolean; perfilCidadania?: boolean; perfilTelefonia?: boolean; lojaAtiva?: string; podeTrocarLoja?: boolean; onIrAgenda?: () => void; onIrProcessos?: () => void }) {
  const tr = useT()
  // Varejo: admin/gestor em "Todas" precisa focar uma loja pra CRIAR (o servidor
  // exige a loja). Filtro de leitura vai por ?lojaId= no carregar().
  const bloquearCriarPorLoja = perfilTelefonia && podeTrocarLoja && !lojaAtiva
  // Lojas do varejo — pra o seletor de loja destino na importação de contatos.
  const [lojasTel, setLojasTel] = useState<{ id: string; nome: string; codigo?: string }[]>([])
  useEffect(() => { if (perfilTelefonia) fetch('/api/lojas').then(r => r.json()).then(d => setLojasTel(Array.isArray(d) ? d : [])).catch(() => {}) }, [perfilTelefonia])
  const [estagios, setEstagios] = useState<Estagio[]>([])
  const [negocios, setNegocios] = useState<Negocio[]>([])
  const [contatos, setContatos] = useState<Contato[]>([])
  const [empresas, setEmpresas] = useState<Empresa[]>([])
  // Atendimentos (clínica) — frequência dos pacientes e "quem fez qual procedimento" na lista
  const [agendamentos, setAgendamentos] = useState<{ contatoId?: string; status: string; dataInicio: string; procedimentosRealizados?: string[] }[]>([])
  // Catálogo de Procedimentos (clínica) — opções do filtro por procedimento na lista
  const [catalogoProc, setCatalogoProc] = useState<string[]>([])
  const [carregando, setCarregando] = useState(true)
  const [novoModal, setNovoModal] = useState(false)
  // Contato já escolhido ao abrir a oportunidade (ex.: vindo do inbox)
  const [novoNegocioContatoId, setNovoNegocioContatoId] = useState('')
  const [aberto, setAberto] = useState<Negocio | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [overCol, setOverCol] = useState<string | null>(null)
  const [vista, setVista] = useState<'painel' | 'funil' | 'contatos' | 'empresas' | 'mensagens' | 'playbook'>(() => (typeof window !== 'undefined' && (sessionStorage.getItem('crm_vista') as any)) || 'funil')
  useEffect(() => { try { sessionStorage.setItem('crm_vista', vista) } catch {} }, [vista])
  // Clínica não tem Empresas. 'pacientes' foi unificado em Contatos — o
  // sessionStorage antigo pode trazer essa vista, que já não existe.
  useEffect(() => {
    // Clínica, cidadania e varejo (telefonia) vendem para PESSOA FÍSICA — não têm Empresas.
    if ((perfilClinica || perfilCidadania || perfilTelefonia) && vista === 'empresas') setVista('funil')
    if ((vista as string) === 'pacientes') setVista('contatos')
  }, [perfilClinica, perfilCidadania, perfilTelefonia, vista])
  // "Agendar" a partir do CRM: guarda o pré-preenchimento e navega pra Agenda
  function agendarNoCrm(prefill: { pacienteNome: string; pacienteTelefone?: string; contatoId?: string }) {
    try { sessionStorage.setItem('agenda_prefill', JSON.stringify(prefill)) } catch {}
    onIrAgenda?.()
  }
  // Abrir a conversa de WhatsApp interna (aba Mensagens) de um telefone.
  // `contatoId` (quando vem da ficha/oportunidade) VINCULA a conversa a ele: nós
  // sabemos de quem é o número — deixar o atendente vincular à mão seria pedir
  // que ele repita o que o sistema já sabe.
  const [abrirConversaTel, setAbrirConversaTel] = useState('')
  const [abrirConversaContatoId, setAbrirConversaContatoId] = useState('')
  function abrirWhatsAppInterno(telefone: string, contatoId?: string) {
    const tel = telefoneWhatsApp(telefone) || telefone
    if (!telefoneWhatsApp(telefone)) {
      // Sem número reconhecível não há conversa: abrir uma thread com número
      // inválido mandaria mensagem para sabe-se lá quem.
      toast(tr('crm.av.telefone-invalido'), 'erro')
      return
    }
    setAberto(null); setContatoModal(null)
    setAbrirConversaTel(tel)
    setAbrirConversaContatoId(contatoId || '')
    setVista('mensagens')
  }
  // Vindo de FORA do CRM (ex.: aniversariantes na home): a outra tela deixa o
  // telefone no sessionStorage e navega pra cá — mesmo padrão do agenda_prefill.
  // Chave consumida na leitura: recarregar não pode reabrir a conversa sozinho.
  useEffect(() => {
    const tel = consumirConversaWhatsApp()
    if (tel) abrirWhatsAppInterno(tel)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Mesma ponte, outro pedido: abrir a FICHA do contato (a home dos
  // aniversariantes manda o id). A ficha vive na lista `contatos`, que chega por
  // fetch — por isso guarda o id e abre quando a lista existir; abrir antes
  // seria abrir uma ficha vazia. Se o contato sumiu (excluido), avisa em vez de
  // deixar o clique morrer no silencio.
  const [fichaPedida, setFichaPedida] = useState('')
  useEffect(() => { setFichaPedida(consumirFichaContato()) }, [])
  useEffect(() => {
    if (!fichaPedida || carregando) return
    const c = contatos.find(x => x.id === fichaPedida)
    setFichaPedida('')
    if (!c) { toast(tr('crm.av.contato-sumiu'), 'erro'); return }
    setVista('contatos')
    setContatoModal(c)
  }, [fichaPedida, carregando, contatos])

  // Auto-scroll do funil ao arrastar um card para perto da borda (facilita chegar
  // em Ganho/Perdido). Regra compartilhada com a esteira de Processos — ver
  // lib/autoScrollKanban (era daqui que ela vinha; virou hook para não existir
  // em duas versões, e o hook ainda limpa o timer se a tela sair no meio do arraste).
  const { ref: funilRef, aoArrastar: autoScrollDrag, parar: pararAutoScroll } = useAutoScrollKanban<HTMLDivElement>()
  // NÃO existe menu suspenso de etapa aqui. Existiu por um dia (10/09) no lugar
  // da barra de arrastar, e o dono mandou tirar: "isso não faz sentido nenhum
  // existir". Quem navega o funil é a barra abaixo — um gesto só, contínuo.
  // A BARRA DE ARRASTAR DE LADO CONTINUA, e agora com CURSOR PRÓPRIO (dono,
  // 11/09: "sumiu a barra para arrastar para o lado... é o cursor"). Ela e o
  // menu suspenso não se substituem: o menu leva DIRETO a uma etapa, a barra é
  // o gesto contínuo de varrer o funil. A versão anterior era um scrollbar
  // NATIVO espelhado — e em sistema com barra sobreposta (Windows 11) o cursor
  // só aparece enquanto se rola: a barra ficava vazia, sem nada para pegar.
  // Matemática (tamanho, posição, clique no trilho) em lib/barraArraste.
  const trilhoRef = useRef<HTMLDivElement>(null)
  const [barra, setBarra] = useState<MetricasBarra>({ visivel: false, largura: 0, esquerda: 0 })
  const [alturaFunil, setAlturaFunil] = useState(0)
  const arrasteBarra = useRef<{ x0: number; esq0: number } | null>(null)
  const medidasBarra = () => {
    const el = funilRef.current, tr = trilhoRef.current
    return el && tr ? { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, trilho: tr.clientWidth } : null
  }
  const medirBarra = useCallback(() => {
    const el = funilRef.current, tr = trilhoRef.current
    if (!el || !tr) return
    setBarra(metricasBarra({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, trilho: tr.clientWidth, scrollLeft: el.scrollLeft }))
    // CABEÇALHO CONGELADO (dono, 11/09): para o topo da coluna ficar parado
    // enquanto os cards correm, quem rola para baixo tem que ser O QUADRO, não
    // a página — `position: sticky` gruda no ancestral que rola, e o quadro já
    // é um (tem overflow-x). A altura não pode ser fixa em CSS: os chips de
    // "Interessados em" quebram em 1, 2 ou 3 linhas e empurram o quadro para
    // baixo. Então ela vem da MEDIDA: o que sobra da janela abaixo do topo do
    // quadro, menos a barra inferior do celular.
    const topo = el.getBoundingClientRect().top
    const folga = 24 + (window.innerWidth < 768 ? 76 : 0)
    setAlturaFunil(Math.max(320, Math.round(window.innerHeight - topo - folga)))
  }, [])
  function pegarBarra(e: React.PointerEvent<HTMLDivElement>) {
    const el = funilRef.current, tr = trilhoRef.current, med = medidasBarra()
    if (!el || !tr || !med) return
    const m = metricasBarra({ ...med, scrollLeft: el.scrollLeft })
    if (!m.visivel) return
    const px = e.clientX - tr.getBoundingClientRect().left
    let esquerda = m.esquerda
    // Clicar no trilho (fora do cursor) leva o funil para aquele ponto e já
    // engata o arraste — é o que se espera de qualquer barra de rolagem.
    if (!pegouOCursor(px, m)) {
      esquerda = esquerdaCentradaEm(px, { trilho: med.trilho, largura: m.largura })
      el.scrollLeft = scrollDoCursor(esquerda, { ...med, largura: m.largura })
      medirBarra()
    }
    arrasteBarra.current = { x0: e.clientX, esq0: esquerda }
  }
  // O gesto vive na JANELA: soltar fora da barra TEM que terminar o arraste.
  // Preso ao elemento, o pointerup cai fora e qualquer passada de mouse depois
  // continua arrastando — o incidente do Gantt do Playbook em 10/09.
  useEffect(() => {
    function mover(ev: PointerEvent) {
      const a = arrasteBarra.current, el = funilRef.current, med = medidasBarra()
      if (!a || !el || !med) return
      const m = metricasBarra({ ...med, scrollLeft: el.scrollLeft })
      el.scrollLeft = scrollDoCursor(a.esq0 + (ev.clientX - a.x0), { ...med, largura: m.largura })
      medirBarra()
    }
    function soltar() { arrasteBarra.current = null }
    window.addEventListener('pointermove', mover)
    window.addEventListener('pointerup', soltar)
    window.addEventListener('pointercancel', soltar)
    return () => { window.removeEventListener('pointermove', mover); window.removeEventListener('pointerup', soltar); window.removeEventListener('pointercancel', soltar) }
  }, [medirBarra])
  // PRÓXIMAS ABORDAGENS — os lembretes das fichas reunidos num lugar só.
  // Não é pipeline: é a agenda de quem precisa ser abordado (hoje / semana).
  // Sai dos contatos já carregados; nada de chamada extra.
  const [abordagensAberto, setAbordagensAberto] = useState(false)
  const hojeYmd = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
  const abordagens = useMemo(() => {
    const hoje = hojeYmd()
    const fim = new Date(); fim.setDate(fim.getDate() + 7)
    const fimYmd = `${fim.getFullYear()}-${String(fim.getMonth() + 1).padStart(2, '0')}-${String(fim.getDate()).padStart(2, '0')}`
    const itens = contatos.flatMap(c => (c.proximosPassos || [])
      .filter(p => !p.feito)
      .map(p => ({ contato: c, passo: p })))
    const atrasadas = itens.filter(i => i.passo.quando < hoje).sort((a, b) => a.passo.quando.localeCompare(b.passo.quando))
    const deHoje = itens.filter(i => i.passo.quando === hoje)
    const semana = itens.filter(i => i.passo.quando > hoje && i.passo.quando <= fimYmd).sort((a, b) => a.passo.quando.localeCompare(b.passo.quando))
    return { atrasadas, hoje: deHoje, semana, urgentes: atrasadas.length + deHoje.length }
  }, [contatos])
  async function concluirAbordagem(contatoId: string, passoId: string) {
    const r = await fetch('/api/crm/contatos', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: contatoId, togglePasso: passoId }) }).then(x => x.json()).catch(() => null)
    if (r?.ok) carregar(); else toast(tr('crm.av.falha-abordagem'), 'erro')
  }

  const [contatoModal, setContatoModal] = useState<Contato | null | 'novo'>(null)
  // Abordagem rápida (primeira mensagem sem sair da lista de contatos)
  const [abordar, setAbordar] = useState<Contato | null>(null)
  const [empresaModal, setEmpresaModal] = useState<Empresa | null | 'novo'>(null)
  const [bulkModal, setBulkModal] = useState(false)
  // Pipelines (múltiplos funis)
  const [pipelines, setPipelines] = useState<{ id: string; nome: string; ordem: number }[]>([])
  const [pipelineSel, setPipelineSel] = useState('')
  const [pipelinesModal, setPipelinesModal] = useState(false)
  // Remede a barra. PRECISA rodar quando os DADOS mudam (negócios/etapas/
  // pipeline): as colunas chegam depois do fetch e o ResizeObserver não dispara
  // por conteúdo interno (o container não muda de caixa) — só com [vista] a
  // barra ficava sem nada pra rolar e "sumia".
  useEffect(() => {
    const el = funilRef.current
    if (vista !== 'funil' || !el) return
    medirBarra()
    const ro = new ResizeObserver(medirBarra); ro.observe(el)
    window.addEventListener('resize', medirBarra)
    return () => { ro.disconnect(); window.removeEventListener('resize', medirBarra) }
  }, [vista, negocios, estagios, pipelineSel, medirBarra])
  const [etapasModal, setEtapasModal] = useState(false)

  function csvEscape(v: any) { const s = String(v ?? ''); return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
  function exportarCSV() {
    const linhas = [['Nome', 'Telefone', 'Email', 'Empresa', 'Cargo', 'Observações'].join(';')]
    contatos.forEach((c: any) => linhas.push([c.nome, c.telefone, c.email, c.empresa, c.cargo, c.observacoes].map(csvEscape).join(';')))
    const blob = new Blob(['﻿' + linhas.join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a'); a.href = url; a.download = `contatos-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(url)
  }
  // Abre a PRÉVIA de importação (não importa direto): lê o arquivo em linhas/colunas
  // e deixa o usuário conferir e mapear as colunas antes de confirmar.
  const [importar, setImportar] = useState<{ linhas: string[][]; tipo?: string } | null>(null)
  async function importarCSV(file: File, tipo?: string) {
    if (!/\.csv$/i.test(file.name) && file.type && !/csv|excel|spreadsheet|text/.test(file.type)) {
      toast(tr('crm.av.envie-csv'), 'erro'); return
    }
    const txt = await file.text()
    // Barra arquivo binário (Excel .xlsx/.zip/.pdf) lido como texto — vira lixo (assinatura "PK", bytes de controle, caractere de substituição).
    const amostra = txt.slice(0, 4000)
    if (/^PK\x03\x04/.test(txt) || /%PDF-/.test(txt.slice(0, 8)) || /[\x00-\x08\x0E-\x1F]/.test(amostra) || (amostra.match(/�/g) || []).length > 3) {
      toast(tr('crm.av.parece-excel'), 'erro')
      return
    }
    const brutas = txt.replace(/\r/g, '').split('\n').filter(l => l.trim())
    if (!brutas.length) { toast(tr('crm.av.arquivo-vazio'), 'erro'); return }
    const sep = (brutas[0].match(/;/g) || []).length >= (brutas[0].match(/,/g) || []).length ? ';' : ','
    const linhas = brutas.map(l => l.split(sep).map(s => s.trim().replace(/^"|"$/g, '')))
    setImportar({ linhas, tipo })
  }

  function carregar() {
    Promise.all([
      fetch('/api/crm/estagios').then(r => r.json()),
      fetch(`/api/crm/negocios?lojaId=${encodeURIComponent(lojaAtiva)}`).then(r => r.json()),
      fetch(`/api/crm/contatos?lojaId=${encodeURIComponent(lojaAtiva)}`).then(r => r.json()),
      fetch('/api/crm/empresas').then(r => r.json()),
      fetch('/api/crm/pipelines').then(r => r.json()),
    ]).then(([e, n, c, emp, pl]) => {
      setEstagios(Array.isArray(e) ? e : [])
      setNegocios(Array.isArray(n) ? n : [])
      setContatos(Array.isArray(c) ? c : [])
      setEmpresas(Array.isArray(emp) ? emp : [])
      const pls = Array.isArray(pl) ? pl : []
      setPipelines(pls)
      // Frequência e procedimentos dos pacientes: atendimentos da Agenda (clínica)
      if (perfilClinica) carregarAgendamentos()
      // Turismo: as viagens cadastradas alimentam o vínculo "viagem de interesse"
      // e o filtro de interessados por viagem no funil.
      if (perfilTurismo) carregarViagens()
      setPipelineSel(prev => (prev && pls.some((p: any) => p.id === prev)) ? prev : (pls[0]?.id || ''))
      setCarregando(false)
    }).catch(() => setCarregando(false))
  }
  useEffect(() => { carregar() }, [lojaAtiva])

  function carregarViagens() {
    fetch('/api/viagens').then(r => r.json()).then(d => { if (Array.isArray(d?.viagens)) setViagens(d.viagens) }).catch(() => {})
  }
  // O perfil da instância chega DEPOIS que o CRM monta (a aba fica salva na
  // sessão e abre direto, enquanto /api/perfil-instancia ainda está no ar). O
  // carregar() do mount rodou com perfilTurismo=false e pulou as viagens — sem
  // este efeito, o seletor de viagem e os chips ficavam só com "Outro".
  useEffect(() => { if (perfilTurismo) carregarViagens() }, [perfilTurismo])

  // A mesma corrida acontece na clínica: com o perfil chegando depois, a lista
  // abria sem os atendimentos (frequência e filtro por procedimento vazios).
  // O carimbo evita buscar duas vezes quando o perfil já veio no mount e o
  // carregar() também pediu.
  const agendaPedidaEm = useRef(0)
  function carregarAgendamentos() {
    if (Date.now() - agendaPedidaEm.current < 2000) return
    agendaPedidaEm.current = Date.now()
    fetch('/api/agenda').then(r => r.json()).then(d => { if (Array.isArray(d?.agendamentos)) setAgendamentos(d.agendamentos) }).catch(() => {})
  }
  useEffect(() => {
    if (!perfilClinica) return
    carregarAgendamentos()
    fetch('/api/procedimentos').then(r => r.json())
      .then(d => setCatalogoProc(Array.isArray(d?.procedimentos) ? d.procedimentos.map((p: any) => p?.nome).filter(Boolean) : []))
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [perfilClinica])

  // Mover de etapa (arrastando ou pelo "Mover para" do card). O update é
  // otimista, MAS o erro não pode ser silencioso: engolir o 403/500 e recarregar
  // fazia o card voltar sozinho para a coluna de origem sem dizer nada — de
  // fora isso parece "arrastar está desabilitado" (queixa da Deny, 10/09).
  async function moverEstagio(neg: Negocio, estagioId: string) {
    if (neg.estagioId === estagioId) return
    const anterior = neg.estagioId
    setNegocios(ns => ns.map(n => n.id === neg.id ? { ...n, estagioId } : n))
    const r = await fetch('/api/crm/negocios', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: neg.id, estagioId }) }).catch(() => null)
    if (!r || !r.ok) {
      setNegocios(ns => ns.map(n => n.id === neg.id ? { ...n, estagioId: anterior } : n))
      toast(r?.status === 403
        ? tr('crm.sem-permissao-mover')
        : tr('crm.falha-mover'), 'erro')
      return
    }
    carregar()
  }

  const contatoDe = (id?: string) => contatos.find(c => c.id === id)
  const totalPorEstagio = (eid: string) => negocios.filter(n => n.estagioId === eid).reduce((s, n) => s + (Number(n.valor) || 0), 0)

  // ── Turismo: interessados POR VIAGEM ────────────────────────────────────────
  // A oportunidade referencia a viagem cadastrada (viagemId); sem viagem, cai em
  // "Outro (não especificado)". O filtro corta o funil e os chips CONTAM os
  // interessados de cada viagem — a clareza que a secretária pediu.
  const [viagens, setViagens] = useState<ViagemLite[]>([])
  const [filtroViagem, setFiltroViagem] = useState('') // '' = todas · 'outro' · 'fretamento' · viagemId
  const viagemDe = (id?: string) => viagens.find(v => v.id === id)
  const idsFretamento = useMemo(() => new Set(viagens.filter(v => v.tipo === 'fretamento').map(v => v.id)), [viagens])
  const passaFiltroViagem = (n: Negocio) =>
    !perfilTurismo || !filtroViagem || (
      filtroViagem === 'outro' ? !n.viagemId
      : filtroViagem === 'fretamento' ? (!!n.viagemId && idsFretamento.has(n.viagemId))
      : n.viagemId === filtroViagem)
  // Chips: PACOTES abertos/planejados um a um (mesmo com 0 — mostra que ninguém
  // se interessou ainda) + FRETAMENTOS agrupados num chip só (fretamento não
  // vende poltrona a interessado; listar cada um vira poluição — pedido do dono)
  // + "Outro (não especificado)".
  const chipsViagem = useMemo(() => {
    if (!perfilTurismo) return []
    const padrao = pipelines[0]?.id || '' // (padraoId é declarado mais abaixo)
    const doPipe = negocios.filter(n => (n.pipelineId || padrao) === pipelineSel)
    const conta = (f: (n: Negocio) => boolean) => doPipe.filter(f).length
    const pacotes = viagens
      .filter(v => (v.tipo || 'pacote') === 'pacote' && (['planejada', 'aberta'].includes(v.status || '') || doPipe.some(n => n.viagemId === v.id)))
      .sort((a, b) => (a.dataIda || '9999').localeCompare(b.dataIda || '9999'))
    const nFretamento = conta(x => !!x.viagemId && idsFretamento.has(x.viagemId))
    const temFretamento = nFretamento > 0 || viagens.some(v => v.tipo === 'fretamento' && ['planejada', 'aberta'].includes(v.status || ''))
    return [
      { id: '', rotulo: 'Todas', n: doPipe.length },
      ...pacotes.map(v => ({ id: v.id, rotulo: `${v.titulo}${v.dataIda ? ` · ${fmtDataViagem(v.dataIda)}` : ''}`, n: conta(x => x.viagemId === v.id) })),
      ...(temFretamento ? [{ id: 'fretamento', rotulo: tr('crm.fretamento'), n: nFretamento }] : []),
      { id: 'outro', rotulo: tr('crm.outro-nao-especificado'), n: conta(x => !x.viagemId) },
    ]
  }, [perfilTurismo, negocios, viagens, pipelineSel, pipelines, idsFretamento])
  // ── Clínica: o FUNIL POR MÊS (dono, 13/11). Com um mês escolhido, o quadro
  // mostra o que entrou e o que fechou nele; a chave (ligada por padrão) mantém
  // as abertas de meses anteriores, então nada aberto some. '' = todos os meses,
  // o quadro como sempre foi. Regra em lib/painelClinica (passaMesFunil).
  const [mesFunil, setMesFunil] = useState(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` })
  const [incluirAbertas, setIncluirAbertas] = useState(true)
  const intervaloFunil = useMemo(() => (/^\d{4}-\d{2}$/.test(mesFunil) ? intervaloMes(Number(mesFunil.slice(0, 4)), Number(mesFunil.slice(5, 7)) - 1) : null), [mesFunil])
  const passaFiltroMes = (n: Negocio) => !perfilClinica || !intervaloFunil || passaMesFunil(n as any, intervaloFunil[0], intervaloFunil[1], incluirAbertas)
  // Filtros por pipeline (negócio/etapa sem pipelineId caem no pipeline padrão = o primeiro)
  const padraoId = pipelines[0]?.id || ''
  const estagiosDoPipeline = (pid: string) => estagios.filter(e => (e.pipelineId || padraoId) === pid)
  const negociosDoPipeline = (pid: string) => negocios.filter(n => (n.pipelineId || padraoId) === pid)
  // Origens conhecidas (dropdown editável): padrões + as já usadas nos negócios
  const origensConhecidas = Array.from(new Set(['Indicação', 'Instagram', 'Ex-paciente', 'Tráfego pago', 'Tráfego orgânico', 'Prospecção ativa', 'Site', 'Google', 'Evento', ...negocios.map(n => (n.origem || '').trim()).filter(Boolean)])).sort((a, b) => a.localeCompare(b, 'pt'))
  // Legenda por aba (perfil-aware). Fica FORA da linha das abas para não deslocá-las.
  const subtitulo = perfilClinica
    ? (({ painel: tr('crm.sub-visao-agendamentos'), funil: tr('crm.dica-arraste-pacientes'), pacientes: tr('crm.sub-atendidos'), contatos: tr('crm.sub-nao-atendidos'), mensagens: tr('crm.sub-conversas'), playbook: tr('crm.sub-roteiro-clinica') } as Record<string, string>)[vista] || '')
    : (vista === 'funil' ? tr('crm.dica-arraste-negocios') : vista === 'contatos' ? tr('crm.sub-contatos') : tr('crm.sub-roteiro-vendas'))

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 6 }}>
        <h2 style={{ margin: 0, fontSize: 18, color: 'var(--v2-ink)', flexShrink: 0 }}>{tr('crm.titulo')}</h2>
        {/* flexWrap: sem ele a linha de abas não encolhia e as últimas opções
            (Mensagens, Biblioteca, "+ Nova oportunidade") saíam da área visível
            em tela menor — existiam, mas ninguém alcançava pra clicar. */}
        <div style={{ display: 'flex', gap: 4, background: 'var(--v2-surface2)', borderRadius: 10, padding: 3, flexWrap: 'wrap' }}>
          {((perfilClinica || perfilCidadania || perfilTelefonia
            ? [['painel', tr('crm.painel')], ['funil', tr('crm.funil')], ['contatos', tr('crm.contatos')], ['mensagens', tr('crm.mensagens')], ['playbook', tr('crm.biblioteca-vendas')]]
            : [['painel', tr('crm.painel')], ['funil', tr('crm.funil')], ['contatos', tr('crm.contatos')], ['empresas', tr('crm.empresas')], ['mensagens', tr('crm.mensagens')], ['playbook', tr('crm.biblioteca-vendas')]]
          ) as ['painel' | 'funil' | 'contatos' | 'empresas' | 'mensagens' | 'playbook', string][]).map(([v, l]) => (
            <button key={v} onClick={() => setVista(v)} style={{ padding: '7px 16px', borderRadius: 8, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 12.5, background: vista === v ? 'var(--v2-surface)' : 'transparent', color: vista === v ? 'var(--v2-ink)' : 'var(--v2-ink3)', boxShadow: vista === v ? '0 1px 3px rgba(0,0,0,0.1)' : 'none' }}>{l}</button>
          ))}
        </div>
        {vista === 'funil' && (
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
            {/* Discreto: só um contador. Vira alerta quando há atrasada/para hoje. */}
            <button onClick={() => setAbordagensAberto(true)} title={tr('crm.lembretes-dica')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '9px 14px', background: 'var(--v2-surface)', color: abordagens.urgentes ? 'var(--v2-amber)' : 'var(--v2-ink2)', border: `1px solid ${abordagens.urgentes ? 'var(--v2-amber-bg)' : 'var(--v2-rule)'}`, borderRadius: 10, fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0" /></svg>
              Próximas abordagens
              {abordagens.urgentes > 0 && (
                <span style={{ background: 'var(--v2-amber)', color: 'var(--v2-surface)', borderRadius: 999, fontSize: 10.5, fontWeight: 800, padding: '1px 7px' }}>{abordagens.urgentes}</span>
              )}
            </button>
            {podeEditar && <button onClick={() => setNovoModal(true)} disabled={bloquearCriarPorLoja} title={bloquearCriarPorLoja ? tr('crm.escolha-loja') : undefined} style={{ padding: '10px 18px', background: bloquearCriarPorLoja ? 'var(--v2-surface2)' : 'var(--marca, var(--v2-amber-on))', color: bloquearCriarPorLoja ? 'var(--v2-ink3)' : 'var(--marca-texto, var(--v2-ink))', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 13, cursor: bloquearCriarPorLoja ? 'not-allowed' : 'pointer' }}>+ {perfilClinica || perfilTurismo || perfilCidadania || perfilTelefonia ? tr('crm.nova-oportunidade') : tr('crm.novo-negocio')}</button>}
          </div>
        )}
        {vista === 'contatos' && (
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button onClick={exportarCSV} style={{ padding: '9px 14px', background: 'var(--v2-surface1)', color: 'var(--v2-ink2)', border: '1px solid var(--v2-rule)', borderRadius: 10, fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>{tr('crm.exportar')}</button>
            <label style={{ padding: '9px 14px', background: 'var(--v2-surface1)', color: 'var(--v2-ink2)', border: '1px solid var(--v2-rule)', borderRadius: 10, fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>
              Importar CSV
              <input type="file" accept=".csv,text/csv" style={{ display: 'none' }} onChange={e => { if (e.target.files?.[0]) importarCSV(e.target.files[0], perfilClinica ? 'lead' : undefined); e.target.value = '' }} />
            </label>
            {podeEditar && <button onClick={() => setBulkModal(true)} style={{ padding: '9px 14px', background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>{tr('crm.adicionar-varios')}</button>}
            {podeEditar && <button onClick={() => setContatoModal('novo')} style={{ padding: '9px 16px', background: 'var(--marca, var(--v2-amber-on))', color: 'var(--marca-texto, var(--v2-ink))', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>{tr('crm.novo')}</button>}
          </div>
        )}
        {vista === 'empresas' && podeEditar && (
          <button onClick={() => setEmpresaModal('novo')} style={{ marginLeft: 'auto', padding: '10px 18px', background: 'var(--marca, var(--v2-amber-on))', color: 'var(--marca-texto, var(--v2-ink))', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>{tr('crm.nova-empresa')}</button>
        )}
      </div>
      {subtitulo && <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--v2-ink3)' }}>{subtitulo}</p>}

      {/* Clínica: PAINEL DA SEMANA no topo do Painel (metas, comercial, paradas).
          O painel por funil, que já existia, continua logo abaixo. */}
      {perfilClinica && vista === 'painel' && !carregando && (
        <PainelSemanaClinica negocios={negocios} contatos={contatos} agendamentos={agendamentos} estagios={estagios} pipelines={pipelines}
          onAbrirNegocio={id => { const n = negocios.find(x => x.id === id); if (n) setAberto(n) }}
          onWhatsApp={(tel, contatoId) => abrirWhatsAppInterno(tel, contatoId)} />
      )}

      {/* Seletor de pipeline (funil e painel) */}
      {(vista === 'funil' || vista === 'painel') && pipelines.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{tr('crm.pipeline')}</span>
          <div style={{ display: 'flex', gap: 4, background: 'var(--v2-surface2)', borderRadius: 9, padding: 3, flexWrap: 'wrap' }}>
            {pipelines.map(p => (
              <button key={p.id} onClick={() => setPipelineSel(p.id)} style={{ padding: '6px 14px', borderRadius: 7, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 12, background: pipelineSel === p.id ? 'var(--v2-ink)' : 'transparent', color: pipelineSel === p.id ? 'var(--v2-surface)' : 'var(--v2-ink2)' }}>{p.nome}</button>
            ))}
          </div>
          {podeEditar && <button onClick={() => setEtapasModal(true)} style={{ padding: '6px 12px', background: 'var(--v2-surface)', color: 'var(--v2-ink2)', border: '1px solid var(--v2-rule)', borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>{tr('crm.editar-etapas')}</button>}
          {podeEditar && <button onClick={() => setPipelinesModal(true)} style={{ padding: '6px 12px', background: 'var(--v2-surface)', color: 'var(--v2-ink2)', border: '1px solid var(--v2-rule)', borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>{tr('crm.gerenciar-pipelines')}</button>}
        </div>
      )}

      {carregando ? <p style={{ color: 'var(--v2-ink3)' }}>{tr('conta.carregando')}</p> : vista === 'painel' ? (
        <PainelVendas negocios={negociosDoPipeline(pipelineSel)} estagios={estagiosDoPipeline(pipelineSel)} usuarios={usuarios} perfilClinica={perfilClinica} />
      ) : vista === 'contatos' ? (
        // Lista ÚNICA: leads e pacientes convivem aqui (o tipo vira só um selo).
        <ContatosLista contatos={contatos} negocios={negocios} onAbrir={c => setContatoModal(c)} podeExcluir={podeExcluir} onRecarregar={carregar} perfilClinica={perfilClinica} agendamentos={perfilClinica ? agendamentos : undefined} catalogoProcedimentos={perfilClinica ? catalogoProc : undefined} mostrarFrequencia={perfilClinica} onImportar={podeEditar ? (f => importarCSV(f, perfilClinica ? 'lead' : undefined)) : undefined} />
      ) : vista === 'empresas' ? (
        <EmpresasLista empresas={empresas} contatos={contatos} negocios={negocios} onAbrir={e => setEmpresaModal(e)} />
      ) : vista === 'mensagens' ? (
        <MensagensInbox contatos={contatos} negocios={negocios} perfilClinica={perfilClinica} podeExcluir={podeExcluir} podeEditar={podeEditar} onContatosMudou={carregar} abrirTel={abrirConversaTel} abrirContatoId={abrirConversaContatoId} onAbriuTel={() => { setAbrirConversaTel(''); setAbrirConversaContatoId('') }}
          onAbrirFicha={c => setContatoModal(c)}
          onAgendar={perfilClinica ? agendarNoCrm : undefined}
          onAbrirOportunidade={podeEditar ? (contatoId => { setNovoNegocioContatoId(contatoId); setNovoModal(true) }) : undefined} />
      ) : vista === 'playbook' ? (
        <BibliotecaVendasTela podeEditar={podeEditar} />
      ) : (
        <>
        {/* Clínica: mês do quadro + faixa Entraram → Agendaram → Compareceram → Fecharam */}
        {perfilClinica && (
          <FunilMesClinica negocios={negocios} agendamentos={agendamentos} contatos={contatos} pipelines={pipelines}
            mes={mesFunil} onMes={setMesFunil} incluirAbertas={incluirAbertas} onIncluirAbertas={setIncluirAbertas} />
        )}
        {/* Turismo: interessados por VIAGEM — cada chip conta os negócios do
            pipeline vinculados àquela viagem; sem vínculo = "Outro". */}
        {perfilTurismo && chipsViagem.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap', marginBottom: 12 }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{tr('crm.interessados')}</span>
            {chipsViagem.map(c => {
              const on = filtroViagem === c.id
              return (
                <button key={c.id || 'todas'} onClick={() => setFiltroViagem(on && c.id ? '' : c.id)} title={c.rotulo}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 9px', borderRadius: 999, border: on ? '1.5px solid var(--v2-info)' : '1px solid var(--v2-surface2)', background: on ? 'var(--v2-info-bg)' : 'var(--v2-surface)', color: on ? 'var(--v2-info)' : 'var(--v2-ink3)', fontSize: 10.5, fontWeight: 700, cursor: 'pointer', maxWidth: 240 }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.rotulo}</span>
                  <span style={{ background: on ? 'var(--v2-info)' : 'var(--v2-surface2)', color: on ? 'var(--v2-surface)' : 'var(--v2-ink3)', borderRadius: 999, fontSize: 9.5, fontWeight: 800, padding: '0 6px', flexShrink: 0 }}>{c.n}</span>
                </button>
              )
            })}
          </div>
        )}
        {/* Trilho + cursor NOSSOS (lib/barraArraste): visível o tempo todo,
            com largura mínima para caber o dedo. touchAction none para o dedo
            arrastar a barra em vez de rolar a página. */}
        <style>{`.crm-coluna-cards::-webkit-scrollbar{width:8px}.crm-coluna-cards::-webkit-scrollbar-thumb{background:var(--v2-rule);border-radius:999px}.crm-coluna-cards::-webkit-scrollbar-thumb:hover{background:#b5bcc6}.crm-coluna-cards::-webkit-scrollbar-track{background:transparent}`}</style>
        <div ref={trilhoRef} onPointerDown={pegarBarra} title={tr('crm.arraste-lado')}
          style={{ position: 'relative', height: barra.visivel ? 10 : 0, marginBottom: barra.visivel ? 8 : 0, borderRadius: 999, background: barra.visivel ? 'var(--v2-surface2)' : 'transparent', cursor: barra.visivel ? 'grab' : 'default', touchAction: 'none' }}>
          {barra.visivel && (
            <div style={{ position: 'absolute', top: 0, left: barra.esquerda, width: barra.largura, height: '100%', borderRadius: 999, background: 'var(--v2-ink3)' }} />
          )}
        </div>
        <div ref={funilRef} className="crm-kanban" onScroll={medirBarra} onDragOver={autoScrollDrag} onDrop={pararAutoScroll} onDragEnd={pararAutoScroll}
          style={{ display: 'flex', gap: 12, overflowX: 'auto', overflowY: 'hidden', paddingBottom: 12, alignItems: 'stretch', height: alturaFunil || 'calc(100vh - 260px)' }}>
          {estagiosDoPipeline(pipelineSel).map(est => {
            const cards = negocios.filter(n => n.estagioId === est.id && passaFiltroViagem(n) && passaFiltroMes(n))
            const cor = est.ganho ? 'var(--v2-ok)' : est.perdido ? 'var(--v2-hot)' : 'var(--v2-ink)'
            return (
              <div key={est.id}
                onDragOver={e => { e.preventDefault(); setOverCol(est.id) }}
                onDrop={() => { const n = negocios.find(x => x.id === dragId); if (n) moverEstagio(n, est.id); setDragId(null); setOverCol(null); pararAutoScroll() }}
                style={{ flex: '0 0 270px', width: 270, display: 'flex', flexDirection: 'column', minHeight: 0, boxSizing: 'border-box', background: overCol === est.id ? '#fff8e1' : 'var(--v2-surface1)', borderRadius: 12, padding: 10, border: overCol === est.id ? '1.5px dashed var(--v2-amber-on)' : '1.5px solid transparent' }}>
                {/* CABEÇALHO CONGELADO (dono, 11/09): nome, contagem e total
                    ficam FORA da área que rola — não é `sticky`. Sticky gruda
                    dentro da própria coluna, e a coluna curta (3 cards) sai da
                    tela inteira levando o cabeçalho junto; o quadro ficava com
                    metade dos títulos e metade não. Cada coluna rolando por
                    dentro é o desenho do ClickUp/Trello e o único que mantém a
                    LINHA INTEIRA de títulos parada. */}
                <div style={{ flexShrink: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 6px 10px' }}>
                    <span style={{ fontSize: 13, fontWeight: 800, color: cor }}>{est.nome}</span>
                    <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)' }}>{cards.length}</span>
                  </div>
                  {/* Clínica: o total é o dos cards VISÍVEIS (o mês filtra o quadro). */}
                  {cards.length > 0 && <p style={{ margin: '0 6px 8px', fontSize: 11, color: 'var(--v2-ink3)' }}>{fmtR$(perfilClinica ? cards.reduce((s, n) => s + (Number(n.valor) || 0), 0) : totalPorEstagio(est.id))}</p>}
                </div>
                {/* minHeight 0: sem isso o item flex se recusa a encolher abaixo
                    do conteúdo e a lista não rola — ela estoura a coluna. */}
                <div className="crm-coluna-cards" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', display: 'flex', flexDirection: 'column', gap: 8, paddingRight: 2 }}>
                  {cards.map(n => {
                    const ct = contatoDe(n.contatoId)
                    return (
                      <div key={n.id} draggable onDragStart={() => setDragId(n.id)} onDragEnd={() => { setDragId(null); setOverCol(null); pararAutoScroll() }}
                        onClick={() => setAberto(n)}
                        style={{ background: 'var(--v2-surface)', borderRadius: 10, padding: '10px 12px', boxShadow: '0 1px 4px rgba(0,0,0,0.06)', cursor: 'pointer', border: '1px solid var(--v2-rule)' }}>
                        <p style={{ margin: '0 0 4px', fontSize: 13.5, fontWeight: 700, color: 'var(--v2-ink)' }}>{n.titulo}</p>
                        {perfilTurismo && (
                          <span style={{ display: 'inline-block', marginBottom: 4, fontSize: 10, fontWeight: 800, color: n.viagemId ? 'var(--v2-info)' : 'var(--v2-ink3)', background: n.viagemId ? 'var(--v2-info-bg)' : 'var(--v2-surface1)', borderRadius: 999, padding: '2px 8px', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {viagemDe(n.viagemId)?.titulo || n.destinoDesejado || tr('crm.outro-nao-especificado')}
                          </span>
                        )}
                        {!!n.valor && <p style={{ margin: '0 0 4px', fontSize: 12.5, fontWeight: 700, color: 'var(--v2-ok)' }}>{fmtR$(n.valor)}</p>}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                          <span style={{ fontSize: 11, color: 'var(--v2-ink3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ct?.nome || tr('crm.sem-contato-badge')}</span>
                          {n.donoNome && <span style={{ fontSize: 10, color: 'var(--v2-ink3)', flexShrink: 0 }}>{n.donoNome.split(' ')[0]}</span>}
                        </div>
                        {n.proximoFollowUp && (() => { const atrasado = new Date(new Date(n.proximoFollowUp).setHours(23, 59, 59, 999)).getTime() < Date.now(); return (
                          <span style={{ display: 'inline-block', marginTop: 6, fontSize: 10, fontWeight: 700, color: atrasado ? 'var(--v2-hot)' : 'var(--v2-ink3)', background: atrasado ? 'var(--v2-hot-bg)' : 'var(--v2-surface2)', borderRadius: 999, padding: '2px 8px' }}>
                            {tr(atrasado ? 'crm.follow-atrasado' : 'crm.follow')} · {new Date(n.proximoFollowUp).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}
                          </span>
                        ) })()}
                        {(() => {
                          const prox = [...(n.agendamentos || [])].filter(a => !a.feito).sort((a, b) => a.quando.localeCompare(b.quando))[0]
                          if (!prox) return null
                          const atrasado = new Date(prox.quando + 'T23:59:59').getTime() < Date.now()
                          return (
                            <span style={{ display: 'inline-block', marginTop: 6, marginLeft: 6, fontSize: 10, fontWeight: 700, color: atrasado ? 'var(--v2-hot)' : 'var(--v2-info)', background: atrasado ? 'var(--v2-hot-bg)' : 'var(--v2-info-bg)', borderRadius: 999, padding: '2px 8px' }}>
                              {prox.canal} · {new Date(prox.quando + 'T00:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}
                            </span>
                          )
                        })()}
                        {/* Mover SEM arrastar: no celular/tablet o drag HTML5 não
                            existe, e no mouse a coluna de destino costuma estar
                            fora da tela. Um select nativo resolve os dois — e o
                            stopPropagation impede que o clique abra a ficha. */}
                        {podeEditar && (
                          <select value="" draggable={false} title={tr('crm.mover-etapa')}
                            onClick={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()} onTouchStart={e => e.stopPropagation()}
                            onChange={e => { const destino = e.target.value; if (destino) moverEstagio(n, destino) }}
                            style={{ marginTop: 8, width: '100%', padding: '4px 6px', borderRadius: 7, border: '1px solid var(--v2-rule)', background: 'var(--v2-surface1)', color: 'var(--v2-ink3)', fontFamily: 'inherit', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>
                            <option value="">{tr('crm.mover-para')}</option>
                            {estagiosDoPipeline(pipelineSel).filter(x => x.id !== est.id).map(x => (
                              <option key={x.id} value={x.id}>{x.nome}</option>
                            ))}
                          </select>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
        </>
      )}

      {/* Próximas abordagens — o que precisa ser feito HOJE e na semana, vindo
          dos lembretes das fichas. Nada a ver com o estágio do funil. */}
      {abordagensAberto && (
        <div onClick={fecharFora(() => setAbordagensAberto(false), { perguntar: false })} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
          <div onClick={e => e.stopPropagation()} className="soma10-no-invert" style={{ background: 'var(--v2-surface)', borderRadius: 16, maxWidth: 520, width: '100%', maxHeight: '85vh', overflowY: 'auto', padding: 22 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <h3 style={{ margin: 0, fontSize: 16, color: 'var(--v2-ink)' }}>{tr('crm.proximas-abordagens')}</h3>
              <span style={{ flex: 1 }} />
              <button onClick={() => setAbordagensAberto(false)} style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: 'var(--v2-ink3)', lineHeight: 1 }}>×</button>
            </div>
            <p style={{ margin: '0 0 16px', fontSize: 12.5, color: 'var(--v2-ink3)' }}>{tr('crm.lembretes-ajuda')}</p>
            {([
              [tr('crm.atrasadas'), abordagens.atrasadas, 'var(--v2-hot)'],
              ['Hoje', abordagens.hoje, 'var(--v2-amber)'],
              [tr('crm.proximos-7'), abordagens.semana, 'var(--v2-info)'],
            ] as [string, { contato: Contato; passo: ProximoPasso }[], string][]).map(([titulo, itens, cor]) => (
              <div key={titulo} style={{ marginBottom: 14 }}>
                <p style={{ margin: '0 0 6px', fontSize: 11, fontWeight: 800, color: cor, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{titulo} · {itens.length}</p>
                {itens.length === 0 ? (
                  <p style={{ margin: 0, fontSize: 12, color: 'var(--v2-ink3)' }}>{tr('crm.nada-aqui')}</p>
                ) : itens.map(({ contato: c, passo: p }) => (
                  <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 0', borderTop: '1px solid var(--v2-surface1)' }}>
                    <button onClick={() => concluirAbordagem(c.id, p.id)} title={tr('crm.marcar-feita')}
                      style={{ width: 17, height: 17, borderRadius: 5, border: '1.5px solid var(--v2-rule2)', background: 'var(--v2-surface)', cursor: 'pointer', flexShrink: 0 }} />
                    <span style={{ fontSize: 11.5, fontWeight: 700, color: cor, flexShrink: 0 }}>{p.quando.split('-').reverse().slice(0, 2).join('/')}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: 'var(--v2-ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.nome}</p>
                      <p style={{ margin: 0, fontSize: 11.5, color: 'var(--v2-ink3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.titulo}</p>
                    </div>
                    <button onClick={() => { setAbordagensAberto(false); setContatoModal(c) }} title={tr('crm.abrir-ficha-dica')}
                      style={{ background: 'none', border: 'none', color: 'var(--v2-info)', fontSize: 11.5, fontWeight: 800, cursor: 'pointer', flexShrink: 0, padding: 0 }}>{tr('crm.abrir-ficha')}</button>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      {novoModal && <NovoNegocioModal estagios={estagiosDoPipeline(pipelineSel)} pipelineId={pipelineSel} usuarios={usuarios} contatos={contatos} viagens={viagens} origens={origensConhecidas} perfilClinica={perfilClinica} perfilTurismo={perfilTurismo} perfilCidadania={perfilCidadania} perfilTelefonia={perfilTelefonia} lojaAtiva={lojaAtiva} contatoIdInicial={novoNegocioContatoId} onClose={() => { setNovoModal(false); setNovoNegocioContatoId('') }} onSalvo={() => { setNovoModal(false); setNovoNegocioContatoId(''); carregar() }} />}
      {aberto && <NegocioModal negocio={aberto} estagios={estagios} pipelines={pipelines} padraoId={padraoId} contato={contatoDe(aberto.contatoId)} usuarios={usuarios} viagens={viagens} podeExcluir={podeExcluir} perfilClinica={perfilClinica} perfilTurismo={perfilTurismo} perfilCidadania={perfilCidadania} perfilTelefonia={perfilTelefonia} onIrProcessos={onIrProcessos} onAgendar={perfilClinica ? agendarNoCrm : undefined} onAbrirWhatsApp={abrirWhatsAppInterno} onClose={() => setAberto(null)} onMudou={() => carregar()} onFechar={() => { setAberto(null); carregar() }} onClienteCriado={onClienteCriado} />}
      {abordar && <AbordagemModal contato={abordar} podeEditar={podeEditar}
        onClose={() => setAbordar(null)}
        onAbrirConversa={(tel, cid) => { setAbordar(null); abrirWhatsAppInterno(tel, cid) }}
        onAbrirOportunidade={podeEditar ? (contatoId => { setAbordar(null); setNovoNegocioContatoId(contatoId); setNovoModal(true) }) : undefined} />}
      {contatoModal && <ContatoModal contato={contatoModal === 'novo' ? null : contatoModal} podeExcluir={podeExcluir} perfilClinica={perfilClinica} perfilTurismo={perfilTurismo} perfilCidadania={perfilCidadania} perfilTelefonia={perfilTelefonia} lojaAtiva={lojaAtiva} tipoPadrao={perfilCidadania ? 'lead' : (vista === 'contatos' && perfilClinica ? 'lead' : 'paciente')} onAgendar={perfilClinica ? agendarNoCrm : undefined}
        onAbrirWhatsApp={(telefone, contatoId) => {
          // `telefone` vem do formulário (a ficha acabou de salvar): a lista em
          // memória ainda tem o número antigo e abordaria o número errado.
          const c = contatos.find(x => x.id === contatoId)
          setContatoModal(null)
          if (c) setAbordar({ ...c, telefone })
          carregar()
        }}
        onAbrirOportunidade={podeEditar ? (contatoId => { setContatoModal(null); setNovoNegocioContatoId(contatoId); setNovoModal(true) }) : undefined}
        onClose={() => setContatoModal(null)} onSalvo={() => { setContatoModal(null); carregar() }} />}
      {importar && <ImportarContatosModal linhas={importar.linhas} tipo={importar.tipo} perfilClinica={perfilClinica} perfilTelefonia={perfilTelefonia} lojas={lojasTel} lojaAtiva={lojaAtiva} onClose={() => setImportar(null)} onImportado={() => { setImportar(null); carregar() }} />}
      {bulkModal && <BulkContatosModal perfilTelefonia={perfilTelefonia} lojas={lojasTel} lojaAtiva={lojaAtiva} onClose={() => setBulkModal(false)} onSalvo={() => { setBulkModal(false); carregar() }} />}
      {empresaModal && <EmpresaModal empresa={empresaModal === 'novo' ? null : empresaModal} contatos={contatos} negocios={negocios} podeExcluir={podeExcluir}
        onAbrirContato={c => { setEmpresaModal(null); setContatoModal(c) }}
        onClose={() => setEmpresaModal(null)} onSalvo={() => { setEmpresaModal(null); carregar() }} />}
      {pipelinesModal && <PipelinesModal pipelines={pipelines} podeExcluir={podeExcluir} onClose={() => setPipelinesModal(false)} onMudou={carregar} />}
      {etapasModal && <EtapasModal pipelineId={pipelineSel} pipelineNome={pipelines.find(p => p.id === pipelineSel)?.nome || ''} estagios={estagiosDoPipeline(pipelineSel)} onClose={() => setEtapasModal(false)} onMudou={carregar} />}
    </div>
  )
}

const inputStyle: React.CSSProperties = { width: '100%', padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box' }
const labelStyle: React.CSSProperties = { display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 6 }

function PainelVendas({ negocios, estagios, usuarios, perfilClinica = false }: { negocios: Negocio[]; estagios: Estagio[]; usuarios: any[]; perfilClinica?: boolean }) {
  const tr = useT()
  const agora = new Date(), m = agora.getMonth(), y = agora.getFullYear()
  const noMes = (iso?: string) => { if (!iso) return false; const d = new Date(iso); return d.getMonth() === m && d.getFullYear() === y }
  const abertos = negocios.filter(n => n.status === 'aberto')
  const ganhos = negocios.filter(n => n.status === 'ganho')
  const ganhosMes = ganhos.filter(n => noMes(n.atualizadoEm))
  const valorAberto = abertos.reduce((s, n) => s + (Number(n.valor) || 0), 0)
  const valorGanhoMes = ganhosMes.reduce((s, n) => s + (Number(n.valor) || 0), 0)
  const perdidos = negocios.filter(n => n.status === 'perdido')
  const valorPerdido = perdidos.reduce((s, n) => s + (Number(n.valor) || 0), 0)
  const winRate = negocios.length > 0 ? Math.round((ganhos.length / negocios.length) * 100) : 0
  const valorOportunidades = negocios.reduce((s, n) => s + (Number(n.valor) || 0), 0)
  const valorConvertido = ganhos.reduce((s, n) => s + (Number(n.valor) || 0), 0)
  const conversaoValor = valorOportunidades > 0 ? Math.round((valorConvertido / valorOportunidades) * 100) : 0
  const ticket = ganhos.length > 0 ? valorConvertido / ganhos.length : 0
  const colsAbertas = estagios.filter(e => !e.ganho && !e.perdido)
  const porVendedor = Object.values(abertos.reduce((acc: any, n) => {
    const k = n.donoNome || '—'; acc[k] = acc[k] || { nome: k, qtd: 0, valor: 0 }; acc[k].qtd++; acc[k].valor += Number(n.valor) || 0; return acc
  }, {})).sort((a: any, b: any) => b.valor - a.valor)
  // De onde vêm os negócios (todas as situações — mede o canal, não o resultado)
  const porOrigem = (Object.values(negocios.reduce((acc: any, n) => {
    const k = (n.origem || '').trim(); if (!k) return acc
    acc[k] = acc[k] || { nome: k, qtd: 0 }; acc[k].qtd++; return acc
  }, {})) as { nome: string; qtd: number }[]).sort((a, b) => b.qtd - a.qtd).slice(0, 8)
  // Clínica: mesma pergunta, resposta em pizza e pela lista FECHADA do dropdown.
  // useMemo porque o hover re-renderiza a cada movimento do mouse: recontar as
  // fatias a cada pixel seria trabalho jogado fora.
  const pizza = useMemo(() => pizzaOrigens(negocios), [negocios])
  // Fatia sob o mouse + onde ele está DENTRO do quadro do gráfico (o tooltip é
  // posicionado em relação a esse quadro, não à página — a tela rola).
  const [hoverFatia, setHoverFatia] = useState<{ nome: string; x: number; y: number } | null>(null)
  const pizzaBoxRef = useRef<HTMLDivElement>(null)
  function moverNaPizza(e: { clientX: number; clientY: number }, nome: string) {
    const r = pizzaBoxRef.current?.getBoundingClientRect()
    if (!r) return
    setHoverFatia({ nome, x: e.clientX - r.left, y: e.clientY - r.top })
  }

  const Card = ({ titulo, valor, sub, cor }: { titulo: string; valor: string; sub?: string; cor?: string }) => (
    <div style={{ background: 'var(--v2-surface)', borderRadius: 14, padding: 18, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
      <p style={{ margin: 0, fontSize: 12, color: 'var(--v2-ink3)', fontWeight: 600 }}>{titulo}</p>
      <p style={{ margin: '6px 0 0', fontSize: 24, fontWeight: 800, color: cor || 'var(--v2-ink)' }}>{valor}</p>
      {sub && <p style={{ margin: '2px 0 0', fontSize: 11.5, color: 'var(--v2-ink3)' }}>{sub}</p>}
    </div>
  )

  return (
    <div style={{ maxWidth: 920 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 18 }}>
        <Card titulo="Em aberto" valor={fmtR$(valorAberto)} sub={tr('crm.n-negocios', { n: abertos.length })} />
        <Card titulo="Ganho no mês" valor={fmtR$(valorGanhoMes)} sub={tr('crm.n-vendas', { n: ganhosMes.length })} cor="var(--v2-ok)" />
        <Card titulo="Win rate" valor={`${winRate}%`} sub={tr('crm.win-rate-sub', { ganhos: ganhos.length, total: negocios.length })} />
        <Card titulo="Conversão (R$)" valor={`${conversaoValor}%`} sub={`${fmtR$(valorConvertido)} de ${fmtR$(valorOportunidades)}`} />
        <Card titulo="Ticket médio" valor={fmtR$(ticket)} sub="negócios ganhos" />
        <Card titulo="Perdidas" valor={fmtR$(valorPerdido)} sub={tr('crm.n-oportunidades', { n: perdidos.length })} cor="var(--v2-hot)" />
      </div>

      <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--v2-ink)', display: 'block', marginBottom: 10 }}>{tr('crm.funil-aberto')}</span>
      <div style={{ background: 'var(--v2-surface)', borderRadius: 14, padding: 18, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', marginBottom: 18 }}>
        {colsAbertas.map(e => {
          const ns = abertos.filter(n => n.estagioId === e.id)
          const val = ns.reduce((s, n) => s + (Number(n.valor) || 0), 0)
          const maxQtd = Math.max(1, ...colsAbertas.map(c => abertos.filter(n => n.estagioId === c.id).length))
          return (
            <div key={e.id} style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
              <span style={{ width: 120, fontSize: 12.5, fontWeight: 700, color: 'var(--v2-ink2)', flexShrink: 0 }}>{e.nome}</span>
              <div style={{ flex: 1, height: 22, background: 'var(--v2-surface1)', borderRadius: 6, overflow: 'hidden' }}>
                <div style={{ width: `${(ns.length / maxQtd) * 100}%`, height: '100%', background: 'var(--v2-amber-on)', minWidth: ns.length ? 6 : 0 }} />
              </div>
              <span style={{ width: 130, textAlign: 'right', fontSize: 12, color: 'var(--v2-ink3)', flexShrink: 0 }}>{ns.length} · {fmtR$(val)}</span>
            </div>
          )
        })}
      </div>

      <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--v2-ink)', display: 'block', marginBottom: 10 }}>{perfilClinica ? tr('crm.origem-leads') : tr('crm.origem-negocios')}</span>
      {perfilClinica ? (
        /* Pizza (rosca) da origem — a lista do dropdown é fechada (lib/origensLead),
           então cada fatia é um canal de verdade e a soma fecha o total de leads
           deste funil. Grafias antigas caem no balde certo; o que ninguém
           preencheu aparece como "Sem origem", em vez de sumir. */
        <div style={{ background: 'var(--v2-surface)', borderRadius: 14, padding: 18, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', marginBottom: 18 }}>
          {pizza.total === 0 ? <p style={{ margin: 0, fontSize: 13, color: 'var(--v2-ink3)' }}>{tr('crm.sem-oportunidade')}</p> : (
            <div ref={pizzaBoxRef} onMouseLeave={() => setHoverFatia(null)}
              style={{ position: 'relative', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 24 }}>
              <div style={{ position: 'relative', width: 180, height: 180, flexShrink: 0 }}>
                <svg width="180" height="180" viewBox="0 0 180 180" role="img" aria-label={tr('crm.origem-leads')}>
                  {fatiaUnica(pizza.fatias)
                    ? <circle cx="90" cy="90" r="66" fill="none" stroke={pizza.fatias[0].cor} strokeWidth="42"
                        style={{ cursor: 'pointer' }} onMouseMove={e => moverNaPizza(e, pizza.fatias[0].nome)} onClick={e => moverNaPizza(e, pizza.fatias[0].nome)} />
                    : pizza.fatias.map(f => {
                      const ativa = hoverFatia?.nome === f.nome
                      // A fatia sob o mouse SALTA para fora e as outras esmaecem —
                      // é o que diz "é desta que estou falando" sem escrever nada.
                      const [dx, dy] = ativa ? deslocamentoFatia(f.anguloInicio, f.anguloFim, 7) : [0, 0]
                      return (
                        <path key={f.nome} d={fatiaPath(90, 90, 87, 45, f.anguloInicio, f.anguloFim)} fill={f.cor} stroke="var(--v2-surface)" strokeWidth="1.5"
                          onMouseMove={e => moverNaPizza(e, f.nome)} onClick={e => moverNaPizza(e, f.nome)}
                          style={{ cursor: 'pointer', transform: `translate(${dx}px, ${dy}px)`, opacity: hoverFatia && !ativa ? 0.32 : 1, transition: 'transform .15s ease, opacity .15s ease' }} />
                      )
                    })}
                </svg>
                {/* O miolo troca de assunto no hover: total do funil -> a fatia. */}
                <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none', textAlign: 'center', padding: '0 46px' }}>
                  {(() => {
                    const f = hoverFatia ? pizza.fatias.find(x => x.nome === hoverFatia.nome) : null
                    if (!f) return (<>
                      <span style={{ fontSize: 26, fontWeight: 800, color: 'var(--v2-ink)', lineHeight: 1 }}>{pizza.total}</span>
                      <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)' }}>{pizza.total === 1 ? 'lead' : 'leads'}</span>
                    </>)
                    return (<>
                      <span style={{ fontSize: 24, fontWeight: 800, color: f.cor, lineHeight: 1 }}>{Math.round(f.pct)}%</span>
                      <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--v2-ink2)', lineHeight: 1.25, marginTop: 3 }}>{f.nome}</span>
                    </>)
                  })()}
                </div>
              </div>
              <div style={{ flex: 1, minWidth: 210 }}>
                {pizza.fatias.map(f => {
                  const ativa = hoverFatia?.nome === f.nome
                  return (
                    <div key={f.nome} onMouseMove={e => moverNaPizza(e, f.nome)} onClick={e => moverNaPizza(e, f.nome)}
                      style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', margin: '0 -8px', borderBottom: '1px solid var(--v2-surface1)', borderRadius: 8, cursor: 'pointer', background: ativa ? 'var(--v2-surface1)' : 'transparent', opacity: hoverFatia && !ativa ? 0.5 : 1, transition: 'background .15s, opacity .15s' }}>
                      <span style={{ width: 10, height: 10, borderRadius: 3, background: f.cor, flexShrink: 0 }} />
                      <span style={{ flex: 1, fontSize: 12.5, fontWeight: ativa ? 800 : 600, color: 'var(--v2-ink2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.nome}</span>
                      <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--v2-ink)' }}>{f.qtd}</span>
                      <span style={{ fontSize: 11.5, color: 'var(--v2-ink3)', width: 42, textAlign: 'right' }}>{Math.round(f.pct)}%</span>
                    </div>
                  )
                })}
                <p style={{ margin: '8px 0 0', fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('crm.fatia-dica')}</p>
              </div>

              {/* Detalhe do canal — a pergunta seguinte à do gráfico: não só de onde
                  vêm os leads, mas quantos FECHARAM e quanto entrou. Segue o mouse e
                  vira para o outro lado quando não cabe à direita. */}
              {(() => {
                const f = hoverFatia ? pizza.fatias.find(x => x.nome === hoverFatia.nome) : null
                if (!f || !hoverFatia) return null
                const largura = pizzaBoxRef.current?.clientWidth || 0
                const paraEsquerda = largura > 0 && hoverFatia.x + 220 > largura
                const linha = (rot: string, val: string, cor?: string) => (
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 11.5, padding: '2px 0' }}>
                    <span style={{ color: 'var(--v2-ink3)' }}>{rot}</span><span style={{ fontWeight: 700, color: cor || 'var(--v2-ink)' }}>{val}</span>
                  </div>
                )
                return (
                  <div style={{ position: 'absolute', left: hoverFatia.x, top: hoverFatia.y, transform: `translate(${paraEsquerda ? 'calc(-100% - 14px)' : '14px'}, -50%)`, pointerEvents: 'none', zIndex: 5, width: 196, background: 'var(--v2-surface)', border: '1px solid var(--v2-rule)', borderRadius: 12, boxShadow: '0 8px 24px rgba(0,0,0,0.14)', padding: '10px 12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                      <span style={{ width: 9, height: 9, borderRadius: 3, background: f.cor, flexShrink: 0 }} />
                      <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--v2-ink)' }}>{f.nome}</span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--v2-ink2)', marginBottom: 8 }}>
                      <b style={{ color: 'var(--v2-ink)' }}>{f.qtd}</b> {f.qtd === 1 ? 'lead' : 'leads'} · {Math.round(f.pct)}% do funil
                    </div>
                    {linha(tr('crm.em-aberto'), String(f.abertos))}
                    {linha(tr('crm.ganhos'), String(f.ganhos), 'var(--v2-ok)')}
                    {linha(tr('crm.perdidos'), String(f.perdidos), f.perdidos ? 'var(--v2-hot)' : undefined)}
                    <div style={{ borderTop: '1px solid var(--v2-rule)', marginTop: 6, paddingTop: 6 }}>
                      {linha(tr('crm.conversao'), `${Math.round(f.conversao)}%`)}
                      {linha(tr('crm.valor-ganho'), fmtR$(f.valorGanho), f.valorGanho ? 'var(--v2-ok)' : undefined)}
                    </div>
                  </div>
                )
              })()}
            </div>
          )}
        </div>
      ) : (
      <div style={{ background: 'var(--v2-surface)', borderRadius: 14, padding: 18, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', marginBottom: 18 }}>
        {porOrigem.length === 0 ? <p style={{ margin: 0, fontSize: 13, color: 'var(--v2-ink3)' }}>{tr('crm.sem-origem-negocio')}</p> : porOrigem.map(o => (
          <div key={o.nome} style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
            <span style={{ width: 120, fontSize: 12.5, fontWeight: 700, color: 'var(--v2-ink2)', flexShrink: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.nome}</span>
            <div style={{ flex: 1, height: 18, background: 'var(--v2-surface1)', borderRadius: 6, overflow: 'hidden' }}>
              <div style={{ width: `${(o.qtd / porOrigem[0].qtd) * 100}%`, height: '100%', background: 'var(--v2-ink)', minWidth: 6, borderRadius: 6 }} />
            </div>
            <span style={{ width: 40, textAlign: 'right', fontSize: 12.5, fontWeight: 800, color: 'var(--v2-ink)', flexShrink: 0 }}>{o.qtd}</span>
          </div>
        ))}
      </div>
      )}

      <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--v2-ink)', display: 'block', marginBottom: 10 }}>{perfilClinica ? tr('crm.pipeline-responsavel') : tr('crm.pipeline-vendedor')}</span>
      <div style={{ background: 'var(--v2-surface)', borderRadius: 14, padding: 18, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
        {porVendedor.length === 0 ? <p style={{ margin: 0, fontSize: 13, color: 'var(--v2-ink3)' }}>{tr('crm.sem-negocio')}</p> : porVendedor.map((v: any) => (
          <div key={v.nome} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--v2-surface1)' }}>
            <span style={{ fontSize: 13, color: 'var(--v2-ink)' }}>{v.nome}</span>
            <span style={{ fontSize: 12.5, color: 'var(--v2-ink3)' }}>{tr('crm.n-negocios', { n: v.qtd })} · <b style={{ color: 'var(--v2-ink)' }}>{fmtR$(v.valor)}</b></span>
          </div>
        ))}
      </div>
    </div>
  )
}

const CANAL: Record<string, { rotulo: string; cor: string }> = {
  whatsapp: { rotulo: 'crm.inter.whatsapp', cor: 'var(--v2-ok)' }, ligacao: { rotulo: 'crm.inter.ligacao', cor: 'var(--v2-info)' }, email: { rotulo: 'crm.inter.email', cor: '#7c3aed' },
}
type Passo = { id: string; dia: number; canal: string; titulo: string; script: string }

function BulkContatosModal({ perfilTelefonia = false, lojas = [], lojaAtiva = '', onClose, onSalvo }: { perfilTelefonia?: boolean; lojas?: { id: string; nome: string; codigo?: string }[]; lojaAtiva?: string; onClose: () => void; onSalvo: () => void }) {
  const tr = useT()
  const [texto, setTexto] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [lojaDestino, setLojaDestino] = useState(lojaAtiva)
  // Aceita o EXPORT do ERP (mapeia por cabeçalho: Nome, DDD+Celular, CPF, Nascimento…)
  // OU o formato simples (Nome ; Telefone ; Email ; Empresa).
  const { linhas, ignoradas } = useMemo(() => parseContatosPlanilha(texto), [texto])
  async function onArquivo(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return
    const buf = await f.arrayBuffer()
    let t = new TextDecoder('utf-8', { fatal: false }).decode(buf)
    if (t.includes('�')) t = new TextDecoder('windows-1252').decode(buf) // ERP Windows/Excel (Latin-1)
    setTexto(t); e.target.value = ''
  }
  async function salvar() {
    if (!linhas.length) { toast(tr('crm.av.cole-contato'), 'erro'); return }
    if (perfilTelefonia && !lojaDestino) { toast(tr('crm.av.escolha-loja'), 'erro'); return }
    setSalvando(true)
    const r = await fetch('/api/crm/contatos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lote: linhas, ...(lojaDestino ? { lojaId: lojaDestino } : {}) }) }).then(x => x.json()).catch(() => null)
    setSalvando(false)
    if (r?.ok) { toast(tr('crm.aviso-importados', { n: r.criados }), 'sucesso'); onSalvo() } else toast(r?.error || tr('crm.falha-importar'), 'erro')
  }
  return (
    <div onClick={fecharFora(onClose)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
      <div onClick={e => e.stopPropagation()} className="soma10-no-invert" style={{ background: 'var(--v2-surface)', borderRadius: 16, maxWidth: 520, width: '100%', maxHeight: '90vh', overflowY: 'auto', padding: 22 }}>
        <h3 style={{ margin: '0 0 6px', fontSize: 16, color: 'var(--v2-ink)' }}>{tr('crm.importar')}</h3>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
          <p style={{ margin: 0, fontSize: 12.5, color: 'var(--v2-ink3)', flex: 1, minWidth: 180 }}>{tr('crm.envie-o')}<b>{tr('crm.csv-sistema')}</b>{tr('crm.importar-reconhece')}<code style={{ background: 'var(--v2-surface1)', padding: '1px 5px', borderRadius: 4 }}>Nome ; Telefone ; Email ; Empresa</code></p>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 12px', background: 'var(--v2-ink)', color: 'var(--v2-surface)', borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap' }}>
            Enviar arquivo
            <input type="file" accept=".csv,.txt,text/csv" onChange={onArquivo} style={{ display: 'none' }} />
          </label>
        </div>
        {perfilTelefonia && (
          <div style={{ marginBottom: 12 }}>
            <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 5 }}>{tr('crm.loja-destino')}</label>
            <select value={lojaDestino} onChange={e => setLojaDestino(e.target.value)} style={{ width: '100%', maxWidth: 300, padding: '9px 11px', borderRadius: 9, border: `1.5px solid ${lojaDestino ? 'var(--v2-rule)' : 'var(--v2-hot-bg)'}`, fontSize: 13, background: 'var(--v2-surface)', fontFamily: 'inherit' }}>
              <option value="">{tr('crm.selecione-loja')}</option>
              {lojas.map(l => <option key={l.id} value={l.id}>{l.nome}{l.codigo ? ` (${l.codigo})` : ''}</option>)}
            </select>
          </div>
        )}
        <textarea lang="pt-BR" value={texto} onChange={e => setTexto(e.target.value)} placeholder={'Cole aqui ou envie o .csv…\nJoão Silva ; 5511999990000 ; joao@x.com ; Loja Y'}
          style={{ width: '100%', minHeight: 180, padding: '12px 14px', borderRadius: 10, border: '1.5px solid var(--v2-rule)', fontSize: 12.5, fontFamily: 'monospace', boxSizing: 'border-box', resize: 'vertical', lineHeight: 1.5 }} />
        <div style={{ margin: '8px 0 12px', fontSize: 12.5 }}>{texto.trim() ? <><strong style={{ color: linhas.length ? 'var(--v2-ok)' : 'var(--v2-hot)' }}>{tr('crm.n-contatos-prontos', { n: linhas.length })}</strong>{ignoradas > 0 && <span style={{ color: 'var(--v2-amber)' }}>{tr('crm.n-ignoradas', { n: ignoradas })}</span>}</> : <span style={{ color: 'var(--v2-ink3)' }}>{tr('crm.importar-previa')}</span>}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button onClick={salvar} disabled={salvando || linhas.length === 0} style={{ flex: 1, padding: '11px 0', background: linhas.length ? 'var(--v2-ok)' : 'var(--v2-surface2)', color: linhas.length ? 'var(--v2-surface)' : 'var(--v2-ink3)', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 13, cursor: linhas.length ? 'pointer' : 'not-allowed' }}>{salvando ? tr('crm.importando') : tr('crm.importar-n', { n: linhas.length || '' })}</button>
          <button onClick={onClose} style={{ padding: '11px 16px', background: 'var(--v2-surface2)', color: 'var(--v2-ink2)', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>{tr('comum.cancelar')}</button>
        </div>
      </div>
    </div>
  )
}

// Vincula contato/negócio a uma empresa por empresaId OU pelo nome (texto) batendo
function ligadosEmpresa(emp: Empresa, contatos: Contato[], negocios: Negocio[]) {
  const nome = (emp.nome || '').toLowerCase()
  const cts = contatos.filter(c => c.empresaId === emp.id || (c.empresa && c.empresa.toLowerCase() === nome))
  const negs = negocios.filter(n => n.empresaId === emp.id || ((n as any).empresa && (n as any).empresa.toLowerCase() === nome))
  return { cts, negs }
}

function EmpresasLista({ empresas, contatos, negocios, onAbrir }: { empresas: Empresa[]; contatos: Contato[]; negocios: Negocio[]; onAbrir: (e: Empresa) => void }) {
  const tr = useT()
  if (empresas.length === 0) return <div style={{ background: 'var(--v2-surface)', borderRadius: 14, padding: '50px 20px', textAlign: 'center', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}><p style={{ margin: 0, fontSize: 14, color: 'var(--v2-ink3)' }}>{tr('crm.sem-empresa')}</p></div>
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
      {empresas.map(e => {
        const { cts, negs } = ligadosEmpresa(e, contatos, negocios)
        const aberto = negs.filter(n => n.status === 'aberto').reduce((s, n) => s + (Number(n.valor) || 0), 0)
        return (
          <div key={e.id} onClick={() => onAbrir(e)} style={{ background: 'var(--v2-surface)', borderRadius: 12, padding: 14, boxShadow: '0 1px 4px rgba(0,0,0,0.06)', border: '1px solid var(--v2-rule)', cursor: 'pointer' }}>
            <p style={{ margin: '0 0 4px', fontSize: 14, fontWeight: 700, color: 'var(--v2-ink)' }}>{e.nome}</p>
            {e.segmento && <p style={{ margin: '0 0 8px', fontSize: 12, color: 'var(--v2-ink3)' }}>{e.segmento}</p>}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--v2-ink2)', background: 'var(--v2-surface2)', borderRadius: 999, padding: '2px 8px' }}>{tr('crm.n-contatos', { n: cts.length })}</span>
              <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--v2-info)', background: 'var(--v2-info-bg)', borderRadius: 999, padding: '2px 8px' }}>{tr('crm.n-negocios', { n: negs.length })}</span>
              {aberto > 0 && <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--v2-ok)', background: 'var(--v2-ok-bg)', borderRadius: 999, padding: '2px 8px' }}>{fmtR$(aberto)} em aberto</span>}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function EmpresaModal({ empresa, contatos, negocios, onClose, onSalvo, podeExcluir = false, onAbrirContato }: { empresa: Empresa | null; contatos: Contato[]; negocios: Negocio[]; onClose: () => void; onSalvo: () => void; podeExcluir?: boolean; onAbrirContato?: (c: Contato) => void }) {
  const tr = useT()
  const [f, setF] = useState<any>({ nome: empresa?.nome || '', cnpj: formatarCnpj((empresa as any)?.cnpj), segmento: empresa?.segmento || '', site: empresa?.site || '', instagram: empresa?.instagram || '', telefone: empresa?.telefone || '', observacoes: empresa?.observacoes || '' })
  const [salvando, setSalvando] = useState(false)
  const lig = empresa ? ligadosEmpresa(empresa, contatos, negocios) : { cts: [], negs: [] }

  // Vínculo com contatos, aqui mesmo — inclusive na CRIAÇÃO (a empresa nasce
  // com gente dentro; antes era criar, ir em Contatos e editar um por um).
  // Pendente até salvar: a empresa nova só tem id depois do POST.
  const [vincularIds, setVincularIds] = useState<string[]>([])
  const [desvincularIds, setDesvincularIds] = useState<string[]>([])
  const [buscaCt, setBuscaCt] = useState('')
  const [seletorAberto, setSeletorAberto] = useState(false)

  const jaLigados = lig.cts.filter(c => !desvincularIds.includes(c.id))
  const pendentes = contatos.filter(c => vincularIds.includes(c.id))
  const naFicha = [...jaLigados, ...pendentes]
  const candidatos = useMemo(() => {
    const q = semAcento(buscaCt.trim())
    const fora = contatos.filter(c => !naFicha.some(x => x.id === c.id))
    const lista = q ? fora.filter(c => semAcento(c.nome).includes(q) || semAcento(c.empresa || '').includes(q)) : fora
    return lista.slice(0, 30) // lista longa: sem busca, só os primeiros
  }, [contatos, naFicha, buscaCt])

  async function salvar() {
    if (!f.nome.trim()) return
    setSalvando(true)
    const corpo = { ...f, cnpj: soDigitosCnpj(f.cnpj) }
    let id = empresa?.id || ''
    if (id) await fetch('/api/crm/empresas', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, ...corpo }) }).catch(() => {})
    else id = await fetch('/api/crm/empresas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }).then(x => x.json()).then(d => d?.empresa?.id || '').catch(() => '')
    // O vínculo mora no CONTATO (empresaId), então cada um é um PUT. Grava o
    // nome junto: as duas telas casam por id OU por nome (ligadosEmpresa).
    if (id) {
      await Promise.all([
        ...vincularIds.map(cid => fetch('/api/crm/contatos', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: cid, empresaId: id, empresa: f.nome.trim() }) }).catch(() => {})),
        ...desvincularIds.map(cid => fetch('/api/crm/contatos', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: cid, empresaId: '', empresa: '' }) }).catch(() => {})),
      ])
    }
    setSalvando(false); onSalvo()
  }
  async function excluir() {
    if (!empresa?.id || !(await confirmar(tr('crm.dlg-excluir-empresa'), { titulo: tr('crm.dlg-titulo-empresa'), okLabel: tr('comum.excluir'), perigo: true }))) return
    await fetch(`/api/crm/empresas?id=${empresa.id}`, { method: 'DELETE' }).catch(() => {})
    onSalvo()
  }
  return (
    <div onClick={fecharFora(onClose)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
      <div onClick={e => e.stopPropagation()} className="soma10-no-invert" style={{ background: 'var(--v2-surface)', borderRadius: 16, maxWidth: 480, width: '100%', maxHeight: '90vh', overflowY: 'auto', padding: 22 }}>
        <h3 style={{ margin: '0 0 16px', fontSize: 16, color: 'var(--v2-ink)' }}>{empresa ? tr('crm.editar-empresa') : tr('crm.titulo-nova-empresa')}</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div><label style={labelStyle}>{tr('crm.nome-obrigatorio')}</label><input value={f.nome} onChange={e => setF({ ...f, nome: e.target.value })} style={inputStyle} /></div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={labelStyle}>{tr('crm.cnpj')}</label>
              <input value={f.cnpj} onChange={e => setF({ ...f, cnpj: formatarCnpj(e.target.value) })} inputMode="numeric" placeholder="00.000.000/0000-00" style={inputStyle} />
              {/* Opcional — mas se veio errado, avisa. CNPJ torto vai parar em
                  contrato e nota, e ninguém confere de novo. Não impede salvar. */}
              {f.cnpj.trim() && !cnpjValido(f.cnpj) && (
                <p style={{ margin: '4px 0 0', fontSize: 11, color: 'var(--v2-hot)', fontWeight: 600 }}>{tr('crm.cnpj-invalido')}</p>
              )}
            </div>
            <div><label style={labelStyle}>{tr('crm.segmento')}</label><input value={f.segmento} onChange={e => setF({ ...f, segmento: e.target.value })} style={inputStyle} /></div>
            <div><label style={labelStyle}>{tr('crm.telefone')}</label><input value={f.telefone} onChange={e => setF({ ...f, telefone: e.target.value })} style={inputStyle} /></div>
            <div><label style={labelStyle}>{tr('crm.site')}</label><input value={f.site} onChange={e => setF({ ...f, site: e.target.value })} style={inputStyle} /></div>
            <div><label style={labelStyle}>{tr('crm.instagram')}</label><input value={f.instagram} onChange={e => setF({ ...f, instagram: e.target.value })} style={inputStyle} /></div>
          </div>
          <div><label style={labelStyle}>{tr('crm.observacoes')}</label><textarea lang="pt-BR" value={f.observacoes} onChange={e => setF({ ...f, observacoes: e.target.value })} style={{ ...inputStyle, minHeight: 50, resize: 'vertical' }} /></div>
        </div>
        {/* Contatos da empresa: clicáveis (abrem a ficha) e vinculáveis daqui */}
        <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--v2-rule)' }}>
          <label style={labelStyle}>{tr('crm.contatos-empresa')}</label>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            {naFicha.map(c => (
              <span key={c.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: vincularIds.includes(c.id) ? 'var(--v2-amber-bg)' : 'var(--v2-surface1)', border: '1px solid var(--v2-rule)', borderRadius: 999, padding: '4px 6px 4px 10px', fontSize: 12, fontWeight: 600, color: 'var(--v2-ink)' }}>
                <button onClick={() => onAbrirContato?.(c)} title={tr('crm.abrir-ficha-dica')}
                  style={{ background: 'none', border: 'none', padding: 0, font: 'inherit', color: onAbrirContato ? 'var(--v2-info)' : 'var(--v2-ink)', cursor: onAbrirContato ? 'pointer' : 'default' }}>{c.nome}</button>
                <button onClick={() => {
                  if (vincularIds.includes(c.id)) setVincularIds(ids => ids.filter(x => x !== c.id))
                  else setDesvincularIds(ids => [...ids, c.id])
                }} title={tr('crm.desvincular-empresa')}
                  style={{ background: 'none', border: 'none', color: 'var(--v2-ink3)', cursor: 'pointer', fontSize: 13, lineHeight: 1, padding: '0 2px' }}>×</button>
              </span>
            ))}
            {naFicha.length === 0 && <span style={{ fontSize: 12, color: 'var(--v2-ink3)' }}>{tr('crm.sem-contato-vinculado')}</span>}
            <button onClick={() => setSeletorAberto(v => !v)}
              style={{ padding: '4px 10px', background: 'var(--v2-surface)', border: '1.5px dashed var(--v2-rule2)', borderRadius: 999, fontSize: 12, fontWeight: 700, color: 'var(--v2-ink2)', cursor: 'pointer' }}>{tr('crm.vincular')}</button>
          </div>

          {seletorAberto && (
            <div style={{ marginTop: 8, border: '1px solid var(--v2-rule)', borderRadius: 10, overflow: 'hidden' }}>
              <input value={buscaCt} onChange={e => setBuscaCt(e.target.value)} autoFocus placeholder={tr('crm.buscar-contato')}
                style={{ ...inputStyle, border: 'none', borderBottom: '1px solid var(--v2-rule)', borderRadius: 0 }} />
              <div style={{ maxHeight: 160, overflowY: 'auto' }}>
                {candidatos.map(c => (
                  <button key={c.id} onClick={() => { setVincularIds(ids => [...ids, c.id]); setBuscaCt('') }}
                    style={{ display: 'block', width: '100%', textAlign: 'left', padding: '8px 12px', background: 'none', border: 'none', borderBottom: '1px solid var(--v2-surface1)', fontSize: 12.5, color: 'var(--v2-ink)', cursor: 'pointer' }}>
                    {c.nome}{c.empresa ? <span style={{ color: 'var(--v2-ink3)' }}> · hoje em {c.empresa}</span> : ''}
                  </button>
                ))}
                {candidatos.length === 0 && <p style={{ margin: 0, padding: '10px 12px', fontSize: 12, color: 'var(--v2-ink3)' }}>{tr('crm.contato-nao-encontrado')}</p>}
              </div>
            </div>
          )}
          {(vincularIds.length > 0 || desvincularIds.length > 0) && (
            <p style={{ margin: '6px 0 0', fontSize: 11, color: 'var(--v2-amber)' }}>{tr('crm.vinculo-ao-salvar')}</p>
          )}
          {lig.negs.length > 0 && <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--v2-ink3)' }}><b>{tr('crm.negocios')}</b> {lig.negs.map(n => n.titulo).join(', ')}</p>}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 18 }}>
          <button onClick={salvar} disabled={salvando || !f.nome.trim()} style={{ flex: 1, padding: '11px 0', background: f.nome.trim() ? 'var(--v2-amber-on)' : 'var(--v2-surface2)', color: 'var(--v2-ink)', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 13, cursor: f.nome.trim() ? 'pointer' : 'not-allowed' }}>{salvando ? tr('crm.salvando') : tr(empresa ? 'comum.salvar' : 'crm.criar-empresa')}</button>
          {empresa && podeExcluir && <button onClick={excluir} style={{ padding: '11px 16px', background: 'var(--v2-surface)', color: 'var(--v2-hot)', border: '1px solid var(--v2-hot-bg)', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>{tr('comum.excluir')}</button>}
          <button onClick={onClose} style={{ padding: '11px 16px', background: 'var(--v2-surface2)', color: 'var(--v2-ink2)', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>{tr('comum.cancelar')}</button>
        </div>
      </div>
    </div>
  )
}

// Normaliza p/ busca: sem acento, minúsculo (achar "Joao" digitando "joão" e vice-versa)
const semAcento = (s: string) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

// Padrões ESTÁVEIS (fora do componente): um `= []` na desestruturação cria um
// array novo a cada render e faz todo useMemo que depende dele recalcular sempre.
const SEM_ATENDIMENTOS: { contatoId?: string; status: string; dataInicio: string; procedimentosRealizados?: string[] }[] = []
const SEM_CATALOGO: string[] = []
const SEM_PROCEDIMENTOS = new Map<string, ProcedimentoFeito[]>()

// Chips "o que fez" na lista de pacientes (clínica). Com filtro ou busca que
// casa um procedimento, mostra os que casaram, com vezes e última data; sem
// isso, os 2 mais recentes e "+N".
function ProcsFeitos({ procs, termo }: { procs?: ProcedimentoFeito[]; termo: string }) {
  const tr = useT()
  const { idioma } = useIdioma()
  if (!procs?.length) return <span style={{ color: 'var(--v2-ink3)' }}>—</span>
  const casados = termo ? casaProcedimento(procs, termo) : []
  const mostrar = casados.length ? casados : procs.slice(0, 2)
  const escondidos = procs.filter(p => !mostrar.includes(p))
  const dataCurta = (iso?: string) => iso ? new Date(iso).toLocaleDateString(localeDe(idioma), { day: '2-digit', month: '2-digit', year: '2-digit' }) : ''
  const detalhe = (p: ProcedimentoFeito) => p.vezes > 0 ? tr('crm.proc-vezes-ultima', { n: p.vezes, data: dataCurta(p.ultima) }) : tr('crm.proc-anotado')
  return (
    <span style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
      {mostrar.map(p => (
        <span key={p.chave} title={`${p.nome} — ${detalhe(p)}`}
          style={{ display: 'inline-flex', alignItems: 'baseline', gap: 5, maxWidth: 280, padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', background: casados.length ? 'var(--v2-ok-bg)' : 'var(--v2-surface2)', color: casados.length ? 'var(--v2-ok)' : 'var(--v2-ink2)' }}>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.nome}</span>
          {casados.length > 0 && <span style={{ fontWeight: 600, opacity: 0.85, flexShrink: 0 }}>{detalhe(p)}</span>}
        </span>
      ))}
      {escondidos.length > 0 && <span title={escondidos.map(p => p.nome).join(' · ')} style={{ fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)' }}>{tr('crm.proc-mais', { n: escondidos.length })}</span>}
    </span>
  )
}

function ContatosLista({ contatos: contatosTodos, negocios, onAbrir, podeExcluir = false, onRecarregar, perfilClinica = false, onImportar, agendamentos = SEM_ATENDIMENTOS, catalogoProcedimentos = SEM_CATALOGO, mostrarFrequencia = false }: { contatos: Contato[]; negocios: Negocio[]; onAbrir: (c: Contato) => void; podeExcluir?: boolean; onRecarregar: () => void; perfilClinica?: boolean; onImportar?: (f: File) => void; agendamentos?: { contatoId?: string; status: string; dataInicio: string; procedimentosRealizados?: string[] }[]; catalogoProcedimentos?: string[]; mostrarFrequencia?: boolean }) {
  const tr = useT()
  const [vista, setVista] = useState<'lista' | 'cards'>('lista')
  // Busca: nome, telefone, e-mail, empresa, área e etiquetas. Telefone casa só
  // pelos dígitos — assim "99994104" acha "+55 (55) 99994-4104".
  const [busca, setBusca] = useState('')
  // Clínica: QUEM FEZ QUAL PROCEDIMENTO, sem abrir ficha (dono, 04/11). Junta os
  // atendimentos concluídos da Agenda e o "Último procedimento" anotado na
  // ficha — ver lib/procedimentosPaciente. A busca também acha por procedimento
  // ("botox" → quem fez), e o seletor filtra por um procedimento do catálogo.
  const procsPorContato = useMemo(
    () => perfilClinica ? procedimentosPorContato(agendamentos, contatosTodos) : SEM_PROCEDIMENTOS,
    [perfilClinica, agendamentos, contatosTodos])
  const opcoesProc = useMemo(
    () => perfilClinica ? opcoesFiltroProcedimento(procsPorContato, catalogoProcedimentos) : [],
    [perfilClinica, procsPorContato, catalogoProcedimentos])
  const [filtroProc, setFiltroProc] = useState('')
  // O que destacar nos chips: o procedimento filtrado ou, sem ele, o termo da busca.
  const termoProc = filtroProc || busca.trim()
  const contatos = useMemo(() => {
    const q = semAcento(busca.trim())
    const fezFiltrado = (c: Contato) => !filtroProc || casaProcedimento(procsPorContato.get(c.id), filtroProc).length > 0
    if (!q) return filtroProc ? contatosTodos.filter(fezFiltrado) : contatosTodos
    const qDigitos = q.replace(/\D/g, '')
    return contatosTodos.filter(c => {
      if (!fezFiltrado(c)) return false
      if (qDigitos && (c.telefone || '').replace(/\D/g, '').includes(qDigitos)) return true
      const alvo = semAcento([c.nome, c.email, c.empresa, c.areaAtuacao, c.cargo, (c.etiquetas || []).join(' ')].filter(Boolean).join(' '))
      if (alvo.includes(q)) return true
      return perfilClinica && casaProcedimento(procsPorContato.get(c.id), busca).length > 0
    })
  }, [contatosTodos, busca, filtroProc, procsPorContato, perfilClinica])
  // Datas dos atendimentos CONCLUÍDOS por contato — base da coluna Frequência
  const datasAtendidas = useMemo(() => {
    const m = new Map<string, string[]>()
    for (const a of agendamentos) {
      if (a.status !== 'atendido' || !a.contatoId) continue
      const arr = m.get(a.contatoId); arr ? arr.push(a.dataInicio) : m.set(a.contatoId, [a.dataInicio])
    }
    return m
  }, [agendamentos])
  // Rótulo curto de frequência para a célula da lista
  function labelFreq(id: string): { txt: string; forte: boolean } {
    const f = frequenciaPaciente(datasAtendidas.get(id) || [])
    if (f.total === 0) return { txt: '—', forte: false }
    if (f.total === 1) return { txt: '1 atend.', forte: false }
    return { txt: tr('crm.freq-total', { n: f.total, dias: f.mediaDias }), forte: true }
  }
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [excluindo, setExcluindo] = useState(false)
  const [arrastando, setArrastando] = useState(false)
  // Mesclar duplicados: exige exatamente 2 selecionados
  const [mesclarAberto, setMesclarAberto] = useState(false)
  const [principalId, setPrincipalId] = useState('')
  const [mesclando, setMesclando] = useState(false)
  // Arrastar arquivo CSV sobre a lista = importar contatos em massa
  function onDrop(e: React.DragEvent) {
    e.preventDefault(); setArrastando(false)
    const f = e.dataTransfer.files?.[0]
    if (f && onImportar) onImportar(f)
  }
  // Envolve o conteúdo com a área de "soltar arquivo" (dropzone) e a sobreposição
  const dz = (children: React.ReactNode) => (
    <div
      onDragOver={onImportar ? (e => { e.preventDefault(); if (!arrastando) setArrastando(true) }) : undefined}
      onDragLeave={onImportar ? (() => setArrastando(false)) : undefined}
      onDrop={onImportar ? onDrop : undefined}
      style={{ position: 'relative' }}
    >
      {children}
      {arrastando && (
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(255,192,15,0.12)', border: '2px dashed var(--v2-amber-on)', borderRadius: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 5, pointerEvents: 'none' }}>
          <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--v2-amber)' }}>{tr('crm.importar-solte')}</span>
        </div>
      )}
    </div>
  )

  const toggle = (id: string) => setSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const todos = contatos.length > 0 && sel.size === contatos.length
  const toggleTodos = () => setSel(todos ? new Set() : new Set(contatos.map(c => c.id)))
  const empresaLabel = (c: Contato) => c.profissionalAutonomo ? tr('crm.autonomo-simples') : (c.empresa || '—')
  // Limpeza de importação quebrada: nomes-lixo de arquivo binário importado como CSV.
  const quebrados = contatos.filter(c => pareceQuebrado(c.nome))
  const selecionarQuebrados = () => setSel(new Set(quebrados.map(c => c.id)))

  async function excluirSelecionados() {
    if (sel.size === 0) return
    if (!(await confirmar(tr('crm.dlg-excluir-contatos', { n: sel.size }), { titulo: tr('crm.dlg-titulo-contatos'), okLabel: tr('comum.excluir'), perigo: true }))) return
    setExcluindo(true)
    const r = await fetch(`/api/crm/contatos?ids=${Array.from(sel).join(',')}`, { method: 'DELETE' }).then(x => x.json()).catch(() => null)
    setExcluindo(false)
    if (r?.ok) { toast(tr('crm.aviso-excluidos', { n: r.excluidos }), 'sucesso'); setSel(new Set()); onRecarregar() }
    else toast(tr('crm.av.falha-excluir'), 'erro')
  }

  // Contatos selecionados (para mesclar) + pontuação de "completude" p/ sugerir o principal
  const selecionados = contatos.filter(c => sel.has(c.id))
  const completude = (c?: Contato) => [c?.telefone, c?.email, c?.empresa, c?.areaAtuacao, (c as any)?.nascimento, (c as any)?.historico?.length].filter(Boolean).length
  function abrirMesclar() {
    if (selecionados.length !== 2) return
    const [a, b] = selecionados
    setPrincipalId(completude(a) >= completude(b) ? a.id : b.id) // sugere o mais completo
    setMesclarAberto(true)
  }
  async function mesclar() {
    const secundarioId = selecionados.map(c => c.id).find(i => i !== principalId)
    if (!principalId || !secundarioId) return
    setMesclando(true)
    const r = await fetch('/api/crm/contatos/mesclar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ principalId, secundarioId }) }).then(x => x.json()).catch(() => null)
    setMesclando(false)
    if (r?.ok) { toast(tr('crm.av.mesclados'), 'sucesso'); setMesclarAberto(false); setSel(new Set()); onRecarregar() }
    else toast(r?.error || tr('crm.falha-mesclar'), 'erro')
  }

  // Base vazia de verdade: nem mostra a busca (não há o que buscar).
  if (contatosTodos.length === 0) return dz(
    <div style={{ background: 'var(--v2-surface)', borderRadius: 14, padding: '50px 20px', textAlign: 'center', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
      <p style={{ margin: 0, fontSize: 14, color: 'var(--v2-ink3)' }}>{tr('crm.sem-contato')}</p>
      {onImportar && <p style={{ margin: '8px 0 0', fontSize: 12.5, color: 'var(--v2-ink3)' }}>{tr('crm.importar-arraste')}</p>}
    </div>
  )

  const barraSel = sel.size > 0 && (
    <>
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', background: 'var(--v2-ink)', color: 'var(--v2-surface)', borderRadius: 10, padding: '10px 14px', marginBottom: 12 }}>
      <span style={{ fontSize: 13, fontWeight: 700 }}>{sel.size} selecionado(s)</span>
      {podeExcluir && sel.size === 2 && <button onClick={abrirMesclar} style={{ padding: '7px 14px', background: 'var(--v2-info)', color: 'var(--v2-surface)', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>{tr('crm.mesclar-duplicados')}</button>}
      {podeExcluir && <button onClick={excluirSelecionados} disabled={excluindo} style={{ padding: '7px 14px', background: 'var(--v2-hot)', color: 'var(--v2-surface)', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 12.5, cursor: excluindo ? 'default' : 'pointer' }}>{excluindo ? tr('crm.excluindo') : tr('crm.excluir-selecionados')}</button>}
      <button onClick={() => setSel(new Set())} style={{ padding: '7px 12px', background: 'transparent', color: 'var(--v2-rule2)', border: '1px solid var(--v2-ink2)', borderRadius: 8, fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>{tr('crm.limpar-selecao')}</button>
    </div>
    {mesclarAberto && selecionados.length === 2 && (
      <div onClick={fecharFora(() => setMesclarAberto(false))} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
        <div onClick={e => e.stopPropagation()} style={{ background: 'var(--v2-surface)', borderRadius: 16, maxWidth: 480, width: '100%', padding: 22 }}>
          <h3 style={{ margin: '0 0 6px', fontSize: 16.5, color: 'var(--v2-ink)' }}>{tr('crm.mesclar')}</h3>
          <p style={{ margin: '0 0 14px', fontSize: 12.5, color: 'var(--v2-ink3)' }}>{tr('crm.mesclar-ajuda')}</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {selecionados.map(c => {
              const marcado = principalId === c.id
              return (
                <button key={c.id} onClick={() => setPrincipalId(c.id)} style={{ textAlign: 'left', display: 'flex', alignItems: 'center', gap: 10, padding: '11px 13px', borderRadius: 10, border: `1.5px solid ${marcado ? 'var(--v2-info)' : 'var(--v2-surface2)'}`, background: marcado ? 'var(--v2-info-bg)' : 'var(--v2-surface)', cursor: 'pointer' }}>
                  <span style={{ width: 16, height: 16, borderRadius: 999, border: `2px solid ${marcado ? 'var(--v2-info)' : 'var(--v2-rule2)'}`, background: marcado ? 'var(--v2-info)' : 'var(--v2-surface)', flexShrink: 0, boxShadow: marcado ? 'inset 0 0 0 2px #fff' : 'none' }} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 13.5, fontWeight: 700, color: 'var(--v2-ink)' }}>{c.nome}</span>
                    <span style={{ display: 'block', fontSize: 11.5, color: 'var(--v2-ink3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{[c.telefone, c.email, empresaLabel(c) !== '—' ? empresaLabel(c) : ''].filter(Boolean).join(' · ') || 'sem outros dados'}</span>
                  </span>
                  {marcado && <span style={{ fontSize: 10.5, fontWeight: 800, color: 'var(--v2-info)', flexShrink: 0 }}>{tr('crm.principal')}</span>}
                </button>
              )
            })}
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 16 }}>
            <button onClick={() => setMesclarAberto(false)} style={{ padding: '10px 16px', background: 'var(--v2-surface2)', border: 'none', borderRadius: 9, color: 'var(--v2-ink2)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>{tr('comum.cancelar')}</button>
            <button onClick={mesclar} disabled={mesclando} style={{ padding: '10px 18px', background: 'var(--v2-info)', color: 'var(--v2-surface)', border: 'none', borderRadius: 9, fontWeight: 700, fontSize: 13, cursor: mesclando ? 'wait' : 'pointer' }}>{tr(mesclando ? 'crm.mesclando' : 'crm.btn-mesclar')}</button>
          </div>
        </div>
      </div>
    )}
    </>
  )

  const toggleVista = (
    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
      <div style={{ display: 'flex', gap: 4, background: 'var(--v2-surface2)', borderRadius: 9, padding: 3, width: 'fit-content' }}>
        {([['lista', 'Lista'], ['cards', 'Cards']] as const).map(([v, l]) => (
          <button key={v} onClick={() => setVista(v)} style={{ padding: '6px 14px', borderRadius: 7, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 12, background: vista === v ? 'var(--v2-surface)' : 'transparent', color: vista === v ? 'var(--v2-ink)' : 'var(--v2-ink3)', boxShadow: vista === v ? '0 1px 3px rgba(0,0,0,0.1)' : 'none' }}>{l}</button>
        ))}
      </div>
      {/* Busca — com a lista única (leads + pacientes) ela fica longa */}
      <div style={{ position: 'relative', flex: 1, minWidth: 220, maxWidth: 380 }}>
        <span style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', display: 'flex', color: 'var(--v2-ink3)', pointerEvents: 'none' }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8" /><path d="M21 21l-4.35-4.35" /></svg>
        </span>
        <input value={busca} onChange={e => setBusca(e.target.value)} placeholder={perfilClinica ? tr('crm.buscar-paciente') : tr('crm.buscar-nome-tel-email')}
          style={{ width: '100%', boxSizing: 'border-box', padding: '8px 30px 8px 30px', borderRadius: 9, border: '1px solid var(--v2-rule)', fontSize: 12.5, fontFamily: 'inherit', outline: 'none' }} />
        {busca && (
          <button onClick={() => setBusca('')} title={tr('crm.limpar-busca')}
            style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: 'var(--v2-ink3)', cursor: 'pointer', fontSize: 16, lineHeight: 1, padding: '2px 4px' }}>×</button>
        )}
      </div>
      {/* Clínica: filtro por procedimento feito. Some enquanto não há catálogo nem registro. */}
      {perfilClinica && opcoesProc.length > 0 && (
        <select value={filtroProc} onChange={e => setFiltroProc(e.target.value)} title={tr('crm.filtro-procedimento-dica')}
          style={{ padding: '8px 10px', borderRadius: 9, border: `1px solid ${filtroProc ? 'var(--v2-ok)' : 'var(--v2-rule)'}`, background: filtroProc ? 'var(--v2-ok-bg)' : 'var(--v2-surface)', color: 'var(--v2-ink)', fontSize: 12.5, fontFamily: 'inherit', fontWeight: filtroProc ? 700 : 500, maxWidth: 260, cursor: 'pointer' }}>
          <option value="">{tr('crm.todos-procedimentos')}</option>
          {opcoesProc.map(o => <option key={o.nome} value={o.nome}>{o.nome} ({o.pacientes})</option>)}
        </select>
      )}
      {(busca || filtroProc) && <span style={{ fontSize: 12, color: 'var(--v2-ink3)', fontWeight: 600 }}>{contatos.length} de {contatosTodos.length}</span>}
      {podeExcluir && quebrados.length > 0 && (
        <button onClick={selecionarQuebrados} title={tr('crm.selecionar-corrompidos')}
          style={{ padding: '6px 13px', background: 'var(--v2-hot-bg)', color: 'var(--v2-hot)', border: '1px solid var(--v2-hot-bg)', borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
          Selecionar {quebrados.length} quebrado(s)
        </button>
      )}
    </div>
  )

  // Busca sem resultado: mantém a caixa na tela para o usuário corrigir o termo.
  const nadaEncontrado = contatos.length === 0 && (
    <div style={{ background: 'var(--v2-surface)', borderRadius: 14, padding: '40px 20px', textAlign: 'center', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
      <p style={{ margin: 0, fontSize: 13.5, color: 'var(--v2-ink3)' }}>{filtroProc && !busca.trim() ? tr('crm.nenhum-fez-procedimento', { proc: filtroProc }) : <>Nenhum contato encontrado para “{busca}”.</>}</p>
    </div>
  )

  if (vista === 'cards') {
    return dz(
      <div>
        {toggleVista}
        {barraSel}
        {nadaEncontrado}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
          {contatos.map(c => {
            const nNeg = negocios.filter(n => n.contatoId === c.id).length
            const marcado = sel.has(c.id)
            return (
              <div key={c.id} style={{ position: 'relative', background: 'var(--v2-surface)', borderRadius: 12, padding: 14, boxShadow: '0 1px 4px rgba(0,0,0,0.06)', border: `1px solid ${marcado ? 'var(--v2-ink)' : 'var(--v2-surface2)'}`, cursor: 'pointer' }} onClick={() => onAbrir(c)}>
                <input type="checkbox" checked={marcado} onClick={e => e.stopPropagation()} onChange={() => toggle(c.id)} style={{ position: 'absolute', top: 12, right: 12, width: 16, height: 16, cursor: 'pointer' }} />
                <p style={{ margin: '0 0 4px', fontSize: 14, fontWeight: 700, color: 'var(--v2-ink)', paddingRight: 22 }}>{c.nome}</p>
                <p style={{ margin: '0 0 4px', fontSize: 12, color: 'var(--v2-ink3)' }}>{empresaLabel(c)}</p>
                {c.areaAtuacao && <p style={{ margin: '0 0 4px', fontSize: 11.5, color: '#7c3aed', fontWeight: 600 }}>{c.areaAtuacao}</p>}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {c.telefone && <span style={{ fontSize: 12, color: 'var(--v2-ink2)' }}>{c.telefone}</span>}
                  {c.email && <span style={{ fontSize: 12, color: 'var(--v2-ink2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.email}</span>}
                </div>
                {perfilClinica && procsPorContato.has(c.id) && <div style={{ marginTop: 8 }}><ProcsFeitos procs={procsPorContato.get(c.id)} termo={termoProc} /></div>}
                {nNeg > 0 && <span style={{ display: 'inline-block', marginTop: 8, fontSize: 10.5, fontWeight: 700, color: 'var(--v2-info)', background: 'var(--v2-info-bg)', borderRadius: 999, padding: '2px 8px' }}>{tr('crm.n-negocios', { n: nNeg })}</span>}
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  // Vista LISTA (tabela) com seleção
  const th: React.CSSProperties = { textAlign: 'left', fontSize: 11, fontWeight: 700, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.03em', padding: '10px 12px', whiteSpace: 'nowrap' }
  const td: React.CSSProperties = { fontSize: 13, color: 'var(--v2-ink)', padding: '10px 12px', borderTop: '1px solid var(--v2-rule)' }
  return dz(
    <div>
      {toggleVista}
      {barraSel}
      {nadaEncontrado}
      {contatos.length > 0 && (
      <div style={{ background: 'var(--v2-surface)', borderRadius: 12, boxShadow: '0 1px 4px rgba(0,0,0,0.06)', border: '1px solid var(--v2-rule)', overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 720 }}>
          <thead>
            <tr>
              <th style={{ ...th, width: 40 }}><input type="checkbox" checked={todos} onChange={toggleTodos} style={{ width: 16, height: 16, cursor: 'pointer' }} title={tr('crm.selecionar-todos')} /></th>
              <th style={th}>{tr('crm.nome')}</th>
              {perfilClinica && <th style={th}>{tr('crm.col-procedimentos')}</th>}
              <th style={th}>{tr('crm.empresa')}</th>
              <th style={th}>{tr('crm.area-atuacao')}</th>
              <th style={th}>{tr('crm.telefone')}</th>
              {!perfilClinica && <th style={th}>{tr('crm.email')}</th>}
              {perfilClinica && <th style={th}>{tr('crm.ultima-interacao')}</th>}
              {mostrarFrequencia && <th style={th}>{tr('crm.frequencia')}</th>}
              <th style={{ ...th, textAlign: 'center' }}>{tr('crm.neg')}</th>
            </tr>
          </thead>
          <tbody>
            {contatos.map(c => {
              const nNeg = negocios.filter(n => n.contatoId === c.id).length
              const marcado = sel.has(c.id)
              const ult = haQuanto(c.ultimoContato)
              return (
                <tr key={c.id} style={{ background: marcado ? 'var(--v2-amber-bg)' : 'var(--v2-surface)', cursor: 'pointer' }} onClick={() => onAbrir(c)}>
                  <td style={td} onClick={e => e.stopPropagation()}><input type="checkbox" checked={marcado} onChange={() => toggle(c.id)} style={{ width: 16, height: 16, cursor: 'pointer' }} /></td>
                  <td style={{ ...td, fontWeight: 700, color: 'var(--v2-ink)' }}>{c.nome}</td>
                  {perfilClinica && <td style={{ ...td, maxWidth: 340 }}><ProcsFeitos procs={procsPorContato.get(c.id)} termo={termoProc} /></td>}
                  <td style={td}>{empresaLabel(c)}</td>
                  <td style={{ ...td, color: c.areaAtuacao ? '#7c3aed' : 'var(--v2-ink3)' }}>{c.areaAtuacao || '—'}</td>
                  <td style={td}>{c.telefone || '—'}</td>
                  {!perfilClinica && <td style={{ ...td, maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.email || '—'}</td>}
                  {perfilClinica && <td style={td}>{ult ? <span style={{ fontSize: 12, fontWeight: 700, color: ult.frio ? 'var(--v2-hot)' : 'var(--v2-ink2)' }}>{ult.txt}{ult.frio ? ' · reabordar' : ''}</span> : <span style={{ color: 'var(--v2-ink3)' }}>—</span>}</td>}
                  {mostrarFrequencia && (() => { const fq = labelFreq(c.id); return <td style={td}><span style={{ fontSize: 12, fontWeight: fq.forte ? 700 : 500, color: fq.forte ? 'var(--v2-ok)' : 'var(--v2-rule2)' }}>{fq.txt}</span></td> })()}
                  <td style={{ ...td, textAlign: 'center' }}>{nNeg > 0 ? <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--v2-info)', background: 'var(--v2-info-bg)', borderRadius: 999, padding: '2px 8px' }}>{nNeg}</span> : <span style={{ color: 'var(--v2-ink3)' }}>—</span>}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      )}
    </div>
  )
}

const STATUS_AG: Record<string, { rotulo: string; cor: string }> = {
  agendado: { rotulo: 'crm.ag.agendado', cor: 'var(--v2-info)' }, confirmado: { rotulo: 'crm.ag.confirmado', cor: 'var(--v2-ok)' },
  atendido: { rotulo: 'crm.ag.atendido', cor: 'var(--v2-ink2)' }, faltou: { rotulo: 'crm.ag.faltou', cor: 'var(--v2-hot)' }, cancelado: { rotulo: 'crm.ag.cancelado', cor: 'var(--v2-ink3)' },
}
// Tipos de toque de nutrição (linha do tempo do paciente/contato)
const TIPOS_INTER: { key: string; rotulo: string; cor: string }[] = [
  { key: 'nota', rotulo: 'crm.inter.nota', cor: 'var(--v2-ink3)' }, { key: 'ligacao', rotulo: 'crm.inter.ligacao', cor: 'var(--v2-info)' },
  { key: 'whatsapp', rotulo: 'crm.inter.whatsapp', cor: 'var(--v2-ok)' }, { key: 'email', rotulo: 'crm.inter.email', cor: '#7c3aed' },
  { key: 'retorno', rotulo: 'crm.inter.retorno', cor: '#0891b2' }, { key: 'reabordagem', rotulo: 'crm.inter.reabordagem', cor: 'var(--v2-amber)' },
  { key: 'campanha', rotulo: 'crm.inter.campanha', cor: '#c026d3' }, { key: 'outro', rotulo: 'crm.inter.outro', cor: 'var(--v2-ink3)' },
]
const interInfo = (k: string) => TIPOS_INTER.find(t => t.key === k) || TIPOS_INTER[0]
// Detecta nome "quebrado": lixo de um arquivo binário (.xlsx/.zip) importado como
// CSV. Serve para SELECIONAR esses contatos e apagar em massa com segurança
// (o usuário confere antes). Heurística: caractere de substituição, bytes de
// controle, assinatura ZIP "PK", ou alta proporção de caracteres estranhos.
function pareceQuebrado(nome: string): boolean {
  const s = (nome || '')
  if (!s.trim()) return true
  if (/�/.test(s)) return true                       // caractere de substituição (encoding quebrado)
  if (/[\x00-\x08\x0E-\x1F]/.test(s)) return true          // bytes de controle
  if (/PK[\x03\x04]/.test(s) || /\[Content_Types\]|xl\/(worksheets|metadata)/.test(s)) return true // assinatura de .xlsx/zip
  // Sem flag 'u' (alvo TS < es6): À-ÿ cobre letras acentuadas do pt-BR (Latin-1).
  const estranhos = (s.match(/[^a-zA-Z0-9À-ÿ\s.,'’&@()+/#º°ª-]/g) || []).length
  return estranhos / s.length > 0.3
}

// "há X dias/meses" — usado no indicador de última interação
function haQuanto(iso?: string): { txt: string; frio: boolean } | null {
  if (!iso) return null
  const dias = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)
  if (isNaN(dias)) return null
  const frio = dias >= 90
  if (dias <= 0) return { txt: 'hoje', frio: false }
  if (dias === 1) return { txt: 'ontem', frio: false }
  if (dias < 30) return { txt: `há ${dias}d`, frio }
  const meses = Math.floor(dias / 30)
  return { txt: `há ${meses} ${meses === 1 ? 'mês' : 'meses'}`, frio }
}

// Importação em massa com PRÉVIA e mapeamento de colunas — o usuário confere
// antes de gravar, então dado errado não entra. Formato esperado é só um palpite;
// as colunas são remapeáveis.
function ImportarContatosModal({ linhas, tipo, perfilClinica, perfilTelefonia = false, lojas = [], lojaAtiva = '', onClose, onImportado }: {
  linhas: string[][]; tipo?: string; perfilClinica: boolean; perfilTelefonia?: boolean; lojas?: { id: string; nome: string; codigo?: string }[]; lojaAtiva?: string; onClose: () => void; onImportado: () => void
}) {
  const tr = useT()
  const [lojaDestino, setLojaDestino] = useState(lojaAtiva)
  const CAMPOS: { k: string; label: string; req?: boolean }[] = perfilClinica
    ? [{ k: 'nome', label: tr('crm.nome'), req: true }, { k: 'telefone', label: tr('crm.telefone') }, { k: 'email', label: tr('crm.email') }, { k: 'nascimento', label: tr('crm.nascimento') }, { k: 'etiquetas', label: tr('crm.campo-etiquetas') }]
    : [{ k: 'nome', label: tr('crm.nome'), req: true }, { k: 'telefone', label: tr('crm.telefone') }, { k: 'email', label: tr('crm.email') }, { k: 'empresa', label: tr('crm.empresa') }, { k: 'cargo', label: tr('crm.cargo') }]
  const nCols = Math.max(...linhas.map(l => l.length), 0)
  const cabDetectado = /nome/i.test((linhas[0] || []).join(' ')) && /(email|telefone|empresa|nascimento|celular|whats)/i.test((linhas[0] || []).join(' '))
  const [cab, setCab] = useState(cabDetectado)
  const [map, setMap] = useState<Record<string, number>>({})
  const [salvando, setSalvando] = useState(false)

  const PATS: Record<string, RegExp> = {
    nome: /nome|paciente|cliente/i, telefone: /tel|whats|fone|celular/i, email: /mail/i,
    nascimento: /nasc|aniver/i, etiquetas: /etiq|tag/i, empresa: /empresa|clinica|company/i, cargo: /cargo|fun[cç]/i,
  }
  useEffect(() => {
    const m: Record<string, number> = {}
    CAMPOS.forEach((c, i) => {
      let idx = -1
      if (cab && linhas[0]) idx = linhas[0].findIndex(h => PATS[c.k]?.test(h))
      if (idx < 0) idx = i < nCols ? i : -1 // posição como palpite
      m[c.k] = idx
    })
    setMap(m)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cab])

  const dados = cab ? linhas.slice(1) : linhas
  const val = (row: string[], k: string) => (map[k] >= 0 ? (row[map[k]] || '') : '')
  function normData(s: string): string {
    const br = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/)
    if (br) { const [, d, mo, y] = br; const yy = y.length === 2 ? '20' + y : y; return `${yy}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}` }
    const iso = s.match(/^\d{4}-\d{2}-\d{2}/)
    return iso ? s.slice(0, 10) : ''
  }
  function montarLote() {
    return dados.map(row => {
      const o: any = tipo ? { tipo } : {}
      for (const c of CAMPOS) {
        const v = val(row, c.k)
        if (!v) continue
        if (c.k === 'nascimento') { const nd = normData(v); if (nd) o.nascimento = nd }
        else if (c.k === 'etiquetas') o.etiquetas = v.split(/[;,|]/).map(x => x.trim()).filter(Boolean)
        else o[c.k] = v
      }
      return o
    }).filter(o => (o.nome || '').trim())
  }
  const validos = montarLote()

  async function importar() {
    if (map.nome === undefined || map.nome < 0) { toast(tr('crm.av.escolha-coluna'), 'erro'); return }
    if (!validos.length) { toast(tr('crm.av.sem-linha-nome'), 'erro'); return }
    if (perfilTelefonia && !lojaDestino) { toast(tr('crm.av.escolha-loja'), 'erro'); return }
    setSalvando(true)
    const r = await fetch('/api/crm/contatos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lote: validos, ...(lojaDestino ? { lojaId: lojaDestino } : {}) }) }).then(x => x.json()).catch(() => null)
    setSalvando(false)
    if (r?.ok) { toast(tr(perfilClinica ? 'crm.aviso-importados-clinica' : 'crm.aviso-importados', { n: r.criados }), 'sucesso'); onImportado() }
    else toast(r?.error || tr('crm.falha-importar'), 'erro')
  }

  const colOpts = Array.from({ length: nCols }, (_, i) => i)
  const th: React.CSSProperties = { textAlign: 'left', fontSize: 10.5, fontWeight: 700, color: 'var(--v2-ink3)', textTransform: 'uppercase', padding: '6px 8px', whiteSpace: 'nowrap' }
  const td: React.CSSProperties = { fontSize: 12, color: 'var(--v2-ink)', padding: '6px 8px', borderTop: '1px solid var(--v2-rule)', whiteSpace: 'nowrap', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis' }

  return (
    <div onClick={fecharFora(onClose)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
      <div onClick={e => e.stopPropagation()} className="soma10-no-invert" style={{ background: 'var(--v2-surface)', borderRadius: 16, maxWidth: 720, width: '100%', maxHeight: '92vh', overflowY: 'auto', padding: 22 }}>
        <h3 style={{ margin: '0 0 6px', fontSize: 16, color: 'var(--v2-ink)' }}>Importar {perfilClinica ? 'pacientes/contatos' : 'contatos'} — confira antes</h3>
        <p style={{ margin: '0 0 14px', fontSize: 12.5, color: 'var(--v2-ink3)' }}>
          Formato sugerido (separado por ; ou vírgula): <b>{CAMPOS.map(c => c.label).join(' · ')}</b>. Se a ordem do seu arquivo for outra, ajuste o mapa abaixo — a prévia mostra como vai ficar.
        </p>

        {perfilTelefonia && (
          <div style={{ marginBottom: 12 }}>
            <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: 'var(--v2-ink3)', marginBottom: 5 }}>{tr('crm.loja-destino-contatos')}</label>
            <select value={lojaDestino} onChange={e => setLojaDestino(e.target.value)} style={{ width: '100%', maxWidth: 320, padding: '9px 11px', borderRadius: 9, border: `1.5px solid ${lojaDestino ? 'var(--v2-rule)' : 'var(--v2-hot-bg)'}`, fontSize: 13, background: 'var(--v2-surface)', fontFamily: 'inherit' }}>
              <option value="">{tr('crm.selecione-loja')}</option>
              {lojas.map(l => <option key={l.id} value={l.id}>{l.nome}{l.codigo ? ` (${l.codigo})` : ''}</option>)}
            </select>
          </div>
        )}

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 12.5, color: 'var(--v2-ink)', fontWeight: 600, marginBottom: 14 }}>
          <input type="checkbox" checked={cab} onChange={e => setCab(e.target.checked)} style={{ width: 16, height: 16, cursor: 'pointer' }} />
          A primeira linha é cabeçalho (ignorar na importação)
        </label>

        {/* Mapa de colunas */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8, marginBottom: 16 }}>
          {CAMPOS.map(c => (
            <div key={c.k}>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: c.req ? 'var(--v2-amber)' : 'var(--v2-ink3)', marginBottom: 4 }}>{c.label}{c.req ? ' *' : ''}</label>
              <select value={map[c.k] ?? -1} onChange={e => setMap(m => ({ ...m, [c.k]: Number(e.target.value) }))} style={{ width: '100%', boxSizing: 'border-box', padding: '8px 8px', borderRadius: 8, border: `1.5px solid ${c.req && (map[c.k] ?? -1) < 0 ? 'var(--v2-hot-bg)' : 'var(--v2-rule)'}`, fontSize: 12, fontFamily: 'inherit', background: 'var(--v2-surface)' }}>
                <option value={-1}>—</option>
                {colOpts.map(i => <option key={i} value={i}>{cab && linhas[0]?.[i] ? linhas[0][i] : tr('crm.coluna-n', { n: i + 1 })}</option>)}
              </select>
            </div>
          ))}
        </div>

        {/* Prévia */}
        <div style={{ border: '1px solid var(--v2-rule)', borderRadius: 10, overflowX: 'auto', marginBottom: 8 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>{CAMPOS.map(c => <th key={c.k} style={th}>{c.label}</th>)}</tr></thead>
            <tbody>
              {dados.slice(0, 6).map((row, ri) => (
                <tr key={ri}>
                  {CAMPOS.map(c => {
                    const v = val(row, c.k)
                    const show = c.k === 'nascimento' ? (normData(v) || (v ? `? ${v}` : '')) : v
                    return <td key={c.k} style={{ ...td, color: c.k === 'nome' && !v ? 'var(--v2-hot)' : 'var(--v2-ink)' }}>{show || <span style={{ color: 'var(--v2-ink3)' }}>—</span>}</td>
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p style={{ margin: '0 0 16px', fontSize: 12, color: 'var(--v2-ink3)' }}>
          {tr('crm.linhas-importadas', { n: validos.length, total: dados.length })}{dados.length > validos.length ? tr('crm.linhas-ignoradas', { n: dados.length - validos.length }) : ''}
          {perfilClinica && tipo ? tr('crm.entram-como', { tipo: tr(tipo === 'paciente' ? 'crm.paciente' : 'crm.lead') }) : ''}.
        </p>

        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button onClick={onClose} style={{ padding: '10px 16px', background: 'var(--v2-surface2)', border: 'none', borderRadius: 10, color: 'var(--v2-ink2)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>{tr('comum.cancelar')}</button>
          <button onClick={importar} disabled={salvando || !validos.length} style={{ padding: '10px 18px', background: validos.length ? 'var(--v2-ink)' : 'var(--v2-surface2)', color: validos.length ? 'var(--v2-surface)' : 'var(--v2-ink3)', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: validos.length ? 'pointer' : 'not-allowed' }}>{salvando ? tr('crm.importando') : tr('crm.importar-qtd', { n: validos.length })}</button>
        </div>
      </div>
    </div>
  )
}

// `prefill` só vale na criação (contato null) — é como o inbox abre a ficha já
// com o telefone e o nome que vieram do WhatsApp. `onSalvo` devolve o contato
// recém-criado para quem precisa do id (o inbox vincula a conversa a ele).
// Abordagem em série: dispara a PRIMEIRA mensagem sem sair da lista de contatos.
// Ir para a aba Mensagens a cada contato obrigava a voltar, achar onde parou e
// abrir o próximo — o trabalho é percorrer a lista, não conversar (para
// conversar existe "Abrir conversa completa" aqui dentro).
function AbordagemModal({ contato, podeEditar, onClose, onAbrirConversa, onAbrirOportunidade }: {
  contato: Contato
  podeEditar: boolean
  onClose: () => void
  onAbrirConversa: (telefone: string, contatoId?: string) => void
  onAbrirOportunidade?: (contatoId: string) => void
}) {
  const tr = useT()
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [templates, setTemplates] = useState<{ id: string; titulo: string; texto: string }[]>([])
  useEffect(() => {
    fetch('/api/crm/msg-templates').then(r => r.json()).then(d => { if (Array.isArray(d?.templates)) setTemplates(d.templates) }).catch(() => {})
  }, [])

  const tel = telefoneWhatsApp(contato.telefone)
  const primeiro = (contato.nome || '').trim().split(/\s+/)[0] || ''
  // Mesmos placeholders do inbox: abordagem em série é o mesmo script com o nome trocado.
  const aplicar = (t: string) => t.replace(/\{nome\}/gi, contato.nome || '').replace(/\{primeiro\}/gi, primeiro)

  async function enviar() {
    if (!texto.trim() || !tel || enviando) return
    setEnviando(true)
    const r = await fetch('/api/crm/mensagens', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ telefone: tel, texto: texto.trim() }),
    }).then(x => x.json()).catch(() => ({ error: tr('crm.erro-conexao') }))
    // Vincula mesmo quando o envio falha: o número é dele de qualquer jeito.
    await fetch('/api/crm/mensagens', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ telefone: tel, contatoId: contato.id }),
    }).catch(() => {})
    setEnviando(false)
    if (r?.error) { toast(r.error, 'erro'); return }
    toast(tr('crm.aviso-enviada', { quem: primeiro || contato.nome }), 'sucesso')
    onClose()
  }

  return (
    <div onClick={fecharFora(onClose, { temAlteracoes: () => !!texto.trim() })} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100, padding: 20 }}>
      <div onClick={e => e.stopPropagation()} className="soma10-no-invert" style={{ background: 'var(--v2-surface)', borderRadius: 16, maxWidth: 460, width: '100%', padding: 22 }}>
        <h3 style={{ margin: '0 0 2px', fontSize: 16, color: 'var(--v2-ink)' }}>Abordar {contato.nome}</h3>
        <p style={{ margin: '0 0 14px', fontSize: 12, color: 'var(--v2-ink3)' }}>
          {tel ? tr('crm.whatsapp-numero', { tel }) : tr('crm.sem-telefone')}
        </p>

        {tel && (<>
          {templates.length > 0 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
              {templates.slice(0, 6).map(t => (
                <button key={t.id} onClick={() => setTexto(prev => (prev.trim() ? prev.replace(/\s*$/, '') + '\n' : '') + aplicar(t.texto))}
                  style={{ padding: '5px 10px', background: 'var(--v2-surface1)', border: '1px solid var(--v2-rule)', borderRadius: 999, fontSize: 11.5, fontWeight: 700, color: 'var(--v2-ink2)', cursor: 'pointer' }}>{t.titulo}</button>
              ))}
            </div>
          )}
          <textarea lang="pt-BR" value={texto} onChange={e => setTexto(e.target.value)} rows={5} autoFocus
            placeholder={tr('crm.primeira-mensagem', { quem: primeiro || tr('crm.o-contato') })}
            style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.5 }} />
        </>)}

        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 14, flexWrap: 'wrap' }}>
          <button onClick={onClose} style={{ padding: '9px 14px', background: 'var(--v2-surface2)', color: 'var(--v2-ink2)', border: 'none', borderRadius: 9, fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>{tr('comum.fechar')}</button>
          {podeEditar && onAbrirOportunidade && (
            <button onClick={() => onAbrirOportunidade(contato.id)}
              style={{ padding: '9px 14px', background: 'var(--v2-surface)', color: 'var(--v2-ink)', border: '1.5px solid var(--v2-ink)', borderRadius: 9, fontWeight: 800, fontSize: 12.5, cursor: 'pointer' }}>{tr('crm.nova-oportunidade')}</button>
          )}
          {tel && (<>
            <button onClick={() => onAbrirConversa(tel, contato.id)} title={tr('crm.ver-historico')}
              style={{ padding: '9px 14px', background: 'var(--v2-surface)', color: 'var(--v2-ok)', border: '1.5px solid var(--v2-ok-bg)', borderRadius: 9, fontWeight: 800, fontSize: 12.5, cursor: 'pointer' }}>{tr('crm.abrir-conversa')}</button>
            <button onClick={enviar} disabled={!texto.trim() || enviando}
              style={{ padding: '9px 18px', background: texto.trim() && !enviando ? '#25D366' : 'var(--v2-surface2)', color: texto.trim() && !enviando ? 'var(--v2-surface)' : 'var(--v2-ink3)', border: 'none', borderRadius: 9, fontWeight: 800, fontSize: 12.5, cursor: texto.trim() && !enviando ? 'pointer' : 'not-allowed' }}>
              {tr(enviando ? 'crm.enviando' : 'comum.enviar')}
            </button>
          </>)}
        </div>
      </div>
    </div>
  )
}

// A ficha ganhou conteúdo dinâmico (ficha clínica, "o que sabemos"): um erro de
// render nela não pode deixar a tela escurecida e sem saída. Ver LimiteDeErro.
function ContatoModal(props: React.ComponentProps<typeof ContatoModalTela>) {
  const tr = useT()
  return <LimiteDeErro onFechar={props.onClose} titulo={tr('ficha.nao-abriu')}><ContatoModalTela {...props} /></LimiteDeErro>
}

function ContatoModalTela({ contato, prefill, onClose, onSalvo, podeExcluir = false, perfilClinica = false, perfilTurismo = false, perfilCidadania = false, perfilTelefonia = false, lojaAtiva = '', tipoPadrao = 'paciente', onAgendar, onAbrirWhatsApp, onAbrirOportunidade }: { contato: Contato | null; prefill?: { nome?: string; telefone?: string }; onClose: () => void; onSalvo: (criado?: Contato) => void; podeExcluir?: boolean; perfilClinica?: boolean; perfilTurismo?: boolean; perfilCidadania?: boolean; perfilTelefonia?: boolean; lojaAtiva?: string; tipoPadrao?: string; onAgendar?: (p: { pacienteNome: string; pacienteTelefone?: string; contatoId?: string }) => void; onAbrirWhatsApp?: (telefone: string, contatoId?: string) => void; onAbrirOportunidade?: (contatoId: string) => void }) {
  const tr = useT()
  const { idioma } = useIdioma()
  const [f, setF] = useState<any>({ nome: contato?.nome || prefill?.nome || '', empresa: (contato as any)?.empresa || '', profissionalAutonomo: !!(contato as any)?.profissionalAutonomo, areaAtuacao: (contato as any)?.areaAtuacao || '', cpfCnpj: (contato as any)?.cpfCnpj || '', telefone: contato?.telefone || prefill?.telefone || '', email: contato?.email || '', cargo: (contato as any)?.cargo || '', observacoes: (contato as any)?.observacoes || '', tipo: contato?.tipo || (perfilClinica ? tipoPadrao : perfilTurismo ? (contato?.tipo || 'lead') : ''), nascimento: contato?.nascimento || '', ultimoProcedimento: (contato as any)?.ultimoProcedimento || '', nuncaVeio: !!(contato as any)?.nuncaVeio, preferenciasViagem: contato?.preferenciasViagem || '', etiquetasTxt: (contato?.etiquetas || []).join(', '), ativo: contato?.ativo !== false, sobrenomeLinhagem: (contato as any)?.sobrenomeLinhagem || '', fichaClinica: { ...(contato?.fichaClinica || {}) } as FichaClinica })
  const [salvando, setSalvando] = useState(false)
  // FICHA CLÍNICA (dono, 04/11): anamnese da pessoa. Abre sozinha quando já tem
  // algo preenchido; vazia, fica fechada para a ficha não virar um formulário longo.
  const setFicha = (campo: keyof FichaClinica, valor: string) => setF((x: any) => ({ ...x, fichaClinica: { ...(x.fichaClinica || {}), [campo]: valor } }))
  const nFicha = camposPreenchidos(f.fichaClinica) + (String(f.cpfCnpj || '').trim() ? 1 : 0)
  const [fichaAberta, setFichaAberta] = useState(() => camposPreenchidos(contato?.fichaClinica) > 0 || !!String(contato?.cpfCnpj || '').trim())
  const alergia = perfilClinica ? alertaAlergia(f.fichaClinica) : null
  // O QUE SABEMOS: notas da equipe sobre a pessoa (da ficha ou "Salvar na ficha"
  // do WhatsApp). Grava na hora, fora do Salvar do formulário — igual aos passos.
  const [anotacoes, setAnotacoes] = useState<AnotacaoPaciente[]>(contato?.anotacoes || [])
  const [novaNota, setNovaNota] = useState<{ texto: string; categoria: CategoriaAnotacao }>({ texto: '', categoria: 'outro' })
  const [notaBusy, setNotaBusy] = useState(false)
  async function addNota(): Promise<boolean> {
    if (!contato?.id || !novaNota.texto.trim() || notaBusy) return false
    setNotaBusy(true)
    const r = await fetch('/api/crm/contatos', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: contato.id, novaAnotacao: { texto: novaNota.texto, categoria: novaNota.categoria, origem: 'ficha' } }) }).then(x => x.json()).catch(() => null)
    setNotaBusy(false)
    if (r?.ok) { setAnotacoes(r.contato.anotacoes || []); setNovaNota(n => ({ ...n, texto: '' })); return true }
    toast(r?.error || tr('ficha.falha-salvar'), 'erro')
    return false
  }
  async function removerNota(notaId: string) {
    if (!contato?.id) return
    const r = await fetch('/api/crm/contatos', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: contato.id, removerAnotacao: notaId }) }).then(x => x.json()).catch(() => null)
    if (r?.ok) setAnotacoes(r.contato.anotacoes || [])
    else toast(r?.error || tr('ficha.falha-salvar'), 'erro')
  }
  // Histórico de atendimentos do paciente (da Agenda — perfil clínica, só ao editar)
  const [historico, setHistorico] = useState<{ id: string; dataInicio: string; servico?: string; status: string; profissionalNome: string; registroAtendimento?: string; temProntuario?: boolean; procedimentosRealizados?: string[]; valorInvestido?: number }[] | null>(null)
  // Catálogo de Procedimentos (mesma fonte da Agenda) para sugerir no campo.
  const [procedimentos, setProcedimentos] = useState<string[]>([])
  useEffect(() => {
    if (!perfilClinica) return
    fetch('/api/procedimentos').then(r => r.json())
      .then(d => setProcedimentos(Array.isArray(d?.procedimentos) ? d.procedimentos.map((p: any) => p.nome).filter(Boolean) : []))
      .catch(() => {})
  }, [perfilClinica])
  useEffect(() => {
    if (!perfilClinica || !contato?.id) return
    fetch(`/api/agenda?contatoId=${contato.id}`).then(r => r.json())
      .then(d => setHistorico(Array.isArray(d?.agendamentos) ? d.agendamentos : []))
      .catch(() => setHistorico([]))
  }, [perfilClinica, contato?.id])
  const fmtBRL = (v: number) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

  // Conversa de WhatsApp do contato — entra no histórico agregada por dia
  // ("3 mensagens trocadas"), senão a timeline viraria um chat.
  const [msgsDias, setMsgsDias] = useState<{ dia: string; total: number; recebidas: number; ultima: string }[]>([])
  useEffect(() => {
    const tel = (contato?.telefone || '').replace(/\D/g, '')
    if (!perfilClinica || !tel) { setMsgsDias([]); return }
    fetch(`/api/crm/mensagens?tel=${tel}`).then(r => r.json()).then(d => {
      const msgs: any[] = Array.isArray(d?.mensagens) ? d.mensagens : []
      const porDia = new Map<string, { dia: string; total: number; recebidas: number; ultima: string }>()
      for (const m of msgs) {
        const dia = String(m.em).slice(0, 10)
        const a = porDia.get(dia) || { dia, total: 0, recebidas: 0, ultima: m.em }
        a.total++; if (m.de === 'cliente') a.recebidas++
        if (new Date(m.em) > new Date(a.ultima)) a.ultima = m.em
        porDia.set(dia, a)
      }
      setMsgsDias(Array.from(porDia.values()))
    }).catch(() => setMsgsDias([]))
  }, [perfilClinica, contato?.telefone])

  // Toques manuais antigos: seguem VISÍVEIS no histórico (dado real já registrado),
  // mas o registro novo é feito no CRM — a ficha é só leitura da linha do tempo.
  const [interacoes, setInteracoes] = useState<Interacao[]>(contato?.historico || [])
  async function removerToque(interacaoId: string) {
    if (!contato?.id) return
    const r = await fetch('/api/crm/contatos', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: contato.id, removerInteracao: interacaoId }) }).then(x => x.json()).catch(() => null)
    if (r?.ok) setInteracoes(r.contato.historico || [])
  }
  // Próximos passos (jornada futura): "o que fazer e daqui quanto tempo".
  // Cada passo vira uma Tarefa para a equipe na data (o servidor cria/conclui/remove junto).
  const [passos, setPassos] = useState<{ id: string; titulo: string; quando: string; feito?: boolean }[]>(((contato as any)?.proximosPassos) || [])
  const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const hojeYmd = ymd(new Date())
  const [novoPasso, setNovoPasso] = useState({ titulo: '', quando: '' })
  const [addPassoBusy, setAddPassoBusy] = useState(false)
  // "Sair sem salvar?" só faz sentido diante de trabalho a perder. Abrir a ficha
  // para consultar e fechar não é edição — e a pergunta boba ensina a clicar sem
  // ler (ver o aviso em lib/fecharModal). Nenhum efeito escreve em `f`, então o
  // que difere do retrato inicial foi o usuário quem digitou.
  const retratoInicial = useRef(JSON.stringify(f))
  const fichaAlterada = () => JSON.stringify(f) !== retratoInicial.current || !!novoPasso.titulo.trim() || !!novaNota.texto.trim()
  const diasAte = (d: string) => Math.round((new Date(d + 'T00:00').getTime() - new Date(new Date().toDateString()).getTime()) / 86400000)
  // Atalhos: o caso comum é "retorno em X" — evita abrir o calendário à toa.
  const emDias = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d) }
  async function addPasso() {
    if (!contato?.id || !novoPasso.titulo.trim() || !novoPasso.quando || addPassoBusy) return
    setAddPassoBusy(true)
    const r = await fetch('/api/crm/contatos', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: contato.id, novoPasso: { titulo: novoPasso.titulo, quando: novoPasso.quando } }) }).then(x => x.json()).catch(() => null)
    setAddPassoBusy(false)
    if (r?.ok) { setPassos(r.contato.proximosPassos || []); setNovoPasso({ titulo: '', quando: '' }); toast(tr('crm.av.abordagem-agendada'), 'sucesso') }
    else toast(r?.error || tr('crm.falha-agendar-abordagem'), 'erro')
  }
  async function togglePasso(passoId: string) {
    if (!contato?.id) return
    const r = await fetch('/api/crm/contatos', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: contato.id, togglePasso: passoId }) }).then(x => x.json()).catch(() => null)
    if (r?.ok) setPassos(r.contato.proximosPassos || [])
  }
  async function removerPasso(passoId: string) {
    if (!contato?.id) return
    const r = await fetch('/api/crm/contatos', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: contato.id, removerPasso: passoId }) }).then(x => x.json()).catch(() => null)
    if (r?.ok) setPassos(r.contato.proximosPassos || [])
  }
  const passosOrdenados = [...passos].sort((a, b) => (a.feito ? 1 : 0) - (b.feito ? 1 : 0) || a.quando.localeCompare(b.quando))
  // HISTÓRICO completo do contato, montado sozinho de tudo que aconteceu:
  // criação, atendimentos (com procedimentos e valor), conversas de WhatsApp,
  // abordagens programadas/feitas e os toques manuais antigos. Recente primeiro.
  const timeline = [
    ...interacoes.map(i => ({ id: i.id, data: i.data, kind: 'toque' as const, i })),
    ...(historico || []).map(h => ({ id: h.id, data: h.dataInicio, kind: 'agenda' as const, h })),
    ...msgsDias.map(w => ({ id: `wa-${w.dia}`, data: w.ultima, kind: 'whatsapp' as const, w })),
    ...passos.map(p => ({ id: `passo-${p.id}`, data: `${p.quando}T09:00:00`, kind: 'passo' as const, p })),
    ...(contato?.criadoEm ? [{ id: 'criado', data: contato.criadoEm, kind: 'criado' as const }] : []),
  ].sort((a, b) => new Date(b.data).getTime() - new Date(a.data).getTime())
  // Frequência: a partir dos atendimentos CONCLUÍDOS do paciente
  const freq = frequenciaPaciente((historico || []).filter(h => h.status === 'atendido').map(h => h.dataInicio))

  function corpoDoForm() {
    const { etiquetasTxt, fichaClinica, ...resto } = f
    // A ficha clínica só viaja no perfil clínica: nos outros ela nem aparece.
    return { ...resto, ...(perfilClinica ? { fichaClinica } : {}), etiquetas: String(etiquetasTxt || '').split(',').map((s: string) => s.trim()).filter(Boolean), tipo: f.tipo || undefined }
  }

  async function salvar() {
    if (!f.nome.trim()) return
    // Nota digitada e não anotada: salvar a ficha leva ela junto (fechar o
    // modal salva sozinho — perder o que foi escrito seria o pior caso).
    if (contato?.id && novaNota.texto.trim()) await addNota()
    setSalvando(true)
    const corpo = corpoDoForm()
    let criado: Contato | undefined
    if (contato?.id) await fetch('/api/crm/contatos', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: contato.id, ...corpo }) }).catch(() => {})
    else criado = await fetch('/api/crm/contatos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...corpo, ...(lojaAtiva ? { lojaId: lojaAtiva } : {}) }) }).then(x => x.json()).then(d => d?.contato).catch(() => undefined)
    setSalvando(false); onSalvo(criado)
  }

  // Os atalhos do topo (WhatsApp / Oportunidade) SAEM da ficha. Salvam antes de
  // ir: quem corrigiu o telefone e clicou em WhatsApp perderia a correção — e
  // ainda abriria a conversa do número velho.
  async function salvarEIr(ir: () => void) {
    if (contato?.id && f.nome.trim()) {
      setSalvando(true)
      await fetch('/api/crm/contatos', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: contato.id, ...corpoDoForm() }) }).catch(() => {})
      setSalvando(false)
    }
    ir()
  }
  async function excluir() {
    if (!contato?.id || !(await confirmar(tr('crm.dlg-excluir-contato'), { titulo: tr('crm.dlg-titulo-contato'), okLabel: tr('comum.excluir'), perigo: true }))) return
    await fetch(`/api/crm/contatos?id=${contato.id}`, { method: 'DELETE' }).catch(() => {})
    onSalvo()
  }
  return (
    <div onClick={fecharFora(onClose, { temAlteracoes: fichaAlterada, salvar: () => { if (!f.nome.trim()) { toast(tr('crm.av.informe-nome'), 'erro'); return } return salvar() } })} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
      <div onClick={e => e.stopPropagation()} className="soma10-no-invert" style={{ background: 'var(--v2-surface)', borderRadius: 16, maxWidth: perfilClinica ? 560 : 440, width: '100%', maxHeight: '90vh', overflowY: 'auto', padding: 22 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
          <h3 style={{ margin: 0, fontSize: 16, color: 'var(--v2-ink)', flex: 1, minWidth: 140 }}>{contato ? (perfilClinica ? (contato.tipo === 'paciente' ? tr('crm.editar-paciente') : tr('crm.editar-contato')) : tr('crm.editar-contato')) : (perfilClinica ? (tipoPadrao === 'paciente' ? tr('crm.novo-paciente') : tr('crm.novo-contato')) : tr('crm.novo-contato'))}</h3>
          {/* Atalhos só na ficha JÁ SALVA: a oportunidade precisa do id do contato,
              e a conversa precisa do telefone. Em contato novo eles não existem. */}
          {contato && String(f.telefone || '').trim() && onAbrirWhatsApp && (
            <button onClick={() => salvarEIr(() => onAbrirWhatsApp(f.telefone, contato.id))} disabled={salvando} title={tr('crm.abrir-conversa-wpp')}
              style={{ padding: '7px 14px', background: '#25D366', color: 'var(--v2-surface)', border: 'none', borderRadius: 999, fontWeight: 800, fontSize: 12, cursor: 'pointer' }}>{tr('crm.whatsapp')}</button>
          )}
          {contato && onAbrirOportunidade && (
            <button onClick={() => salvarEIr(() => onAbrirOportunidade(contato.id))} disabled={salvando} title={tr('crm.abrir-oportunidade')}
              style={{ padding: '7px 14px', background: 'var(--v2-surface)', color: 'var(--v2-ink)', border: '1.5px solid var(--v2-ink)', borderRadius: 999, fontWeight: 800, fontSize: 12, cursor: 'pointer' }}>{tr('crm.oportunidade')}</button>
          )}
          {perfilClinica && contato && onAgendar && (
            <button onClick={() => onAgendar({ pacienteNome: contato.nome, pacienteTelefone: contato.telefone, contatoId: contato.id })}
              style={{ padding: '7px 14px', background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', borderRadius: 999, fontWeight: 800, fontSize: 12, cursor: 'pointer' }}>{tr('crm.agendar')}</button>
          )}
        </div>
        {/* Alergia no TOPO da ficha: é o dado que ninguém pode deixar passar. */}
        {alergia && (
          <div role="alert" style={{ display: 'flex', alignItems: 'flex-start', gap: 8, margin: '-6px 0 14px', padding: '8px 12px', borderRadius: 10, background: 'var(--v2-hot-bg)', color: 'var(--v2-hot)', fontSize: 12.5, fontWeight: 700 }}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, marginTop: 1 }}><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0zM12 9v4M12 17h.01" /></svg>
            <span style={{ wordBreak: 'break-word' }}>{tr('ficha.alerta-alergia', { texto: alergia })}</span>
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div><label style={labelStyle}>{tr('crm.nome-obrigatorio')}</label><input value={f.nome} onChange={e => setF({ ...f, nome: e.target.value })} style={inputStyle} /></div>
          {perfilClinica && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div><label style={labelStyle}>{tr('crm.tipo')}</label>
                <select value={f.tipo} onChange={e => setF({ ...f, tipo: e.target.value })} style={{ ...inputStyle, background: 'var(--v2-surface)' }}>
                  <option value="paciente">{tr('crm.paciente')}</option><option value="lead">{tr('crm.lead')}</option><option value="profissional">{tr('crm.profissional')}</option><option value="fornecedor">{tr('crm.fornecedor')}</option><option value="outro">{tr('crm.outro')}</option>
                </select>
              </div>
              <div><label style={labelStyle}>{tr('crm.nascimento')}</label><input type="date" value={f.nascimento} onChange={e => setF({ ...f, nascimento: e.target.value })} style={inputStyle} /></div>
            </div>
          )}
          {perfilClinica || perfilTurismo || perfilCidadania ? (
            // Clínica, turismo e cidadania: sem empresa/área/cargo/autônomo — a venda é para pessoa física
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div><label style={labelStyle}>{tr('crm.whatsapp-telefone')}</label><input value={f.telefone} onChange={e => setF({ ...f, telefone: e.target.value })} placeholder="+55..." style={inputStyle} /></div>
              <div><label style={labelStyle}>{tr('crm.email')}</label><input value={f.email} onChange={e => setF({ ...f, email: e.target.value })} style={inputStyle} /></div>
              {perfilTurismo && <div><label style={labelStyle}>{tr('crm.nascimento')}</label><input type="date" value={f.nascimento} onChange={e => setF({ ...f, nascimento: e.target.value })} style={inputStyle} /></div>}
              {perfilTurismo && <div><label style={labelStyle}>{tr('crm.etiquetas-curto')}</label><input value={f.etiquetasTxt} onChange={e => setF({ ...f, etiquetasTxt: e.target.value })} placeholder={tr('crm.ex-vip')} style={inputStyle} /></div>}
              {perfilCidadania && (
                <div>
                  <label style={labelStyle}>{tr('crm.sobrenome-linhagem')}</label>
                  {/* Lista fechada quando os sobrenomes estiverem cadastrados: digitado
                      à mão, a mesma família entra como "Lunkes"/"Lunques"/"lunkes" e não
                      dá para agrupar os leads por linhagem. Enquanto a lista não chega,
                      aceita texto livre — dropdown vazio seria uma tela quebrada. */}
                  {temListaSobrenomes() ? (
                    <select value={f.sobrenomeLinhagem} onChange={e => setF({ ...f, sobrenomeLinhagem: e.target.value })} style={inputStyle}>
                      <option value="">{tr('crm.selecione-traco')}</option>
                      {sobrenomesOrdenados().map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                  ) : (
                    <input value={f.sobrenomeLinhagem} onChange={e => setF({ ...f, sobrenomeLinhagem: e.target.value })} placeholder={tr('crm.ex-sobrenome')} style={inputStyle} />
                  )}
                </div>
              )}
              {perfilCidadania && <div><label style={labelStyle}>{tr('crm.nascimento')}</label><input type="date" value={f.nascimento} onChange={e => setF({ ...f, nascimento: e.target.value })} style={inputStyle} /></div>}
            </div>
          ) : perfilTelefonia ? (<>
            {/* Varejo: cliente PF (CPF) na maioria, PJ (CNPJ) numa venda para empresa.
                Um só campo resolve os dois — a contagem de dígitos diz qual é. */}
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, color: 'var(--v2-ink)', fontWeight: 600 }}>
              <input type="checkbox" checked={f.profissionalAutonomo} onChange={e => setF({ ...f, profissionalAutonomo: e.target.checked, empresa: e.target.checked ? '' : f.empresa })} style={{ width: 16, height: 16, cursor: 'pointer' }} />
              Pessoa física (sem empresa)
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div><label style={labelStyle}>{tr('crm.empresa')}</label><input value={f.empresa} disabled={f.profissionalAutonomo} onChange={e => setF({ ...f, empresa: e.target.value })} placeholder={f.profissionalAutonomo ? tr('crm.pessoa-fisica') : ''} style={{ ...inputStyle, background: f.profissionalAutonomo ? 'var(--v2-surface1)' : 'var(--v2-surface)', color: f.profissionalAutonomo ? 'var(--v2-ink3)' : 'var(--v2-ink)' }} /></div>
              <div>
                <label style={labelStyle}>{tr('crm.cpf-cnpj')}</label>
                <input value={formatarDoc(f.cpfCnpj)} onChange={e => setF({ ...f, cpfCnpj: soDigitosDoc(e.target.value) })} inputMode="numeric" placeholder={tr('crm.so-numeros')} style={inputStyle} />
                {f.cpfCnpj && !docValido(f.cpfCnpj) && <span style={{ display: 'block', marginTop: 3, fontSize: 11, color: 'var(--v2-hot)' }}>{tipoDoc(f.cpfCnpj) === 'incompleto' ? tr('crm.doc-incompleto') : tr('crm.digitos-nao-conferem')}</span>}
              </div>
              <div><label style={labelStyle}>{tr('crm.cargo')}</label><input value={f.cargo} onChange={e => setF({ ...f, cargo: e.target.value })} style={inputStyle} /></div>
              <div><label style={labelStyle}>{tr('crm.whatsapp-telefone')}</label><input value={f.telefone} onChange={e => setF({ ...f, telefone: e.target.value })} placeholder="+55..." style={inputStyle} /></div>
              <div><label style={labelStyle}>{tr('crm.email')}</label><input value={f.email} onChange={e => setF({ ...f, email: e.target.value })} style={inputStyle} /></div>
            </div>
          </>) : (<>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, color: 'var(--v2-ink)', fontWeight: 600 }}>
              <input type="checkbox" checked={f.profissionalAutonomo} onChange={e => setF({ ...f, profissionalAutonomo: e.target.checked, empresa: e.target.checked ? '' : f.empresa })} style={{ width: 16, height: 16, cursor: 'pointer' }} />
              Profissional Autônomo (sem empresa)
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div><label style={labelStyle}>{tr('crm.empresa')}</label><input value={f.empresa} disabled={f.profissionalAutonomo} onChange={e => setF({ ...f, empresa: e.target.value })} placeholder={f.profissionalAutonomo ? tr('crm.autonomo-simples') : ''} style={{ ...inputStyle, background: f.profissionalAutonomo ? 'var(--v2-surface1)' : 'var(--v2-surface)', color: f.profissionalAutonomo ? 'var(--v2-ink3)' : 'var(--v2-ink)' }} /></div>
              <div><label style={labelStyle}>{tr('crm.area-atuacao')}</label><input value={f.areaAtuacao} onChange={e => setF({ ...f, areaAtuacao: e.target.value })} placeholder={tr('crm.ex-odonto2')} style={inputStyle} /></div>
              <div><label style={labelStyle}>{tr('crm.cargo')}</label><input value={f.cargo} onChange={e => setF({ ...f, cargo: e.target.value })} style={inputStyle} /></div>
              <div><label style={labelStyle}>{tr('crm.whatsapp-telefone')}</label><input value={f.telefone} onChange={e => setF({ ...f, telefone: e.target.value })} placeholder="+55..." style={inputStyle} /></div>
              <div><label style={labelStyle}>{tr('crm.email')}</label><input value={f.email} onChange={e => setF({ ...f, email: e.target.value })} style={inputStyle} /></div>
            </div>
          </>)}
          {perfilClinica && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 10, alignItems: 'end' }}>
              <div><label style={labelStyle}>{tr('crm.etiquetas')}</label><input value={f.etiquetasTxt} onChange={e => setF({ ...f, etiquetasTxt: e.target.value })} placeholder={tr('crm.ex-botox')} style={inputStyle} /></div>
              {contato && (
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, color: 'var(--v2-ink)', fontWeight: 600, paddingBottom: 10 }}>
                  <input type="checkbox" checked={f.ativo} onChange={e => setF({ ...f, ativo: e.target.checked })} style={{ width: 16, height: 16, cursor: 'pointer' }} />
                  Ativo
                </label>
              )}
            </div>
          )}
          {perfilClinica && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 10, alignItems: 'end' }}>
              <div>
                <label style={labelStyle}>{tr('crm.ultimo-procedimento')}</label>
                {/* À mão porque a base veio de outro sistema: o histórico da
                    Agenda só existe para quem foi atendido AQUI. A lista sugere
                    o catálogo de Procedimentos (o mesmo da Agenda), mas aceita
                    texto livre — procedimento antigo pode nem estar no catálogo. */}
                <input list="lista-procedimentos" value={f.ultimoProcedimento} disabled={f.nuncaVeio}
                  onChange={e => setF({ ...f, ultimoProcedimento: e.target.value })}
                  placeholder={f.nuncaVeio ? tr('crm.nunca-veio') : tr('crm.ex-procedimentos')}
                  style={{ ...inputStyle, background: f.nuncaVeio ? 'var(--v2-surface1)' : 'var(--v2-surface)', color: f.nuncaVeio ? 'var(--v2-ink3)' : 'var(--v2-ink)' }} />
                <datalist id="lista-procedimentos">
                  {procedimentos.map(p => <option key={p} value={p} />)}
                </datalist>
              </div>
              {/* "Nunca veio" é a resposta honesta para lead que nunca sentou na
                  cadeira: sem ela, campo vazio é ambíguo — nunca veio, ou
                  ninguém anotou? Marcar limpa o campo (não pode dizer os dois). */}
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, color: 'var(--v2-ink)', fontWeight: 600, paddingBottom: 10, whiteSpace: 'nowrap' }}>
                <input type="checkbox" checked={!!f.nuncaVeio}
                  onChange={e => setF({ ...f, nuncaVeio: e.target.checked, ...(e.target.checked ? { ultimoProcedimento: '' } : {}) })}
                  style={{ width: 16, height: 16, cursor: 'pointer' }} />
                Nunca veio
              </label>
            </div>
          )}
          {perfilTurismo && (
            <div>
              <label style={labelStyle}>{tr('crm.preferencias-viagem')}</label>
              <textarea lang="pt-BR" value={f.preferenciasViagem} onChange={e => setF({ ...f, preferenciasViagem: e.target.value })} placeholder={tr('crm.sonhos-ph')} style={{ ...inputStyle, minHeight: 56, resize: 'vertical' }} />
            </div>
          )}
          {/* FICHA CLÍNICA (anamnese) — campos e rótulos em lib/fichaPaciente. */}
          {perfilClinica && (
            <div style={{ border: '1px solid var(--v2-rule)', borderRadius: 12, overflow: 'hidden' }}>
              <button type="button" onClick={() => setFichaAberta(v => !v)} aria-expanded={fichaAberta}
                style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', background: 'var(--v2-surface1)', border: 'none', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--v2-ink2)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ transform: fichaAberta ? 'rotate(90deg)' : 'none', transition: 'transform .15s', flexShrink: 0 }}><path d="M9 18l6-6-6-6" /></svg>
                <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--v2-ink)' }}>{tr('ficha.titulo')}</span>
                <span style={{ marginLeft: 'auto', fontSize: 11, fontWeight: 700, color: nFicha ? 'var(--v2-ok)' : 'var(--v2-ink3)' }}>{tr('ficha.preenchidos', { n: nFicha, total: CAMPOS_FICHA.length + 1 })}</span>
              </button>
              {fichaAberta && (
                <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                    <div>
                      <label style={labelStyle}>{tr('ficha.cpf')}</label>
                      <input value={formatarDoc(f.cpfCnpj)} onChange={e => setF({ ...f, cpfCnpj: soDigitosDoc(e.target.value) })} inputMode="numeric" placeholder={tr('crm.so-numeros')} style={inputStyle} />
                      {f.cpfCnpj && !docValido(f.cpfCnpj) && <span style={{ display: 'block', marginTop: 3, fontSize: 11, color: 'var(--v2-hot)' }}>{tipoDoc(f.cpfCnpj) === 'incompleto' ? tr('crm.doc-incompleto') : tr('crm.digitos-nao-conferem')}</span>}
                    </div>
                    {CAMPOS_FICHA.filter(c => !c.longo).map(c => (
                      <div key={c.chave}>
                        <label style={labelStyle}>{tr(c.rotulo)}</label>
                        <input value={f.fichaClinica?.[c.chave] || ''} maxLength={c.max} onChange={e => setFicha(c.chave, e.target.value)} placeholder={tr(c.dica)} style={inputStyle} />
                      </div>
                    ))}
                  </div>
                  {CAMPOS_FICHA.filter(c => c.longo).map(c => (
                    <div key={c.chave}>
                      <label style={{ ...labelStyle, ...(c.chave === 'alergias' && alergia ? { color: 'var(--v2-hot)' } : {}) }}>{tr(c.rotulo)}</label>
                      <textarea lang="pt-BR" value={f.fichaClinica?.[c.chave] || ''} maxLength={c.max} onChange={e => setFicha(c.chave, e.target.value)} placeholder={tr(c.dica)} rows={2} style={{ ...inputStyle, minHeight: 44, resize: 'vertical' }} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div><label style={labelStyle}>{tr('crm.observacoes')}</label><textarea lang="pt-BR" value={f.observacoes} onChange={e => setF({ ...f, observacoes: e.target.value })} style={{ ...inputStyle, minHeight: 56, resize: 'vertical' }} /></div>

          {/* O QUE SABEMOS — notas da equipe sobre a pessoa. Do WhatsApp chegam
              pelo "Salvar na ficha" de cada mensagem, com a hora da mensagem. */}
          {perfilClinica && contato?.id && (
            <div>
              <label style={{ ...labelStyle, marginBottom: 2 }}>{tr('ficha.sabemos')}</label>
              <p style={{ margin: '0 0 8px', fontSize: 11.5, color: 'var(--v2-ink3)', lineHeight: 1.45 }}>{tr('ficha.sabemos-ajuda')}</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: anotacoes.length ? 10 : 0 }}>
                <textarea lang="pt-BR" value={novaNota.texto} onChange={e => setNovaNota(n => ({ ...n, texto: e.target.value }))}
                  onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); addNota() } }}
                  placeholder={tr('ficha.anotar-ph')} rows={2} style={{ ...inputStyle, minHeight: 44, resize: 'vertical' }} />
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
                  {CATEGORIAS_ANOTACAO.map(c => {
                    const ativo = novaNota.categoria === c.chave
                    return (
                      <button key={c.chave} type="button" onClick={() => setNovaNota(n => ({ ...n, categoria: c.chave }))} aria-pressed={ativo}
                        style={{ padding: '3px 10px', borderRadius: 999, border: `1px solid ${ativo ? c.cor : 'var(--v2-rule)'}`, background: ativo ? c.fundo : 'var(--v2-surface)', color: ativo ? c.cor : 'var(--v2-ink3)', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>{tr(c.rotulo)}</button>
                    )
                  })}
                  <button type="button" onClick={() => { addNota() }} disabled={notaBusy || !novaNota.texto.trim()}
                    style={{ marginLeft: 'auto', padding: '7px 14px', background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', borderRadius: 9, fontWeight: 700, fontSize: 12, cursor: novaNota.texto.trim() ? 'pointer' : 'default', opacity: novaNota.texto.trim() ? 1 : 0.5 }}>{tr('ficha.anotar')}</button>
                </div>
              </div>
              {anotacoes.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', maxHeight: 280, overflowY: 'auto', border: '1px solid var(--v2-rule)', borderRadius: 10 }}>
                  {anotacoes.map(n => {
                    const cat = categoriaAnotacao(n.categoria)
                    return (
                      <div key={n.id} style={{ padding: '8px 10px', borderBottom: '1px solid var(--v2-surface1)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 9.5, fontWeight: 800, color: cat.cor, background: cat.fundo, borderRadius: 4, padding: '2px 6px' }}>{tr(cat.rotulo).toUpperCase()}</span>
                          {n.origem === 'whatsapp' && <span style={{ fontSize: 9.5, fontWeight: 800, color: 'var(--v2-ok)', background: 'var(--v2-ok-bg)', borderRadius: 4, padding: '2px 6px' }}>{tr('crm.whatsapp-maiusculo')}</span>}
                          <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--v2-ink)' }}>{new Date(n.em).toLocaleDateString(localeDe(idioma))}</span>
                          {n.autor && <span style={{ fontSize: 10.5, color: 'var(--v2-ink3)' }}>{n.autor}</span>}
                          {podeExcluir && <button onClick={() => removerNota(n.id)} title={tr('comum.remover')} style={{ marginLeft: 'auto', background: 'none', border: 'none', color: 'var(--v2-ink3)', cursor: 'pointer', fontSize: 15, lineHeight: 1 }}>×</button>}
                        </div>
                        <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--v2-ink2)', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{n.texto}</p>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* PONTOS (pedido do dono em 22/11/2026): saldo, resgate e o link da paciente. Some com o programa desligado. */}
          {perfilClinica && contato?.id && <PontosPaciente contatoId={contato.id} nome={contato.nome} />}

          {perfilClinica && contato?.id && (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <label style={{ ...labelStyle, marginBottom: 0 }}>{tr('crm.historico')}</label>
                {freq.total > 0 && (
                  <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--v2-ok)', background: 'var(--v2-ok-bg)', borderRadius: 999, padding: '3px 10px' }}>
                    {tr('crm.atendimentos', { n: freq.total })}{freq.mediaDias != null ? tr('crm.a-cada-dias', { dias: freq.mediaDias }) : ''}
                  </span>
                )}
              </div>
              {/* Próximos passos — jornada futura do paciente (cada passo vira tarefa) */}
              <div style={{ margin: '10px 0 12px', background: '#f8faff', border: '1px solid #e3eaff', borderRadius: 10, padding: 10 }}>
                <label style={{ ...labelStyle, marginBottom: 6 }}>{tr('crm.proximas-abordagens-jornada')}</label>
                <div style={{ display: 'flex', gap: 6, marginBottom: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <input value={novoPasso.titulo} onChange={e => setNovoPasso(p => ({ ...p, titulo: e.target.value }))} onKeyDown={e => { if (e.key === 'Enter') addPasso() }}
                    placeholder={tr('crm.o-que-fazer2')} style={{ ...inputStyle, flex: 1, minWidth: 170 }} />
                  {/* Data exata — o comercial é avisado na semana e no dia */}
                  <input type="date" value={novoPasso.quando} min={hojeYmd} onChange={e => setNovoPasso(p => ({ ...p, quando: e.target.value }))}
                    style={{ ...inputStyle, width: 150, flexShrink: 0, color: novoPasso.quando ? 'var(--v2-ink)' : 'var(--v2-ink3)' }} />
                  <button onClick={addPasso} disabled={addPassoBusy || !novoPasso.titulo.trim() || !novoPasso.quando}
                    title={!novoPasso.quando ? tr('crm.escolha-data-abordagem') : tr('crm.agendar-abordagem')}
                    style={{ padding: '9px 14px', background: 'var(--v2-info)', color: 'var(--v2-surface)', border: 'none', borderRadius: 9, fontWeight: 700, fontSize: 12, cursor: 'pointer', opacity: novoPasso.titulo.trim() && novoPasso.quando ? 1 : 0.5, flexShrink: 0 }}>+</button>
                </div>
                {/* Atalhos de data (o caso comum é "retorno em X") */}
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: passosOrdenados.length ? 8 : 0 }}>
                  {([['7 dias', 7], ['15 dias', 15], ['30 dias', 30], ['60 dias', 60], ['90 dias', 90]] as [string, number][]).map(([lab, n]) => {
                    const d = emDias(n)
                    const ativo = novoPasso.quando === d
                    return (
                      <button key={n} type="button" onClick={() => setNovoPasso(p => ({ ...p, quando: d }))}
                        style={{ padding: '3px 10px', borderRadius: 999, border: `1px solid ${ativo ? 'var(--v2-info)' : '#dbe3f0'}`, background: ativo ? 'var(--v2-info-bg)' : 'var(--v2-surface)', color: ativo ? 'var(--v2-info)' : '#77839a', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>{lab}</button>
                    )
                  })}
                </div>
                {passosOrdenados.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    {passosOrdenados.map(p => {
                      const n = diasAte(p.quando)
                      const prazoTxt = p.feito ? '' : n > 0 ? tr('crm.prazo-em', { n }) : n === 0 ? tr('crm.prazo-hoje') : tr('crm.prazo-atrasado', { n: -n })
                      return (
                        <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 2px' }}>
                          <button onClick={() => togglePasso(p.id)} title={tr(p.feito ? 'crm.reabrir' : 'crm.concluir')}
                            style={{ width: 16, height: 16, borderRadius: 5, border: p.feito ? 'none' : '1.5px solid var(--v2-rule2)', background: p.feito ? 'var(--v2-ok)' : 'var(--v2-surface)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, flexShrink: 0 }}>
                            {p.feito && <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="var(--v2-surface)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5" /></svg>}
                          </button>
                          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--v2-info)', flexShrink: 0 }}>{new Date(p.quando + 'T00:00').toLocaleDateString('pt-BR')}</span>
                          {prazoTxt && <span style={{ fontSize: 10.5, fontWeight: 700, color: n < 0 ? 'var(--v2-hot)' : 'var(--v2-ink3)', flexShrink: 0 }}>{prazoTxt}</span>}
                          <span style={{ flex: 1, fontSize: 12.5, color: p.feito ? 'var(--v2-ink3)' : 'var(--v2-ink)', textDecoration: p.feito ? 'line-through' : 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.titulo}</span>
                          {podeExcluir && <button onClick={() => removerPasso(p.id)} title={tr('comum.remover')} style={{ background: 'none', border: 'none', color: 'var(--v2-ink3)', cursor: 'pointer', fontSize: 15, lineHeight: 1, flexShrink: 0 }}>×</button>}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
              {/* O histórico é AUTOMÁTICO (criação, atendimentos, WhatsApp, abordagens).
                  Registro manual de toque vive no CRM, não na ficha. */}
              {timeline.length === 0
                ? <p style={{ margin: 0, fontSize: 12, color: 'var(--v2-ink3)' }}>{tr('crm.sem-historico')}</p>
                : (
                  <div style={{ display: 'flex', flexDirection: 'column', maxHeight: 260, overflowY: 'auto', border: '1px solid var(--v2-rule)', borderRadius: 10 }}>
                    {timeline.map(item => item.kind === 'criado' ? (
                      <div key={item.id} style={{ padding: '7px 10px', borderBottom: '1px solid var(--v2-surface1)', display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: 9, fontWeight: 800, color: 'var(--v2-ink3)', background: 'var(--v2-surface2)', borderRadius: 4, padding: '2px 5px', flexShrink: 0 }}>{tr('crm.inicio')}</span>
                        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--v2-ink)', flexShrink: 0 }}>{new Date(item.data).toLocaleDateString('pt-BR')}</span>
                        <span style={{ flex: 1, fontSize: 12, color: 'var(--v2-ink2)' }}>{tr('crm.contato-criado')}</span>
                      </div>
                    ) : item.kind === 'whatsapp' ? (
                      <div key={item.id} style={{ padding: '7px 10px', borderBottom: '1px solid var(--v2-surface1)', display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: 9, fontWeight: 800, color: 'var(--v2-ok)', background: 'var(--v2-ok-bg)', borderRadius: 4, padding: '2px 5px', flexShrink: 0 }}>{tr('crm.whatsapp-maiusculo')}</span>
                        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--v2-ink)', flexShrink: 0 }}>{new Date(item.data).toLocaleDateString('pt-BR')}</span>
                        <span style={{ flex: 1, fontSize: 12, color: 'var(--v2-ink2)' }}>
                          {item.w.total} mensage{item.w.total > 1 ? 'ns' : 'm'} · {item.w.recebidas} recebida{item.w.recebidas === 1 ? '' : 's'}
                        </span>
                      </div>
                    ) : item.kind === 'passo' ? (
                      <div key={item.id} style={{ padding: '7px 10px', borderBottom: '1px solid var(--v2-surface1)', display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: 9, fontWeight: 800, color: item.p.feito ? 'var(--v2-ok)' : 'var(--v2-info)', background: item.p.feito ? 'var(--v2-ok-bg)' : 'var(--v2-info-bg)', borderRadius: 4, padding: '2px 5px', flexShrink: 0 }}>{tr(item.p.feito ? 'crm.badge-feito' : 'crm.badge-abordagem')}</span>
                        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--v2-ink)', flexShrink: 0 }}>{new Date(item.p.quando + 'T00:00').toLocaleDateString('pt-BR')}</span>
                        <span style={{ flex: 1, fontSize: 12, color: item.p.feito ? 'var(--v2-ink3)' : 'var(--v2-ink2)', textDecoration: item.p.feito ? 'line-through' : 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.p.titulo}</span>
                      </div>
                    ) : item.kind === 'agenda' ? (
                      <div key={item.id} style={{ padding: '7px 10px', borderBottom: '1px solid var(--v2-surface1)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontSize: 9, fontWeight: 800, color: 'var(--v2-ink2)', background: 'var(--v2-surface2)', borderRadius: 4, padding: '2px 5px', flexShrink: 0 }}>{tr('crm.agenda')}</span>
                          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--v2-ink)', flexShrink: 0 }}>{new Date(item.h.dataInicio).toLocaleDateString('pt-BR')}</span>
                          <span style={{ flex: 1, fontSize: 12, color: 'var(--v2-ink2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.h.servico || '—'} · {(item.h.profissionalNome || '').split(' ')[0]}</span>
                          <span style={{ fontSize: 10.5, fontWeight: 800, color: (STATUS_AG[item.h.status] || STATUS_AG.agendado).cor, flexShrink: 0 }}>{tr((STATUS_AG[item.h.status] || STATUS_AG.agendado).rotulo)}</span>
                        </div>
                        {item.h.registroAtendimento && <p style={{ margin: '4px 0 0', fontSize: 11.5, color: 'var(--v2-ink2)', background: 'var(--v2-surface1)', borderRadius: 6, padding: '5px 8px', whiteSpace: 'pre-wrap' }}>{item.h.registroAtendimento}</p>}
                        {/* Prontuário só para quem atende (lib/prontuario): o servidor manda só o aviso. */}
                        {!item.h.registroAtendimento && item.h.temProntuario && (
                          <p style={{ display: 'flex', alignItems: 'center', gap: 5, margin: '4px 0 0', fontSize: 11, color: 'var(--v2-ink3)' }}>
                            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
                            {tr('crm.prontuario-restrito')}
                          </p>
                        )}
                        {Array.isArray(item.h.procedimentosRealizados) && item.h.procedimentosRealizados.length > 0 && (
                          <p style={{ margin: '4px 0 0', fontSize: 11, fontWeight: 700, color: 'var(--v2-ok)' }}>
                            {item.h.procedimentosRealizados.join(' · ')}{item.h.valorInvestido ? ` — ${fmtBRL(item.h.valorInvestido)}` : ''}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div key={item.id} style={{ padding: '7px 10px', borderBottom: '1px solid var(--v2-surface1)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontSize: 9, fontWeight: 800, color: 'var(--v2-surface)', background: interInfo(item.i.tipo).cor, borderRadius: 4, padding: '2px 5px', flexShrink: 0 }}>{tr(interInfo(item.i.tipo).rotulo).toUpperCase()}</span>
                          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--v2-ink)', flexShrink: 0 }}>{new Date(item.i.data).toLocaleDateString('pt-BR')}</span>
                          <span style={{ flex: 1, fontSize: 12, color: 'var(--v2-ink2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.i.texto}</span>
                          {podeExcluir && <button onClick={() => removerToque(item.i.id)} title={tr('comum.remover')} style={{ background: 'none', border: 'none', color: 'var(--v2-ink3)', cursor: 'pointer', fontSize: 15, lineHeight: 1, flexShrink: 0 }}>×</button>}
                        </div>
                        {item.i.autor && <p style={{ margin: '2px 0 0 34px', fontSize: 10.5, color: 'var(--v2-ink3)' }}>{item.i.autor}</p>}
                      </div>
                    ))}
                  </div>
                )}
            </div>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 18 }}>
          <button onClick={salvar} disabled={salvando || !f.nome.trim()} style={{ flex: 1, padding: '11px 0', background: f.nome.trim() ? 'var(--v2-amber-on)' : 'var(--v2-surface2)', color: 'var(--v2-ink)', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 13, cursor: f.nome.trim() ? 'pointer' : 'not-allowed' }}>{salvando ? tr('crm.salvando') : tr(contato ? 'comum.salvar' : 'crm.btn-criar-contato')}</button>
          {contato && podeExcluir && <button onClick={excluir} style={{ padding: '11px 16px', background: 'var(--v2-surface)', color: 'var(--v2-hot)', border: '1px solid var(--v2-hot-bg)', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>{tr('comum.excluir')}</button>}
          <button onClick={onClose} style={{ padding: '11px 16px', background: 'var(--v2-surface2)', color: 'var(--v2-ink2)', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>{tr('comum.cancelar')}</button>
        </div>
      </div>
    </div>
  )
}

function PipelinesModal({ pipelines, podeExcluir = false, onClose, onMudou }: { pipelines: { id: string; nome: string; ordem: number }[]; podeExcluir?: boolean; onClose: () => void; onMudou: () => void }) {
  const tr = useT()
  const [novo, setNovo] = useState('')
  const [editId, setEditId] = useState('')
  const [editNome, setEditNome] = useState('')
  const [salvando, setSalvando] = useState(false)

  async function criar() {
    if (!novo.trim()) return
    setSalvando(true)
    const r = await fetch('/api/crm/pipelines', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nome: novo.trim() }) }).then(x => x.json()).catch(() => null)
    setSalvando(false)
    if (r?.ok) { setNovo(''); toast(tr('crm.av.pipeline-criado'), 'sucesso'); onMudou() } else toast(r?.error || tr('crm.falha-criar'), 'erro')
  }
  async function renomear(id: string) {
    if (!editNome.trim()) return
    const r = await fetch('/api/crm/pipelines', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, nome: editNome.trim() }) }).then(x => x.json()).catch(() => null)
    if (r?.ok) { setEditId(''); onMudou() } else toast(r?.error || tr('crm.falha-renomear'), 'erro')
  }
  async function excluir(id: string, nome: string) {
    if (!(await confirmar(tr('crm.dlg-excluir-pipeline', { nome }), { titulo: tr('crm.dlg-titulo-pipeline'), okLabel: tr('comum.excluir'), perigo: true }))) return
    const r = await fetch(`/api/crm/pipelines?id=${id}`, { method: 'DELETE' }).then(x => x.json()).catch(() => null)
    if (r?.ok) { toast(tr('crm.av.pipeline-excluido'), 'sucesso'); onMudou() } else toast(r?.error || tr('crm.av.falha-excluir'), 'erro')
  }

  return (
    <div onClick={fecharFora(onClose)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100, padding: 20 }}>
      <div onClick={e => e.stopPropagation()} className="soma10-no-invert" style={{ background: 'var(--v2-surface)', borderRadius: 16, maxWidth: 460, width: '100%', maxHeight: '90vh', overflowY: 'auto', padding: 22 }}>
        <h3 style={{ margin: '0 0 4px', fontSize: 16, color: 'var(--v2-ink)' }}>{tr('crm.pipelines')}</h3>
        <p style={{ margin: '0 0 16px', fontSize: 12.5, color: 'var(--v2-ink3)' }}>{tr('crm.funis-ajuda')}</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
          {pipelines.map(p => (
            <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--v2-surface1)', borderRadius: 10, padding: '8px 12px' }}>
              {editId === p.id ? (
                <>
                  <input value={editNome} onChange={e => setEditNome(e.target.value)} autoFocus onKeyDown={e => { if (e.key === 'Enter') renomear(p.id) }} style={{ ...inputStyle, flex: 1 }} />
                  <button onClick={() => renomear(p.id)} style={{ padding: '7px 12px', background: 'var(--v2-amber-on)', color: '#17150E', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>{tr('comum.salvar')}</button>
                  <button onClick={() => setEditId('')} style={{ padding: '7px 10px', background: 'none', color: 'var(--v2-ink3)', border: 'none', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>{tr('comum.cancelar')}</button>
                </>
              ) : (
                <>
                  <span style={{ flex: 1, fontSize: 13.5, fontWeight: 700, color: 'var(--v2-ink)' }}>{p.nome}</span>
                  <button onClick={() => { setEditId(p.id); setEditNome(p.nome) }} style={{ padding: '6px 10px', background: 'var(--v2-surface)', color: 'var(--v2-ink2)', border: '1px solid var(--v2-rule)', borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>{tr('est.renomear')}</button>
                  {podeExcluir && pipelines.length > 1 && <button onClick={() => excluir(p.id, p.nome)} style={{ padding: '6px 10px', background: 'var(--v2-surface)', color: 'var(--v2-hot)', border: '1px solid var(--v2-hot-bg)', borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>{tr('comum.excluir')}</button>}
                </>
              )}
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <input value={novo} onChange={e => setNovo(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') criar() }} placeholder={tr('crm.novo-pipeline-ph')} style={{ ...inputStyle, flex: 1 }} />
          <button onClick={criar} disabled={!novo.trim() || salvando} style={{ padding: '10px 16px', background: novo.trim() ? 'var(--marca, var(--v2-amber-on))' : 'var(--v2-surface2)', color: 'var(--v2-ink)', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 13, cursor: novo.trim() ? 'pointer' : 'not-allowed', whiteSpace: 'nowrap' }}>{salvando ? '...' : '+ Criar'}</button>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
          <button onClick={onClose} style={{ padding: '10px 18px', background: 'var(--v2-surface2)', color: 'var(--v2-ink2)', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>{tr('comum.fechar')}</button>
        </div>
      </div>
    </div>
  )
}

function EtapasModal({ pipelineId, pipelineNome, estagios, onClose, onMudou }: { pipelineId: string; pipelineNome: string; estagios: Estagio[]; onClose: () => void; onMudou: () => void }) {
  const tr = useT()
  type Item = { id: string; nome: string; ganho?: boolean; perdido?: boolean }
  const [lista, setLista] = useState<Item[]>(() => estagios.map(e => ({ id: e.id, nome: e.nome, ganho: e.ganho, perdido: e.perdido })))
  const [salvando, setSalvando] = useState(false)
  const novoId = () => (typeof crypto !== 'undefined' && (crypto as any).randomUUID ? (crypto as any).randomUUID() : `tmp_${Date.now()}_${Math.random().toString(36).slice(2)}`)

  const setNome = (i: number, nome: string) => setLista(l => l.map((e, idx) => idx === i ? { ...e, nome } : e))
  const remover = (i: number) => setLista(l => l.filter((_, idx) => idx !== i))
  const mover = (i: number, dir: -1 | 1) => setLista(l => { const j = i + dir; if (j < 0 || j >= l.length) return l; const n = [...l]; const tmp = n[i]; n[i] = n[j]; n[j] = tmp; return n })
  function adicionar() {
    setLista(l => {
      const idxTerminal = l.findIndex(e => e.ganho || e.perdido)
      const nova: Item = { id: novoId(), nome: '' }
      return idxTerminal < 0 ? [...l, nova] : [...l.slice(0, idxTerminal), nova, ...l.slice(idxTerminal)]
    })
  }
  async function salvar() {
    if (lista.some(e => !e.nome.trim())) { toast(tr('crm.av.nomeie-etapas'), 'erro'); return }
    setSalvando(true)
    const payload = lista.map((e, idx) => ({ id: e.id, nome: e.nome.trim(), ordem: idx, ...(e.ganho ? { ganho: true } : {}), ...(e.perdido ? { perdido: true } : {}) }))
    const r = await fetch('/api/crm/estagios', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pipelineId, estagios: payload }) }).then(x => x.json()).catch(() => null)
    setSalvando(false)
    if (r?.ok) { toast(tr('crm.av.etapas-salvas'), 'sucesso'); onMudou(); onClose() } else toast(r?.error || tr('crm.falha-salvar'), 'erro')
  }

  const arrow = (d: string) => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
  return (
    <div onClick={fecharFora(onClose)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100, padding: 20 }}>
      <div onClick={e => e.stopPropagation()} className="soma10-no-invert" style={{ background: 'var(--v2-surface)', borderRadius: 16, maxWidth: 480, width: '100%', maxHeight: '90vh', overflowY: 'auto', padding: 22 }}>
        <h3 style={{ margin: '0 0 4px', fontSize: 16, color: 'var(--v2-ink)' }}>Etapas — {pipelineNome}</h3>
        <p style={{ margin: '0 0 16px', fontSize: 12.5, color: 'var(--v2-ink3)' }}>{tr('crm.etapas-ajuda')}</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
          {lista.map((e, i) => {
            const terminal = e.ganho || e.perdido
            return (
              <div key={e.id} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--v2-surface1)', borderRadius: 10, padding: '6px 10px' }}>
                <div style={{ display: 'flex', flexDirection: 'column', color: 'var(--v2-ink3)' }}>
                  <button onClick={() => mover(i, -1)} disabled={i === 0} title={tr('cfg.subir')} style={{ background: 'none', border: 'none', cursor: i === 0 ? 'default' : 'pointer', color: i === 0 ? 'var(--v2-rule2)' : 'var(--v2-ink3)', padding: 0, lineHeight: 0 }}>{arrow('m18 15-6-6-6 6')}</button>
                  <button onClick={() => mover(i, 1)} disabled={i === lista.length - 1} title={tr('cfg.descer')} style={{ background: 'none', border: 'none', cursor: i === lista.length - 1 ? 'default' : 'pointer', color: i === lista.length - 1 ? 'var(--v2-rule2)' : 'var(--v2-ink3)', padding: 0, lineHeight: 0 }}>{arrow('m6 9 6 6 6-6')}</button>
                </div>
                <input value={e.nome} onChange={ev => setNome(i, ev.target.value)} placeholder={tr('crm.nome-etapa')} style={{ ...inputStyle, flex: 1 }} />
                {terminal
                  ? <span style={{ fontSize: 10.5, fontWeight: 800, color: e.ganho ? 'var(--v2-ok)' : 'var(--v2-hot)', background: e.ganho ? 'var(--v2-ok-bg)' : 'var(--v2-hot-bg)', borderRadius: 999, padding: '3px 9px', flexShrink: 0 }}>{tr(e.ganho ? 'crm.ganho-cap' : 'crm.perdido-cap')}</span>
                  : <button onClick={() => remover(i)} title={tr('crm.remover-etapa')} style={{ background: 'none', border: 'none', color: '#c00', cursor: 'pointer', fontSize: 18, lineHeight: 1, flexShrink: 0, padding: '0 4px' }}>×</button>}
              </div>
            )
          })}
        </div>
        <button onClick={adicionar} style={{ padding: '9px 14px', background: 'var(--v2-surface2)', color: 'var(--v2-ink)', border: '1px dashed var(--v2-rule2)', borderRadius: 10, fontWeight: 700, fontSize: 12.5, cursor: 'pointer', width: '100%' }}>{tr('crm.add-etapa')}</button>
        <div style={{ display: 'flex', gap: 8, marginTop: 18 }}>
          <button onClick={salvar} disabled={salvando} style={{ flex: 1, padding: '11px 0', background: 'var(--marca, var(--v2-amber-on))', color: 'var(--v2-ink)', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>{salvando ? tr('crm.salvando') : tr('crm.salvar-etapas')}</button>
          <button onClick={onClose} style={{ padding: '11px 16px', background: 'var(--v2-surface2)', color: 'var(--v2-ink2)', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>{tr('comum.cancelar')}</button>
        </div>
      </div>
    </div>
  )
}

function NovoNegocioModal({ estagios, pipelineId, usuarios, contatos, viagens = [], origens = [], perfilClinica = false, perfilTurismo = false, perfilCidadania = false, perfilTelefonia = false, lojaAtiva = '', contatoIdInicial = '', onClose, onSalvo }: { estagios: Estagio[]; pipelineId?: string; usuarios: any[]; contatos: Contato[]; viagens?: ViagemLite[]; origens?: string[]; perfilClinica?: boolean; perfilTurismo?: boolean; perfilCidadania?: boolean; perfilTelefonia?: boolean; lojaAtiva?: string; contatoIdInicial?: string; onClose: () => void; onSalvo: () => void }) {
  const tr = useT()
  const [f, setF] = useState({ titulo: '', valor: '', contatoNome: '', contatoTelefone: '', dono: '', origem: '', previsaoFechamento: '', estagioId: '', empresa: '', profissionalAutonomo: false, segmento: '', faturamentoEstimado: '', instagram: '', dores: '', solucoes: '', queixaPrincipal: '', viagemId: '', destinoDesejado: '', qtdPassageiros: '', epocaDesejada: '', preferencias: '', paisInteresse: 'Luxemburgo', ascendenteOrigem: '', grauParentesco: '' })
  // Viagens que dá para vincular: pacote planejada/aberta (fretamento e viagem já
  // realizada/cancelada não recebem interessado novo).
  const viagensAbertas = viagens.filter(v => ['planejada', 'aberta'].includes(v.status || '') && (v.tipo || 'pacote') === 'pacote')
  // A oportunidade nasce do contato, sem exigir empresa. A regra é a MESMA que a
  // rota aplica (perfilVendeParaPessoa) — repetir a lista de perfis aqui foi o
  // que deixou a tela e o servidor discordarem na cidadania.
  const semEmpresa = perfilVendeParaPessoa(perfilAtual({ perfilClinica, perfilTurismo, perfilCidadania, perfilTelefonia }))
  // #5 — toda oportunidade precisa de um contato: existente ou novo
  const [modoContato, setModoContato] = useState<'existente' | 'novo'>((contatos || []).length ? 'existente' : 'novo')
  // Vindo do inbox, o contato já chega escolhido (a conversa É o contato)
  const [contatoId, setContatoId] = useState(contatoIdInicial)
  const [buscaContato, setBuscaContato] = useState('') // pesquisa do contato pelo nome
  const [salvando, setSalvando] = useState(false)
  // #3 — responsavel: somente admins ou quem tem funcao de vendas
  const equipe = (usuarios || []).filter(u => u.role === 'admin' || u.role === 'vendas')

  const contatoSel = (contatos || []).find(c => c.id === contatoId)
  const buscaLc = buscaContato.trim().toLowerCase()
  const contatosFiltrados = buscaLc
    ? (contatos || []).filter(c => c.nome.toLowerCase().includes(buscaLc) || (c.empresa || '').toLowerCase().includes(buscaLc))
    : (contatos || [])
  // Validação: clínica/turismo exigem só o contato (pessoa física); agência exige empresa também.
  const valido = (modoContato === 'existente' ? !!contatoId : !!f.contatoNome.trim()) && (semEmpresa || !!f.empresa.trim() || f.profissionalAutonomo)

  async function salvar() {
    if (!valido) { toast(semEmpresa ? tr('crm.escolha-contato') : tr('crm.preencha-contato-empresa'), 'erro'); return }
    setSalvando(true)
    // Define o contato: usa o existente ou cria um novo. O nome do contato é o nome da oportunidade.
    let idContato = contatoId
    let nomeNegocio = contatoSel?.nome || ''
    if (modoContato === 'novo') {
      const corpo: any = { nome: f.contatoNome, telefone: f.contatoTelefone, ...(lojaAtiva ? { lojaId: lojaAtiva } : {}) }
      if (semEmpresa) corpo.tipo = 'lead'
      else { corpo.empresa = f.profissionalAutonomo ? '' : f.empresa; corpo.profissionalAutonomo = f.profissionalAutonomo }
      const c = await fetch('/api/crm/contatos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }).then(r => r.json()).catch(() => null)
      idContato = c?.contato?.id || ''
      nomeNegocio = f.contatoNome.trim()
    }
    if (!idContato) { setSalvando(false); toast(tr('crm.av.falha-vincular'), 'erro'); return }
    const dono = equipe.find(u => u.email === f.dono)
    const r = await fetch('/api/crm/negocios', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ titulo: nomeNegocio || tr('crm.oportunidade'), valor: Number(f.valor) || 0, contatoId: idContato, pipelineId: pipelineId || '', ...(lojaAtiva ? { lojaId: lojaAtiva } : {}), profissionalAutonomo: f.profissionalAutonomo, dono: f.dono, donoNome: dono?.nome || '', origem: f.origem, previsaoFechamento: f.previsaoFechamento, estagioId: f.estagioId, empresa: f.empresa, segmento: f.segmento, faturamentoEstimado: f.faturamentoEstimado, instagram: f.instagram, dores: f.dores, solucoes: f.solucoes, queixaPrincipal: f.queixaPrincipal, viagemId: f.viagemId, destinoDesejado: f.viagemId ? '' : f.destinoDesejado, qtdPassageiros: Number(f.qtdPassageiros) || 0, epocaDesejada: f.epocaDesejada, preferencias: f.preferencias, paisInteresse: f.paisInteresse, ascendenteOrigem: f.ascendenteOrigem, grauParentesco: f.grauParentesco }),
    }).then(x => x.json()).catch(() => null)
    setSalvando(false)
    if (!r?.ok) { toast(r?.error || tr('crm.falha-criar-negocio'), 'erro'); return }
    onSalvo()
  }

  return (
    <div onClick={fecharFora(onClose)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
      <div onClick={e => e.stopPropagation()} className="soma10-no-invert" style={{ background: 'var(--v2-surface)', borderRadius: 16, maxWidth: 460, width: '100%', maxHeight: '90vh', overflowY: 'auto', padding: 22 }}>
        <h3 style={{ margin: '0 0 16px', fontSize: 16, color: 'var(--v2-ink)' }}>{semEmpresa ? tr('crm.nova-oportunidade') : tr('crm.novo-negocio')}</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* #5 — contato obrigatorio: existente ou novo */}
          <div>
            <label style={labelStyle}>{tr('crm.contato-oportunidade')}</label>
            <div style={{ display: 'flex', background: 'var(--v2-surface2)', borderRadius: 9, padding: 3, marginBottom: 8 }}>
              {([['existente', tr('crm.contato-existente')], ['novo', tr('crm.novo-contato')]] as const).map(([k, lab]) => (
                <button key={k} type="button" onClick={() => setModoContato(k)} disabled={k === 'existente' && !(contatos || []).length}
                  style={{ flex: 1, padding: '7px 10px', border: 'none', borderRadius: 7, cursor: (k === 'existente' && !(contatos || []).length) ? 'not-allowed' : 'pointer', fontSize: 12, fontWeight: 700, background: modoContato === k ? 'var(--v2-surface)' : 'transparent', color: modoContato === k ? 'var(--v2-ink)' : 'var(--v2-ink3)', boxShadow: modoContato === k ? '0 1px 3px rgba(0,0,0,0.12)' : 'none' }}>{lab}</button>
              ))}
            </div>
            {modoContato === 'existente' ? (
              contatoSel ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--v2-ok-bg)', border: '1px solid var(--v2-ok-bg)', borderRadius: 9, padding: '9px 12px' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: 'var(--v2-ink)' }}>{contatoSel.nome}</p>
                    {(contatoSel.empresa || contatoSel.profissionalAutonomo) && <p style={{ margin: '2px 0 0', fontSize: 11.5, color: 'var(--v2-ink3)' }}>{contatoSel.empresa || tr('crm.autonomo-simples')}</p>}
                  </div>
                  <button type="button" onClick={() => { setContatoId(''); setBuscaContato('') }} style={{ background: 'none', border: 'none', color: 'var(--v2-ok)', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>{tr('crm.trocar')}</button>
                </div>
              ) : (
                <div>
                  <input value={buscaContato} onChange={e => setBuscaContato(e.target.value)} autoFocus placeholder={tr('crm.pesquisar-contato')} style={inputStyle} />
                  <div style={{ maxHeight: 180, overflowY: 'auto', border: '1px solid var(--v2-rule)', borderRadius: 9, marginTop: 6 }}>
                    {contatosFiltrados.length === 0 ? (
                      <p style={{ margin: 0, padding: 12, fontSize: 12.5, color: 'var(--v2-ink3)' }}>Nenhum contato encontrado.{buscaContato.trim() ? ' Use "Novo contato" para criar.' : ''}</p>
                    ) : contatosFiltrados.slice(0, 50).map(c => (
                      <button key={c.id} type="button" onClick={() => { setContatoId(c.id); setF(prev => ({ ...prev, empresa: c.empresa || '', profissionalAutonomo: !!c.profissionalAutonomo })) }}
                        style={{ display: 'block', width: '100%', textAlign: 'left', padding: '9px 12px', background: 'var(--v2-surface)', border: 'none', borderBottom: '1px solid var(--v2-surface1)', cursor: 'pointer', fontSize: 13 }}>
                        <span style={{ fontWeight: 700, color: 'var(--v2-ink)' }}>{c.nome}</span>{c.empresa ? <span style={{ color: 'var(--v2-ink3)' }}> — {c.empresa}</span> : c.profissionalAutonomo ? <span style={{ color: 'var(--v2-ink3)' }}>{tr('crm.autonomo')}</span> : ''}
                      </button>
                    ))}
                  </div>
                </div>
              )
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <input value={f.contatoNome} onChange={e => setF({ ...f, contatoNome: e.target.value })} placeholder={perfilClinica ? tr('crm.nome-paciente-lead') : perfilTurismo ? tr('crm.nome-cliente-lead') : tr('crm.nome-responsavel')} style={inputStyle} />
                <input value={f.contatoTelefone} onChange={e => setF({ ...f, contatoTelefone: e.target.value })} placeholder={tr('crm.whatsapp-telefone')} style={inputStyle} />
              </div>
            )}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div><label style={labelStyle}>Valor (R$)</label><input type="number" min="0" value={f.valor} onChange={e => setF({ ...f, valor: e.target.value })} placeholder="0" style={inputStyle} /></div>
            <div><label style={labelStyle}>{tr('crm.etapa')}</label>
              <select value={f.estagioId} onChange={e => setF({ ...f, estagioId: e.target.value })} style={{ ...inputStyle, background: 'var(--v2-surface)' }}>
                <option value="">{tr('crm.primeira-lead')}</option>
                {estagios.filter(e => !e.ganho && !e.perdido).map(e => <option key={e.id} value={e.id}>{e.nome}</option>)}
              </select>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div><label style={labelStyle}>{tr(perfilClinica ? 'crm.responsavel' : 'crm.vendedor-responsavel')}</label>
              <select value={f.dono} onChange={e => setF({ ...f, dono: e.target.value })} style={{ ...inputStyle, background: 'var(--v2-surface)' }}>
                <option value="">{tr('crm.eu')}</option>
                {equipe.map(u => <option key={u.email} value={u.email}>{u.nome}</option>)}
              </select>
            </div>
            <div><label style={labelStyle}>{tr('crm.previsao')}</label><input type="date" value={f.previsaoFechamento} onChange={e => setF({ ...f, previsaoFechamento: e.target.value })} style={inputStyle} /></div>
          </div>
          <div><label style={labelStyle}>Origem{perfilClinica ? ' do lead' : ''}</label>
            {/* Clínica: lista FECHADA (lib/origensLead). Texto livre viraria
                "Instagram"/"insta"/"IG" e o gráfico de origem mediria grafia, não
                canal. Os outros perfis seguem com o dropdown editável. */}
            {perfilClinica ? (
              <select value={f.origem} onChange={e => setF({ ...f, origem: e.target.value })} style={{ ...inputStyle, background: 'var(--v2-surface)' }}>
                <option value="">{tr('crm.selecione')}</option>
                {ORIGENS_CLINICA.map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            ) : (<>
              <input value={f.origem} onChange={e => setF({ ...f, origem: e.target.value })} list="crm-origens" placeholder={tr('crm.selecione-digite')} style={inputStyle} />
              <datalist id="crm-origens">{origens.map(o => <option key={o} value={o} />)}</datalist>
            </>)}
          </div>

          {perfilClinica ? (<>
            <div><label style={labelStyle}>{tr('crm.queixa')}</label><input value={f.queixaPrincipal} onChange={e => setF({ ...f, queixaPrincipal: e.target.value })} placeholder={tr('crm.queixa-ph2')} style={inputStyle} /></div>
            <div><label style={labelStyle}>{tr('crm.observacoes')}</label><textarea lang="pt-BR" value={f.dores} onChange={e => setF({ ...f, dores: e.target.value })} placeholder={tr('crm.notas-oportunidade')} style={{ ...inputStyle, minHeight: 56, resize: 'vertical' }} /></div>
          </>) : perfilTurismo ? (<>
            {/* Turismo: a qualificação é DA VIAGEM — destino, pessoas, época e desejos */}
            <div style={{ height: 1, background: 'var(--v2-surface2)', margin: '2px 0' }} />
            <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--v2-ink)' }}>{tr('crm.sobre-viagem')}</span>
            {/* SELECIONA a viagem cadastrada (é o que agrupa os interessados por
                viagem no funil). Sem viagem específica = "Outro (não especificado)",
                aí sim o destino é digitado à mão. */}
            <div>
              <label style={labelStyle}>{tr('crm.viagem-interesse')}</label>
              <select value={f.viagemId} onChange={e => setF({ ...f, viagemId: e.target.value })} style={{ ...inputStyle, background: 'var(--v2-surface)' }}>
                <option value="">{tr('crm.outro-nao-especificado')}</option>
                {viagensAbertas.map(v => <option key={v.id} value={v.id}>{v.titulo}{v.dataIda ? ` · ${fmtDataViagem(v.dataIda)}` : ''}</option>)}
              </select>
              {viagensAbertas.length === 0 && <p style={{ margin: '4px 0 0', fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('crm.sem-viagem')}</p>}
            </div>
            {!f.viagemId && (
              <div><label style={labelStyle}>{tr('crm.destino')}</label><input value={f.destinoDesejado} onChange={e => setF({ ...f, destinoDesejado: e.target.value })} placeholder={tr('crm.destino-ph')} style={inputStyle} /></div>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div><label style={labelStyle}>{tr('crm.quantas-pessoas')}</label><input type="number" min="1" value={f.qtdPassageiros} onChange={e => setF({ ...f, qtdPassageiros: e.target.value })} placeholder={tr('crm.ex-4')} style={inputStyle} /></div>
              <div><label style={labelStyle}>{tr('crm.epoca')}</label><input value={f.epocaDesejada} onChange={e => setF({ ...f, epocaDesejada: e.target.value })} placeholder={tr('crm.epoca-ph')} style={inputStyle} /></div>
            </div>
            <div><label style={labelStyle}>{tr('crm.preferencias')}</label><textarea lang="pt-BR" value={f.preferencias} onChange={e => setF({ ...f, preferencias: e.target.value })} placeholder={tr('crm.preferencias-ph')} style={{ ...inputStyle, minHeight: 56, resize: 'vertical' }} /></div>
          </>) : perfilCidadania ? (<>
            {/* Cidadania: a qualificação é DA ELEGIBILIDADE — de qual país, por qual
                ascendente e a que distância. Venda é sempre para CPF. */}
            <div style={{ height: 1, background: 'var(--v2-surface2)', margin: '2px 0' }} />
            <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--v2-ink)' }}>{tr('crm.elegibilidade')}</span>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div><label style={labelStyle}>{tr('crm.pais')}</label><input value={f.paisInteresse} onChange={e => setF({ ...f, paisInteresse: e.target.value })} placeholder={tr('crm.ex-pais')} style={inputStyle} /></div>
              <div><label style={labelStyle}>{tr('crm.parentesco')}</label><input value={f.grauParentesco} onChange={e => setF({ ...f, grauParentesco: e.target.value })} placeholder={tr('crm.ex-bisneto2')} style={inputStyle} /></div>
            </div>
            <div><label style={labelStyle}>{tr('crm.ascendente')}</label><input value={f.ascendenteOrigem} onChange={e => setF({ ...f, ascendenteOrigem: e.target.value })} placeholder={tr('crm.antepassado2')} style={inputStyle} /></div>
            <div><label style={labelStyle}>{tr('crm.observacoes')}</label><textarea lang="pt-BR" value={f.dores} onChange={e => setF({ ...f, dores: e.target.value })} placeholder={tr('crm.documentos-ph')} style={{ ...inputStyle, minHeight: 56, resize: 'vertical' }} /></div>
          </>) : perfilTelefonia ? (<>
            {/* Varejo: venda para PESSOA — nada de empresa/segmento/faturamento. */}
            <div style={{ height: 1, background: 'var(--v2-surface2)', margin: '2px 0' }} />
            <div><label style={labelStyle}>{tr('crm.observacoes')}</label><textarea lang="pt-BR" value={f.dores} onChange={e => setF({ ...f, dores: e.target.value })} placeholder={tr('crm.notas-venda2')} style={{ ...inputStyle, minHeight: 56, resize: 'vertical' }} /></div>
          </>) : (<>
            <div style={{ height: 1, background: 'var(--v2-surface2)', margin: '2px 0' }} />
            <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--v2-ink)' }}>{tr('crm.qualificacao-oportunidade')}</span>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, color: 'var(--v2-ink)', fontWeight: 600 }}>
              <input type="checkbox" checked={f.profissionalAutonomo} onChange={e => setF({ ...f, profissionalAutonomo: e.target.checked, empresa: e.target.checked ? '' : f.empresa })} style={{ width: 16, height: 16, cursor: 'pointer' }} />
              Profissional Autônomo (sem empresa)
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div><label style={labelStyle}>{tr('crm.empresa')} {f.profissionalAutonomo ? '' : '*'}</label><input value={f.empresa} disabled={f.profissionalAutonomo} onChange={e => setF({ ...f, empresa: e.target.value })} placeholder={f.profissionalAutonomo ? tr('crm.autonomo-simples') : tr('crm.nome-empresa')} style={{ ...inputStyle, background: f.profissionalAutonomo ? 'var(--v2-surface1)' : 'var(--v2-surface)', color: f.profissionalAutonomo ? 'var(--v2-ink3)' : 'var(--v2-ink)' }} /></div>
              <div><label style={labelStyle}>{tr('crm.segmento-nicho')}</label><input value={f.segmento} onChange={e => setF({ ...f, segmento: e.target.value })} placeholder={tr('crm.ex-odonto')} style={inputStyle} /></div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div><label style={labelStyle}>{tr('crm.faturamento')}</label><input value={f.faturamentoEstimado} onChange={e => setF({ ...f, faturamentoEstimado: e.target.value })} placeholder="Ex: R$ 50-100k/mês" style={inputStyle} /></div>
              <div><label style={labelStyle}>{tr('crm.instagram-site')}</label><input value={f.instagram} onChange={e => setF({ ...f, instagram: e.target.value })} placeholder={tr('crm.arroba-empresa')} style={inputStyle} /></div>
            </div>
            <div><label style={labelStyle}>{tr('crm.dores-desafios')}</label><textarea lang="pt-BR" value={f.dores} onChange={e => setF({ ...f, dores: e.target.value })} placeholder={tr('crm.dores-ph')} style={{ ...inputStyle, minHeight: 56, resize: 'vertical' }} /></div>
            <div><label style={labelStyle}>{tr('crm.solucoes')}</label><textarea lang="pt-BR" value={f.solucoes} onChange={e => setF({ ...f, solucoes: e.target.value })} placeholder={tr('crm.solucoes-ph')} style={{ ...inputStyle, minHeight: 56, resize: 'vertical' }} /></div>
          </>)}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 18 }}>
          <button onClick={salvar} disabled={salvando || !valido} style={{ flex: 1, padding: '11px 0', background: valido ? 'var(--v2-amber-on)' : 'var(--v2-surface2)', color: 'var(--v2-ink)', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 13, cursor: valido ? 'pointer' : 'not-allowed' }}>{salvando ? tr('crm.salvando') : tr(semEmpresa ? 'crm.btn-criar-oportunidade' : 'crm.criar-negocio')}</button>
          <button onClick={onClose} style={{ padding: '11px 16px', background: 'var(--v2-surface2)', color: 'var(--v2-ink2)', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>{tr('comum.cancelar')}</button>
        </div>
      </div>
    </div>
  )
}

function NegocioModal({ negocio, estagios, pipelines = [], padraoId = '', contato, usuarios, viagens = [], onClose, onMudou, onFechar, onClienteCriado, podeExcluir = false, perfilClinica = false, perfilTurismo = false, perfilCidadania = false, perfilTelefonia = false, onAgendar, onAbrirWhatsApp, onIrProcessos }: { negocio: Negocio; estagios: Estagio[]; pipelines?: { id: string; nome: string; ordem: number }[]; padraoId?: string; contato?: Contato; usuarios: any[]; viagens?: ViagemLite[]; onClose: () => void; onMudou: () => void; onFechar: () => void; onClienteCriado?: () => void; podeExcluir?: boolean; perfilClinica?: boolean; perfilTurismo?: boolean; perfilCidadania?: boolean; perfilTelefonia?: boolean; onAgendar?: (p: { pacienteNome: string; pacienteTelefone?: string; contatoId?: string }) => void; onAbrirWhatsApp: (telefone: string, contatoId?: string) => void; onIrProcessos?: () => void }) {
  const tr = useT()
  const [neg, setNeg] = useState<Negocio>(negocio)
  const pipeAtual = neg.pipelineId || padraoId
  const estagiosPipe = estagios.filter(e => (e.pipelineId || padraoId) === pipeAtual)
  // Move o negócio para outro pipeline: entra na primeira etapa do destino
  function moverPipeline(destinoId: string) {
    if (destinoId === pipeAtual) return
    const estDest = estagios.filter(e => (e.pipelineId || padraoId) === destinoId)
    const primeira = (estDest.find(e => !e.ganho && !e.perdido) || estDest[0])?.id || ''
    patch({ pipelineId: destinoId, estagioId: primeira })
  }
  const [tipoAtiv, setTipoAtiv] = useState('nota')
  const [textoAtiv, setTextoAtiv] = useState('')
  const [converter, setConverter] = useState(false)
  const [abrindoProc, setAbrindoProc] = useState(false)
  // ANÁLISE DE NACIONALIDADE (cidadania) — a árvore é montada aqui, na
  // qualificação. Salva sozinha com um respiro de 700ms: gravar a cada tecla
  // seria uma enxurrada de PUTs. O pendente é disparado no fechamento — quem
  // digitou e fechou o modal não pode perder a análise (o fetch sobrevive ao
  // unmount; por isso o flush não passa pelo patch, que mexeria em estado morto).
  const [linhagemLocal, setLinhagemLocal] = useState<PessoaLinhagem[]>(negocio.linhagem || [])
  const [linhagemSalvando, setLinhagemSalvando] = useState(false)
  // O QUE FOI VENDIDO nesta oportunidade — vai junto para o financeiro quando o
  // ganho virar entrada (sem isso, o extrato sabe quanto entrou mas não do quê).
  const [catalogoProc, setCatalogoProc] = useState<string[]>([])
  useEffect(() => {
    if (!perfilClinica) return
    fetch('/api/procedimentos').then(r => r.json())
      .then(d => setCatalogoProc(Array.isArray(d?.procedimentos) ? d.procedimentos.map((x: any) => x.nome).filter(Boolean) : []))
      .catch(() => {})
  }, [perfilClinica])
  const timerLinhagem = useRef<any>(null)
  const linhagemPendente = useRef<PessoaLinhagem[] | null>(null)
  function mudarLinhagem(v: PessoaLinhagem[]) {
    setLinhagemLocal(v)
    setLinhagemSalvando(true)
    linhagemPendente.current = v
    if (timerLinhagem.current) clearTimeout(timerLinhagem.current)
    timerLinhagem.current = setTimeout(async () => {
      await patch({ linhagem: v })
      linhagemPendente.current = null
      setLinhagemSalvando(false)
    }, 700)
  }
  useEffect(() => () => {
    if (timerLinhagem.current) clearTimeout(timerLinhagem.current)
    const pend = linhagemPendente.current
    if (pend) {
      fetch('/api/crm/negocios', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: negocio.id, linhagem: pend }) }).catch(() => {})
    }
  }, [negocio.id])
  // Cadência / agendamentos (Fase 2)
  const [agQuando, setAgQuando] = useState('')
  const [agCanal, setAgCanal] = useState('whatsapp')
  const [agTitulo, setAgTitulo] = useState('')
  const estagio = estagios.find(e => e.id === neg.estagioId)

  async function patch(updates: any) {
    const r = await fetch('/api/crm/negocios', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: neg.id, ...updates }) }).then(x => x.json()).catch(() => null)
    if (r?.negocio) setNeg(r.negocio)
    onMudou()
  }
  // CIDADANIA — concretizar a venda É abrir o processo. Não há passagem de
  // bastão nem "criar cliente": quem vendeu acompanha, e o que nasce é o caso da
  // família na esteira. O processoId volta para o negócio, então clicar de novo
  // não abre um segundo processo (a idempotência mora no dado, não no botão).
  async function abrirProcesso() {
    if (neg.processoId || abrindoProc) return
    setAbrindoProc(true)
    // A árvore montada na qualificação vai JUNTO — ninguém redigita a análise.
    // É cópia, não vínculo: mexer no negócio depois não reescreve o processo.
    const arvore = linhagemPendente.current || linhagemLocal
    // O ascendente digitado à mão vence; sem ele, usa quem foi marcado na árvore.
    const ascendenteNome = neg.ascendenteOrigem || ascendenteLinhagem(arvore)?.nome || ''
    // A análise já foi feita no CRM: o processo começa na genealogia, não na
    // viabilidade — mandar de volta para a viabilidade seria refazer o passo 2.
    const etapaInicial = arvore.length ? 'genealogia' : 'viabilidade'
    const r = await fetch('/api/processos', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        titulo: contato?.nome || neg.titulo || tr('crm.novo-processo'),
        clienteId: contato?.id || '',
        paisAlvo: neg.paisInteresse || 'Luxemburgo',
        ascendente: ascendenteNome,
        linhagem: arvore,
        requerentes: contato?.id ? [contato.id] : [],
        valorContrato: neg.valor || undefined,
        responsavelEmail: neg.dono || '',
        observacoes: neg.dores || '',
        etapa: etapaInicial,
      }),
    }).then(x => x.json()).catch(() => null)
    setAbrindoProc(false)
    if (!r?.ok || !r?.processo?.id) { toast(r?.error || tr('crm.falha-abrir-processo'), 'erro'); return }
    // Marca ganho no funil E amarra o processo ao negócio, numa tacada só.
    const g = estagiosPipe.find(e => e.ganho)
    await patch({ processoId: r.processo.id, ...(g ? { estagioId: g.id } : { status: 'ganho' }) })
    toast(tr('crm.av.processo-aberto'), 'sucesso')
  }

  async function addAtividade() {
    if (!textoAtiv.trim()) return
    await patch({ novaAtividade: { tipo: tipoAtiv, texto: textoAtiv.trim() } })
    setTextoAtiv('')
  }
  async function addAgendamento() {
    if (!agQuando || !agTitulo.trim()) return
    await patch({ novoAgendamento: { quando: agQuando, canal: agCanal, titulo: agTitulo.trim() } })
    setAgQuando(''); setAgTitulo('')
  }
  async function excluir() {
    if (!(await confirmar(tr('crm.dlg-excluir-negocio'), { titulo: tr('crm.dlg-titulo-negocio'), okLabel: tr('comum.excluir'), perigo: true }))) return
    await fetch(`/api/crm/negocios?id=${neg.id}`, { method: 'DELETE' }).catch(() => {})
    onFechar()
  }

  const tl = [...(neg.atividades || [])].reverse()

  return (
    <div onClick={fecharFora(onClose, { perguntar: false })} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
      <div onClick={e => e.stopPropagation()} className="soma10-no-invert" style={{ background: 'var(--v2-surface)', borderRadius: 16, maxWidth: 560, width: '100%', maxHeight: '92vh', overflowY: 'auto', padding: 22 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 6 }}>
          <input value={neg.titulo} onChange={e => setNeg({ ...neg, titulo: e.target.value })} onBlur={() => patch({ titulo: neg.titulo })}
            style={{ flex: 1, fontSize: 17, fontWeight: 800, color: 'var(--v2-ink)', border: 'none', outline: 'none', fontFamily: 'inherit' }} />
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--v2-ink3)', cursor: 'pointer', fontSize: 22, lineHeight: 1 }}>×</button>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--v2-ok)', background: 'var(--v2-ok-bg)', borderRadius: 999, padding: '4px 12px' }}>{fmtR$(neg.valor)}</span>
          <select value={neg.estagioId} onChange={e => patch({ estagioId: e.target.value })} style={{ fontSize: 12, fontWeight: 700, borderRadius: 999, padding: '4px 12px', border: '1.5px solid var(--v2-rule)', background: 'var(--v2-surface)', cursor: 'pointer' }}>
            {estagiosPipe.map(e => <option key={e.id} value={e.id}>{e.nome}</option>)}
          </select>
          {pipelines.length > 1 && (
            <select value={pipeAtual} onChange={e => moverPipeline(e.target.value)} title={tr('crm.mover-pipeline')} style={{ fontSize: 12, fontWeight: 700, borderRadius: 999, padding: '4px 12px', border: '1.5px solid #c7d2fe', background: 'var(--v2-info-bg)', color: '#3730a3', cursor: 'pointer' }}>
              {pipelines.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select>
          )}
          {neg.status === 'ganho' && <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--v2-surface)', background: 'var(--v2-ok)', borderRadius: 999, padding: '4px 12px' }}>{tr('crm.ganho')}</span>}
          {neg.status === 'perdido' && <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--v2-surface)', background: 'var(--v2-hot)', borderRadius: 999, padding: '4px 12px' }}>{tr('crm.perdido')}</span>}
          {perfilClinica && onAgendar && (
            <button onClick={() => onAgendar({ pacienteNome: contato?.nome || neg.titulo, pacienteTelefone: contato?.telefone, contatoId: contato?.id })}
              title={tr('crm.criar-horario')}
              style={{ fontSize: 12, fontWeight: 800, color: '#17150E', background: 'var(--v2-amber-on)', borderRadius: 999, padding: '4px 14px', border: 'none', cursor: 'pointer' }}>{tr('crm.agendar-agenda')}</button>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
          <div>
            <label style={labelStyle}>Valor (R$)</label>
            <input type="number" min="0" value={neg.valor || 0} onChange={e => setNeg({ ...neg, valor: Number(e.target.value) })} onBlur={() => patch({ valor: neg.valor })} style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>{tr('crm.responsavel')}</label>
            <select value={neg.dono || ''} onChange={e => { const u = (usuarios || []).find((x: any) => x.email === e.target.value); patch({ dono: e.target.value, donoNome: u?.nome || '' }) }} style={{ ...inputStyle, background: 'var(--v2-surface)' }}>
              <option value="">—</option>
              {(usuarios || []).filter(u => u.role === 'admin' || u.role === 'vendas').map(u => <option key={u.email} value={u.email}>{u.nome}</option>)}
            </select>
          </div>
        </div>

        <div style={{ marginBottom: 14 }}>
          <label style={labelStyle}>{tr('crm.proximo-contato')}</label>
          <input type="date" value={(neg.proximoFollowUp || '').slice(0, 10)} onChange={e => setNeg({ ...neg, proximoFollowUp: e.target.value })} onBlur={() => patch({ proximoFollowUp: neg.proximoFollowUp })} style={inputStyle} />
          <p style={{ margin: '4px 0 0', fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('crm.lembrete-dia')}</p>
        </div>

        {/* Cadência / agendamentos */}
        <div style={{ marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
            <label style={{ ...labelStyle, margin: 0 }}>{tr('crm.cadencia')}</label>
            <button type="button" onClick={() => patch({ aplicarCadencia: true })} title={tr('crm.cadencia-dica')}
              style={{ background: 'none', border: 'none', color: 'var(--v2-info)', fontSize: 12, fontWeight: 700, cursor: 'pointer', padding: 0 }}>{tr('crm.aplicar-cadencia')}</button>
          </div>
          {(neg.agendamentos || []).length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 8 }}>
              {[...(neg.agendamentos || [])].sort((a, b) => a.quando.localeCompare(b.quando)).map(a => {
                const venceu = !a.feito && new Date(a.quando + 'T23:59:59').getTime() < Date.now()
                return (
                  <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 10px', background: a.feito ? 'var(--v2-surface1)' : venceu ? 'var(--v2-hot-bg)' : 'var(--v2-surface1)', borderRadius: 8, fontSize: 12.5 }}>
                    <input type="checkbox" checked={!!a.feito} onChange={() => patch({ toggleAgendamento: a.id })} style={{ cursor: 'pointer', flexShrink: 0 }} />
                    <span style={{ fontWeight: 700, color: venceu ? 'var(--v2-hot)' : 'var(--v2-ink2)', flexShrink: 0 }}>{new Date(a.quando + 'T00:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</span>
                    <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--v2-ink3)', background: 'var(--v2-surface)', border: '1px solid var(--v2-rule)', borderRadius: 999, padding: '1px 7px', flexShrink: 0 }}>{a.canal}</span>
                    <span style={{ flex: 1, color: 'var(--v2-ink)', textDecoration: a.feito ? 'line-through' : 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.titulo}</span>
                    <button type="button" onClick={() => patch({ removerAgendamento: a.id })} title={tr('comum.remover')} style={{ background: 'none', border: 'none', color: 'var(--v2-ink3)', cursor: 'pointer', fontSize: 15, lineHeight: 1, flexShrink: 0 }}>×</button>
                  </div>
                )
              })}
            </div>
          )}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <input type="date" value={agQuando} onChange={e => setAgQuando(e.target.value)} style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 12, fontFamily: 'inherit' }} />
            <select value={agCanal} onChange={e => setAgCanal(e.target.value)} style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 12, background: 'var(--v2-surface)', fontFamily: 'inherit' }}>
              {(['whatsapp', 'ligacao', 'email', 'reuniao', 'outro'] as const).map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            <input value={agTitulo} onChange={e => setAgTitulo(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') addAgendamento() }} placeholder={tr('crm.o-que-fazer')} style={{ flex: 1, minWidth: 130, padding: '7px 10px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 12, fontFamily: 'inherit' }} />
            <button type="button" onClick={addAgendamento} disabled={!agQuando || !agTitulo.trim()} style={{ padding: '7px 12px', background: (agQuando && agTitulo.trim()) ? 'var(--v2-ink)' : 'var(--v2-surface2)', color: (agQuando && agTitulo.trim()) ? 'var(--v2-surface)' : 'var(--v2-ink3)', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>{tr('crm.agendar')}</button>
          </div>
          <p style={{ margin: '4px 0 0', fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('crm.toque-vira-lembrete')}</p>
        </div>

        {contato && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', background: 'var(--v2-surface1)', borderRadius: 10, marginBottom: 14 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: 'var(--v2-ink)' }}>{contato.nome}</p>
              {contato.telefone && <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--v2-ink3)' }}>{contato.telefone}</p>}
            </div>
            {/* Conversa SEMPRE no inbox (aba Mensagens), em toda instância: o
                atendimento fica registrado e visível ao time. O wa.me abria o
                WhatsApp Web e o histórico morria no celular de quem atendeu. */}
            {contato.telefone && (
              <button onClick={() => onAbrirWhatsApp(contato.telefone!, contato.id)} style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 5, padding: '7px 12px', background: '#25D366', color: 'var(--v2-surface)', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>{tr('crm.whatsapp')}</button>
            )}
          </div>
        )}

        {/* Qualificação — clínica só tem Observações; turismo tem a ficha DA VIAGEM;
            agência tem a ficha B2B de marketing */}
        <div style={{ borderTop: '1px solid var(--v2-rule)', paddingTop: 12, marginBottom: 14 }}>
          {perfilClinica ? (<>
            {/* Origem editável também aqui: sem isto, lead cadastrado sem origem
                (ou na grafia antiga) ficaria para sempre fora do gráfico. */}
            <div style={{ marginBottom: 10 }}><label style={labelStyle}>{tr('crm.origem-lead')}</label>
              <select value={neg.origem || ''} onChange={e => { const origem = e.target.value; setNeg({ ...neg, origem }); patch({ origem }) }} style={{ ...inputStyle, background: 'var(--v2-surface)' }}>
                <option value="">{tr('crm.sem-origem')}</option>
                {ORIGENS_CLINICA.map(o => <option key={o} value={o}>{o}</option>)}
                {/* grafia antiga (ex.: "Ex-paciente") continua selecionável até
                    alguém trocar — o gráfico já a soma no balde certo */}
                {neg.origem && !(ORIGENS_CLINICA as readonly string[]).includes(neg.origem) && <option value={neg.origem}>{neg.origem}</option>}
              </select>
            </div>
            <div style={{ marginBottom: 10 }}>
              <label style={labelStyle}>{tr('crm.procedimento-vendido')}</label>
              {!!(neg.procedimentos || []).length && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 6 }}>
                  {(neg.procedimentos || []).map(pr => (
                    <span key={pr} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 700, color: '#3730a3', background: 'var(--v2-info-bg)', padding: '4px 8px', borderRadius: 999 }}>
                      {pr}
                      <button onClick={() => { const lista = (neg.procedimentos || []).filter(x => x !== pr); setNeg({ ...neg, procedimentos: lista }); patch({ procedimentos: lista }) }}
                        title={tr('comum.remover')} style={{ background: 'none', border: 'none', color: '#8b8bd0', cursor: 'pointer', fontSize: 13, lineHeight: 1, padding: 0 }}>×</button>
                    </span>
                  ))}
                </div>
              )}
              <select value="" onChange={e => { const v = e.target.value; if (!v) return; const lista = [...(neg.procedimentos || []), v]; setNeg({ ...neg, procedimentos: lista }); patch({ procedimentos: lista }) }}
                style={{ ...inputStyle, background: 'var(--v2-surface)' }}>
                <option value="">{catalogoProc.length ? tr('crm.adicionar-catalogo') : tr('crm.cadastre-procedimentos')}</option>
                {catalogoProc.filter(c => !(neg.procedimentos || []).includes(c)).map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div style={{ marginBottom: 10 }}><label style={labelStyle}>{tr('crm.queixa')}</label><input value={neg.queixaPrincipal || ''} onChange={e => setNeg({ ...neg, queixaPrincipal: e.target.value })} onBlur={() => patch({ queixaPrincipal: neg.queixaPrincipal })} placeholder={tr('crm.queixa-ph')} style={inputStyle} /></div>
            <div><label style={labelStyle}>{tr('crm.observacoes')}</label><textarea lang="pt-BR" value={neg.dores || ''} onChange={e => setNeg({ ...neg, dores: e.target.value })} onBlur={() => patch({ dores: neg.dores })} placeholder={tr('crm.notas-oportunidade2')} style={{ ...inputStyle, minHeight: 56, resize: 'vertical' }} /></div>
          </>) : perfilTurismo ? (<>
            <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--v2-ink)', display: 'block', marginBottom: 10 }}>{tr('crm.sobre-viagem')}</span>
            <div style={{ marginBottom: 10 }}>
              <label style={labelStyle}>{tr('crm.viagem-interesse')}</label>
              <select value={neg.viagemId || ''} onChange={e => { const viagemId = e.target.value; setNeg({ ...neg, viagemId }); patch({ viagemId, ...(viagemId ? { destinoDesejado: '' } : {}) }) }} style={{ ...inputStyle, background: 'var(--v2-surface)' }}>
                <option value="">{tr('crm.outro-nao-especificado')}</option>
                {/* Viagens abertas + a já vinculada (mesmo fechada — o vínculo não some sozinho) */}
                {viagens.filter(v => ['planejada', 'aberta'].includes(v.status || '') && (v.tipo || 'pacote') === 'pacote' || v.id === neg.viagemId)
                  .map(v => <option key={v.id} value={v.id}>{v.titulo}{v.dataIda ? ` · ${fmtDataViagem(v.dataIda)}` : ''}</option>)}
              </select>
            </div>
            {!neg.viagemId && (
              <div style={{ marginBottom: 10 }}><label style={labelStyle}>{tr('crm.destino')}</label><input value={neg.destinoDesejado || ''} onChange={e => setNeg({ ...neg, destinoDesejado: e.target.value })} onBlur={() => patch({ destinoDesejado: neg.destinoDesejado })} placeholder={tr('crm.destino-ph')} style={inputStyle} /></div>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
              <div><label style={labelStyle}>{tr('crm.quantas-pessoas')}</label><input type="number" min="1" value={neg.qtdPassageiros || ''} onChange={e => setNeg({ ...neg, qtdPassageiros: Number(e.target.value) || undefined })} onBlur={() => patch({ qtdPassageiros: neg.qtdPassageiros || 0 })} style={inputStyle} /></div>
              <div><label style={labelStyle}>{tr('crm.epoca')}</label><input value={neg.epocaDesejada || ''} onChange={e => setNeg({ ...neg, epocaDesejada: e.target.value })} onBlur={() => patch({ epocaDesejada: neg.epocaDesejada })} placeholder={tr('crm.epoca-ph')} style={inputStyle} /></div>
            </div>
            <div><label style={labelStyle}>{tr('crm.preferencias')}</label><textarea lang="pt-BR" value={neg.preferencias || ''} onChange={e => setNeg({ ...neg, preferencias: e.target.value })} onBlur={() => patch({ preferencias: neg.preferencias })} placeholder={tr('crm.preferencias-ph')} style={{ ...inputStyle, minHeight: 56, resize: 'vertical' }} /></div>
          </>) : perfilCidadania ? (<>
            <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--v2-ink)', display: 'block', marginBottom: 10 }}>{tr('crm.elegibilidade')}</span>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
              <div><label style={labelStyle}>{tr('crm.pais')}</label><input value={neg.paisInteresse || ''} onChange={e => setNeg({ ...neg, paisInteresse: e.target.value })} onBlur={() => patch({ paisInteresse: neg.paisInteresse })} placeholder={tr('crm.ex-pais')} style={inputStyle} /></div>
              <div><label style={labelStyle}>{tr('crm.parentesco')}</label><input value={neg.grauParentesco || ''} onChange={e => setNeg({ ...neg, grauParentesco: e.target.value })} onBlur={() => patch({ grauParentesco: neg.grauParentesco })} placeholder={tr('crm.ex-bisneto')} style={inputStyle} /></div>
            </div>
            <div style={{ marginBottom: 10 }}><label style={labelStyle}>{tr('crm.ascendente')}</label><input value={neg.ascendenteOrigem || ''} onChange={e => setNeg({ ...neg, ascendenteOrigem: e.target.value })} onBlur={() => patch({ ascendenteOrigem: neg.ascendenteOrigem })} placeholder={tr('crm.antepassado')} style={inputStyle} /></div>
            <div style={{ marginBottom: 10 }}><label style={labelStyle}>{tr('crm.observacoes')}</label><textarea lang="pt-BR" value={neg.dores || ''} onChange={e => setNeg({ ...neg, dores: e.target.value })} onBlur={() => patch({ dores: neg.dores })} placeholder={tr('crm.documentos-ph')} style={{ ...inputStyle, minHeight: 56, resize: 'vertical' }} /></div>

            {/* ANÁLISE DE NACIONALIDADE — é ela que diz se existe viabilidade.
                Por isso mora aqui, na qualificação, e não só no processo. */}
            <div style={{ borderTop: '1px solid var(--v2-rule)', paddingTop: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
                <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--v2-ink)' }}>{tr('crm.analise-nacionalidade')}</span>
                <span style={{ fontSize: 10.5, color: linhagemSalvando ? 'var(--v2-amber)' : 'var(--v2-ink3)', fontWeight: 600 }}>{linhagemSalvando ? 'salvando…' : 'salva sozinho'}</span>
              </div>
              {(() => { const r = resumoLinhagem(linhagemLocal); return (
                <p style={{ margin: '0 0 8px', fontSize: 11, color: 'var(--v2-ink3)' }}>
                  {r.total === 0 ? tr('crm.dica-arvore') : `${r.total} pessoa(s) · ${r.geracoes} geração(ões)${r.temAscendente ? ` · ascendente: ${r.ascendenteNome}` : ' · falta marcar o ascendente'}`}
                </p>
              ) })()}
              <EditorLinhagem value={linhagemLocal} onChange={mudarLinhagem} />
              {!neg.processoId && linhagemLocal.length > 0 && (
                <p style={{ margin: '8px 0 0', fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('crm.arvore-vai-junto')}</p>
              )}
            </div>
          </>) : perfilTelefonia ? (<>
            <div><label style={labelStyle}>{tr('crm.observacoes')}</label><textarea lang="pt-BR" value={neg.dores || ''} onChange={e => setNeg({ ...neg, dores: e.target.value })} onBlur={() => patch({ dores: neg.dores })} placeholder={tr('crm.notas-venda')} style={{ ...inputStyle, minHeight: 56, resize: 'vertical' }} /></div>
          </>) : (<>
            <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--v2-ink)', display: 'block', marginBottom: 10 }}>{tr('crm.qualificacao')}</span>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
              <div><label style={labelStyle}>{tr('crm.empresa')}</label><input value={neg.empresa || ''} onChange={e => setNeg({ ...neg, empresa: e.target.value })} onBlur={() => patch({ empresa: neg.empresa })} style={inputStyle} /></div>
              <div><label style={labelStyle}>{tr('crm.segmento')}</label><input value={neg.segmento || ''} onChange={e => setNeg({ ...neg, segmento: e.target.value })} onBlur={() => patch({ segmento: neg.segmento })} style={inputStyle} /></div>
              <div><label style={labelStyle}>{tr('crm.faturamento')}</label><input value={neg.faturamentoEstimado || ''} onChange={e => setNeg({ ...neg, faturamentoEstimado: e.target.value })} onBlur={() => patch({ faturamentoEstimado: neg.faturamentoEstimado })} style={inputStyle} /></div>
              <div><label style={labelStyle}>{tr('crm.instagram-site')}</label><input value={neg.instagram || ''} onChange={e => setNeg({ ...neg, instagram: e.target.value })} onBlur={() => patch({ instagram: neg.instagram })} style={inputStyle} /></div>
            </div>
            <div style={{ marginBottom: 10 }}><label style={labelStyle}>{tr('crm.dores')}</label><textarea lang="pt-BR" value={neg.dores || ''} onChange={e => setNeg({ ...neg, dores: e.target.value })} onBlur={() => patch({ dores: neg.dores })} style={{ ...inputStyle, minHeight: 50, resize: 'vertical' }} /></div>
            <div><label style={labelStyle}>{tr('crm.solucoes')}</label><textarea lang="pt-BR" value={neg.solucoes || ''} onChange={e => setNeg({ ...neg, solucoes: e.target.value })} onBlur={() => patch({ solucoes: neg.solucoes })} style={{ ...inputStyle, minHeight: 50, resize: 'vertical' }} /></div>
          </>)}
        </div>

        {/* Timeline */}
        <label style={labelStyle}>{tr('crm.atividades')}</label>
        <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
          <select value={tipoAtiv} onChange={e => setTipoAtiv(e.target.value)} style={{ padding: '8px 10px', borderRadius: 8, border: '1.5px solid var(--v2-rule)', fontSize: 12, fontFamily: 'inherit', background: 'var(--v2-surface)' }}>
            {TIPOS_ATIV.map(([k, l]) => <option key={k} value={k}>{tr(l)}</option>)}
          </select>
          <input value={textoAtiv} onChange={e => setTextoAtiv(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') addAtividade() }} placeholder={tr('crm.registrar-interacao')} style={{ flex: 1, padding: '8px 10px', borderRadius: 8, border: '1.5px solid var(--v2-rule)', fontSize: 12.5, fontFamily: 'inherit' }} />
          <button onClick={addAtividade} disabled={!textoAtiv.trim()} style={{ padding: '8px 14px', background: textoAtiv.trim() ? 'var(--v2-ink)' : 'var(--v2-surface2)', color: textoAtiv.trim() ? 'var(--v2-surface)' : 'var(--v2-ink3)', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>{tr('comum.add')}</button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 220, overflowY: 'auto', marginBottom: 16 }}>
          {tl.length === 0 && <p style={{ margin: 0, fontSize: 12, color: 'var(--v2-ink3)' }}>{tr('crm.sem-atividade')}</p>}
          {tl.map(a => (
            <div key={a.id} style={{ display: 'flex', gap: 8 }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: a.tipo === 'ganho' ? 'var(--v2-ok)' : a.tipo === 'perdido' ? 'var(--v2-hot)' : a.tipo === 'estagio' ? 'var(--v2-amber-on)' : 'var(--v2-info)', marginTop: 5, flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ margin: 0, fontSize: 12.5, color: 'var(--v2-ink)' }}>{a.texto}</p>
                <p style={{ margin: '1px 0 0', fontSize: 10.5, color: 'var(--v2-ink3)' }}>{a.autor} · {new Date(a.criadoEm).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Clínica: ganhar = AGENDAR CONSULTA (abre a agenda). Turismo: ganhar =
            marcar GANHO e registrar a RESERVA (o financeiro nasce dela). Agência:
            passagem de bastão -> cliente. */}
        {perfilClinica ? (
          <button onClick={() => onAgendar?.({ pacienteNome: contato?.nome || neg.titulo, pacienteTelefone: contato?.telefone, contatoId: contato?.id })}
            style={{ width: '100%', padding: '12px 0', background: 'var(--v2-ok)', color: 'var(--v2-surface)', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 14, cursor: 'pointer', marginBottom: 12 }}>
            Agendar consulta
          </button>
        ) : perfilTurismo ? (
          neg.status === 'ganho' ? (
            <div style={{ padding: '11px 14px', background: 'var(--v2-ok-bg)', border: '1px solid var(--v2-ok-bg)', borderRadius: 10, marginBottom: 12, fontSize: 12.5, color: 'var(--v2-ok)', fontWeight: 700 }}>
              ✓ Venda concretizada — registre a reserva em <strong>{tr('crm.reservas')}</strong>: as parcelas e os pagamentos dela entram sozinhos no Financeiro.
            </div>
          ) : (
            <button onClick={() => { const g = estagiosPipe.find(e => e.ganho); patch(g ? { estagioId: g.id } : { status: 'ganho' }) }}
              style={{ width: '100%', padding: '12px 0', background: 'var(--v2-ok)', color: 'var(--v2-surface)', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 14, cursor: 'pointer', marginBottom: 12 }}>
              Venda concretizada (ganho)
            </button>
          )
        ) : perfilCidadania ? (
          /* Cidadania: NÃO existe closer nem passagem de bastão. Concretizar a
             venda É abrir o processo da família na esteira. */
          neg.processoId ? (
            <div style={{ padding: '11px 14px', background: 'var(--v2-ok-bg)', border: '1px solid var(--v2-ok-bg)', borderRadius: 10, marginBottom: 12, fontSize: 12.5, color: 'var(--v2-ok)', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <span>{tr('crm.processo-aberto')}</span>
              {onIrProcessos && <button onClick={onIrProcessos} style={{ padding: '6px 12px', background: 'var(--v2-ok)', color: 'var(--v2-surface)', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap' }}>{tr('crm.ver-processo')}</button>}
            </div>
          ) : (
            <button onClick={abrirProcesso} disabled={abrindoProc}
              style={{ width: '100%', padding: '12px 0', background: 'var(--v2-ok)', color: 'var(--v2-surface)', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 14, cursor: abrindoProc ? 'default' : 'pointer', marginBottom: 12, opacity: abrindoProc ? 0.6 : 1 }}>
              {abrindoProc ? tr('crm.abrindo-processo') : tr('crm.concretizar-processo')}
            </button>
          )
        ) : perfilTelefonia ? (
          neg.status === 'ganho' ? (
            <div style={{ padding: '11px 14px', background: 'var(--v2-ok-bg)', border: '1px solid var(--v2-ok-bg)', borderRadius: 10, marginBottom: 12, fontSize: 12.5, color: 'var(--v2-ok)', fontWeight: 700 }}>{tr('crm.venda-ganho')}</div>
          ) : (
            <button onClick={() => { const g = estagiosPipe.find(e => e.ganho); patch(g ? { estagioId: g.id } : { status: 'ganho' }) }}
              style={{ width: '100%', padding: '12px 0', background: 'var(--v2-ok)', color: 'var(--v2-surface)', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 14, cursor: 'pointer', marginBottom: 12 }}>
              Venda concretizada (ganho)
            </button>
          )
        ) : neg.clienteId ? (
          <div style={{ padding: '11px 14px', background: 'var(--v2-ok-bg)', border: '1px solid var(--v2-ok-bg)', borderRadius: 10, marginBottom: 12, fontSize: 12.5, color: 'var(--v2-ok)', fontWeight: 700 }}>{tr('crm.venda-cliente')}</div>
        ) : (
          <button onClick={() => setConverter(true)} style={{ width: '100%', padding: '12px 0', background: 'var(--v2-ok)', color: 'var(--v2-surface)', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 14, cursor: 'pointer', marginBottom: 12 }}>
            Concretizar venda → criar cliente
          </button>
        )}

        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={onClose} style={{ flex: 1, padding: '11px 0', background: 'var(--v2-surface2)', color: 'var(--v2-ink2)', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>{tr('comum.fechar')}</button>
          {podeExcluir && <button onClick={excluir} style={{ padding: '11px 16px', background: 'var(--v2-surface)', color: 'var(--v2-hot)', border: '1px solid var(--v2-hot-bg)', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>{tr('comum.excluir')}</button>}
        </div>
      </div>
      {converter && !perfilClinica && !perfilTurismo && !perfilCidadania && !perfilTelefonia && <ConversaoModal negocio={neg} contato={contato} onClose={() => setConverter(false)} onConvertido={(clienteId) => { setNeg({ ...neg, clienteId, status: 'ganho' }); setConverter(false); onMudou(); onClienteCriado?.() }} />}
    </div>
  )
}

function ConversaoModal({ negocio, contato, onClose, onConvertido }: { negocio: Negocio; contato?: Contato; onClose: () => void; onConvertido: (clienteId: string) => void }) {
  const tr = useT()
  const area = useArea()
  const [c, setC] = useState({
    nome: negocio.empresa || contato?.nome || negocio.titulo || '',
    instagram: negocio.instagram || '',
    loginEmail: contato?.email || '',
    contratoValor: String(negocio.valor || ''),
  })
  const [h, setH] = useState({ escopoVendido: negocio.solucoes || '', expectativas: '', detalhes: negocio.dores || '', observacoes: '' })
  const [templates, setTemplates] = useState<{ id: string; nome: string }[]>([])
  const [templateId, setTemplateId] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const [resultado, setResultado] = useState<{ clienteId: string; marcos: number; tarefas: number; loginSenha?: string } | null>(null)

  useEffect(() => { fetch('/api/templates').then(r => r.json()).then(d => setTemplates(Array.isArray(d) ? d : [])).catch(() => {}) }, [])

  async function concretizar() {
    if (!c.nome.trim()) { setErro(tr('crm.av.nome-cliente')); return }
    setSalvando(true); setErro('')
    const r = await fetch('/api/crm/converter', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ negocioId: negocio.id, cliente: { nome: c.nome, instagram: c.instagram, loginEmail: c.loginEmail || '', contratoValor: Number(c.contratoValor) || 0 }, handoff: h, templateId }),
    }).then(x => x.json()).catch(() => null)
    setSalvando(false)
    if (!r || r.error) { setErro(r?.error || tr('crm.falha-converter')); return }
    setResultado(r)
  }

  if (resultado) {
    return (
      <div onClick={fecharFora(onClose)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100, padding: 20 }}>
        <div onClick={e => e.stopPropagation()} className="soma10-no-invert" style={{ background: 'var(--v2-surface)', borderRadius: 16, maxWidth: 440, width: '100%', padding: 24, textAlign: 'center' }}>
          <div style={{ width: 52, height: 52, borderRadius: '50%', background: 'var(--v2-ok-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--v2-ok)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
          </div>
          <h3 style={{ margin: '0 0 8px', fontSize: 18, color: 'var(--v2-ink)' }}>{tr('crm.venda-feita')}</h3>
          <p style={{ margin: '0 0 6px', fontSize: 13.5, color: 'var(--v2-ink2)' }}>{tr('crm.cliente-criado', { nome: c.nome, marcos: resultado.marcos, tarefas: resultado.tarefas, area: area('playbook') })}</p>
          {resultado.loginSenha && (
            <div style={{ margin: '10px 0', padding: '10px 14px', background: 'var(--v2-amber-bg)', border: '1px solid var(--v2-amber-bg)', borderRadius: 10, fontSize: 12.5, color: 'var(--v2-amber)' }}>
              Acesso do cliente criado. Senha: <b style={{ userSelect: 'all' }}>{resultado.loginSenha}</b> — anote/envie ao cliente.
            </div>
          )}
          <button onClick={() => onConvertido(resultado.clienteId)} style={{ marginTop: 10, width: '100%', padding: '12px 0', background: 'var(--v2-ok)', color: 'var(--v2-surface)', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 14, cursor: 'pointer' }}>{tr('crm.concluir')}</button>
        </div>
      </div>
    )
  }

  return (
    <div onClick={fecharFora(onClose)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100, padding: 20 }}>
      <div onClick={e => e.stopPropagation()} className="soma10-no-invert" style={{ background: 'var(--v2-surface)', borderRadius: 16, maxWidth: 520, width: '100%', maxHeight: '92vh', overflowY: 'auto', padding: 22 }}>
        <h3 style={{ margin: '0 0 4px', fontSize: 17, color: 'var(--v2-ink)' }}>{tr('crm.passagem-onboarding')}</h3>
        <p style={{ margin: '0 0 16px', fontSize: 12.5, color: 'var(--v2-ink3)' }}>{tr('crm.handoff-ajuda')}</p>

        <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--v2-ink)' }}>{tr('crm.cliente')}</span>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, margin: '8px 0 16px' }}>
          <div><label style={labelStyle}>{tr('crm.nome-obrigatorio')}</label><input value={c.nome} onChange={e => setC({ ...c, nome: e.target.value })} style={inputStyle} /></div>
          <div><label style={labelStyle}>{tr('crm.instagram')}</label><input value={c.instagram} onChange={e => setC({ ...c, instagram: e.target.value })} placeholder={tr('crm.arroba-cliente')} style={inputStyle} /></div>
          <div><label style={labelStyle}>{tr('crm.email-acesso')}</label><input value={c.loginEmail} onChange={e => setC({ ...c, loginEmail: e.target.value })} placeholder={tr('crm.cria-login')} style={inputStyle} /></div>
          <div><label style={labelStyle}>Valor do contrato (R$)</label><input type="number" min="0" value={c.contratoValor} onChange={e => setC({ ...c, contratoValor: e.target.value })} style={inputStyle} /></div>
        </div>

        <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--v2-ink)' }}>{tr('crm.handoff')}</span>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, margin: '8px 0 16px' }}>
          <div><label style={labelStyle}>{tr('crm.escopo')}</label><textarea lang="pt-BR" value={h.escopoVendido} onChange={e => setH({ ...h, escopoVendido: e.target.value })} style={{ ...inputStyle, minHeight: 54, resize: 'vertical' }} /></div>
          <div><label style={labelStyle}>{tr('crm.expectativas')}</label><textarea lang="pt-BR" value={h.expectativas} onChange={e => setH({ ...h, expectativas: e.target.value })} style={{ ...inputStyle, minHeight: 54, resize: 'vertical' }} /></div>
          <div><label style={labelStyle}>{tr('crm.detalhes-importantes')}</label><textarea lang="pt-BR" value={h.detalhes} onChange={e => setH({ ...h, detalhes: e.target.value })} style={{ ...inputStyle, minHeight: 54, resize: 'vertical' }} /></div>
          <div><label style={labelStyle}>{tr('crm.observacoes')}</label><textarea lang="pt-BR" value={h.observacoes} onChange={e => setH({ ...h, observacoes: e.target.value })} style={{ ...inputStyle, minHeight: 44, resize: 'vertical' }} /></div>
        </div>

        <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--v2-ink)' }}>{tr('crm.entregas-onboarding')}</span>
        <div style={{ margin: '8px 0 16px' }}>
          <label style={labelStyle}>{tr('crm.modelo-projeto')}</label>
          <select value={templateId} onChange={e => setTemplateId(e.target.value)} style={{ ...inputStyle, background: 'var(--v2-surface)' }}>
            <option value="">{tr('crm.sem-modelo-agora')}</option>
            {templates.map(t => <option key={t.id} value={t.id}>{t.nome}</option>)}
          </select>
          {templates.length === 0 && <p style={{ margin: '6px 0 0', fontSize: 11, color: '#ea580c' }}>{tr('crm.sem-modelo-cadastrado')}</p>}
        </div>

        {erro && <p style={{ margin: '0 0 10px', fontSize: 12.5, color: 'var(--v2-hot)', fontWeight: 700 }}>{erro}</p>}
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={concretizar} disabled={salvando || !c.nome.trim()} style={{ flex: 1, padding: '12px 0', background: c.nome.trim() ? 'var(--v2-ok)' : 'var(--v2-surface2)', color: c.nome.trim() ? 'var(--v2-surface)' : 'var(--v2-ink3)', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: 14, cursor: c.nome.trim() ? 'pointer' : 'not-allowed' }}>{salvando ? tr('crm.concretizando') : tr('crm.concretizar')}</button>
          <button onClick={onClose} style={{ padding: '12px 16px', background: 'var(--v2-surface2)', color: 'var(--v2-ink2)', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>{tr('comum.cancelar')}</button>
        </div>
      </div>
    </div>
  )
}

// Central de mensagens — conversa com leads pelo sistema (WhatsApp e Instagram Direct)
type MsgConversa = { id: string; telefone?: string; nome?: string; username?: string; foto?: string; contatoId?: string; ultimaMsg?: string; ultimaEm?: string; naoLidas?: number }

// Avatar da conversa: foto do perfil (com fallback para a inicial se faltar/quebrar)
function AvatarConv({ foto, nome, cor, tam = 34 }: { foto?: string; nome: string; cor: string; tam?: number }) {
  const [erro, setErro] = useState(false)
  const inicial = (nome || '?').replace('@', '').charAt(0).toUpperCase()
  return (
    <span style={{ width: tam, height: tam, borderRadius: '50%', overflow: 'hidden', flexShrink: 0, background: cor, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--v2-surface)', fontWeight: 800, fontSize: tam < 30 ? 11 : 13 }}>
      {foto && !erro ? <img src={foto} alt="" onError={() => setErro(true)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : inicial}
    </span>
  )
}
type MsgItem = { id: string; de: 'cliente' | 'agente'; texto: string; em: string; autor?: string; autorFoto?: string; tipo?: 'imagem' | 'video' | 'audio' | 'documento' | 'figurinha'; midiaUrl?: string; mimetype?: string; fileName?: string; editada?: boolean }

// Mídia recebida do WhatsApp NUNCA é exibida pela URL crua do Blob — sempre pelo
// proxy autenticado (funciona com store privado OU público; exige login).
const midiaSrc = (u: string) => `/api/whatsapp/midia?url=${encodeURIComponent(u)}`

// Torna URLs do texto clicáveis (abre em nova aba), mantendo o resto como está.
function comLinks(texto: string) {
  return (texto || '').split(/(https?:\/\/[^\s]+)/g).map((p, i) =>
    /^https?:\/\//.test(p)
      ? <a key={i} href={p} target="_blank" rel="noreferrer" style={{ color: 'inherit', textDecoration: 'underline', wordBreak: 'break-all' }}>{p}</a>
      : p
  )
}

// Nome sugerido ao baixar uma mídia sem nome original (ex.: foto-15-07-2026-1432.jpg)
function nomeArquivoMidia(m: { tipo?: string; mimetype?: string; em: string }): string {
  const d = new Date(m.em)
  const p = (n: number) => String(n).padStart(2, '0')
  const carimbo = `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()}-${p(d.getHours())}${p(d.getMinutes())}`
  const ext = (m.mimetype || '').split('/')[1]?.split(';')[0] || 'jpg'
  const base = m.tipo === 'imagem' ? 'foto' : m.tipo === 'video' ? 'video' : m.tipo === 'audio' ? 'audio' : 'arquivo'
  return `${base}-${carimbo}.${ext}`
}

// Rótulos "[imagem]"/"[áudio]"… somem quando a mídia em si é exibida na bolha.
const ehRotuloMidia = (t: string) => /^\[[^\]]+\]$/.test((t || '').trim())
type CanalMsg = 'whatsapp' | 'instagram'

// Cada canal abstrai o endpoint, os nomes dos campos e a apresentação. A UI é a mesma.
const CANAL_CFG: Record<CanalMsg, {
  cor: string
  bolha: string
  aviso: string
  listar: () => Promise<any>
  historico: (id: string) => Promise<any>
  enviar: (id: string, texto: string) => Promise<any>
  vincular: (id: string, contatoId: string) => Promise<any>
  excluir?: (id: string) => Promise<any>
  excluirMensagem?: (id: string, msgId: string) => Promise<any>
  buscar?: (q: string) => Promise<{ tel: string; snippet: string }[]>
  norm: (c: any) => MsgConversa
  subId: (c: MsgConversa | undefined, id: string, tr: (chave: string) => string) => string
  matchContato: (c: MsgConversa, contatos: Contato[]) => string | undefined
  conectarUrl?: string
  aoVivo?: boolean // pulso + "digitando…" (lib/waPresenca) — só o WhatsApp tem
}> = {
  whatsapp: {
    cor: 'var(--v2-ok)', bolha: '#dcf8c6',
    aviso: 'crm.aviso-whatsapp',
    aoVivo: true,
    listar: () => fetch('/api/crm/mensagens').then(r => r.json()).catch(() => null),
    historico: id => fetch(`/api/crm/mensagens?tel=${id}`).then(r => r.json()).catch(() => null),
    buscar: q => fetch(`/api/crm/mensagens?busca=${encodeURIComponent(q)}`).then(r => r.json()).then(d => Array.isArray(d?.matches) ? d.matches : []).catch(() => []),
    enviar: (id, texto) => fetch('/api/crm/mensagens', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ telefone: id, texto }) }).then(x => x.json()).catch(() => null),
    vincular: (id, contatoId) => fetch('/api/crm/mensagens', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ telefone: id, contatoId }) }).catch(() => {}),
    excluir: id => fetch(`/api/crm/mensagens?tel=${id}`, { method: 'DELETE' }).then(x => x.json()).catch(() => null),
    excluirMensagem: (id, msgId) => fetch(`/api/crm/mensagens?tel=${id}&msgId=${encodeURIComponent(msgId)}`, { method: 'DELETE' }).then(x => x.json()).catch(() => null),
    norm: c => ({ ...c, id: c.telefone }),
    subId: (c, id, tr) => (c as any)?.grupo ? tr('crm.grupo-whatsapp') : `+${id}`,
    matchContato: (c, contatos) => contatos.find(ct => mesmoTelefone(ct.telefone, c.id))?.nome,
  },
  instagram: {
    cor: '#d6249f', bolha: '#fce7f3',
    aviso: 'crm.aviso-instagram',
    listar: () => fetch('/api/crm/mensagens-instagram').then(r => r.json()).catch(() => null),
    historico: id => fetch(`/api/crm/mensagens-instagram?id=${id}`).then(r => r.json()).catch(() => null),
    enviar: (id, texto) => fetch('/api/crm/mensagens-instagram', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, texto }) }).then(x => x.json()).catch(() => null),
    vincular: (id, contatoId) => fetch('/api/crm/mensagens-instagram', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, contatoId }) }).catch(() => {}),
    excluirMensagem: (id, msgId) => fetch(`/api/crm/mensagens-instagram?id=${encodeURIComponent(id)}&msgId=${encodeURIComponent(msgId)}`, { method: 'DELETE' }).then(x => x.json()).catch(() => null),
    norm: c => ({ ...c }),
    subId: (c, id, _tr) => c?.username ? `@${c.username}` : id,
    matchContato: () => undefined,
    conectarUrl: '/api/instagram/oauth?messaging=1',
  },
}

function MensagensInbox({ contatos, negocios = [], perfilClinica = false, podeExcluir = false, podeEditar = false, onContatosMudou, abrirTel = '', abrirContatoId = '', onAbriuTel, onAbrirOportunidade, onAbrirFicha, onAgendar }: { contatos: Contato[]; negocios?: Negocio[]; perfilClinica?: boolean; podeExcluir?: boolean; podeEditar?: boolean; onContatosMudou?: () => void; abrirTel?: string; abrirContatoId?: string; onAbriuTel?: () => void; onAbrirOportunidade?: (contatoId: string) => void; onAbrirFicha?: (c: Contato) => void; onAgendar?: (p: { pacienteNome: string; pacienteTelefone?: string; contatoId?: string }) => void }) {
  const tr = useT()
  // Clínica só usa WhatsApp; Instagram Direct fica fora (bloqueado no App Review e sem app)
  const CANAIS: CanalMsg[] = perfilClinica ? ['whatsapp'] : ['whatsapp', 'instagram']
  const [canal, setCanal] = useState<CanalMsg>(() => {
    const salvo = (typeof window !== 'undefined' && (sessionStorage.getItem('crm_canal') as CanalMsg)) || 'whatsapp'
    return CANAIS.includes(salvo) ? salvo : 'whatsapp'
  })
  const cfg = CANAL_CFG[canal]
  const [conversas, setConversas] = useState<MsgConversa[]>([])
  const [configurado, setConfigurado] = useState(true)
  const [contas, setContas] = useState<any[]>([])
  const [sel, setSel] = useState<string>('')
  // Celular: o inbox vira UMA coluna (lista OU conversa, estilo WhatsApp) —
  // as duas lado a lado espremiam a conversa a ~50px de largura (inutilizável;
  // medido em produção a 375px, 2026-08-20).
  const [inboxMovel, setInboxMovel] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)')
    const ap = () => setInboxMovel(mq.matches)
    ap(); mq.addEventListener('change', ap)
    return () => mq.removeEventListener('change', ap)
  }, [])
  const [mensagens, setMensagens] = useState<MsgItem[]>([])
  // Painel do lead (raio-X) — a escolha de deixar aberto/fechado acompanha o
  // atendente entre as conversas; no celular nasce fechado (não cabe junto).
  const [painelAberto, setPainelAberto] = useState(() => {
    try { return sessionStorage.getItem('crm_painel_lead') !== '0' } catch { return true }
  })
  // Abaixo de ~1100px as TRÊS colunas não cabem: a conversa ficaria com uns
  // 250px e o painel comeria justamente a tela que ele serve. Nessa faixa o
  // raio-X entra no lugar da conversa (o × devolve).
  const [telaEstreita, setTelaEstreita] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1100px)')
    const ap = () => setTelaEstreita(mq.matches)
    ap(); mq.addEventListener('change', ap)
    return () => mq.removeEventListener('change', ap)
  }, [])
  useEffect(() => { try { sessionStorage.setItem('crm_painel_lead', painelAberto ? '1' : '0') } catch {} }, [painelAberto])
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [carregando, setCarregando] = useState(true)
  // Encaminhar (escolhe a conversa destino na lista) e editar mensagem enviada (~15 min)
  // "Salvar na ficha" (clínica): o que a paciente contou na conversa vai para o
  // "o que sabemos" da ficha dela, com a hora da mensagem. Ver lib/fichaPaciente.
  const [salvarFicha, setSalvarFicha] = useState<{ msgId: string; em: string; texto: string; categoria: CategoriaAnotacao } | null>(null)
  const [salvandoFicha, setSalvandoFicha] = useState(false)
  const [salvasNaFicha, setSalvasNaFicha] = useState<Set<string>>(() => new Set())
  useEffect(() => { setSalvarFicha(null) }, [sel])
  const [encaminhar, setEncaminhar] = useState<MsgItem | null>(null)
  const [editando, setEditando] = useState<MsgItem | null>(null)
  // Vincular contato: com centenas de contatos, o <select> era inviável — vira
  // um seletor com busca (nome/telefone), igual ao resto do CRM.
  const [vincularAberto, setVincularAberto] = useState(false)
  const [buscaVinculo, setBuscaVinculo] = useState('')
  const contatosVinculo = useMemo(() => {
    const q = semAcento(buscaVinculo.trim())
    if (!q) return contatos.slice(0, 50) // sem busca, só os primeiros (lista é longa)
    const qDig = q.replace(/\D/g, '')
    return contatos.filter(ct => {
      if (qDig && (ct.telefone || '').replace(/\D/g, '').includes(qDig)) return true
      return semAcento(ct.nome).includes(q)
    }).slice(0, 50)
  }, [contatos, buscaVinculo])

  // Visualizador de imagem: abre AQUI (não em outra guia) e permite baixar.
  const [lightbox, setLightbox] = useState<{ url: string; nome: string } | null>(null)
  useEffect(() => {
    if (!lightbox) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setLightbox(null) }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [lightbox])

  const painelSobrepoe = inboxMovel || telaEstreita

  const nomeDe = (c: MsgConversa) => c.nome || contatos.find(ct => ct.id === c.contatoId)?.nome || cfg.matchContato(c, contatos) || cfg.subId(c, c.id, tr)

  async function carregarConversas() {
    const d = await cfg.listar()
    if (d) { setConversas(Array.isArray(d.conversas) ? d.conversas.map(cfg.norm) : []); setConfigurado(!!d.configurado); setContas(Array.isArray(d.contas) ? d.contas : []) }
    setCarregando(false)
  }
  // Excluir UMA mensagem: some do Soma10, continua no aparelho do cliente. O
  // texto do aviso diz isso — prometer "apagou" o que não apagou lá é pior que
  // não ter o botão.
  async function excluirMensagem(m: MsgItem) {
    if (!cfg.excluirMensagem) return
    const ok = await confirmar(tr('crm.dlg-excluir-mensagem'), {
      titulo: tr('crm.dlg-titulo-mensagem'), okLabel: tr('comum.excluir'), cancelLabel: tr('comum.cancelar'), perigo: true,
    })
    if (!ok) return
    const r = await cfg.excluirMensagem(sel, m.id)
    if (r?.error) { toast(r.error, 'erro'); return }
    setMensagens(ms => ms.filter(x => x.id !== m.id))
    if (encaminhar?.id === m.id) setEncaminhar(null)
    if (editando?.id === m.id) { setEditando(null); setTexto('') }
    carregarConversas() // a prévia na lista pode ser a mensagem que acabou de sair
  }

  // Só recarrega as mensagens da conversa ATUAL — sem mexer na seleção nem nas
  // sugestões abertas. É o que o polling usa (antes o poll chamava abrir(), que
  // fechava o popup de sugestões a cada 15s — não dava tempo de escolher).
  //
  // GUARDA "a mais nova vence": o poll de 15s e o refetch pós-envio disputam.
  // Uma resposta LIDA ANTES do salvamento pode chegar DEPOIS e sobrescrever a
  // lista, apagando a mensagem recém-enviada (bug: "enviei e sumiu"). O seq
  // garante que só a última requisição aplica o resultado.
  const reqSeqRef = useRef(0)
  async function recarregarMensagens(id: string) {
    const seq = ++reqSeqRef.current
    const d = await cfg.historico(id)
    if (seq !== reqSeqRef.current) return // chegou uma resposta mais nova; descarta esta
    if (d) setMensagens(Array.isArray(d.mensagens) ? d.mensagens : [])
    setConversas(cs => cs.map(c => c.id === id ? { ...c, naoLidas: 0 } : c))
  }
  async function abrir(id: string) {
    setSel(id)
    setSugestoes([]); setSugestoesAbertas(false) // sugestão é da conversa anterior
    await recarregarMensagens(id)
  }

  // Anexos (clipe) e áudio — só no WhatsApp, onde o backend envia mídia
  // (/api/crm/mensagens → enviarMidiaWhatsApp). Sobe o arquivo no Blob e manda.
  const [enviandoMidia, setEnviandoMidia] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  async function enviarMidia(file: File, tipoForcado?: 'audio') {
    if (!sel || enviandoMidia) return
    setEnviandoMidia(true)
    try {
      // MIME sem ";codecs=..." — o whitelist do /api/upload faz match exato.
      const mime = (file.type || 'application/octet-stream').split(';')[0]
      const blob = await upload(`crm/${Date.now()}-${file.name}`, file, {
        access: 'public', handleUploadUrl: '/api/upload',
        contentType: mime, clientPayload: mime,
      })
      const tipo = tipoForcado
        || (/^image\//.test(file.type) ? 'imagem' : /^video\//.test(file.type) ? 'video' : /^audio\//.test(file.type) ? 'audio' : 'documento')
      const r = await fetch('/api/crm/mensagens', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ telefone: sel, midia: { tipo, url: blob.url, mimetype: mime, fileName: file.name } }),
      }).then(x => x.json()).catch(() => null)
      if (!r?.ok) toast(r?.error || tr('crm.falha-anexo'), r?.registrado ? 'info' : 'erro')
      else { recarregarMensagens(sel); carregarConversas() }
    } catch (e: any) {
      toast(e?.message || tr('crm.falha-anexo'), 'erro')
    } finally { setEnviandoMidia(false) }
  }

  // Gravação de áudio (microfone) — grava com ONDA reagindo ao sinal + cronômetro;
  // ao parar NÃO envia: mostra um player para ouvir antes (Enviar / Descartar).
  const [gravando, setGravando] = useState(false)
  const [segundos, setSegundos] = useState(0)
  const [audioPreview, setAudioPreview] = useState<{ url: string; file: File } | null>(null)
  const mediaRec = useRef<MediaRecorder | null>(null)
  const audioChunks = useRef<Blob[]>([])
  const streamRef = useRef<MediaStream | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const rafRef = useRef<number | null>(null)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

  function pararRecursosAudio() {
    if (rafRef.current) { cancelAnimationFrame(rafRef.current); rafRef.current = null }
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null }
    streamRef.current?.getTracks().forEach(t => t.stop()); streamRef.current = null
    audioCtxRef.current?.close().catch(() => {}); audioCtxRef.current = null
    analyserRef.current = null
  }
  // Desenha as barras da onda no canvas (rAF, sem re-render do React).
  function desenharOnda() {
    const canvas = canvasRef.current, analyser = analyserRef.current
    if (!canvas || !analyser) return
    const ctx = canvas.getContext('2d'); if (!ctx) return
    const N = 32
    const dados = new Uint8Array(analyser.frequencyBinCount)
    const passo = Math.max(1, Math.floor(dados.length / N))
    const loop = () => {
      analyser.getByteFrequencyData(dados)
      const w = canvas.width, h = canvas.height
      ctx.clearRect(0, 0, w, h)
      const bw = w / N
      for (let i = 0; i < N; i++) {
        const v = dados[i * passo] / 255
        const bh = Math.max(2, v * h)
        ctx.fillStyle = '#16a34a'
        ctx.fillRect(i * bw + bw * 0.28, (h - bh) / 2, bw * 0.44, bh)
      }
      rafRef.current = requestAnimationFrame(loop)
    }
    loop()
  }
  // Inicia o loop de desenho só depois que o canvas está montado (gravando=true).
  useEffect(() => {
    if (gravando) desenharOnda()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gravando])
  useEffect(() => () => pararRecursosAudio(), [])

  async function iniciarGravacao() {
    if (!sel || gravando) return
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      const AC = (window.AudioContext || (window as any).webkitAudioContext)
      const actx: AudioContext = new AC()
      audioCtxRef.current = actx
      const source = actx.createMediaStreamSource(stream)
      const analyser = actx.createAnalyser()
      analyser.fftSize = 128
      source.connect(analyser)
      analyserRef.current = analyser
      const mr = new MediaRecorder(stream)
      audioChunks.current = []
      mr.ondataavailable = e => { if (e.data.size) audioChunks.current.push(e.data) }
      mr.onstop = () => {
        const baseMime = (mr.mimeType || 'audio/webm').split(';')[0]
        const blob = new Blob(audioChunks.current, { type: baseMime })
        pararRecursosAudio(); setGravando(false)
        if (blob.size < 800) { toast(tr('crm.av.gravacao-curta'), 'info'); return }
        const ext = baseMime.includes('ogg') ? 'ogg' : baseMime.includes('mp4') ? 'm4a' : 'webm'
        const file = new File([blob], `audio-${Date.now()}.${ext}`, { type: baseMime })
        setAudioPreview({ url: URL.createObjectURL(blob), file })
      }
      mediaRec.current = mr
      mr.start()
      setGravando(true); setSegundos(0)
      timerRef.current = setInterval(() => setSegundos(s => s + 1), 1000)
    } catch { toast(tr('crm.av.sem-microfone'), 'erro') }
  }
  function pararGravacao() { mediaRec.current?.stop() } // o onstop gera o preview
  function cancelarGravacao() {
    const mr = mediaRec.current
    if (mr) { mr.onstop = null; try { mr.stop() } catch { /* ok */ } }
    pararRecursosAudio(); setGravando(false); audioChunks.current = []
  }
  async function enviarAudioPreview() {
    if (!audioPreview) return
    const f = audioPreview.file
    URL.revokeObjectURL(audioPreview.url)
    setAudioPreview(null)
    await enviarMidia(f, 'audio')
  }
  function descartarAudioPreview() {
    if (audioPreview) URL.revokeObjectURL(audioPreview.url)
    setAudioPreview(null)
  }

  // Anexo em FILA: o arquivo escolhido vira prévia (validar/descartar) antes de enviar.
  const [anexoPreview, setAnexoPreview] = useState<{ file: File; url: string; tipo: 'imagem' | 'video' | 'audio' | 'documento' } | null>(null)
  function escolherAnexo(f: File) {
    const tipo = /^image\//.test(f.type) ? 'imagem' : /^video\//.test(f.type) ? 'video' : /^audio\//.test(f.type) ? 'audio' : 'documento'
    if (anexoPreview) URL.revokeObjectURL(anexoPreview.url)
    setAnexoPreview({ file: f, url: URL.createObjectURL(f), tipo })
  }
  async function enviarAnexoPreview() {
    if (!anexoPreview) return
    const f = anexoPreview.file
    URL.revokeObjectURL(anexoPreview.url)
    setAnexoPreview(null)
    await enviarMidia(f)
  }
  function descartarAnexoPreview() {
    if (anexoPreview) URL.revokeObjectURL(anexoPreview.url)
    setAnexoPreview(null)
  }
  async function enviar() {
    const t = texto.trim()
    if (!t || !sel || enviando) return
    // Modo edição: regrava a mensagem enviada (regra dos ~15 min do WhatsApp)
    if (editando) {
      setEnviando(true)
      const r = await fetch('/api/crm/mensagens', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ telefone: sel, editarMsgId: editando.id, novoTexto: t }) }).then(x => x.json()).catch(() => null)
      setEnviando(false)
      if (r?.ok) { toast(tr('crm.av.mensagem-editada'), 'sucesso'); setEditando(null); setTexto(''); abrir(sel); carregarConversas() }
      else toast(r?.error || tr('crm.falha-editar'), 'erro')
      return
    }
    setEnviando(true); setTexto('')
    const r = await cfg.enviar(sel, t)
    setEnviando(false)
    if (!r?.ok) toast(r?.error || tr('crm.falha-enviar'), r?.registrado ? 'info' : 'erro')
    recarregarMensagens(sel); carregarConversas()
  }
  // Encaminha a mensagem escolhida para OUTRA conversa (texto ou mídia do Blob)
  async function encaminharPara(destinoId: string) {
    if (!encaminhar) return
    const m = encaminhar
    setEncaminhar(null)
    const body: any = { telefone: destinoId }
    if (m.midiaUrl && m.tipo) {
      body.midia = { tipo: m.tipo, url: m.midiaUrl, ...(m.mimetype ? { mimetype: m.mimetype } : {}), ...(m.fileName ? { fileName: m.fileName } : {}) }
      if (m.texto && !ehRotuloMidia(m.texto)) body.texto = m.texto
    } else {
      body.texto = m.texto
    }
    const r = await fetch('/api/crm/mensagens', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(x => x.json()).catch(() => null)
    if (r?.ok) { toast(tr('crm.av.mensagem-encaminhada'), 'sucesso'); if (destinoId === sel) abrir(sel); carregarConversas() }
    else toast(r?.error || tr('crm.falha-encaminhar'), 'erro')
  }
  async function vincular(contatoId: string) {
    if (!sel) return
    await cfg.vincular(sel, contatoId)
    carregarConversas()
  }
  // Exclui a conversa aberta (histórico + metadados). O número volta a aparecer
  // se mandar mensagem de novo (o webhook recria a conversa do zero).
  async function excluirConversa() {
    if (!sel || !cfg.excluir) return
    const quem = conversaSel ? nomeDe(conversaSel) : cfg.subId(conversaSel, sel, tr)
    if (!(await confirmar(tr('crm.dlg-excluir-conversa', { quem }), { titulo: tr('crm.dlg-titulo-conversa'), okLabel: tr('comum.excluir'), perigo: true }))) return
    const r = await cfg.excluir(sel)
    if (r?.ok) { toast(tr('crm.av.conversa-excluida'), 'sucesso'); setSel(''); setMensagens([]); carregarConversas() }
    else toast(r?.error || tr('crm.falha-excluir-conversa'), 'erro')
  }
  // Criar contato a partir da conversa: abre a ficha normal (já com o telefone e
  // o nome que vieram do WhatsApp) e vincula a conversa assim que salvar.
  const [contatoNovo, setContatoNovo] = useState<{ nome: string; telefone: string } | null>(null)
  async function contatoNovoSalvo(criado?: Contato) {
    setContatoNovo(null)
    if (!criado?.id || !sel) return
    await cfg.vincular(sel, criado.id)
    onContatosMudou?.(); carregarConversas()
    toast(tr('crm.av.contato-vinculado'), 'sucesso')
  }

  // Troca de canal (e carga inicial): reseta a seleção e recarrega
  useEffect(() => { try { sessionStorage.setItem('crm_canal', canal) } catch {}; setSel(''); setMensagens([]); setCarregando(true); carregarConversas() }, [canal])
  // AO VIVO (lib/waPresenca). Dono, 22/09: "a conversa não atualiza sem o F5".
  // Antes: a conversa aberta recarregava a cada 15 s e a LISTA nunca. Agora o
  // WhatsApp pergunta a cada 2,5 s só um contador de mudanças (poucos
  // bytes) e recarrega lista + conversa quando ele muda. Aba escondida não pulsa;
  // voltar para a aba pulsa na hora. O Instagram segue o recarregamento de antes.
  const [digitando, setDigitando] = useState<string | null>(null)
  const versaoRef = useRef<number | null>(null)
  useEffect(() => {
    if (!cfg.aoVivo) {
      if (!sel) return
      const id = setInterval(() => { recarregarMensagens(sel) }, 15000)
      return () => clearInterval(id)
    }
    let vivo = true
    const pulsar = async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      const d = await fetch(`/api/crm/mensagens?pulso=1${sel ? `&tel=${encodeURIComponent(sel)}` : ''}`)
        .then(r => (r.ok ? r.json() : null)).catch(() => null)
      if (!vivo || !d) return
      setDigitando(sel && d.digitando ? String(d.digitando) : null)
      const v = Number(d.versao) || 0
      if (versaoRef.current === null) { versaoRef.current = v; return }
      if (v !== versaoRef.current) {
        versaoRef.current = v
        carregarConversas()
        if (sel) recarregarMensagens(sel)
      }
    }
    pulsar()
    const id = setInterval(pulsar, PULSO_MS)
    const aoVoltar = () => { if (document.visibilityState === 'visible') pulsar() }
    document.addEventListener('visibilitychange', aoVoltar)
    window.addEventListener('focus', aoVoltar)
    return () => {
      vivo = false
      clearInterval(id)
      document.removeEventListener('visibilitychange', aoVoltar)
      window.removeEventListener('focus', aoVoltar)
    }
  }, [sel, canal])
  // Abrir a conversa ASSINA a presença do número (o WhatsApp só avisa o
  // "digitando…" de quem foi assinado) e re-assina de tempos em tempos.
  useEffect(() => {
    setDigitando(null)
    if (!cfg.aoVivo || !sel) return
    const assinar = () => { fetch('/api/crm/mensagens', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'assinar-presenca', telefone: sel }) }).catch(() => {}) }
    assinar()
    const id = setInterval(assinar, REASSINAR_MS)
    return () => clearInterval(id)
  }, [sel, canal])
  // Mensagem nova com a pessoa já no fim da conversa: acompanha até embaixo. Quem
  // está lendo lá em cima não é puxado.
  const listaMsgsRef = useRef<HTMLDivElement>(null)
  const noFimRef = useRef(false)
  useEffect(() => {
    const el = listaMsgsRef.current
    if (el && noFimRef.current) el.scrollTop = el.scrollHeight
  }, [mensagens, digitando])

  const conversaSel = conversas.find(c => c.id === sel)
  // Ficha de quem é a conversa (clínica). Sem cadastro vinculado não há onde salvar.
  const contatoConversa = perfilClinica && conversaSel?.contatoId ? contatos.find(c => c.id === conversaSel.contatoId) : undefined
  const jaNaFicha = new Set<string>([...(contatoConversa?.anotacoes || []).map(a => a.msgId || ''), ...Array.from(salvasNaFicha)])
  async function salvarNaFicha() {
    if (!salvarFicha || !contatoConversa || !salvarFicha.texto.trim() || salvandoFicha) return
    const alvo = salvarFicha, quem = contatoConversa
    setSalvandoFicha(true)
    const r = await fetch('/api/crm/contatos', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: quem.id, novaAnotacao: { texto: alvo.texto, categoria: alvo.categoria, origem: 'whatsapp', em: alvo.em, msgId: alvo.msgId } }) }).then(x => x.json()).catch(() => null)
    setSalvandoFicha(false)
    if (!r?.ok) { toast(r?.error || tr('ficha.falha-salvar'), 'erro'); return }
    setSalvasNaFicha(s => new Set(s).add(alvo.msgId))
    setSalvarFicha(null)
    toast(tr('ficha.salva', { nome: quem.nome }), 'sucesso')
    onContatosMudou?.()
  }

  // Modelos de mensagem (respostas rápidas) — compartilhados pela equipe
  const [templates, setTemplates] = useState<{ id: string; titulo: string; texto: string }[]>([])
  const [modelosAberto, setModelosAberto] = useState(false)
  const [templForm, setTemplForm] = useState<{ titulo: string; texto: string } | null>(null)
  const carregarTemplates = useCallback(() => {
    fetch('/api/crm/msg-templates').then(r => r.json()).then(d => { if (Array.isArray(d?.templates)) setTemplates(d.templates) }).catch(() => {})
  }, [])
  useEffect(() => { carregarTemplates() }, [carregarTemplates])
  function resolverPlaceholders(txt: string): string {
    const nome = (conversaSel ? nomeDe(conversaSel) : '').trim()
    const primeiro = nome.split(/\s+/)[0] || ''
    return txt.replace(/\{nome\}/gi, nome).replace(/\{primeiro\}/gi, primeiro)
  }
  function inserirModelo(t: { texto: string }) {
    setTexto(prev => (prev.trim() ? prev.replace(/\s*$/, '') + '\n' : '') + resolverPlaceholders(t.texto))
    setModelosAberto(false)
  }
  async function salvarTemplate() {
    if (!templForm || !templForm.titulo.trim() || !templForm.texto.trim()) { toast(tr('crm.av.informe-modelo'), 'erro'); return }
    const r = await fetch('/api/crm/msg-templates', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(templForm) }).then(x => x.json()).catch(() => null)
    if (r?.ok) { setTemplates(r.templates || []); setTemplForm(null); toast(tr('crm.av.modelo-salvo'), 'sucesso') }
    else toast(r?.error || tr('crm.falha-salvar-modelo'), 'erro')
  }
  async function removerTemplate(id: string) {
    if (!(await confirmar(tr('crm.dlg-remover-modelo'), { titulo: tr('crm.dlg-titulo-modelos'), okLabel: tr('comum.remover'), perigo: true }))) return
    const r = await fetch('/api/crm/msg-templates', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) }).then(x => x.json()).catch(() => null)
    if (r?.ok) setTemplates(r.templates || [])
  }

  // Assistente de perguntas — lê a conversa + o playbook do CRM e sugere a
  // próxima pergunta. Nunca envia: a escolhida cai no compositor para editar.
  const [sugestoes, setSugestoes] = useState<{ pergunta: string; porque: string; fase: string }[]>([])
  const [sugerindo, setSugerindo] = useState(false)
  const [sugestoesAbertas, setSugestoesAbertas] = useState(false)
  async function sugerirPerguntas() {
    if (!sel || sugerindo) return
    setSugerindo(true); setSugestoesAbertas(true); setModelosAberto(false)
    const r = await fetch('/api/crm/sugerir-perguntas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ telefone: sel }) }).then(x => x.json()).catch(() => null)
    setSugerindo(false)
    if (r?.ok && Array.isArray(r.sugestoes)) setSugestoes(r.sugestoes)
    else { setSugestoesAbertas(false); toast(r?.error || tr('crm.falha-sugerir'), 'erro') }
  }
  function inserirPergunta(p: string) {
    setTexto(prev => (prev.trim() ? prev.replace(/\s*$/, '') + '\n' : '') + p)
    setSugestoesAbertas(false)
  }

  // Abrir uma conversa específica (vindo da ficha do contato ou da oportunidade).
  // `abrirContatoId` = já sabemos de quem é o número, então a conversa nasce
  // VINCULADA: sem isso a tela mostrava o número cru e pedia "Vincular
  // contato..." para uma pessoa que estava cadastrada o tempo todo.
  useEffect(() => {
    if (!abrirTel) return
    const tel = telefoneWhatsApp(abrirTel)
    if (!tel) { onAbriuTel?.(); return }
    if (canal !== 'whatsapp') { setCanal('whatsapp'); return }
    setConversas(cs => cs.some(c => c.id === tel) ? cs : [{ telefone: tel, id: tel, ...(abrirContatoId ? { contatoId: abrirContatoId } : {}) } as any, ...cs])
    abrir(tel)
    if (abrirContatoId) {
      const ja = conversas.find(c => c.id === tel)?.contatoId
      if (ja !== abrirContatoId) cfg.vincular(tel, abrirContatoId).then(() => carregarConversas()).catch(() => {})
    }
    onAbriuTel?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abrirTel, abrirContatoId, canal])

  // Busca de conversas: por nome/telefone/última mensagem (instantâneo, no cliente)
  // + busca full-text no histórico inteiro (no servidor, com debounce).
  const [busca, setBusca] = useState('')
  const buscaLc = busca.trim().toLowerCase()
  const [matchesTexto, setMatchesTexto] = useState<Record<string, string>>({}) // tel -> trecho
  const [buscandoTexto, setBuscandoTexto] = useState(false)
  useEffect(() => {
    const q = busca.trim()
    if (!cfg.buscar || q.length < 2) { setMatchesTexto({}); setBuscandoTexto(false); return }
    setBuscandoTexto(true)
    let vivo = true
    const t = setTimeout(async () => {
      const ms = await cfg.buscar!(q)
      if (!vivo) return
      const mapa: Record<string, string> = {}
      ms.forEach(m => { mapa[m.tel] = m.snippet })
      setMatchesTexto(mapa); setBuscandoTexto(false)
    }, 350)
    return () => { vivo = false; clearTimeout(t) }
  }, [busca, canal])
  const conversasFiltradas = buscaLc
    ? conversas.filter(c => `${nomeDe(c)} ${c.telefone || ''} ${c.ultimaMsg || ''}`.toLowerCase().includes(buscaLc) || !!matchesTexto[c.id])
    : conversas

  return (
    <div>
      {/* Seletor de canal (Instagram oculto no perfil clínica) */}
      {CANAIS.length > 1 && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
          {CANAIS.map(c => (
            <button key={c} onClick={() => setCanal(c)} style={{ padding: '7px 16px', borderRadius: 999, border: `1.5px solid ${canal === c ? CANAL_CFG[c].cor : 'var(--v2-surface2)'}`, background: canal === c ? CANAL_CFG[c].cor : 'var(--v2-surface)', color: canal === c ? 'var(--v2-surface)' : 'var(--v2-ink2)', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>
              {c === 'whatsapp' ? tr('crm.whatsapp') : tr('crm.instagram')}
            </button>
          ))}
        </div>
      )}
      {cfg.conectarUrl && (
        <div style={{ marginBottom: 12, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {contas.length > 0 && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: 'var(--v2-ok)', background: 'var(--v2-ok-bg)', borderRadius: 999, padding: '5px 12px' }}>
              ✓ Conectada: {contas.map((c: any) => `@${c.username || c.userId}`).join(', ')}
            </span>
          )}
          <button onClick={() => { window.location.href = cfg.conectarUrl! }}
            style={{ padding: '8px 16px', background: contas.length > 0 ? 'var(--v2-surface)' : cfg.cor, color: contas.length > 0 ? cfg.cor : 'var(--v2-surface)', border: contas.length > 0 ? `1.5px solid ${cfg.cor}` : 'none', borderRadius: 8, fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>
            {contas.length > 0 ? tr('crm.reconectar-conta') : tr('crm.conectar-instagram')}
          </button>
          <span style={{ fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('crm.conta-agencia')}</span>
        </div>
      )}
      {!configurado && (
        <div style={{ background: 'var(--v2-amber-bg)', border: '1px solid var(--v2-amber-bg)', borderRadius: 10, padding: '11px 14px', marginBottom: 14, fontSize: 12.5, color: 'var(--v2-amber)' }}>
          {tr(cfg.aviso)}
        </div>
      )}
      <div style={{ display: 'flex', gap: 14, height: 'min(620px, 70vh)', border: '1px solid var(--v2-rule)', borderRadius: 14, overflow: 'hidden', background: 'var(--v2-surface)' }}>
        {/* Lista de conversas — no celular ocupa tudo e some quando uma conversa abre */}
        <div style={{ width: inboxMovel ? '100%' : 280, borderRight: inboxMovel ? 'none' : '1px solid var(--v2-surface2)', overflowY: 'auto', flexShrink: 0, display: inboxMovel && sel ? 'none' : 'flex', flexDirection: 'column' }}>
          <div style={{ padding: 8, borderBottom: '1px solid var(--v2-rule)', position: 'sticky', top: 0, background: 'var(--v2-surface)', zIndex: 1 }}>
            <input value={busca} onChange={e => setBusca(e.target.value)} placeholder={tr('crm.buscar-conversa')} style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 12.5, fontFamily: 'inherit' }} />
            {buscandoTexto && <p style={{ margin: '6px 2px 0', fontSize: 10.5, color: 'var(--v2-ink3)' }}>{tr('crm.procurando')}</p>}
          </div>
          {carregando ? <p style={{ padding: 16, color: 'var(--v2-ink3)', fontSize: 13 }}>{tr('conta.carregando')}</p>
            : conversas.length === 0 ? <p style={{ padding: 16, color: 'var(--v2-ink3)', fontSize: 13 }}>{tr('crm.sem-conversa')}</p>
            : conversasFiltradas.length === 0 ? <p style={{ padding: 16, color: 'var(--v2-ink3)', fontSize: 13 }}>{buscandoTexto ? tr('crm.procurando') : tr('crm.nada-encontrado', { busca })}</p>
            : conversasFiltradas.map(c => {
              const trecho = matchesTexto[c.id]
              return (
              <button key={c.id} onClick={() => encaminhar ? encaminharPara(c.id) : abrir(c.id)} title={encaminhar ? tr('crm.encaminhar-aqui') : undefined} style={{ width: '100%', textAlign: 'left', padding: '10px 12px', border: 'none', borderBottom: '1px solid var(--v2-surface1)', background: sel === c.id ? '#f0f9ff' : encaminhar ? 'var(--v2-amber-bg)' : 'var(--v2-surface)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10 }}>
                <AvatarConv foto={c.foto} nome={nomeDe(c)} cor={cfg.cor} />
                <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--v2-ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nomeDe(c)}</span>
                    {!!c.naoLidas && <span style={{ background: cfg.cor, color: 'var(--v2-surface)', borderRadius: 999, fontSize: 10, fontWeight: 800, padding: '1px 7px', flexShrink: 0 }}>{c.naoLidas}</span>}
                  </span>
                  {trecho
                    ? <span style={{ fontSize: 11, color: 'var(--v2-amber)', background: 'var(--v2-amber-bg)', borderRadius: 5, padding: '1px 5px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{trecho}</span>
                    : <span style={{ fontSize: 11.5, color: 'var(--v2-ink3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.ultimaMsg || '—'}</span>}
                </span>
              </button>
              )
            })}
        </div>
        {/* Conversa — no celular só aparece com uma conversa aberta (voltar = lista) */}
        <div style={{ flex: 1, display: (inboxMovel && !sel) || (painelSobrepoe && painelAberto && sel) ? 'none' : 'flex', flexDirection: 'column', minWidth: 0 }}>
          {!sel ? (
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--v2-ink3)', fontSize: 13 }}>{tr('crm.selecione-conversa')}</div>
          ) : (<>
            <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--v2-rule)', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              {inboxMovel && (
                <button onClick={() => setSel('')} title={tr('crm.voltar-conversas')} style={{ flexShrink: 0, width: 34, height: 34, borderRadius: 9, border: '1px solid var(--v2-rule)', background: 'var(--v2-surface)', color: 'var(--v2-ink2)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M12 19l-7-7 7-7" /></svg>
                </button>
              )}
              <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 10 }}>
                {conversaSel && <AvatarConv foto={conversaSel.foto} nome={nomeDe(conversaSel)} cor={cfg.cor} />}
                <div style={{ minWidth: 0 }}>
                  <p style={{ margin: 0, fontWeight: 800, fontSize: 14, color: 'var(--v2-ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{conversaSel ? nomeDe(conversaSel) : sel}</p>
                  {chaveDoAviso(digitando as any)
                    ? <p style={{ margin: 0, fontSize: 11.5, color: 'var(--v2-ok)', fontWeight: 700 }}>{tr(chaveDoAviso(digitando as any)!)}</p>
                    : <p style={{ margin: 0, fontSize: 11.5, color: 'var(--v2-ink3)' }}>{cfg.subId(conversaSel, sel, tr)}</p>}
                </div>
              </div>
              {/* Com o contato vinculado, a conversa vira venda em 1 clique */}
              {conversaSel?.contatoId && onAbrirOportunidade && (
                <button onClick={() => onAbrirOportunidade(conversaSel.contatoId!)} title={tr('crm.criar-oportunidade')}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 12px', background: 'var(--marca, var(--v2-amber-on))', color: 'var(--marca-texto, var(--v2-ink))', border: 'none', borderRadius: 8, fontSize: 12, fontWeight: 800, cursor: 'pointer', flexShrink: 0 }}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M5 12h14" /></svg>
                  Abrir oportunidade
                </button>
              )}
              {/* Vincular contato — seletor com BUSCA (a lista tem centenas) */}
              <div style={{ position: 'relative', flexShrink: 0 }}>
                <button onClick={() => { setVincularAberto(v => !v); setBuscaVinculo('') }} title={tr('crm.vincular-contato')}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, maxWidth: 190, padding: '6px 10px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 12, background: 'var(--v2-surface)', cursor: 'pointer', color: conversaSel?.contatoId ? 'var(--v2-ink)' : 'var(--v2-ink3)', fontWeight: conversaSel?.contatoId ? 700 : 400 }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {conversaSel?.contatoId ? (contatos.find(ct => ct.id === conversaSel.contatoId)?.nome || tr('crm.contato-vinculado')) : tr('crm.vincular-contato-ph')}
                  </span>
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, opacity: 0.5 }}><path d="M6 9l6 6 6-6" /></svg>
                </button>
                {vincularAberto && (<>
                  <div onClick={fecharFora(() => setVincularAberto(false), { perguntar: false })} style={{ position: 'fixed', inset: 0, zIndex: 30 }} />
                  <div style={{ position: 'absolute', top: 'calc(100% + 5px)', right: 0, width: 260, background: 'var(--v2-surface)', border: '1px solid var(--v2-rule)', borderRadius: 11, boxShadow: '0 8px 30px rgba(0,0,0,0.16)', zIndex: 31, overflow: 'hidden' }}>
                    <div style={{ padding: 8, borderBottom: '1px solid var(--v2-rule)' }}>
                      <input autoFocus value={buscaVinculo} onChange={e => setBuscaVinculo(e.target.value)} placeholder={tr('crm.buscar-nome-telefone')}
                        style={{ width: '100%', boxSizing: 'border-box', padding: '7px 9px', borderRadius: 7, border: '1px solid var(--v2-rule)', fontSize: 12.5, fontFamily: 'inherit', outline: 'none' }} />
                    </div>
                    <div style={{ maxHeight: 240, overflowY: 'auto' }}>
                      <button onClick={() => { setVincularAberto(false); setContatoNovo({ nome: (conversaSel?.nome || '').trim(), telefone: canal === 'whatsapp' ? sel : '' }) }}
                        style={{ width: '100%', textAlign: 'left', padding: '9px 11px', border: 'none', borderBottom: '1px solid var(--v2-surface1)', background: 'var(--v2-surface)', cursor: 'pointer', fontSize: 12.5, fontWeight: 700, color: 'var(--v2-info)' }}>{tr('crm.criar-contato')}</button>
                      {conversaSel?.contatoId && (
                        <button onClick={() => { vincular(''); setVincularAberto(false) }}
                          style={{ width: '100%', textAlign: 'left', padding: '9px 11px', border: 'none', borderBottom: '1px solid var(--v2-surface1)', background: 'var(--v2-surface)', cursor: 'pointer', fontSize: 12.5, fontWeight: 600, color: 'var(--v2-hot)' }}>{tr('crm.desvincular')}</button>
                      )}
                      {contatosVinculo.length === 0 ? (
                        <p style={{ margin: 0, padding: '12px 11px', fontSize: 12, color: 'var(--v2-ink3)' }}>{tr('crm.contato-nao-encontrado')}</p>
                      ) : contatosVinculo.map(ct => (
                        <button key={ct.id} onClick={() => { vincular(ct.id); setVincularAberto(false) }}
                          style={{ width: '100%', textAlign: 'left', padding: '8px 11px', border: 'none', borderBottom: '1px solid var(--v2-rule)', background: conversaSel?.contatoId === ct.id ? '#f0f9ff' : 'var(--v2-surface)', cursor: 'pointer' }}>
                          <span style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: 'var(--v2-ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ct.nome}</span>
                          {ct.telefone && <span style={{ display: 'block', fontSize: 11, color: 'var(--v2-ink3)' }}>{ct.telefone}</span>}
                        </button>
                      ))}
                      {!buscaVinculo && contatos.length > 50 && (
                        <p style={{ margin: 0, padding: '8px 11px', fontSize: 11, color: 'var(--v2-ink3)', borderTop: '1px solid var(--v2-surface1)' }}>Mostrando 50 de {contatos.length} — use a busca.</p>
                      )}
                    </div>
                  </div>
                </>)}
              </div>
              {/* Raio-X: o painel do lead. Só no WhatsApp — é de lá que saem as
                  mensagens que alimentam situação, temperatura e a Assistente. */}
              {canal === 'whatsapp' && (
                <button onClick={() => setPainelAberto(v => !v)} title={painelAberto ? tr('crm.fechar-painel-lead') : tr('crm.abrir-raiox')}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 11px', borderRadius: 8, border: '1px solid ' + (painelAberto ? 'var(--v2-ink)' : 'var(--v2-rule)'), background: painelAberto ? 'var(--v2-ink)' : 'var(--v2-surface)', color: painelAberto ? 'var(--v2-surface)' : 'var(--v2-ink2)', fontSize: 12, fontWeight: 700, cursor: 'pointer', flexShrink: 0 }}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3" /></svg>
                  Raio-X
                </button>
              )}
              {cfg.excluir && (
                <button onClick={excluirConversa} title={tr('crm.excluir-conversa')}
                  style={{ background: 'transparent', border: '1px solid var(--v2-hot-bg)', color: 'var(--v2-hot)', borderRadius: 8, padding: '6px 10px', fontSize: 12, fontWeight: 700, cursor: 'pointer', flexShrink: 0 }}>{tr('comum.excluir')}</button>
              )}
            </div>
            <div ref={listaMsgsRef} onScroll={e => { const el = e.currentTarget; noFimRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120 }}
              style={{ flex: 1, overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 8, background: 'var(--v2-surface1)' }}>
              {mensagens.length === 0 ? <p style={{ color: 'var(--v2-ink3)', fontSize: 13, textAlign: 'center', margin: 'auto' }}>{tr('crm.sem-mensagem')}</p>
                : mensagens.map(m => {
                  const textoVisivel = m.midiaUrl && ehRotuloMidia(m.texto) ? '' : m.texto
                  // No grupo, mostra quem falou (avatar ao lado da bolha).
                  const comAutor = !!(conversaSel as any)?.grupo && m.de === 'cliente'
                  return (
                  <div key={m.id} style={{ display: 'flex', gap: 6, alignItems: 'flex-end', alignSelf: m.de === 'agente' ? 'flex-end' : 'flex-start', maxWidth: '85%' }}>
                  {comAutor && <AvatarConv foto={m.autorFoto} nome={m.autor || '?'} cor={cfg.cor} tam={26} />}
                  <div style={{ padding: '8px 12px', borderRadius: 12, fontSize: 13, lineHeight: 1.45, background: m.de === 'agente' ? cfg.bolha : 'var(--v2-surface)', border: m.de === 'agente' ? 'none' : '1px solid var(--v2-surface2)', color: 'var(--v2-ink)', whiteSpace: 'pre-wrap', wordBreak: 'break-word', minWidth: 0 }}>
                    {m.midiaUrl && m.tipo === 'imagem' && (
                      <button type="button" onClick={() => setLightbox({ url: midiaSrc(m.midiaUrl!), nome: m.fileName || nomeArquivoMidia(m) })} title={tr('crm.ver-imagem')}
                        style={{ padding: 0, border: 'none', background: 'none', cursor: 'zoom-in', display: 'block', width: '100%' }}>
                        <img src={midiaSrc(m.midiaUrl)} alt="" style={{ maxWidth: 240, width: '100%', borderRadius: 8, display: 'block', marginBottom: textoVisivel ? 6 : 0 }} />
                      </button>
                    )}
                    {m.midiaUrl && m.tipo === 'figurinha' && (
                      <img src={midiaSrc(m.midiaUrl)} alt="" style={{ width: 110, display: 'block', marginBottom: textoVisivel ? 6 : 0 }} />
                    )}
                    {m.midiaUrl && m.tipo === 'video' && (
                      <video src={midiaSrc(m.midiaUrl)} controls preload="metadata" style={{ maxWidth: 260, width: '100%', borderRadius: 8, display: 'block', marginBottom: textoVisivel ? 6 : 0 }} />
                    )}
                    {m.midiaUrl && m.tipo === 'audio' && (
                      <audio src={midiaSrc(m.midiaUrl)} controls preload="metadata" style={{ maxWidth: 240, display: 'block', marginBottom: textoVisivel ? 6 : 0 }} />
                    )}
                    {m.midiaUrl && m.tipo === 'documento' && (
                      <a href={midiaSrc(m.midiaUrl)} download={m.fileName || nomeArquivoMidia(m)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--v2-info)', fontWeight: 700, textDecoration: 'none', marginBottom: textoVisivel ? 6 : 0 }}>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2zM14 2v6h6" /></svg>
                        {m.fileName || tr('crm.baixar-documento')}
                      </a>
                    )}
                    {!m.midiaUrl && m.tipo && <span style={{ fontStyle: 'italic', color: 'var(--v2-ink3)' }}>{m.texto || tr('crm.midia')} <span style={{ fontSize: 10.5 }}>{tr('crm.midia-indisponivel')}</span></span>}
                    {textoVisivel && (!m.tipo || m.midiaUrl) && comLinks(textoVisivel)}
                    <span style={{ display: 'block', fontSize: 9.5, color: 'var(--v2-ink3)', marginTop: 3, textAlign: 'right' }}>{m.editada ? 'editada · ' : ''}{m.autor ? `${m.autor} · ` : ''}{new Date(m.em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
                    {(m.texto || m.midiaUrl) && (
                      <span style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 2 }}>
                        {canal === 'whatsapp' && contatoConversa && textoVisivel && (
                          jaNaFicha.has(m.id)
                            ? <span title={tr('ficha.na-ficha-dica', { nome: contatoConversa.nome })} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: 'var(--v2-ok)', fontSize: 10, fontWeight: 800 }}>
                                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5" /></svg>
                                {tr('ficha.na-ficha')}
                              </span>
                            : <button onClick={() => { setEncaminhar(null); setEditando(null); setSalvarFicha({ msgId: m.id, em: m.em, texto: textoVisivel, categoria: 'outro' }) }} title={tr('ficha.salvar-na-ficha-dica', { nome: contatoConversa.nome })}
                                style={{ background: 'none', border: 'none', color: 'var(--v2-ok)', cursor: 'pointer', fontSize: 10, fontWeight: 800, padding: 0 }}>{tr('ficha.salvar-na-ficha')}</button>
                        )}
                        {canal === 'whatsapp' && (
                          <button onClick={() => { setEditando(null); setSalvarFicha(null); setEncaminhar(m) }} title={tr('crm.encaminhar-outra')}
                            style={{ background: 'none', border: 'none', color: '#8aa', cursor: 'pointer', fontSize: 10, fontWeight: 800, padding: 0 }}>{tr('crm.encaminhar')}</button>
                        )}
                        {canal === 'whatsapp' && m.de === 'agente' && !m.tipo && (Date.now() - new Date(m.em).getTime()) < 15 * 60 * 1000 && (
                          <button onClick={() => { setEncaminhar(null); setSalvarFicha(null); setEditando(m); setTexto(m.texto) }} title={tr('crm.editar-15min')}
                            style={{ background: 'none', border: 'none', color: '#8aa', cursor: 'pointer', fontSize: 10, fontWeight: 800, padding: 0 }}>{tr('comum.editar')}</button>
                        )}
                        {podeExcluir && cfg.excluirMensagem && (
                          <button onClick={() => excluirMensagem(m)} title={tr('crm.excluir-soma10')}
                            style={{ background: 'none', border: 'none', color: '#c88', cursor: 'pointer', fontSize: 10, fontWeight: 800, padding: 0 }}>{tr('comum.excluir')}</button>
                        )}
                      </span>
                    )}
                  </div>
                  </div>
                  )
                })}
              {chaveDoAviso(digitando as any) && (
                <div aria-live="polite" title={tr(chaveDoAviso(digitando as any)!)}
                  style={{ alignSelf: 'flex-start', display: 'inline-flex', gap: 4, alignItems: 'center', background: 'var(--v2-surface)', border: '1px solid var(--v2-rule)', borderRadius: 14, padding: '10px 14px' }}>
                  {[0, 1, 2].map(i => <span key={i} style={{ width: 7, height: 7, borderRadius: 999, background: 'var(--v2-ink3)', animation: `soma-digitando 1.2s ${i * 0.18}s infinite ease-in-out` }} />)}
                </div>
              )}
            </div>
            {salvarFicha && contatoConversa && (
              <div style={{ borderTop: '1px solid var(--v2-rule)', padding: '10px 12px', background: 'var(--v2-ok-bg)', display: 'flex', flexDirection: 'column', gap: 7 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--v2-ok)' }}>{tr('ficha.salvar-de', { nome: contatoConversa.nome })}</span>
                  <span style={{ flex: 1 }} />
                  <button onClick={() => setSalvarFicha(null)} style={{ background: 'none', border: 'none', color: 'var(--v2-ink3)', fontWeight: 800, cursor: 'pointer', fontSize: 12, padding: 0 }}>{tr('comum.cancelar')}</button>
                </div>
                <textarea lang="pt-BR" value={salvarFicha.texto} onChange={e => setSalvarFicha(s => s && { ...s, texto: e.target.value })} rows={2}
                  style={{ padding: '7px 9px', borderRadius: 8, border: '1px solid var(--v2-rule)', fontSize: 12.5, fontFamily: 'inherit', resize: 'vertical', background: 'var(--v2-surface)', color: 'var(--v2-ink)' }} />
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
                  {CATEGORIAS_ANOTACAO.map(c => {
                    const ativo = salvarFicha.categoria === c.chave
                    return (
                      <button key={c.chave} type="button" onClick={() => setSalvarFicha(s => s && { ...s, categoria: c.chave })} aria-pressed={ativo}
                        style={{ padding: '3px 10px', borderRadius: 999, border: `1px solid ${ativo ? c.cor : 'var(--v2-rule)'}`, background: ativo ? c.fundo : 'var(--v2-surface)', color: ativo ? c.cor : 'var(--v2-ink3)', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>{tr(c.rotulo)}</button>
                    )
                  })}
                  <span style={{ fontSize: 10.5, color: 'var(--v2-ink3)' }}>{tr('ficha.dica-salvar')}</span>
                  <button onClick={salvarNaFicha} disabled={salvandoFicha || !salvarFicha.texto.trim()}
                    style={{ marginLeft: 'auto', padding: '6px 14px', background: 'var(--v2-ok)', color: 'var(--v2-surface)', border: 'none', borderRadius: 8, fontWeight: 800, fontSize: 12, cursor: salvarFicha.texto.trim() ? 'pointer' : 'default', opacity: salvarFicha.texto.trim() ? 1 : 0.5 }}>{salvandoFicha ? tr('crm.salvando') : tr('ficha.salvar-na-ficha')}</button>
                </div>
              </div>
            )}
            {(encaminhar || editando) && (
              <div style={{ borderTop: '1px solid var(--v2-rule)', padding: '7px 12px', background: 'var(--v2-amber-bg)', display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--v2-amber)', fontWeight: 600 }}>
                {encaminhar ? tr('crm.encaminhando') : tr('crm.editando-enviada')}
                <span style={{ flex: 1 }} />
                <button onClick={() => { setEncaminhar(null); if (editando) { setEditando(null); setTexto('') } }}
                  style={{ background: 'none', border: 'none', color: 'var(--v2-amber)', fontWeight: 800, cursor: 'pointer', fontSize: 12, padding: 0 }}>{tr('comum.cancelar')}</button>
              </div>
            )}
            {/* paddingRight reserva a folga do FAB do assistente (fixed right:20, ~56px):
                sem isso o botao da ponta (Parar/Enviar audio/Enviar) fica atras dele. */}
            <div style={{ borderTop: '1px solid var(--v2-rule)', padding: '10px 72px 10px 10px', display: 'flex', gap: 8, alignItems: 'flex-end', position: 'relative' }}>
              {/* Popover de modelos de mensagem */}
              {modelosAberto && (
                <div style={{ position: 'absolute', bottom: 'calc(100% + 6px)', left: 10, right: 10, maxHeight: 320, overflowY: 'auto', background: 'var(--v2-surface)', border: '1px solid var(--v2-rule)', borderRadius: 12, boxShadow: '0 8px 30px rgba(0,0,0,0.16)', padding: 10, zIndex: 20 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--v2-ink)' }}>{tr('crm.modelos-mensagem')}</span>
                    <span style={{ flex: 1 }} />
                    {!templForm && <button onClick={() => setTemplForm({ titulo: '', texto: '' })} style={{ padding: '4px 10px', background: 'var(--v2-surface1)', border: 'none', borderRadius: 7, fontWeight: 700, fontSize: 11.5, cursor: 'pointer', color: 'var(--v2-ink)' }}>{tr('crm.novo')}</button>}
                    <button onClick={() => { setModelosAberto(false); setTemplForm(null) }} style={{ padding: '4px 8px', background: 'transparent', border: 'none', fontSize: 15, cursor: 'pointer', color: 'var(--v2-ink3)' }}>×</button>
                  </div>
                  {templForm && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, background: 'var(--v2-surface1)', border: '1px solid var(--v2-rule)', borderRadius: 9, padding: 9, marginBottom: 8 }}>
                      <input value={templForm.titulo} onChange={e => setTemplForm(f => f && { ...f, titulo: e.target.value })} placeholder={tr('crm.titulo-ex')} style={{ padding: '7px 9px', borderRadius: 7, border: '1px solid var(--v2-rule)', fontSize: 12.5, fontFamily: 'inherit' }} />
                      <textarea lang="pt-BR" value={templForm.texto} onChange={e => setTemplForm(f => f && { ...f, texto: e.target.value })} placeholder="Texto do modelo. Use {primeiro} ou {nome} para o nome do contato." rows={3} style={{ padding: '7px 9px', borderRadius: 7, border: '1px solid var(--v2-rule)', fontSize: 12.5, fontFamily: 'inherit', resize: 'vertical' }} />
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                        <button onClick={() => setTemplForm(null)} style={{ padding: '6px 11px', background: 'var(--v2-surface2)', border: 'none', borderRadius: 7, fontWeight: 600, fontSize: 12, cursor: 'pointer', color: 'var(--v2-ink2)' }}>{tr('comum.cancelar')}</button>
                        <button onClick={salvarTemplate} style={{ padding: '6px 12px', background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none', borderRadius: 7, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>{tr('comum.salvar')}</button>
                      </div>
                    </div>
                  )}
                  {templates.length === 0 && !templForm && <p style={{ margin: '4px 2px', fontSize: 12, color: 'var(--v2-ink3)' }}>{tr('crm.sem-modelo')}</p>}
                  {templates.map(t => (
                    <div key={t.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '7px 4px', borderTop: '1px solid var(--v2-surface1)' }}>
                      <button onClick={() => inserirModelo(t)} title={tr('crm.inserir-compositor')} style={{ flex: 1, textAlign: 'left', background: 'transparent', border: 'none', cursor: 'pointer', padding: 0 }}>
                        <span style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: 'var(--v2-ink)' }}>{t.titulo}</span>
                        <span style={{ display: 'block', fontSize: 11.5, color: 'var(--v2-ink3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.texto}</span>
                      </button>
                      <button onClick={() => removerTemplate(t.id)} title={tr('comum.remover')} style={{ background: 'transparent', border: 'none', color: '#c0392b', fontSize: 13, cursor: 'pointer', padding: '2px 5px', flexShrink: 0 }}>✕</button>
                    </div>
                  ))}
                </div>
              )}
              {/* Popover do assistente — perguntas sugeridas a partir do playbook */}
              {sugestoesAbertas && (
                <div style={{ position: 'absolute', bottom: 'calc(100% + 6px)', left: 10, right: 10, maxHeight: 320, overflowY: 'auto', background: 'var(--v2-surface)', border: '1px solid var(--v2-rule)', borderRadius: 12, boxShadow: '0 8px 30px rgba(0,0,0,0.16)', padding: 10, zIndex: 20 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--v2-ink)' }}>{tr('crm.proximas-perguntas')}</span>
                    <span style={{ flex: 1 }} />
                    {!sugerindo && sugestoes.length > 0 && <button onClick={sugerirPerguntas} style={{ padding: '4px 10px', background: 'var(--v2-surface1)', border: 'none', borderRadius: 7, fontWeight: 700, fontSize: 11.5, cursor: 'pointer', color: 'var(--v2-ink)' }}>{tr('crm.gerar-de-novo')}</button>}
                    <button onClick={() => setSugestoesAbertas(false)} style={{ padding: '4px 8px', background: 'transparent', border: 'none', fontSize: 15, cursor: 'pointer', color: 'var(--v2-ink3)' }}>×</button>
                  </div>
                  {sugerindo && <p style={{ margin: '4px 2px', fontSize: 12, color: 'var(--v2-ink3)' }}>{tr('crm.lendo-conversa')}</p>}
                  {!sugerindo && sugestoes.map((s, i) => (
                    <button key={i} onClick={() => inserirPergunta(s.pergunta)} title={tr('crm.inserir-compositor')}
                      style={{ display: 'block', width: '100%', textAlign: 'left', background: 'transparent', border: 'none', borderTop: i ? '1px solid var(--v2-surface1)' : 'none', cursor: 'pointer', padding: '8px 4px' }}>
                      <span style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: 'var(--v2-ink)' }}>{s.pergunta}</span>
                      <span style={{ display: 'block', fontSize: 11.5, color: 'var(--v2-ink3)', marginTop: 2 }}>{[s.fase, s.porque].filter(Boolean).join(' · ')}</span>
                    </button>
                  ))}
                  {!sugerindo && <p style={{ margin: '8px 2px 2px', fontSize: 11, color: 'var(--v2-ink3)' }}>{tr('crm.sugestoes-ia')}</p>}
                </div>
              )}
              <button onClick={() => { setModelosAberto(v => !v); setSugestoesAbertas(false) }} title={tr('crm.modelos-mensagem')} style={{ padding: '9px 12px', background: modelosAberto ? 'var(--v2-ink)' : 'var(--v2-surface1)', color: modelosAberto ? 'var(--v2-surface)' : 'var(--v2-ink2)', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 12.5, cursor: 'pointer', flexShrink: 0 }}>{tr('crm.modelos')}</button>
              {canal === 'whatsapp' && (
                <button onClick={() => (sugestoesAbertas ? setSugestoesAbertas(false) : sugerirPerguntas())} disabled={sugerindo} title={tr('crm.sugerir-pergunta')}
                  style={{ padding: '9px 12px', background: sugestoesAbertas ? 'var(--v2-ink)' : 'var(--v2-surface1)', color: sugestoesAbertas ? 'var(--v2-surface)' : 'var(--v2-ink2)', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 12.5, cursor: sugerindo ? 'wait' : 'pointer', flexShrink: 0 }}>
                  {sugerindo ? '...' : tr('crm.sugerir')}
                </button>
              )}
              {gravando ? (
                /* GRAVANDO — onda reagindo ao sinal + cronômetro + parar/cancelar */
                <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 10, border: '1px solid var(--v2-hot-bg)', background: 'var(--v2-hot-bg)', borderRadius: 10, padding: '5px 8px 5px 12px', minWidth: 0 }}>
                  <span style={{ width: 9, height: 9, borderRadius: '50%', background: 'var(--v2-hot)', animation: 'soma-pulse 1.2s ease-in-out infinite', flexShrink: 0 }} />
                  <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--v2-hot)', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{mmss(segundos)}</span>
                  <canvas ref={canvasRef} width={300} height={30} style={{ flex: 1, height: 30, minWidth: 0 }} />
                  <button onClick={cancelarGravacao} title={tr('crm.cancelar-gravacao')} style={{ padding: '7px 12px', background: 'transparent', color: 'var(--v2-ink3)', border: 'none', borderRadius: 9, fontWeight: 700, fontSize: 12.5, cursor: 'pointer', flexShrink: 0 }}>{tr('comum.cancelar')}</button>
                  <button onClick={pararGravacao} title={tr('crm.parar-gravacao')} style={{ width: 38, height: 38, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--v2-hot)', color: 'var(--v2-surface)', border: 'none', borderRadius: 10, cursor: 'pointer', flexShrink: 0, padding: 0 }}>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="14" height="14" rx="2" /></svg>
                  </button>
                </div>
              ) : anexoPreview ? (
                /* ANEXO NA FILA — valide antes de enviar; Descartar ou Enviar */
                <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 10, border: '1px solid var(--v2-rule)', borderRadius: 10, padding: '6px 10px', minWidth: 0 }}>
                  {anexoPreview.tipo === 'imagem' ? (
                    <img src={anexoPreview.url} alt="" style={{ width: 40, height: 40, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }} />
                  ) : anexoPreview.tipo === 'video' ? (
                    <video src={anexoPreview.url} style={{ width: 40, height: 40, borderRadius: 8, objectFit: 'cover', flexShrink: 0, background: 'var(--v2-ink)' }} />
                  ) : anexoPreview.tipo === 'audio' ? (
                    <audio src={anexoPreview.url} controls style={{ height: 34, maxWidth: 200 }} />
                  ) : (
                    <span style={{ width: 40, height: 40, borderRadius: 8, background: 'var(--v2-info-bg)', color: '#4f46e5', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /></svg>
                    </span>
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ margin: 0, fontSize: 12.5, fontWeight: 600, color: 'var(--v2-ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{anexoPreview.file.name}</p>
                    <p style={{ margin: '2px 0 0', fontSize: 11, color: 'var(--v2-ink3)' }}>{(anexoPreview.file.size / 1024 / 1024).toFixed(anexoPreview.file.size > 1024 * 1024 ? 1 : 2)} MB · pronto para enviar</p>
                  </div>
                  <button onClick={descartarAnexoPreview} disabled={enviandoMidia} title={tr('crm.descartar')} style={{ padding: '9px 12px', background: 'transparent', color: '#c0716b', border: '1px solid #f1dddd', borderRadius: 10, fontWeight: 700, fontSize: 12.5, cursor: 'pointer', flexShrink: 0 }}>{tr('crm.descartar')}</button>
                  <button onClick={enviarAnexoPreview} disabled={enviandoMidia} style={{ padding: '9px 16px', background: 'var(--v2-ok)', color: 'var(--v2-surface)', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 12.5, cursor: enviandoMidia ? 'wait' : 'pointer', flexShrink: 0 }}>{tr(enviandoMidia ? 'crm.enviando' : 'comum.enviar')}</button>
                </div>
              ) : audioPreview ? (
                /* PRÉVIA — ouça antes de enviar; Descartar ou Enviar áudio */
                <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <audio src={audioPreview.url} controls style={{ flex: 1, height: 40, minWidth: 0 }} />
                  <button onClick={descartarAudioPreview} disabled={enviandoMidia} title={tr('crm.descartar')} style={{ padding: '9px 12px', background: 'transparent', color: '#c0716b', border: '1px solid #f1dddd', borderRadius: 10, fontWeight: 700, fontSize: 12.5, cursor: 'pointer', flexShrink: 0 }}>{tr('crm.descartar')}</button>
                  <button onClick={enviarAudioPreview} disabled={enviandoMidia} style={{ padding: '9px 16px', background: 'var(--v2-ok)', color: 'var(--v2-surface)', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 12.5, cursor: enviandoMidia ? 'wait' : 'pointer', flexShrink: 0 }}>{enviandoMidia ? tr('crm.enviando') : tr('crm.enviar-audio')}</button>
                </div>
              ) : (<>
                {canal === 'whatsapp' && (<>
                  <input ref={fileInputRef} type="file" style={{ display: 'none' }} accept="image/*,video/*,audio/*,application/pdf,.doc,.docx,.xls,.xlsx,.txt"
                    onChange={e => { const f = e.target.files?.[0]; if (f) escolherAnexo(f); e.target.value = '' }} />
                  <button onClick={() => fileInputRef.current?.click()} disabled={enviandoMidia} title="Anexar arquivo (PDF, imagem, vídeo...)"
                    style={{ width: 38, height: 38, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--v2-surface1)', color: 'var(--v2-ink2)', border: 'none', borderRadius: 10, cursor: enviandoMidia ? 'wait' : 'pointer', flexShrink: 0, padding: 0 }}>
                    {enviandoMidia ? <span style={{ width: 14, height: 14, border: '2px solid var(--v2-rule2)', borderTopColor: 'var(--v2-ink2)', borderRadius: '50%', animation: 'soma-girar 0.8s linear infinite' }} /> : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" /></svg>}
                  </button>
                  <button onClick={iniciarGravacao} disabled={enviandoMidia} title="Gravar áudio"
                    style={{ width: 38, height: 38, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--v2-surface1)', color: 'var(--v2-ink2)', border: 'none', borderRadius: 10, cursor: 'pointer', flexShrink: 0, padding: 0 }}>
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" /><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8" /></svg>
                  </button>
                </>)}
                <textarea lang="pt-BR" value={texto} onChange={e => setTexto(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar() } }}
                  placeholder="Escreva uma mensagem..." rows={1} style={{ flex: 1, resize: 'none', maxHeight: 110, border: '1px solid var(--v2-rule)', borderRadius: 10, padding: '9px 12px', fontSize: 13, fontFamily: 'inherit', outline: 'none' }} />
                <button onClick={enviar} disabled={!texto.trim() || enviando} style={{ padding: '9px 18px', background: texto.trim() && !enviando ? 'var(--v2-ink)' : 'var(--v2-surface2)', color: texto.trim() && !enviando ? 'var(--v2-surface)' : 'var(--v2-ink3)', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: texto.trim() && !enviando ? 'pointer' : 'not-allowed' }}>{enviando ? '...' : tr('comum.enviar')}</button>
              </>)}
            </div>
          </>)}
        </div>

        {/* PAINEL DO LEAD (raio-X) — terceira coluna. No celular ele ocupa a
            tela inteira no lugar da conversa; o × devolve a conversa. */}
        {canal === 'whatsapp' && sel && painelAberto && (
          <PainelLead
            telefone={sel}
            nome={conversaSel ? nomeDe(conversaSel) : sel}
            contato={(contatos.find(ct => ct.id === conversaSel?.contatoId) as any) || null}
            mensagens={mensagens as any}
            negocios={negocios as any}
            podeEditar={podeEditar}
            movel={painelSobrepoe}
            onInserir={t => setTexto(atual => (atual.trim() ? `${atual.trim()}\n${t}` : t))}
            onContatoMudou={onContatosMudou}
            onFechar={() => setPainelAberto(false)}
            onAbrirFicha={onAbrirFicha && conversaSel?.contatoId ? () => {
              const c = contatos.find(ct => ct.id === conversaSel.contatoId)
              if (c) onAbrirFicha(c)
            } : undefined}
            onAgendar={onAgendar && conversaSel?.contatoId ? () => {
              const c = contatos.find(ct => ct.id === conversaSel.contatoId)
              if (c) onAgendar({ pacienteNome: c.nome, pacienteTelefone: c.telefone, contatoId: c.id })
            } : undefined}
            onAbrirOportunidade={onAbrirOportunidade && conversaSel?.contatoId ? () => onAbrirOportunidade(conversaSel.contatoId!) : undefined}
          />
        )}
      </div>

      {/* Contato criado a partir da conversa — ficha normal, sem prompt do navegador */}
      {contatoNovo && (
        <ContatoModal contato={null} prefill={contatoNovo} perfilClinica={perfilClinica} tipoPadrao="lead"
          onClose={() => setContatoNovo(null)} onSalvo={contatoNovoSalvo} />
      )}

      {/* Visualizador de imagem — abre sobre a conversa (sem perder o contexto).
          Fecha no ESC, no X ou clicando fora; permite baixar no computador. */}
      {lightbox && (
        <div onClick={fecharFora(() => setLightbox(null), { perguntar: false })} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1200, padding: 24, flexDirection: 'column', gap: 12 }}>
          <div onClick={e => e.stopPropagation()} style={{ display: 'flex', alignItems: 'center', gap: 10, alignSelf: 'flex-end' }}>
            <a href={lightbox.url} download={lightbox.nome} title={tr('crm.baixar')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', background: 'var(--v2-surface)', color: 'var(--v2-ink)', borderRadius: 9, fontSize: 12.5, fontWeight: 700, textDecoration: 'none' }}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" /></svg>
              Baixar
            </a>
            <button onClick={() => setLightbox(null)} title={tr('crm.fechar-esc')}
              style={{ width: 34, height: 34, borderRadius: 9, border: 'none', background: 'rgba(255,255,255,0.15)', color: 'var(--v2-surface)', fontSize: 20, lineHeight: 1, cursor: 'pointer' }}>×</button>
          </div>
          <img onClick={e => e.stopPropagation()} src={lightbox.url} alt=""
            style={{ maxWidth: '100%', maxHeight: 'calc(100vh - 120px)', objectFit: 'contain', borderRadius: 10, background: 'var(--v2-surface)' }} />
        </div>
      )}
    </div>
  )
}
