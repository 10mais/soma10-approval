// NPS TRIMESTRAL — envio, lembrete e aviso de detrator (Mudança 4, F5). Regras em lib/npsTrimestral.
//
// Chaves:
//   npsenvio:{token}              o envio (cliente, e-mail, trimestre, quando enviou/lembrou/respondeu), 30 dias
//   set npsenvios:abertos         tokens ainda sem resposta (o lembrete varre esta lista)
//   npstri:{clienteId}:{AAAA-Tn}  marca de que o cliente já recebeu no trimestre
//   nps:cronDia:{dia}             uma passada por dia

import { redis, Cliente } from './redis'
import { v4 as uuid } from 'uuid'
import { enviarEmail, emailConfigurado } from './email'
import { novoTokenCurto } from './tokenLink'
import { diaDoInstante } from './datas'
import { trimestreDe, janelaNps, elegivelNps, precisaLembrete, ehDetrator, emailConviteNps, DIAS_VALIDADE, type EnvioNps } from './npsTrimestral'

const k = {
  envio: (t: string) => `npsenvio:${t}`,
  abertos: 'npsenvios:abertos',
  tri: (c: string, tri: string) => `npstri:${c}:${tri}`,
}
const VALIDADE_S = DIAS_VALIDADE * 86400

async function nomeAgencia(): Promise<string> {
  try {
    const { getConfigCache, getPerfilCache } = await import('./cache')
    const { nomeSistema } = await import('./perfisInstanciaCatalogo')
    const [config, perfil] = await Promise.all([getConfigCache(), getPerfilCache()])
    return ((config as any)?.nomeAgencia || '').trim() || nomeSistema(perfil as any)
  } catch { return 'Soma10' }
}
const linkDe = (token: string) => `${(process.env.NEXTAUTH_URL || '').replace(/\/$/, '')}/nps/${token}?p=trimestral`

export async function lerEnvioNps(token: string): Promise<EnvioNps | null> {
  if (!token || token.length > 64) return null
  return redis.get<EnvioNps>(k.envio(token)).catch(() => null)
}

/** Marca o envio como respondido (uma vez só). Devolve false se já tinha resposta. */
export async function marcarRespondido(e: EnvioNps): Promise<boolean> {
  if (e.respondidoEm) return false
  // Trava atômica: dois envios do formulário ao mesmo tempo não viram duas respostas.
  if (!(await redis.set(`npsenvio:resp:${e.token}`, 1, { nx: true, ex: VALIDADE_S }))) return false
  const ttl = await redis.ttl(k.envio(e.token)).catch(() => -1)
  await redis.set(k.envio(e.token), { ...e, respondidoEm: new Date().toISOString() }, { ex: ttl > 0 ? ttl : VALIDADE_S })
  await redis.srem(k.abertos, e.token)
  return true
}

/** Envia o convite do trimestre aos clientes elegíveis que ainda não receberam. */
export async function enviarNpsTrimestral(agora = new Date()): Promise<number> {
  const hoje = diaDoInstante(agora.toISOString())
  if (!janelaNps(hoje) || !emailConfigurado()) return 0
  const tri = trimestreDe(hoje)
  const agencia = await nomeAgencia()
  const ids = await redis.smembers('clientes')
  const clientes = ids.length ? ((await redis.mget<(Cliente | null)[]>(...ids.map(i => `cliente:${i}`))).filter(Boolean) as Cliente[]) : []
  let enviados = 0
  for (const c of clientes) {
    if (!elegivelNps(c as any, hoje)) continue
    if (!(await redis.set(k.tri(c.id, tri), 1, { nx: true, ex: 120 * 86400 }))) continue
    const token = novoTokenCurto(uuid)
    const envio: EnvioNps = { token, clienteId: c.id, email: c.loginEmail!.trim().toLowerCase(), trimestre: tri, enviadoEm: agora.toISOString() }
    await redis.set(k.envio(token), envio, { ex: VALIDADE_S })
    const m = emailConviteNps({ clienteNome: c.nome, agencia, link: linkDe(token) })
    const r = await enviarEmail({ para: envio.email, assunto: m.assunto, html: m.html, texto: m.texto, nomeRemetente: agencia })
    if (!r.ok) { await redis.del(k.envio(token), k.tri(c.id, tri)); continue } // tenta de novo amanhã
    await redis.sadd(k.abertos, token)
    enviados++
  }
  return enviados
}

/** Um lembrete por envio, 7 dias depois, para quem não respondeu. Envio vencido sai da lista. */
export async function lembretesNps(agora = new Date()): Promise<number> {
  if (!emailConfigurado()) return 0
  const tokens = await redis.smembers(k.abertos)
  if (!tokens.length) return 0
  const agencia = await nomeAgencia()
  let enviados = 0
  for (const token of tokens) {
    const e = await lerEnvioNps(token)
    if (!e || e.respondidoEm) { await redis.srem(k.abertos, token); continue }
    if (!precisaLembrete(e, agora)) continue
    const c = await redis.get<Cliente>(`cliente:${e.clienteId}`).catch(() => null)
    if (!c || c.arquivado) { await redis.srem(k.abertos, token); continue }
    const m = emailConviteNps({ clienteNome: c.nome, agencia, link: linkDe(token), lembrete: true })
    const r = await enviarEmail({ para: e.email, assunto: m.assunto, html: m.html, texto: m.texto, nomeRemetente: agencia })
    if (!r.ok) continue
    const ttl = await redis.ttl(k.envio(token)).catch(() => -1)
    await redis.set(k.envio(token), { ...e, lembreteEm: agora.toISOString() }, { ex: ttl > 0 ? ttl : VALIDADE_S })
    enviados++
  }
  return enviados
}

/** Nota de 0 a 6: avisa na hora o responsável pela conta (sem responsável, os admins). */
export async function avisarSeDetrator(clienteId: string, score: number, comentario?: string): Promise<boolean> {
  if (!ehDetrator(score)) return false
  try {
    const c = await redis.get<Cliente>(`cliente:${clienteId}`)
    if (!c) return false
    const { responsavelDaConta } = await import('./saudeDados')
    const { notificar, notificarAdmins } = await import('./notificacoes')
    const titulo = `NPS ${score} de ${c.nome}`
    const msg = `${c.nome} respondeu o NPS com nota ${score}.${comentario ? ` Comentário: "${comentario.slice(0, 300)}".` : ' Sem comentário.'} Vale falar com o cliente e registrar um plano de ação em Saúde dos clientes.`
    const resp = responsavelDaConta(c)
    if (resp) await notificar(resp, 'geral', titulo, msg)
    else await notificarAdmins('geral', titulo, msg)
    return true
  } catch { return false }
}

/** Passada diária do cron (a partir das 9h de Brasília): convites do trimestre + lembretes. */
export async function npsDoDia(agora = new Date()): Promise<{ convites: number; lembretes: number } | null> {
  if ((agora.getUTCHours() + 21) % 24 < 9) return null
  const dia = diaDoInstante(agora.toISOString())
  if (!(await redis.set(`nps:cronDia:${dia}`, 1, { nx: true, ex: 36 * 3600 }))) return null
  return { convites: await enviarNpsTrimestral(agora), lembretes: await lembretesNps(agora) }
}
