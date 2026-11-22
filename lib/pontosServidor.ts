// PONTOS DA PACIENTE — a parte que fala com o Redis (as regras puras estão em
// lib/pontos). Chaves:
//   config:programaPontos  → configuração do programa (admin)
//   pontos:{contatoId}     → { resgates, token } — só o que não sai da Agenda
//   pontos:link:{token}    → contatoId do link que a paciente recebe
// Excluir ou mesclar contato passa por aqui, para não sobrar resgate nem link
// apontando para quem não existe mais.

import { redis, type Agendamento } from '@/lib/redis'
import { diaDoInstante } from '@/lib/datas'
import { normalizarConfig, type ConfigPontos, type ResgatePontos } from '@/lib/pontos'

export const CHAVE_CONFIG_PONTOS = 'config:programaPontos'
export const chavePontos = (contatoId: string) => `pontos:${contatoId}`
export const chaveLinkPontos = (token: string) => `pontos:link:${token}`
export type RegistroPontos = { resgates: ResgatePontos[]; token?: string }

export const hojeBR = () => diaDoInstante(new Date().toISOString())

export async function lerConfigPontos(): Promise<ConfigPontos> {
  return normalizarConfig(await redis.get(CHAVE_CONFIG_PONTOS).catch(() => null), hojeBR())
}

export async function lerRegistroPontos(contatoId: string): Promise<RegistroPontos> {
  const r = await redis.get<RegistroPontos>(chavePontos(contatoId)).catch(() => null)
  return { resgates: Array.isArray(r?.resgates) ? r!.resgates : [], ...(r?.token ? { token: r.token } : {}) }
}

/** As consultas ligadas ao contato (a Agenda guarda o vínculo em `contatoId`). */
export async function agendamentosDoContato(contatoId: string): Promise<Agendamento[]> {
  const ids = await redis.smembers('agendamentos').catch(() => [] as string[])
  const saida: Agendamento[] = []
  for (let i = 0; i < ids.length; i += 500) {
    const lote = ids.slice(i, i + 500)
    if (!lote.length) continue
    for (const a of await redis.mget<(Agendamento | null)[]>(...lote.map(id => `agendamento:${id}`))) if (a && a.contatoId === contatoId) saida.push(a)
  }
  return saida
}

/** Contato excluído: some o registro e o link deixa de abrir. */
export async function apagarPontosDoContato(contatoId: string): Promise<void> {
  const r = await lerRegistroPontos(contatoId)
  if (r.token) await redis.del(chaveLinkPontos(r.token)).catch(() => {})
  await redis.del(chavePontos(contatoId)).catch(() => {})
}

/**
 * Mesclar contatos: os resgates do secundário passam para o principal e o link
 * que a paciente já recebeu continua abrindo (agora no principal). Os pontos
 * ganhos acompanham sozinhos, porque a mescla reaponta as consultas.
 */
export async function moverPontos(deId: string, paraId: string): Promise<void> {
  const [de, para] = await Promise.all([lerRegistroPontos(deId), lerRegistroPontos(paraId)])
  if (!de.resgates.length && !de.token) return
  const ids = new Set(para.resgates.map(r => r.id))
  const resgates = [...para.resgates, ...de.resgates.filter(r => !ids.has(r.id))]
  const token = para.token || de.token
  if (de.token) await redis.set(chaveLinkPontos(de.token), paraId)
  await redis.set(chavePontos(paraId), { resgates, ...(token ? { token } : {}) })
  await redis.del(chavePontos(deId)).catch(() => {})
}
