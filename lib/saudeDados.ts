// SAÚDE DO CLIENTE — dados (Mudança 4, 22/11/2026). Busca no Redis o que alimenta cada critério,
// chama as contas puras de lib/saudeCliente e devolve o painel no formato combinado com o
// layout (o mesmo de src/data/saude.ts no protótipo do Lovable). Também grava a foto de cada
// mês fechado, que dá a tendência.
//
// Chaves:
//   config:saude                         pesos e cortes do semáforo
//   saude:metas:{clienteId}               até 3 metas do cliente [{id, nome, meta, fonte}]
//   saude:lanc:{clienteId}:{AAAA-MM}      lançamentos do mês {pagamento, pagamentoFonte, realizados}
//   saude:reunioes:{clienteId}            reuniões com o cliente (F3) [{id, data, presente, ...}]
//   saude:aprov:{clienteId}:{AAAA-MM}     horas que cada aprovação levou no mês (F3)
//   saude:aprovreg:{postId}:{desde}       marca de que aquela espera já foi contada (não conta 2x)
//   saude:cor:{clienteId}                 última cor vista pelo alerta diário (F4)
//   saude:mes:{AAAA-MM}                   foto do mês fechado {porCliente: {id: {nota, cor}}}
//   set saude:meses                       meses fotografados

import { redis, Cliente, Tarefa, Marco, NpsResposta, Usuario, CampanhaAds, MetricaAds } from './redis'
import {
  notaDaSaude, normalizarConfigSaude, criterioEntregas, criterioNps, criterioPagamento, criterioResultado, criterioEngajamento,
  resumoSaude, ordenarPorRisco, variacao, mesesAnteriores, acaoDaTarefa, realizadosDosAnuncios, juntarRealizados, horasDeEspera, piorou, type AcaoSaude,
  type ConfigSaude, type Cor, type MetaCliente, type RealizadoMeta, type SituacaoPagamento, type Criterio, type PontoTendencia,
} from './saudeCliente'
import { mensalidadeCliente } from './receitaRecorrente'
import { diaDoInstante } from './datas'

export type LancamentoMes = { pagamento?: SituacaoPagamento; pagamentoFonte?: 'manual' | 'stripe'; realizados?: RealizadoMeta[]; atualizadoEm?: string; por?: string }
export type ReuniaoCliente = { id: string; data: string; presente: boolean; resultados?: string; entregas?: string; proximosPassos?: string; percepcao?: number; por?: string; criadoEm: string }
export type FotoSaude = { mes: string; em: string; porCliente: Record<string, { nota: number | null; cor: Cor | null }> }

export type SaudeCliente = {
  clienteId: string; nome: string; logo?: string
  nota: number | null; cor: Cor | null; corAnterior?: Cor | null
  tendencia: PontoTendencia[]; variacao: number | null
  fee: number; motivo: string; criterios: Criterio[]
  acao?: AcaoSaude // plano de ação = uma tarefa do cliente (saude:acao:{clienteId})
  responsavelConta: string; responsavelEmail?: string
  ultimoNps?: { nota: number; comentario?: string; em: string }
  metas: MetaCliente[]; lancamento: LancamentoMes
  reunioes: ReuniaoCliente[] // as 12 mais recentes, da mais nova para a mais antiga
}

const k = {
  config: 'config:saude',
  metas: (c: string) => `saude:metas:${c}`,
  lanc: (c: string, m: string) => `saude:lanc:${c}:${m}`,
  reunioes: (c: string) => `saude:reunioes:${c}`,
  aprov: (c: string, m: string) => `saude:aprov:${c}:${m}`,
  foto: (m: string) => `saude:mes:${m}`,
  acao: (c: string) => `saude:acao:${c}`,
  aprovReg: (postId: string, desde: string) => `saude:aprovreg:${postId}:${desde}`,
  cor: (c: string) => `saude:cor:${c}`,
}
const UM_ANO = 400 * 86400
export const chavesSaude = k

export async function lerConfigSaude(): Promise<ConfigSaude> {
  return normalizarConfigSaude(await redis.get(k.config).catch(() => null))
}

async function carregar<T>(set: string, prefixo: string): Promise<T[]> {
  const ids = await redis.smembers(set)
  if (!ids.length) return []
  return (await redis.mget<(T | null)[]>(...ids.map(id => `${prefixo}:${id}`))).filter(Boolean) as T[]
}

export const mesAtual = (agora = new Date()) => diaDoInstante(agora.toISOString()).slice(0, 7)
const ultimoDia = (mes: string) => { const [a, m] = mes.split('-').map(Number); return `${mes}-${String(new Date(a, m, 0).getDate()).padStart(2, '0')}` }

/** Quem responde pela conta: o campo do cliente; senão o gestor de projetos; senão o de operação. */
export function responsavelDaConta(c: Cliente): string | undefined {
  const sp = (c as any).squadPapeis || {}
  return ((c as any).responsavelConta || sp.gestor_projetos || sp.gestor_operacao || '').trim().toLowerCase() || undefined
}

/**
 * O painel do mês. `mes` fechado usa o mês inteiro; o mês corrente vai até hoje.
 * Clientes arquivados e projetos internos ficam de fora.
 */
export async function painelSaude(mes: string, agora = new Date()): Promise<{ mes: string; resumo: ReturnType<typeof resumoSaude>; clientes: SaudeCliente[] }> {
  const hoje = diaDoInstante(agora.toISOString())
  const fimDoMes = mes < hoje.slice(0, 7) ? ultimoDia(mes) : hoje
  const [cfg, clientesTodos, tarefas, marcos, usuarios] = await Promise.all([
    lerConfigSaude(),
    carregar<Cliente>('clientes', 'cliente'),
    carregar<Tarefa>('tarefas', 'tarefa'),
    carregar<Marco>('marcos', 'marco'),
    carregar<Usuario>('usuarios', 'usuario'),
  ])
  const { getOperacional } = await import('./operacional')
  const sla = (await getOperacional()).slaAprovacaoHoras
  const clientes = clientesTodos.filter(c => !c.arquivado && (c as any).tipo !== 'interno')
  const nomeDe = (email?: string) => (email ? usuarios.find(u => u.email?.toLowerCase() === email)?.nome || email : '')

  // Metas que vêm dos anúncios (F3): só carrega campanhas e lançamentos se alguém usa.
  const metasDe = new Map<string, MetaCliente[]>()
  await Promise.all(clientes.map(async c => metasDe.set(c.id, (await redis.get<MetaCliente[]>(k.metas(c.id)).catch(() => null)) || [])))
  const usaAnuncios = Array.from(metasDe.values()).some(l => l.some(m => m.fonte === 'anuncios' && m.objetivo))
  const [campanhas, metricas] = usaAnuncios
    ? await Promise.all([carregar<CampanhaAds>('ads_campanhas', 'ads_campanha'), carregar<MetricaAds>('ads_metricas', 'ads_metrica')])
    : [[] as CampanhaAds[], [] as MetricaAds[]]

  const anteriores = mesesAnteriores(mes, 5)
  const fotos = (await Promise.all(anteriores.map(m => redis.get<FotoSaude>(k.foto(m)).catch(() => null)))).filter(Boolean) as FotoSaude[]

  const saida: SaudeCliente[] = await Promise.all(clientes.map(async c => {
    const metas = metasDe.get(c.id) || []
    const [lanc, reunioes, aprov, npsIds, acaoRef] = await Promise.all([
      redis.get<LancamentoMes>(k.lanc(c.id, mes)).catch(() => null),
      redis.get<ReuniaoCliente[]>(k.reunioes(c.id)).catch(() => null),
      redis.lrange<number>(k.aprov(c.id, mes), 0, -1).catch(() => [] as number[]),
      redis.smembers(`cliente:${c.id}:nps`).catch(() => [] as string[]),
      redis.get<{ tarefaId: string }>(k.acao(c.id)).catch(() => null),
    ])
    const nps = npsIds.length ? ((await redis.mget<(NpsResposta | null)[]>(...npsIds.map(i => `nps:${i}`))).filter(Boolean) as NpsResposta[]) : []
    const npsAteOMes = nps.filter(r => diaDoInstante(r.criadoEm) <= fimDoMes)

    const minhasTarefas = tarefas.filter(t => t.clienteId === c.id)
    const entregasPlano = marcos.filter(m => m.clienteId === c.id && m.tipo === 'semana')
      .flatMap(m => (m.subetapas || []).map(s => ({ status: s.status, dataFim: s.dataFim, concluidaEm: s.concluidaEm, ligadaATarefa: s.vinculo?.tipo === 'tarefa' })))
    const lancamento = lanc || {}
    const reunioesMes = (reunioes || []).filter(r => (r.data || '').slice(0, 7) === mes)
    const automaticos = realizadosDosAnuncios(metas, campanhas.filter(x => x.clienteId === c.id), metricas.filter(x => x.clienteId === c.id), mes)
    const realizados = juntarRealizados(lancamento.realizados || [], automaticos)

    const n = notaDaSaude([
      criterioResultado(metas, realizados),
      criterioEntregas(minhasTarefas, entregasPlano, mes, hoje),
      criterioEngajamento(reunioesMes, (aprov || []).map(Number), sla),
      criterioPagamento(lancamento.pagamento, lancamento.pagamentoFonte, !!(c as any).inadimplente),
      criterioNps(npsAteOMes, fimDoMes),
    ], cfg)

    const tendencia = fotos.map(f => ({ mes: f.mes, nota: f.porCliente[c.id]?.nota })).filter((p): p is PontoTendencia => typeof p.nota === 'number')
    const ultimaFoto = fotos[fotos.length - 1]
    const ultimoNps = [...nps].sort((a, b) => b.criadoEm.localeCompare(a.criadoEm))[0]
    const resp = responsavelDaConta(c)
    const acao = acaoRef?.tarefaId ? acaoDaTarefa(tarefas.find(t => t.id === acaoRef.tarefaId) as any) : undefined
    return {
      clienteId: c.id, nome: c.nome, logo: (c as any).logo || undefined,
      nota: n.nota, cor: n.cor, corAnterior: ultimaFoto?.porCliente[c.id]?.cor ?? null,
      tendencia: n.nota != null ? [...tendencia, { mes, nota: n.nota }] : tendencia,
      variacao: variacao(tendencia, n.nota),
      fee: mensalidadeCliente(c as any), motivo: n.motivo, criterios: n.criterios,
      responsavelConta: nomeDe(resp) || 'Sem responsável', responsavelEmail: resp,
      ultimoNps: ultimoNps ? { nota: ultimoNps.score, comentario: ultimoNps.comentario, em: ultimoNps.criadoEm } : undefined,
      metas, lancamento: { ...lancamento, realizados }, ...(acao ? { acao } : {}),
      reunioes: [...(reunioes || [])].sort((a, b) => b.data.localeCompare(a.data) || b.criadoEm.localeCompare(a.criadoEm)).slice(0, 12),
    }
  }))

  const ordenados = ordenarPorRisco(saida)
  return { mes, resumo: resumoSaude(ordenados), clientes: ordenados }
}

/**
 * Foto do mês que terminou (chamada pelo cron de alertas, como o fechamento do financeiro).
 * Idempotente: mês já fotografado não reescreve.
 */
export async function fotografarMesAnterior(agora = new Date()): Promise<string | null> {
  const atual = mesAtual(agora)
  const anterior = mesesAnteriores(atual, 1)[0]
  if (await redis.get(k.foto(anterior)).catch(() => null)) return null
  const p = await painelSaude(anterior, agora)
  const foto: FotoSaude = { mes: anterior, em: agora.toISOString(), porCliente: Object.fromEntries(p.clientes.map(c => [c.clienteId, { nota: c.nota, cor: c.cor }])) }
  await redis.set(k.foto(anterior), foto)
  await redis.sadd('saude:meses', anterior)
  return anterior
}

// ---------------------------------------------------------------- escritas (normalizadas)
const SITUACOES = new Set(['em_dia', 'atrasou', 'nao_pagou'])

const doAnuncio = (m: any) => m?.fonte === 'anuncios' && typeof m?.objetivo === 'string' && !!m.objetivo.trim()

export function normalizarMetas(bruto: unknown): MetaCliente[] {
  if (!Array.isArray(bruto)) return []
  return bruto.slice(0, 3).map((m: any, i) => ({
    id: typeof m?.id === 'string' && m.id.trim() ? m.id.trim().slice(0, 40) : `meta-${i + 1}`,
    nome: String(m?.nome || '').trim().slice(0, 60),
    meta: Math.max(0, Number(m?.meta) || 0),
    fonte: (doAnuncio(m) ? 'anuncios' : 'manual') as MetaCliente['fonte'],
    ...(doAnuncio(m) ? { objetivo: m.objetivo.trim().slice(0, 40) } : {}),
  })).filter(m => m.nome && m.meta > 0)
}

export function normalizarLancamento(bruto: any, anterior: LancamentoMes = {}, por?: string): LancamentoMes {
  const out: LancamentoMes = { ...anterior }
  if ('pagamento' in (bruto || {})) {
    if (SITUACOES.has(bruto.pagamento)) { out.pagamento = bruto.pagamento; out.pagamentoFonte = 'manual' }
    else { delete out.pagamento; delete out.pagamentoFonte }
  }
  if (Array.isArray(bruto?.realizados)) {
    out.realizados = bruto.realizados
      .filter((r: any) => typeof r?.metaId === 'string')
      .map((r: any) => ({ metaId: r.metaId.slice(0, 40), realizado: r.realizado === null || r.realizado === '' ? null : Number(r.realizado), origem: 'manual' as const }))
      .filter((r: RealizadoMeta) => r.realizado === null || Number.isFinite(r.realizado))
  }
  out.atualizadoEm = new Date().toISOString()
  if (por) out.por = por
  return out
}

export async function salvarMetas(clienteId: string, metas: unknown) {
  const lista = normalizarMetas(metas)
  await redis.set(k.metas(clienteId), lista)
  return lista
}

export async function salvarLancamento(clienteId: string, mes: string, corpo: unknown, por?: string) {
  const anterior = (await redis.get<LancamentoMes>(k.lanc(clienteId, mes)).catch(() => null)) || {}
  const novo = normalizarLancamento(corpo, anterior, por)
  await redis.set(k.lanc(clienteId, mes), novo)
  return novo
}

/** Stripe (webhook): grava o pagamento do mês sozinho. Atrasou = pago depois do vencimento. */
export async function registrarPagamentoStripe(clienteId: string, situacao: SituacaoPagamento, quando = new Date()) {
  const mes = mesAtual(quando)
  const anterior = (await redis.get<LancamentoMes>(k.lanc(clienteId, mes)).catch(() => null)) || {}
  if (anterior.pagamentoFonte === 'manual') return // o lançamento manual da equipe vence o automático
  await redis.set(k.lanc(clienteId, mes), { ...anterior, pagamento: situacao, pagamentoFonte: 'stripe', atualizadoEm: quando.toISOString() })
}

// ---------------------------------------------------------------- reuniões com o cliente (F3)
const RE_DIA = /^\d{4}-\d{2}-\d{2}$/
const texto = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 2000) : '') || undefined

/** Reunião com a pauta padrão. Data inválida ou no futuro = hoje; percepção só de 1 a 5. */
export function normalizarReuniao(bruto: any, hoje: string, por?: string, id = `r-${Date.now().toString(36)}`): ReuniaoCliente {
  const p = Math.round(Number(bruto?.percepcao))
  const r: ReuniaoCliente = {
    id,
    data: typeof bruto?.data === 'string' && RE_DIA.test(bruto.data) && bruto.data <= hoje ? bruto.data : hoje,
    presente: bruto?.presente === true || bruto?.presente === 'sim',
    criadoEm: new Date().toISOString(),
  }
  const res = texto(bruto?.resultados), ent = texto(bruto?.entregas), prox = texto(bruto?.proximosPassos)
  if (res) r.resultados = res
  if (ent) r.entregas = ent
  if (prox) r.proximosPassos = prox
  if (p >= 1 && p <= 5) r.percepcao = p
  if (por) r.por = por
  return r
}

export async function registrarReuniao(clienteId: string, bruto: unknown, por?: string) {
  const lista = (await redis.get<ReuniaoCliente[]>(k.reunioes(clienteId)).catch(() => null)) || []
  const nova = normalizarReuniao(bruto, diaDoInstante(new Date().toISOString()), por)
  await redis.set(k.reunioes(clienteId), [...lista, nova].slice(-200))
  return nova
}

export async function excluirReuniao(clienteId: string, id: string) {
  const lista = (await redis.get<ReuniaoCliente[]>(k.reunioes(clienteId)).catch(() => null)) || []
  const resto = lista.filter(r => r.id !== id)
  if (resto.length === lista.length) return false
  await redis.set(k.reunioes(clienteId), resto)
  return true
}

// ---------------------------------------------------------------- tempo de aprovação (F3)
/**
 * Chamado no instante em que o CLIENTE decide (aprova ou pede ajuste), antes de as rotas
 * apagarem `aguardandoDesde`. Cada espera conta uma vez só. Nunca derruba a decisão.
 */
export async function registrarTempoAprovacao(post: { id?: string; clienteId?: string; aguardandoDesde?: string }, agora = new Date()) {
  try {
    if (!post?.id || !post.clienteId || !post.aguardandoDesde) return
    const h = horasDeEspera(post.aguardandoDesde, agora)
    if (h == null) return
    const nova = await redis.set(k.aprovReg(post.id, post.aguardandoDesde), 1, { nx: true, ex: UM_ANO })
    if (!nova) return
    const chave = k.aprov(post.clienteId, mesAtual(agora))
    await redis.rpush(chave, h)
    await redis.expire(chave, UM_ANO)
  } catch { /* segue */ }
}

// ---------------------------------------------------------------- responsável e alerta (F4)
/** Grava (ou limpa, com '') o responsável pela conta no cliente. */
export async function salvarResponsavelConta(clienteId: string, email: string) {
  const c = await redis.get<Cliente>(`cliente:${clienteId}`)
  if (!c) return false
  const limpo = email.trim().toLowerCase()
  const novo: any = { ...c }
  if (limpo) novo.responsavelConta = limpo
  else delete novo.responsavelConta
  await redis.set(`cliente:${clienteId}`, novo)
  return true
}

const ROTULO_COR: Record<Cor, string> = { verde: 'saudável', amarelo: 'em atenção', vermelho: 'em risco' }

/** Texto do aviso quando a cor piora. */
export function textoAlertaCor(c: Pick<SaudeCliente, 'nome' | 'nota' | 'cor' | 'motivo' | 'acao'>, antes: Cor | null | undefined) {
  const titulo = `${c.nome} passou para ${c.cor ? ROTULO_COR[c.cor] : 'sem nota'}`
  const partes = [`Nota ${c.nota}${antes ? ` (antes: ${ROTULO_COR[antes]})` : ''}.`]
  if (c.motivo) partes.push(`Principal motivo: ${c.motivo}.`)
  partes.push(c.acao && c.acao.status !== 'concluido' ? `Plano em andamento: ${c.acao.titulo}.` : 'Ainda sem plano de ação. Abra Saúde dos clientes e registre o que será feito.')
  return { titulo, mensagem: partes.join(' ') }
}

/**
 * Alerta diário (cron de alertas): compara a cor de hoje com a última vista. Piorou = aviso ao
 * responsável pela conta (sem responsável, aos admins). A primeira passada usa a foto do mês
 * anterior como ponto de partida e, sem foto, só grava a cor, para não disparar em todo mundo.
 */
export async function verificarPioraDeCor(agora = new Date()): Promise<number> {
  const { notificar, notificarAdmins } = await import('./notificacoes')
  const p = await painelSaude(mesAtual(agora), agora)
  let avisos = 0
  for (const c of p.clientes) {
    if (!c.cor) continue
    const vista = await redis.get<{ cor: Cor }>(k.cor(c.clienteId)).catch(() => null)
    const antes = vista ? vista.cor : c.corAnterior
    if ((vista || c.corAnterior) && piorou(antes, c.cor)) {
      const { titulo, mensagem } = textoAlertaCor(c, antes)
      if (c.responsavelEmail) await notificar(c.responsavelEmail, 'geral', titulo, mensagem)
      else await notificarAdmins('geral', titulo, mensagem)
      avisos++
    }
    if (vista?.cor !== c.cor) await redis.set(k.cor(c.clienteId), { cor: c.cor, em: agora.toISOString() })
  }
  return avisos
}

/** Uma passada por dia, a partir das 8h de Brasília (o cron de alertas roda várias vezes). */
export async function verificarPioraDeCorDoDia(agora = new Date()): Promise<number> {
  const horaBrasilia = (agora.getUTCHours() + 21) % 24
  if (horaBrasilia < 8) return 0
  const dia = diaDoInstante(agora.toISOString())
  const primeira = await redis.set(`saude:alertaDia:${dia}`, 1, { nx: true, ex: 36 * 3600 })
  if (!primeira) return 0
  return verificarPioraDeCor(agora)
}
