// SEU DIA — pedido do dono em 22/11/2026 (item 8 da revisão dos ajustes da
// Norah: "o que é prioridade no dia, o que fazer hoje, ideias do dia"). Desenho
// aprovado pelo protótipo do Lovable ("Sim, construir o 8"): três blocos no topo
// do Painel da clínica (e numa aba própria para o Comercial, que não tem Painel):
//   - Prioridade do dia: até 3 itens escritos pela pessoa.
//   - Fazer hoje: o que o sistema já sabe que é da pessoa hoje + itens livres.
//   - Ideias: anotação de uma linha, guardada até virar tarefa ou ser arquivada.
// O que ficou aberto num dia volta no seguinte como "Ficou de ontem" e só entra
// na lista quando a pessoa traz.
//
// Regras:
// - O DIA é o de Brasília (lib/datas.diaDoInstante): a rota roda em UTC.
// - Marcar um item automático vale só para o dia da pessoa: a consulta, a
//   tarefa e a oportunidade continuam como estão lá. No dia seguinte, o que
//   ainda estiver aberto lá aparece de novo.
// - Confirmação de consulta (hoje e amanhã, ainda "agendado") vai para quem é
//   Comercial; numa clínica sem Comercial, para o admin.
// - Cada pessoa edita só o próprio dia; o admin olha o dos outros, só leitura.
//
// Puro (sem Redis, sem React): a rota /api/seu-dia carrega e chama, a tela usa
// as operações, o teste cobre.

import { ehData, diaDoInstante, somarDias } from './datas'
import { quandoDoPrazo, STATUS_ABERTOS, type TarefaParaBarra } from './proximasTarefas'

export const MAX_PRIORIDADES = 3
const MAX_ITENS = 50
const MAX_SOBRAS = 30
const MAX_IDEIAS = 50
const MAX_FEITOS_AUTO = 300
const MAX_TEXTO = 300
const MAX_POR_ORIGEM = 15

export type ItemDia = { id: string; texto: string; feito?: boolean; dia?: string }
export type IdeiaDia = { id: string; texto: string; criadoEm?: string }
export type EstadoDia = {
  dia: string            // YYYY-MM-DD (Brasília) do dia guardado
  prioridades: ItemDia[] // até 3
  itens: ItemDia[]       // itens livres do dia
  feitosAuto: string[]   // ids dos itens automáticos marcados neste dia
  sobras: ItemDia[]      // "Ficou de ontem": o que ficou aberto nos dias anteriores
  ideias: IdeiaDia[]
  atualizadoEm?: string
}

const texto = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXTO)
const idValido = (v: unknown) => { const s = String(v ?? '').trim(); return s && s.length <= 120 ? s : '' }
const chaveTexto = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

function listaItens(bruta: unknown, max: number): ItemDia[] {
  if (!Array.isArray(bruta)) return []
  const saida: ItemDia[] = []
  const vistos = new Set<string>()
  for (const x of bruta as any[]) {
    const id = idValido(x?.id), t = texto(x?.texto)
    if (!id || !t || vistos.has(id)) continue
    vistos.add(id)
    saida.push({ id, texto: t, ...(x?.feito ? { feito: true } : {}), ...(ehData(x?.dia) ? { dia: x.dia } : {}) })
    if (saida.length >= max) break
  }
  return saida
}

export const estadoVazio = (hoje: string): EstadoDia => ({ dia: hoje, prioridades: [], itens: [], feitosAuto: [], sobras: [], ideias: [] })

/** Limpa o que veio do banco ou da tela. Dia no futuro (relógio adiantado) vira hoje. */
export function normalizarDia(bruto: any, hoje: string): EstadoDia {
  const dia = ehData(bruto?.dia) && bruto.dia <= hoje ? bruto.dia : hoje
  const ideias: IdeiaDia[] = []
  const vistas = new Set<string>()
  for (const x of Array.isArray(bruto?.ideias) ? bruto.ideias : []) {
    const id = idValido(x?.id), t = texto(x?.texto)
    if (!id || !t || vistas.has(id)) continue
    vistas.add(id)
    ideias.push({ id, texto: t, ...(x?.criadoEm ? { criadoEm: String(x.criadoEm).slice(0, 40) } : {}) })
    if (ideias.length >= MAX_IDEIAS) break
  }
  const feitosAuto = Array.from(new Set((Array.isArray(bruto?.feitosAuto) ? bruto.feitosAuto : []).map(idValido).filter(Boolean))).slice(0, MAX_FEITOS_AUTO) as string[]
  return {
    dia,
    prioridades: listaItens(bruto?.prioridades, MAX_PRIORIDADES),
    itens: listaItens(bruto?.itens, MAX_ITENS),
    feitosAuto,
    sobras: listaItens(bruto?.sobras, MAX_SOBRAS),
    ideias,
    ...(bruto?.atualizadoEm ? { atualizadoEm: String(bruto.atualizadoEm).slice(0, 40) } : {}),
  }
}

/** Virada do dia: o que ficou aberto vira "Ficou de ontem"; prioridades, itens e checks recomeçam; ideias ficam. */
export function virarDia(estado: EstadoDia, hoje: string): EstadoDia {
  if (estado.dia >= hoje) return estado
  const abertos = [...estado.prioridades, ...estado.itens]
    .filter(i => !i.feito)
    .map(i => ({ id: i.id, texto: i.texto, dia: i.dia || estado.dia }))
  const vistos = new Set<string>()
  const sobras: ItemDia[] = []
  for (const i of [...estado.sobras, ...abertos]) {
    const k = chaveTexto(i.texto)
    if (vistos.has(k)) continue
    vistos.add(k)
    sobras.push({ id: i.id, texto: i.texto, ...(i.dia ? { dia: i.dia } : {}) })
  }
  return { dia: hoje, prioridades: [], itens: [], feitosAuto: [], sobras: sobras.slice(-MAX_SOBRAS), ideias: estado.ideias }
}

/** "Ficou de ontem" quando tudo veio de ontem; senão, "de dias anteriores". */
export const sobrasSaoDeOntem = (estado: EstadoDia, hoje: string): boolean => {
  const ontem = somarDias(hoje, -1)
  return estado.sobras.every(s => (s.dia || ontem) === ontem)
}

// ── Operações da tela (cada uma devolve um estado novo) ──────────────────────
export function trazerSobras(e: EstadoDia): EstadoDia {
  if (!e.sobras.length) return e
  const ids = new Set(e.itens.map(i => i.id))
  const trazidas = e.sobras.filter(s => !ids.has(s.id)).map(s => ({ id: s.id, texto: s.texto, ...(s.dia ? { dia: s.dia } : {}) }))
  return { ...e, itens: [...trazidas, ...e.itens].slice(0, MAX_ITENS), sobras: [] }
}

export function adicionarPrioridade(e: EstadoDia, id: string, t: string): EstadoDia {
  const limpo = texto(t)
  if (!limpo || e.prioridades.length >= MAX_PRIORIDADES) return e
  return { ...e, prioridades: [...e.prioridades, { id, texto: limpo, dia: e.dia }] }
}

export function adicionarItem(e: EstadoDia, id: string, t: string): EstadoDia {
  const limpo = texto(t)
  if (!limpo || e.itens.length >= MAX_ITENS) return e
  return { ...e, itens: [{ id, texto: limpo, dia: e.dia }, ...e.itens] }
}

export function alternarItem(e: EstadoDia, lista: 'prioridades' | 'itens', id: string): EstadoDia {
  return { ...e, [lista]: e[lista].map(i => (i.id === id ? { ...i, feito: !i.feito } : i)) }
}

export function removerItem(e: EstadoDia, lista: 'prioridades' | 'itens', id: string): EstadoDia {
  return { ...e, [lista]: e[lista].filter(i => i.id !== id) }
}

export function alternarAuto(e: EstadoDia, id: string): EstadoDia {
  return { ...e, feitosAuto: e.feitosAuto.includes(id) ? e.feitosAuto.filter(x => x !== id) : [...e.feitosAuto, id].slice(-MAX_FEITOS_AUTO) }
}

export function adicionarIdeia(e: EstadoDia, id: string, t: string, agoraIso: string): EstadoDia {
  const limpo = texto(t)
  if (!limpo) return e
  return { ...e, ideias: [{ id, texto: limpo, criadoEm: agoraIso }, ...e.ideias].slice(0, MAX_IDEIAS) }
}

export const removerIdeia = (e: EstadoDia, id: string): EstadoDia => ({ ...e, ideias: e.ideias.filter(i => i.id !== id) })

/** Feito vai para o fim; a ordem entre os abertos (e entre os feitos) se mantém. */
export const feitosPorUltimo = <T extends { feito?: boolean }>(l: T[]): T[] => [...l.filter(x => !x.feito), ...l.filter(x => x.feito)]

// ── O que entra sozinho em "Fazer hoje" ──────────────────────────────────────
export type OrigemAuto = 'agenda' | 'confirmacao' | 'tarefa' | 'funil'
export type ItemAuto = {
  id: string; origem: OrigemAuto; refId: string
  hora?: string      // ISO da consulta
  amanha?: boolean   // confirmação de consulta de amanhã
  paciente?: string; servico?: string
  titulo?: string    // tarefa, oportunidade ou toque da cadência
  contexto?: string  // oportunidade do toque da cadência
  contatoId?: string
  atrasado?: boolean
}
export type PessoaDia = { email: string; nome?: string; role?: string }
export type AgendamentoDia = { id: string; status: string; dataInicio: string; pacienteNome?: string; servico?: string; profissionalEmail?: string; contatoId?: string }
export type NegocioDia = {
  id: string; titulo?: string; status?: string; dono?: string; contatoId?: string; proximoFollowUp?: string
  agendamentos?: { id?: string; quando?: string; titulo?: string; feito?: boolean }[]
}

export function recebeConfirmacoes(pessoa: PessoaDia, equipe: { role?: string }[]): boolean {
  if (pessoa.role === 'vendas') return true
  return pessoa.role === 'admin' && !(equipe || []).some(u => u?.role === 'vendas')
}

const instante = (iso?: string) => { const n = iso ? new Date(iso).getTime() : NaN; return Number.isFinite(n) ? n : Infinity }

export function itensAutomaticos(p: {
  pessoa: PessoaDia; equipe: { role?: string }[]; agendamentos: AgendamentoDia[]; tarefas: TarefaParaBarra[]; negocios: NegocioDia[]; hoje: string
}): ItemAuto[] {
  const eu = String(p.pessoa.email || '').trim().toLowerCase()
  if (!eu || !ehData(p.hoje)) return []
  const amanha = somarDias(p.hoje, 1)
  const porHora = (a: AgendamentoDia, b: AgendamentoDia) => instante(a.dataInicio) - instante(b.dataInicio)

  // 1. As consultas da pessoa hoje que ainda vão acontecer (agendado ou confirmado).
  const consultas: ItemAuto[] = (p.agendamentos || [])
    .filter(a => a && String(a.profissionalEmail || '').trim().toLowerCase() === eu && (a.status === 'agendado' || a.status === 'confirmado') && diaDoInstante(a.dataInicio) === p.hoje)
    .sort(porHora).slice(0, MAX_POR_ORIGEM)
    .map(a => ({ id: 'ag:' + a.id, origem: 'agenda' as const, refId: a.id, hora: a.dataInicio, paciente: a.pacienteNome || '', ...(a.servico ? { servico: a.servico } : {}), ...(a.contatoId ? { contatoId: a.contatoId } : {}) }))

  // 2. Confirmações: consultas de hoje e amanhã ainda "agendado".
  const confirmacoes: ItemAuto[] = recebeConfirmacoes(p.pessoa, p.equipe)
    ? (p.agendamentos || [])
      .filter(a => a && a.status === 'agendado' && [p.hoje, amanha].includes(diaDoInstante(a.dataInicio)))
      .sort(porHora).slice(0, MAX_POR_ORIGEM)
      .map(a => ({ id: 'conf:' + a.id, origem: 'confirmacao' as const, refId: a.id, hora: a.dataInicio, paciente: a.pacienteNome || '', ...(diaDoInstante(a.dataInicio) === amanha ? { amanha: true } : {}), ...(a.contatoId ? { contatoId: a.contatoId } : {}) }))
    : []

  // 3. Tarefas abertas da pessoa que vencem hoje ou já venceram (mesma regra da barra "Próximas tarefas").
  const tarefas: ItemAuto[] = (p.tarefas || [])
    .filter(t => t && !t.excluidoEm && STATUS_ABERTOS.includes(t.status || '') && String(t.responsavelEmail || '').trim().toLowerCase() === eu)
    .map(t => ({ t, q: quandoDoPrazo(t.prazo, p.hoje) }))
    .filter(x => x.q === 'atrasada' || x.q === 'hoje')
    .sort((a, b) => (a.q === b.q ? 0 : a.q === 'atrasada' ? -1 : 1) || instante(a.t.prazo) - instante(b.t.prazo))
    .slice(0, MAX_POR_ORIGEM)
    .map(({ t, q }) => ({ id: 'tar:' + t.id, origem: 'tarefa' as const, refId: t.id, titulo: (t.titulo || '').trim(), ...(q === 'atrasada' ? { atrasado: true } : {}) }))

  // 4. Funil: o próximo contato e os toques da cadência das oportunidades abertas da pessoa.
  const funil: ItemAuto[] = []
  for (const n of p.negocios || []) {
    if (!n || n.status !== 'aberto' || String(n.dono || '').trim().toLowerCase() !== eu) continue
    const contato = n.contatoId ? { contatoId: n.contatoId } : {}
    const dia = diaDoInstante(n.proximoFollowUp)
    if (dia && dia <= p.hoje) funil.push({ id: 'neg:' + n.id, origem: 'funil', refId: n.id, titulo: n.titulo || '', ...contato, ...(dia < p.hoje ? { atrasado: true } : {}) })
    for (const c of n.agendamentos || []) {
      if (!c || c.feito || !ehData(c.quando) || c.quando! > p.hoje) continue
      funil.push({ id: `cad:${n.id}:${c.id || c.quando}`, origem: 'funil', refId: n.id, titulo: c.titulo || '', contexto: n.titulo || '', ...contato, ...(c.quando! < p.hoje ? { atrasado: true } : {}) })
    }
  }
  funil.sort((a, b) => Number(!!b.atrasado) - Number(!!a.atrasado) || (a.titulo || '').localeCompare(b.titulo || '', 'pt'))

  return [...consultas, ...confirmacoes, ...tarefas, ...funil.slice(0, MAX_POR_ORIGEM)]
}
