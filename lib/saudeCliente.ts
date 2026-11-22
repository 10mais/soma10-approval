// SAÚDE DO CLIENTE (Mudança 4, dono 22/11/2026: "a avaliação de cada cliente é subjetiva...
// um painel de Customer Success que mostre, mês a mês, a saúde de cada cliente com critérios
// objetivos, e que avise antes de o cliente pedir para sair"). Plano completo em
// docs/redesenho-agency/PLANO-MUDANCA-4-SAUDE.md (decisões aprovadas em 22/11).
//
// Só contas puras aqui: cada critério vale 0-100 (ou null = sem dado), a nota é a média
// ponderada dos critérios COM dado (o peso de quem está sem dado se divide entre os outros),
// o semáforo sai dos cortes configuráveis e o "motivo" é o critério que mais puxou para baixo.
// Quem busca os dados e grava é lib/saudeDados.

import { ehData, diaDoInstante } from './datas'

export type ChaveCriterio = 'resultado' | 'entregas' | 'engajamento' | 'pagamento' | 'nps'
export type Cor = 'verde' | 'amarelo' | 'vermelho'
export type Origem = 'automatico' | 'manual' | 'sem_dado'

export const CRITERIOS: { chave: ChaveCriterio; nome: string }[] = [
  { chave: 'resultado', nome: 'Resultado × meta' },
  { chave: 'entregas', nome: 'Entregas no prazo' },
  { chave: 'engajamento', nome: 'Engajamento do cliente' },
  { chave: 'pagamento', nome: 'Pagamento em dia' },
  { chave: 'nps', nome: 'NPS' },
]
export const nomeCriterio = (c: ChaveCriterio) => CRITERIOS.find(x => x.chave === c)!.nome

// ---------------------------------------------------------------- configuração
export type ConfigSaude = { pesos: Record<ChaveCriterio, number>; verdeMin: number; amareloMin: number }
export const CONFIG_SAUDE_PADRAO: ConfigSaude = {
  pesos: { resultado: 30, entregas: 25, engajamento: 20, pagamento: 15, nps: 10 },
  verdeMin: 75, amareloMin: 50,
}

export function normalizarConfigSaude(bruto: unknown): ConfigSaude {
  const b = (bruto && typeof bruto === 'object' ? bruto : {}) as any
  const pesos = { ...CONFIG_SAUDE_PADRAO.pesos }
  for (const { chave } of CRITERIOS) {
    const n = Math.round(Number(b?.pesos?.[chave]))
    if (Number.isFinite(n) && b?.pesos?.[chave] !== '' && b?.pesos?.[chave] != null) pesos[chave] = Math.min(100, Math.max(0, n))
  }
  if (Object.values(pesos).every(p => p === 0)) Object.assign(pesos, CONFIG_SAUDE_PADRAO.pesos) // tudo zero não mede nada
  const n = (v: unknown, padrao: number) => { const x = Math.round(Number(v)); return Number.isFinite(x) && v !== '' && v != null ? Math.min(100, Math.max(0, x)) : padrao }
  let verdeMin = n(b.verdeMin, CONFIG_SAUDE_PADRAO.verdeMin)
  let amareloMin = n(b.amareloMin, CONFIG_SAUDE_PADRAO.amareloMin)
  if (amareloMin >= verdeMin) { verdeMin = CONFIG_SAUDE_PADRAO.verdeMin; amareloMin = CONFIG_SAUDE_PADRAO.amareloMin }
  return { pesos, verdeMin, amareloMin }
}

export const corDaNota = (nota: number, cfg: ConfigSaude = CONFIG_SAUDE_PADRAO): Cor => (nota >= cfg.verdeMin ? 'verde' : nota >= cfg.amareloMin ? 'amarelo' : 'vermelho')

// ---------------------------------------------------------------- nota
export type ValorCriterio = { chave: ChaveCriterio; valor: number | null; origem: Origem; detalhe: string }
export type Criterio = ValorCriterio & { nome: string; peso: number }
export type Nota = { nota: number | null; cor: Cor | null; motivo: string; criterios: Criterio[] }

const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)))

/** Nota do mês: média ponderada dos critérios com dado. Sem nenhum dado = sem nota. */
export function notaDaSaude(valores: ValorCriterio[], cfg: ConfigSaude = CONFIG_SAUDE_PADRAO): Nota {
  const criterios: Criterio[] = CRITERIOS.map(({ chave, nome }) => {
    const v = valores.find(x => x.chave === chave)
    const valor = v && v.valor != null && Number.isFinite(v.valor) ? clamp(v.valor) : null
    return { chave, nome, peso: cfg.pesos[chave], valor, origem: valor == null ? 'sem_dado' : v!.origem, detalhe: v?.detalhe || 'Sem dado' }
  })
  const comDado = criterios.filter(c => c.valor != null && c.peso > 0)
  const somaPesos = comDado.reduce((s, c) => s + c.peso, 0)
  if (!somaPesos) return { nota: null, cor: null, motivo: 'Ainda sem dados para calcular', criterios }
  const nota = clamp(comDado.reduce((s, c) => s + c.valor! * c.peso, 0) / somaPesos)
  const pior = [...comDado].sort((a, b) => a.valor! - b.valor! || b.peso - a.peso)[0]
  return { nota, cor: corDaNota(nota, cfg), motivo: `${pior.nome}: ${pior.valor}%`, criterios }
}

// ---------------------------------------------------------------- critérios (dados -> 0-100)
const mesDe = (ymd: string) => ymd.slice(0, 7)
const ultimoDiaDoMes = (mes: string) => { const [a, m] = mes.split('-').map(Number); return `${mes}-${String(new Date(a, m, 0).getDate()).padStart(2, '0')}` }

export type TarefaSaude = { status?: string; prazo?: string; concluidoEm?: string; marcoId?: string; subetapaId?: string }
export type EntregaPlanoSaude = { status?: string; dataFim?: string; concluidaEm?: string; ligadaATarefa?: boolean }

/**
 * Entregas no prazo do mês: das tarefas e entregas do plano cujo prazo caiu no mês (e já
 * passou), quantas foram concluídas até o prazo. Entrega do plano ligada a tarefa não conta
 * duas vezes (a tarefa já conta). Descartada fica de fora. Nada venceu no mês = sem dado.
 */
export function criterioEntregas(tarefas: TarefaSaude[], entregasPlano: EntregaPlanoSaude[], mes: string, hoje: string): ValorCriterio {
  const limite = mes < mesDe(hoje) ? ultimoDiaDoMes(mes) : hoje
  let vencidas = 0, noPrazo = 0
  for (const t of tarefas) {
    if (t.status === 'descartado') continue
    const prazo = diaDoInstante(t.prazo)
    if (!ehData(prazo) || mesDe(prazo) !== mes || prazo > limite) continue
    vencidas++
    const fim = diaDoInstante(t.concluidoEm)
    if (t.status === 'concluido' && (!ehData(fim) || fim <= prazo)) noPrazo++
  }
  for (const e of entregasPlano) {
    if (e.ligadaATarefa || !ehData(e.dataFim) || mesDe(e.dataFim!) !== mes || e.dataFim! > limite) continue
    vencidas++
    if (e.status === 'concluido' && (!ehData(e.concluidaEm) || e.concluidaEm! <= e.dataFim!)) noPrazo++
  }
  if (!vencidas) return { chave: 'entregas', valor: null, origem: 'sem_dado', detalhe: 'Nenhuma entrega venceu no mês' }
  return { chave: 'entregas', valor: (noPrazo / vencidas) * 100, origem: 'automatico', detalhe: `${noPrazo} de ${vencidas} ${vencidas === 1 ? 'entrega' : 'entregas'} no prazo` }
}

export type NpsSaude = { score: number; comentario?: string; criadoEm: string }
export const VALIDADE_NPS_DIAS = 120

/** NPS: a nota mais recente (0-10) × 10, se respondida nos últimos 4 meses. */
export function criterioNps(respostas: NpsSaude[], hoje: string): ValorCriterio {
  const ult = [...respostas].filter(r => r.criadoEm).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm))[0]
  if (!ult) return { chave: 'nps', valor: null, origem: 'sem_dado', detalhe: 'Ainda não respondeu' }
  const dias = Math.round((new Date(hoje + 'T12:00').getTime() - new Date(ult.criadoEm).getTime()) / 86400000)
  if (dias > VALIDADE_NPS_DIAS) return { chave: 'nps', valor: null, origem: 'sem_dado', detalhe: `Última resposta há ${dias} dias (nota ${ult.score})` }
  return { chave: 'nps', valor: ult.score * 10, origem: 'automatico', detalhe: `Nota ${ult.score}${ult.comentario ? ` · "${ult.comentario.slice(0, 60)}"` : ''}` }
}

export type SituacaoPagamento = 'em_dia' | 'atrasou' | 'nao_pagou'
export const VALOR_PAGAMENTO: Record<SituacaoPagamento, number> = { em_dia: 100, atrasou: 50, nao_pagou: 0 }
const ROTULO_PAGAMENTO: Record<SituacaoPagamento, string> = { em_dia: 'Pagou em dia', atrasou: 'Pagou com atraso', nao_pagou: 'Não pagou' }

/**
 * Pagamento do mês. Marcado (à mão ou pelo Stripe) vale o marcado; sem marcação conta como em
 * dia, a não ser que o cliente esteja inadimplente (decisão 3 do plano, 22/11).
 */
export function criterioPagamento(marcado: SituacaoPagamento | undefined, fonte: 'manual' | 'stripe' | undefined, inadimplente: boolean): ValorCriterio {
  if (marcado) return { chave: 'pagamento', valor: VALOR_PAGAMENTO[marcado], origem: fonte === 'stripe' ? 'automatico' : 'manual', detalhe: `${ROTULO_PAGAMENTO[marcado]}${fonte === 'stripe' ? ' (Stripe)' : ''}` }
  if (inadimplente) return { chave: 'pagamento', valor: 0, origem: 'automatico', detalhe: 'Marcado como inadimplente' }
  return { chave: 'pagamento', valor: 100, origem: 'automatico', detalhe: 'Sem marcação no mês: conta como em dia' }
}

export type MetaCliente = { id: string; nome: string; meta: number; fonte: 'manual' | 'anuncios'; objetivo?: string } // objetivo = chave de lib/metricasAds (fonte anuncios)
export type RealizadoMeta = { metaId: string; realizado: number | null; origem: 'manual' | 'automatico' }

/**
 * Meta que vem dos anúncios (F3): soma o resultado das campanhas do cliente com aquele objetivo,
 * só no nível de campanha (público e anúncio repetiriam o mesmo número) e pelo mês de início do
 * lançamento. Reconhecimento conta alcance. Sem lançamento no mês = sem número (não vira zero).
 */
export function realizadosDosAnuncios(
  metas: MetaCliente[],
  campanhas: { id: string; objetivo?: string; excluidoEm?: string }[],
  metricas: { campanhaId: string; nivel?: string; data?: string; resultados?: number; alcance?: number; excluidoEm?: string }[],
  mes: string,
): RealizadoMeta[] {
  const out: RealizadoMeta[] = []
  for (const m of metas) {
    if (m.fonte !== 'anuncios' || !m.objetivo) continue
    const ids = new Set(campanhas.filter(c => !c.excluidoEm && c.objetivo === m.objetivo).map(c => c.id))
    const doMes = metricas.filter(x => !x.excluidoEm && ids.has(x.campanhaId) && (x.nivel || 'campanha') === 'campanha' && (x.data || '').slice(0, 7) === mes)
    if (!doMes.length) continue
    const campo = m.objetivo === 'reconhecimento' ? 'alcance' : 'resultados'
    out.push({ metaId: m.id, realizado: doMes.reduce((s, x) => s + (Number(x[campo]) || 0), 0), origem: 'automatico' })
  }
  return out
}

/** Junta o lançado à mão com o que veio dos anúncios: meta dos anúncios usa o automático quando há. */
export function juntarRealizados(manuais: RealizadoMeta[], automaticos: RealizadoMeta[]): RealizadoMeta[] {
  const auto = new Map(automaticos.map(a => [a.metaId, a]))
  return [...manuais.filter(m => !auto.has(m.metaId)), ...automaticos]
}

/** Horas que o cliente levou para decidir (aprovar ou pedir ajuste), com uma casa. Inválido = null. */
export function horasDeEspera(desde: string | undefined, agora: Date = new Date()): number | null {
  const t = desde ? new Date(desde).getTime() : NaN
  if (!Number.isFinite(t)) return null
  const h = (agora.getTime() - t) / 3600000
  return h >= 0 && h < 24 * 120 ? Math.round(h * 10) / 10 : null
}

/** Resultado × meta: média de realizado ÷ meta (cada uma limitada a 100%) das metas com número no mês. */
export function criterioResultado(metas: MetaCliente[], realizados: RealizadoMeta[]): ValorCriterio {
  const partes = metas
    .filter(m => m.meta > 0)
    .map(m => ({ m, r: realizados.find(x => x.metaId === m.id) }))
    .filter(x => x.r && x.r.realizado != null && Number.isFinite(x.r.realizado))
  if (!metas.length) return { chave: 'resultado', valor: null, origem: 'sem_dado', detalhe: 'Sem meta cadastrada' }
  if (!partes.length) return { chave: 'resultado', valor: null, origem: 'sem_dado', detalhe: 'Meta sem número lançado no mês' }
  const pct = partes.map(x => Math.min(100, (x.r!.realizado! / x.m.meta) * 100))
  const auto = partes.every(x => x.r!.origem === 'automatico')
  const detalhe = partes.map(x => `${x.m.nome}: ${fmt(x.r!.realizado!)} de ${fmt(x.m.meta)}`).join(' · ')
  return { chave: 'resultado', valor: pct.reduce((s, v) => s + v, 0) / pct.length, origem: auto ? 'automatico' : 'manual', detalhe }
}
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ','))

/**
 * Engajamento: metade presença do cliente nas reuniões do mês, metade velocidade de aprovação
 * (média até o SLA = 100; o dobro do SLA ou mais = 0; linear no meio). Só um dos dois = vale ele.
 */
export function criterioEngajamento(reunioes: { presente: boolean }[], temposAprovacaoHoras: number[], slaHoras: number): ValorCriterio {
  const partes: number[] = []
  const textos: string[] = []
  if (reunioes.length) {
    const pres = reunioes.filter(r => r.presente).length
    partes.push((pres / reunioes.length) * 100)
    textos.push(`presente em ${pres} de ${reunioes.length} ${reunioes.length === 1 ? 'reunião' : 'reuniões'}`)
  }
  const tempos = temposAprovacaoHoras.filter(h => Number.isFinite(h) && h >= 0)
  if (tempos.length) {
    const media = tempos.reduce((s, h) => s + h, 0) / tempos.length
    const sla = Math.max(1, slaHoras)
    partes.push(media <= sla ? 100 : media >= 2 * sla ? 0 : (1 - (media - sla) / sla) * 100)
    textos.push(`aprova em ${media < 1 ? 'menos de 1 h' : `${Math.round(media)} h`} em média`)
  }
  if (!partes.length) return { chave: 'engajamento', valor: null, origem: 'sem_dado', detalhe: 'Sem reunião nem aprovação no mês' }
  const t = textos.join(', ')
  return { chave: 'engajamento', valor: partes.reduce((s, v) => s + v, 0) / partes.length, origem: 'automatico', detalhe: t.charAt(0).toUpperCase() + t.slice(1) }
}

// ---------------------------------------------------------------- painel
export type PontoTendencia = { mes: string; nota: number }
export type LinhaSaude = { clienteId: string; nota: number | null; cor: Cor | null; fee: number }

/** Os números do topo: quantos em cada cor, MRR total e MRR em risco (amarelo + vermelho). */
export function resumoSaude(linhas: LinhaSaude[]) {
  const r = { verde: 0, amarelo: 0, vermelho: 0, semNota: 0, mrrTotal: 0, mrrEmRisco: 0 }
  for (const l of linhas) {
    r.mrrTotal += l.fee
    if (!l.cor) { r.semNota++; continue }
    r[l.cor]++
    if (l.cor !== 'verde') r.mrrEmRisco += l.fee
  }
  return r
}

const ORDEM_COR: Record<Cor, number> = { vermelho: 0, amarelo: 1, verde: 2 }
/** Vermelho primeiro, depois amarelo, depois verde; na mesma cor, menor nota primeiro; sem nota no fim. */
export function ordenarPorRisco<T extends LinhaSaude & { nome?: string }>(linhas: T[]): T[] {
  return [...linhas].sort((a, b) => {
    if (!a.cor || !b.cor) return a.cor ? -1 : b.cor ? 1 : (a.nome || '').localeCompare(b.nome || '')
    return ORDEM_COR[a.cor] - ORDEM_COR[b.cor] || (a.nota! - b.nota!) || b.fee - a.fee
  })
}

/** Variação em pontos contra o mês anterior da tendência (para a seta). */
export function variacao(tendencia: PontoTendencia[], notaAtual: number | null): number | null {
  if (notaAtual == null || !tendencia.length) return null
  const anterior = [...tendencia].sort((a, b) => a.mes.localeCompare(b.mes)).filter(p => p.nota != null).slice(-1)[0]
  return anterior ? notaAtual - anterior.nota : null
}

/** Os N meses anteriores a `mes` (do mais antigo ao mais novo), para buscar as fotos gravadas. */
export function mesesAnteriores(mes: string, n: number): string[] {
  const [a, m] = mes.split('-').map(Number)
  const out: string[] = []
  for (let i = n; i >= 1; i--) { const d = new Date(a, m - 1 - i, 1); out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`) }
  return out
}

// ---------------------------------------------------------------- plano de ação
// A ação do plano de saúde é uma TAREFA do cliente (decisão 7 do plano, 22/11): aparece no
// quadro, ganha aviso de prazo e conta nas vagas. O painel só lê o estado dela.
export const PREFIXO_ACAO = 'Plano de saúde: '
export type AcaoSaude = { id: string; titulo: string; responsavel: string; responsavelEmail?: string; prazo: string; status: 'a_fazer' | 'em_andamento' | 'concluido' }

export function acaoDaTarefa(t: { id: string; titulo?: string; status?: string; responsavelNome?: string; responsavelEmail?: string; prazo?: string } | null | undefined): AcaoSaude | undefined {
  if (!t || t.status === 'descartado') return undefined
  const titulo = (t.titulo || '').startsWith(PREFIXO_ACAO) ? (t.titulo || '').slice(PREFIXO_ACAO.length) : (t.titulo || '')
  const status: AcaoSaude['status'] = t.status === 'concluido' ? 'concluido' : t.status === 'a_fazer' ? 'a_fazer' : 'em_andamento'
  return { id: t.id, titulo, responsavel: t.responsavelNome || t.responsavelEmail || 'Sem responsável', responsavelEmail: t.responsavelEmail, prazo: diaDoInstante(t.prazo), status }
}

/** Mudou para pior (verde→amarelo, qualquer→vermelho)? É o gatilho do alerta (F4). */
export function piorou(antes: Cor | null | undefined, agora: Cor | null): boolean {
  if (!agora || agora === 'verde') return false
  if (!antes) return true
  return ORDEM_COR[agora] < ORDEM_COR[antes]
}
