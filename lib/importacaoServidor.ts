// IMPORTAR DO SISTEMA ANTERIOR — a parte que fala com o Redis (regras puras em
// lib/importacao). Cada importação vira um LOTE:
//   importacao:{id} → { id, tipo, em, porNome, contatos[], agendamentos[], ... }
//   importacoes     → lista dos lotes, o mais novo primeiro (guarda 50)
// Desfazer apaga só o que o lote CRIOU; contato que só foi completado fica.

import { redis, type Agendamento, type CrmContato, type Usuario } from '@/lib/redis'
import { chavePontos } from '@/lib/pontosServidor'

export type LoteImportacao = {
  id: string
  tipo: 'pacientes' | 'agenda'
  em: string
  porNome?: string
  arquivo?: string
  contatos: string[]       // ids criados
  agendamentos: string[]   // ids criados
  completados: number      // contatos que já existiam e ganharam dados
  desfeitoEm?: string
  desfeitoPor?: string
}

const BLOCO = 300

export async function porSet<T>(set: string, prefixo: string): Promise<T[]> {
  const ids = await redis.smembers(set).catch(() => [] as string[])
  const saida: T[] = []
  for (let i = 0; i < ids.length; i += 500) {
    const lote = ids.slice(i, i + 500)
    if (!lote.length) continue
    for (const r of await redis.mget<(T | null)[]>(...lote.map(id => `${prefixo}${id}`))) if (r) saida.push(r)
  }
  return saida
}

export const carregarContatos = () => porSet<CrmContato>('crm:contatos', 'contato:')
export const carregarAgendamentos = () => porSet<Agendamento>('agendamentos', 'agendamento:')
export const carregarEquipe = async () => (await porSet<Usuario>('usuarios', 'usuario:')).filter(u => u?.email && u.role !== 'cliente')

/** Grava muitos registros de uma vez, em blocos, e põe os ids no índice. */
export async function gravarEmBloco(prefixo: string, indice: string | null, registros: { id: string }[]): Promise<void> {
  for (let i = 0; i < registros.length; i += BLOCO) {
    const bloco = registros.slice(i, i + BLOCO)
    if (!bloco.length) continue
    await redis.mset(Object.fromEntries(bloco.map(r => [`${prefixo}${r.id}`, r])))
    if (indice) await redis.sadd(indice, bloco[0].id, ...bloco.slice(1).map(r => r.id))
  }
}

export async function salvarLote(lote: LoteImportacao): Promise<void> {
  await redis.set(`importacao:${lote.id}`, lote)
  await redis.lpush('importacoes', lote.id)
  await redis.ltrim('importacoes', 0, 49)
}

export async function listarLotes(): Promise<LoteImportacao[]> {
  const ids = await redis.lrange('importacoes', 0, 49).catch(() => [] as string[])
  if (!ids.length) return []
  const lotes = await redis.mget<(LoteImportacao | null)[]>(...ids.map(id => `importacao:${id}`))
  return lotes.filter(Boolean) as LoteImportacao[]
}

/** Apaga o que o lote criou: consultas e contatos (e os pontos desses contatos). */
export async function desfazerLote(lote: LoteImportacao, porNome: string): Promise<LoteImportacao> {
  for (let i = 0; i < lote.agendamentos.length; i += BLOCO) {
    const ids = lote.agendamentos.slice(i, i + BLOCO)
    if (!ids.length) continue
    await redis.del(...ids.map(id => `agendamento:${id}`))
    await redis.srem('agendamentos', ids[0], ...ids.slice(1))
  }
  for (let i = 0; i < lote.contatos.length; i += BLOCO) {
    const ids = lote.contatos.slice(i, i + BLOCO)
    if (!ids.length) continue
    await redis.del(...ids.map(id => `contato:${id}`), ...ids.map(chavePontos))
    await redis.srem('crm:contatos', ids[0], ...ids.slice(1))
  }
  const desfeito: LoteImportacao = { ...lote, desfeitoEm: new Date().toISOString(), desfeitoPor: porNome }
  await redis.set(`importacao:${lote.id}`, desfeito)
  return desfeito
}
