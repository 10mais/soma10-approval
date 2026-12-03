import { NextRequest, NextResponse } from 'next/server'
import { redis, Post, Cliente } from '@/lib/redis'
import { notificar, notificarEquipe, notificarAdmins, notificarDono } from '@/lib/notificacoes'
import { cronAutorizado } from '@/lib/cronAuth'
import { capturarErro } from '@/lib/erros'
import { atrasada, diasDeAtraso } from '@/lib/entregas'
import { fecharMesesPendentes } from '@/lib/fechamentoMes'

export const runtime = 'nodejs'

export async function GET(req: NextRequest) {
  if (!cronAutorizado(req)) return NextResponse.json({ error: 'nao autorizado' }, { status: 401 })
  try {
    return await rodarAlertas()
  } catch (e) {
    await capturarErro('cron/alertas', e)
    return NextResponse.json({ error: 'falha nos alertas' }, { status: 500 })
  }
}

async function rodarAlertas(): Promise<NextResponse> {
  const agora = Date.now()
  const UM_DIA = 24 * 60 * 60 * 1000
  const { getOperacional } = await import('@/lib/operacional')
  const slaMs = (await getOperacional()).slaAprovacaoHoras * 60 * 60 * 1000
  let aprovacoes = 0
  let renovacoes = 0

  // ---- 1) SLA de aprovacao (configuravel) ----
  const postIds = await redis.smembers('posts')
  const posts = postIds.length > 0 ? ((await redis.mget<(Post | null)[]>(...postIds.map(id => `post:${id}`))).filter(Boolean) as Post[]) : []
  const emAprovacao = posts.filter(p => (p.etapa === 'aprovacao_copy' || p.etapa === 'aprovacao_criativo') && p.aguardandoDesde)

  // ---- 0) PUBLICAÇÕES PRESAS DE ANTES (P2, 03/12/2026): o cron de publicação só confere a lista
  // nova `publicacoes_em_curso`. Post que ficou "Publicando" antes dela (ou fora dela) entra na
  // lista aqui, quando está parado há mais de 15 min; o cron de publicação devolve como falha.
  try {
    const { CHAVE_EM_CURSO } = await import('@/lib/publicar')
    for (const p of posts) {
      if (p.status !== 'publicando') continue
      const desde = new Date((p as any).publicandoDesde || p.atualizadoEm || 0).getTime()
      if (agora - desde > 15 * 60 * 1000) await redis.sadd(CHAVE_EM_CURSO, p.id)
    }
  } catch (e) { await capturarErro('cron/alertas:publicando', e) }

  // cache de clientes para achar o loginEmail
  const clienteCache = new Map<string, Cliente | null>()
  async function getCliente(id?: string): Promise<Cliente | null> {
    if (!id) return null
    if (clienteCache.has(id)) return clienteCache.get(id)!
    const c = await redis.get<Cliente>(`cliente:${id}`)
    clienteCache.set(id, c)
    return c
  }

  for (const p of emAprovacao) {
    const espera = agora - new Date(p.aguardandoDesde!).getTime()
    if (espera < slaMs) continue
    const chave = `aprov_atraso:${p.id}`
    if (await redis.get(chave)) continue

    const dias = Math.floor(espera / UM_DIA)
    const oQue = p.etapa === 'aprovacao_copy' ? 'a copy' : 'o criativo'
    const titulo = 'Aprovacao pendente'
    const msgEquipe = `${p.clienteNome}: ${oQue} aguarda aprovacao do cliente ha ${dias} dia(s).`

    // Notifica o cliente (se tiver login) e a equipe
    const cliente = await getCliente(p.clienteId)
    if (cliente?.loginEmail) {
      await notificar(cliente.loginEmail, 'aprovacao_atrasada', 'Conteudo aguardando sua aprovacao', `Voce tem ${oQue} de um post aguardando aprovacao ha ${dias} dia(s). Acesse o portal para revisar.`, p.id)
    }
    await notificarEquipe('aprovacao_atrasada', titulo, msgEquipe, p.id)

    await redis.set(chave, '1')
    await redis.expire(chave, 86400) // re-cobra 1x/dia enquanto parado
    aprovacoes++
  }

  // ---- 1b) Entrega ATRASADA (dataAgendada passou e o post nao foi entregue) ----
  // Avisa quem PRODUZ (criador da pauta + squad do cliente); dedupe 1x/dia.
  let entregas = 0
  for (const p of posts) {
    if (!atrasada(p, agora)) continue
    const chave = `entrega_atraso:${p.id}`
    if (await redis.get(chave)) continue

    const dias = diasDeAtraso(p, agora)
    const quando = dias === 0 ? 'hoje' : `ha ${dias} dia(s)`
    const msg = `${p.clienteNome}: a entrega de um post venceu ${quando} e ele ainda esta "${p.status}". Resolva no Studio.`
    await notificarDono(p.criadoPor, 'entrega_atrasada', 'Entrega atrasada', msg, p.id)
    const cli = await getCliente(p.clienteId)
    for (const email of (cli?.squad || [])) {
      if (email && email !== p.criadoPor) await notificar(email, 'entrega_atrasada', 'Entrega atrasada', msg, p.id)
    }

    await redis.set(chave, '1')
    await redis.expire(chave, 86400) // re-cobra 1x/dia enquanto atrasado
    entregas++
  }

  // ---- 2) Renovacao de contrato (30 dias) ----
  const cliIds = await redis.smembers('clientes')
  const clientes = cliIds.length > 0 ? ((await redis.mget<(Cliente | null)[]>(...cliIds.map(id => `cliente:${id}`))).filter(Boolean) as Cliente[]) : []
  const TRINTA_DIAS = 30 * UM_DIA

  for (const c of clientes) {
    if (!c.contratoRenovacao || (c as any).arquivado) continue
    const faltam = new Date(c.contratoRenovacao).getTime() - agora
    if (faltam < 0 || faltam > TRINTA_DIAS) continue // vencido ou ainda longe
    const chave = `renov_alerta:${c.id}`
    if (await redis.get(chave)) continue

    const dias = Math.ceil(faltam / UM_DIA)
    const valor = c.contratoValor ? ` (R$ ${c.contratoValor.toLocaleString('pt-BR')})` : ''
    await notificarAdmins('contrato_renovacao', 'Renovacao de contrato proxima', `O contrato de ${c.nome}${valor} renova em ${dias} dia(s).`)

    await redis.set(chave, '1')
    await redis.expire(chave, 7 * 86400) // ~4 lembretes no ultimo mes
    renovacoes++
  }

  // ---- 3) RISCO DE ATRASO na produção (limitador de demandas, dono 15/11) ----
  // Peça ainda na fila (ninguém pescou) com o prazo a 2 dias úteis ou menos: o gestor de projetos
  // do squad é avisado 1x por dia para reordenar, trocar o responsável ou marcar Prioridade.
  let riscos = 0
  try { riscos = await avisarRiscosDeAtraso(clientes) } catch (e) { await capturarErro('cron/alertas:risco', e) }

  // ---- 4) FECHAMENTO DO MES (lib/fechamentoMes) ----
  // Mes que terminou vira historia: o faturamento dele fica gravado e nao muda mais,
  // nem se o contrato do cliente subir depois. Idempotente: mes ja fechado nao reescreve.
  let mesesFechados: string[] = []
  try { mesesFechados = await fecharMesesPendentes(clientes as any) } catch (e) { await capturarErro('cron/alertas:fechamento', e) }

  // ---- 5) SAÚDE DO CLIENTE (Mudança 4, lib/saudeDados): foto da nota do mês que terminou,
  // que dá a tendência mês a mês. Idempotente, como o fechamento acima.
  let saudeFotografada: string | null = null
  try { const { fotografarMesAnterior } = await import('@/lib/saudeDados'); saudeFotografada = await fotografarMesAnterior() } catch (e) { await capturarErro('cron/alertas:saude', e) }
  // F4: cor piorou desde a última vista = aviso ao responsável pela conta (uma passada por dia).
  let saudeAvisos = 0
  try { const { verificarPioraDeCorDoDia } = await import('@/lib/saudeDados'); saudeAvisos = await verificarPioraDeCorDoDia() } catch (e) { await capturarErro('cron/alertas:saude-cor', e) }

  // F5: NPS trimestral (convites na 1ª semana de jan/abr/jul/out + lembrete de 7 dias), uma passada por dia.
  let nps: { convites: number; lembretes: number } | null = null
  try { const { npsDoDia } = await import('@/lib/npsEnvio'); nps = await npsDoDia() } catch (e) { await capturarErro('cron/alertas:nps', e) }

  return NextResponse.json({ ok: true, aprovacoes, entregas, renovacoes, riscos, mesesFechados, saudeFotografada, saudeAvisos, nps, postsVerificados: emAprovacao.length, clientesVerificados: clientes.length })
}

async function avisarRiscosDeAtraso(clientes: Cliente[]): Promise<number> {
  const { getConfigLimite, tarefasAtivas } = await import('@/lib/limiteDemandasServer')
  const { emRiscoDeAtraso, vagasDe } = await import('@/lib/limiteDemandas')
  const { diaDoInstante, fmtDiaDoInstante } = await import('@/lib/datas')
  const cfg = await getConfigLimite()
  if (!cfg.ligado) return 0
  const tarefas = await tarefasAtivas()
  const porCliente = new Map(clientes.filter(c => !(c as any).arquivado).map(c => [c.id, c]))
  const hoje = diaDoInstante(new Date().toISOString())
  let n = 0
  for (const t of tarefas) {
    if (!t.clienteId || !porCliente.has(t.clienteId) || !emRiscoDeAtraso(t as any, hoje)) continue
    const chave = `risco_atraso:${t.id}:${hoje}`
    if (await redis.get(chave)) continue
    const c = porCliente.get(t.clienteId)!
    const gestor = c.squadPapeis?.gestor_projetos || c.squadPapeis?.gestor_operacao
    const v = vagasDe(t.responsavelEmail, tarefas as any, cfg)
    const quem = t.responsavelNome || t.responsavelEmail || 'sem responsável'
    const situacao = t.responsavelEmail ? `${quem} está com ${v.ocupadas} de ${v.limite} em andamento` : 'a peça está sem responsável'
    const msg = `"${t.titulo}" (${c.nome}) vence ${fmtDiaDoInstante(t.prazo, false)} e ainda está na fila: ${situacao}. Reordene, troque o responsável ou marque Prioridade.`
    if (gestor) await notificar(gestor, 'tarefa_alterada', 'Peça em risco de atraso', msg, undefined, t.id).catch(() => {})
    else await notificarAdmins('tarefa_alterada' as any, 'Peça em risco de atraso', msg).catch(() => {})
    await redis.set(chave, '1', { ex: 2 * 86400 })
    n++
  }
  return n
}
