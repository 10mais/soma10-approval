// PONTOS DA PACIENTE — pedido do dono em 22/11/2026 (item 10 da revisão dos
// ajustes da Norah), com as regras aprovadas no mesmo dia ("Sim, com essas
// regras"):
// 1. Pontos trocados por procedimentos do catálogo, que o admin edita.
// 2. 1 ponto a cada R$ 10 investidos em atendimento marcado como Atendido.
// 3. Validade de 12 meses.
// 4. Só atendimento pago gera pontos (pacote, indicação e aniversário depois).
// 5. O resgate é registrado pelo admin ou pela comercial.
// 6. O link da paciente mostra o nome dos procedimentos dela; prontuário,
//    anamnese e valores pagos nunca aparecem.
// 7. A linha do tempo é a jornada da própria paciente.
//
// Os pontos GANHOS saem da Agenda na hora de mostrar e ficam sem registro
// próprio (número derivado gravado dessincroniza — a mesma regra das Metas). Só
// o RESGATE é gravado. Contam os atendimentos a partir do início do programa,
// para o primeiro dia não nascer com saldo de anos de história. Mudar o valor
// do ponto recalcula tudo desde o início (a tela de Configurações avisa).
//
// Vencimento: cada atendimento é um lote que vale até o mesmo dia, N meses
// depois. O resgate gasta primeiro o lote mais antigo ainda válido.
//
// Puro (sem Redis, sem React): as rotas e o teste usam.

import { ehData, diaDoInstante, somarDias } from './datas'

export type ItemCatalogo = { id: string; nome: string; pontos: number }
export type ConfigPontos = {
  ativo: boolean
  reaisPorPonto: number  // R$ investidos para ganhar 1 ponto
  validadeMeses: number
  inicio: string         // YYYY-MM-DD: atendimentos a partir deste dia contam
  catalogo: ItemCatalogo[]
  whatsapp?: string      // só dígitos, para o botão "Falar com a clínica"
  atualizadoEm?: string
  atualizadoPorNome?: string
}
export type ResgatePontos = { id: string; itemId: string; itemNome: string; pontos: number; em: string; porNome?: string; porEmail?: string }
export type AgendamentoPontos = { id: string; status: string; dataInicio: string; valorInvestido?: number; procedimentosRealizados?: string[]; servico?: string }
export type LotePontos = { id: string; dia: string; vence: string; pontos: number; restante: number; procedimentos: string[]; t: number }
export type EventoExtrato =
  | { tipo: 'ganho'; dia: string; t: number; pontos: number; vence: string; procedimentos: string[]; refId: string }
  | { tipo: 'resgate'; dia: string; t: number; pontos: number; item: string; por?: string; refId: string }
  | { tipo: 'vencido'; dia: string; t: number; pontos: number; refId: string }
export type ResumoPontos = {
  saldo: number
  extrato: EventoExtrato[]                   // do mais novo para o mais antigo
  vencendo: { pontos: number; vence: string }[] // lotes com saldo que vencem nos próximos 30 dias
  proximo: { item: ItemCatalogo; faltam: number } | null
  disponiveis: string[]                      // ids do catálogo que o saldo já cobre
}

export const REAIS_POR_PONTO_PADRAO = 10
export const VALIDADE_MESES_PADRAO = 12
const MAX_CATALOGO = 50

const inteiro = (v: unknown, min: number, max: number, padrao: number) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) && n >= min ? Math.min(n, max) : padrao
}

/** Limpa a configuração. Nasce desligada, 1 ponto a cada R$ 10, 12 meses, valendo a partir de hoje. */
export function normalizarConfig(bruto: any, hoje: string): ConfigPontos {
  const catalogo: ItemCatalogo[] = []
  const ids = new Set<string>()
  for (const i of Array.isArray(bruto?.catalogo) ? bruto.catalogo : []) {
    const id = String(i?.id ?? '').trim().slice(0, 120)
    const nome = String(i?.nome ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)
    const pontos = inteiro(i?.pontos, 1, 10_000_000, 0)
    if (!id || !nome || !pontos || ids.has(id)) continue
    ids.add(id)
    catalogo.push({ id, nome, pontos })
    if (catalogo.length >= MAX_CATALOGO) break
  }
  const whatsapp = String(bruto?.whatsapp ?? '').replace(/\D/g, '').slice(0, 15)
  return {
    ativo: !!bruto?.ativo,
    reaisPorPonto: inteiro(bruto?.reaisPorPonto, 1, 100_000, REAIS_POR_PONTO_PADRAO),
    validadeMeses: inteiro(bruto?.validadeMeses, 1, 120, VALIDADE_MESES_PADRAO),
    inicio: ehData(bruto?.inicio) ? bruto.inicio : hoje,
    catalogo,
    ...(whatsapp.length >= 10 ? { whatsapp } : {}),
    ...(bruto?.atualizadoEm ? { atualizadoEm: String(bruto.atualizadoEm).slice(0, 40) } : {}),
    ...(bruto?.atualizadoPorNome ? { atualizadoPorNome: String(bruto.atualizadoPorNome).slice(0, 80) } : {}),
  }
}

/** O mesmo dia N meses depois (31/01 + 1 mês = 28 ou 29/02). */
export function somarMeses(ymd: string, meses: number): string {
  const [a, m, d] = ymd.split('-').map(Number)
  const total = a * 12 + (m - 1) + meses
  const ano = Math.floor(total / 12), mes = total % 12
  const ultimo = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate()
  return `${ano}-${String(mes + 1).padStart(2, '0')}-${String(Math.min(d, ultimo)).padStart(2, '0')}`
}

/** Os lotes que a paciente ganhou: um por atendimento pago, a partir do início do programa. */
export function lotesGanhos(agendamentos: AgendamentoPontos[], config: ConfigPontos): LotePontos[] {
  const saida: LotePontos[] = []
  for (const a of agendamentos || []) {
    if (!a || a.status !== 'atendido') continue
    const valor = Number(a.valorInvestido) || 0
    const dia = diaDoInstante(a.dataInicio)
    if (valor <= 0 || !dia || dia < config.inicio) continue
    const pontos = Math.floor(valor / config.reaisPorPonto)
    if (pontos <= 0) continue
    const procs = (a.procedimentosRealizados || []).map(p => String(p || '').trim()).filter(Boolean)
    saida.push({ id: a.id, dia, vence: somarMeses(dia, config.validadeMeses), pontos, restante: pontos, procedimentos: procs.length ? procs : (a.servico ? [a.servico] : []), t: new Date(a.dataInicio).getTime() })
  }
  return saida.sort((x, y) => x.t - y.t || x.id.localeCompare(y.id))
}

/** Saldo, extrato, o que vence logo e o próximo resgate, no dia `hoje` (Brasília). */
export function resumoPontos(p: { config: ConfigPontos; agendamentos: AgendamentoPontos[]; resgates: ResgatePontos[]; hoje: string }): ResumoPontos {
  const lotes = lotesGanhos(p.agendamentos, p.config)
  const resgates = [...(p.resgates || [])].filter(r => r && r.pontos > 0).sort((x, y) => new Date(x.em).getTime() - new Date(y.em).getTime())
  const extrato: EventoExtrato[] = lotes.map(l => ({ tipo: 'ganho', dia: l.dia, t: l.t, pontos: l.pontos, vence: l.vence, procedimentos: l.procedimentos, refId: l.id }))
  let debito = 0
  for (const r of resgates) {
    const dia = diaDoInstante(r.em)
    let falta = r.pontos
    for (const l of lotes) {
      if (falta <= 0) break
      if (l.dia > dia || l.vence < dia || l.restante <= 0) continue
      const usa = Math.min(falta, l.restante)
      l.restante -= usa
      falta -= usa
    }
    debito += falta // resgate maior que o saldo da época (valor do ponto mudou depois): sai do saldo de hoje
    extrato.push({ tipo: 'resgate', dia, t: new Date(r.em).getTime(), pontos: r.pontos, item: r.itemNome, ...(r.porNome ? { por: r.porNome } : {}), refId: r.id })
  }
  for (const l of lotes) {
    if (l.vence >= p.hoje || l.restante <= 0) continue
    const dia = somarDias(l.vence, 1)
    extrato.push({ tipo: 'vencido', dia, t: new Date(`${dia}T00:00:00-03:00`).getTime(), pontos: l.restante, refId: l.id })
    l.restante = 0
  }
  const validos = lotes.filter(l => l.vence >= p.hoje)
  const saldo = Math.max(0, validos.reduce((s, l) => s + l.restante, 0) - debito)
  const limite = somarDias(p.hoje, 30)
  const porVencimento = new Map<string, number>()
  for (const l of validos) if (l.restante > 0 && l.vence <= limite) porVencimento.set(l.vence, (porVencimento.get(l.vence) || 0) + l.restante)
  const catalogo = [...p.config.catalogo].sort((a, b) => a.pontos - b.pontos || a.nome.localeCompare(b.nome, 'pt'))
  const alvo = catalogo.find(i => i.pontos > saldo)
  return {
    saldo,
    extrato: extrato.sort((a, b) => b.t - a.t),
    vencendo: Array.from(porVencimento.entries()).sort((a, b) => a[0].localeCompare(b[0])).map(([vence, pontos]) => ({ pontos, vence })),
    proximo: alvo ? { item: alvo, faltam: alvo.pontos - saldo } : null,
    disponiveis: catalogo.filter(i => i.pontos <= saldo).map(i => i.id),
  }
}

/** Quem registra o resgate: admin e comercial (regra 5). */
export const podeResgatar = (role?: string) => role === 'admin' || role === 'vendas'

// ── O que a paciente vê pelo link ────────────────────────────────────────────
export type MarcoJornada = { tipo: 'atendimento' | 'resgate'; dia: string; t: number; procedimentos?: string[]; pontos?: number; item?: string }

/**
 * A jornada da paciente: atendimentos (com os procedimentos e os pontos que
 * renderam) e resgates. Valor pago, prontuário e anamnese ficam de fora.
 */
export function jornadaDaPaciente(agendamentos: AgendamentoPontos[], resumo: ResumoPontos, limite = 30): MarcoJornada[] {
  const pontosPorAtendimento = new Map(resumo.extrato.filter(e => e.tipo === 'ganho').map(e => [e.refId, e.pontos]))
  const atendimentos: MarcoJornada[] = (agendamentos || [])
    .filter(a => a && a.status === 'atendido' && diaDoInstante(a.dataInicio))
    .map(a => {
      const procs = (a.procedimentosRealizados || []).map(p => String(p || '').trim()).filter(Boolean)
      const pontos = pontosPorAtendimento.get(a.id)
      return { tipo: 'atendimento' as const, dia: diaDoInstante(a.dataInicio), t: new Date(a.dataInicio).getTime(), procedimentos: procs.length ? procs : (a.servico ? [a.servico] : []), ...(pontos ? { pontos } : {}) }
    })
  const resgates: MarcoJornada[] = resumo.extrato.filter(e => e.tipo === 'resgate')
    .map(e => ({ tipo: 'resgate' as const, dia: e.dia, t: e.t, pontos: e.pontos, item: (e as any).item }))
  return [...atendimentos, ...resgates].sort((a, b) => b.t - a.t).slice(0, limite)
}

/** A próxima consulta marcada (agendada ou confirmada) depois de agora. */
export function proximaConsulta(agendamentos: { status: string; dataInicio: string; servico?: string }[], agoraMs: number): { dataInicio: string; servico?: string } | null {
  const futuras = (agendamentos || [])
    .filter(a => a && (a.status === 'agendado' || a.status === 'confirmado') && new Date(a.dataInicio).getTime() > agoraMs)
    .sort((a, b) => new Date(a.dataInicio).getTime() - new Date(b.dataInicio).getTime())
  return futuras[0] ? { dataInicio: futuras[0].dataInicio, ...(futuras[0].servico ? { servico: futuras[0].servico } : {}) } : null
}

/** Só o primeiro nome: o link pode ser encaminhado. */
export const primeiroNome = (nome?: string) => String(nome || '').trim().split(/\s+/)[0] || ''
