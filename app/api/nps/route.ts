import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { redis, Cliente, NpsResposta } from '@/lib/redis'
import { v4 as uuid } from 'uuid'
import { checarRate } from '@/lib/rateLimit'
import { lerEnvioNps, marcarRespondido, avisarSeDetrator } from '@/lib/npsEnvio'

export const runtime = 'nodejs'

// Dois tipos de link: o fixo do cliente (npstoken:{token}, gerado pela equipe) e o de cada envio
// do NPS trimestral (npsenvio:{token}, F5 da Mudança 4), que aceita uma resposta só.
async function resolverToken(token: string) {
  const clienteId = await redis.get<string>(`npstoken:${token}`)
  if (clienteId) return { clienteId, envio: null }
  const envio = await lerEnvioNps(token)
  return envio ? { clienteId: envio.clienteId, envio } : null
}

// GET ?token=  (público) — dados p/ a página de pesquisa.
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('token') || ''
  if (!token) return NextResponse.json({ error: 'token obrigatório' }, { status: 400 })
  const alvo = await resolverToken(token)
  if (!alvo) return NextResponse.json({ error: 'Este link não vale mais. Peça um novo à equipe.' }, { status: 404 })
  const cliente = await redis.get<Cliente>(`cliente:${alvo.clienteId}`)
  if (!cliente) return NextResponse.json({ error: 'não encontrado' }, { status: 404 })
  return NextResponse.json({ clienteNome: cliente.nome, logo: cliente.logo || '', jaRespondeu: !!alvo.envio?.respondidoEm, trimestral: !!alvo.envio })
}

export async function POST(req: NextRequest) {
  const body = await req.json()

  // Envio público de resposta: { token, score, comentario, periodo }
  if (body?.token) {
    const rl = await checarRate(req, 'nps', 10, 60); if (rl) return rl
    const alvo = await resolverToken(String(body.token))
    if (!alvo) return NextResponse.json({ error: 'Este link não vale mais. Peça um novo à equipe.' }, { status: 404 })
    const { clienteId, envio } = alvo
    const score = Math.min(Math.max(Math.round(Number(body.score)), 0), 10)
    if (isNaN(score)) return NextResponse.json({ error: 'nota inválida' }, { status: 400 })
    // Link do envio trimestral aceita uma resposta só.
    if (envio && !(await marcarRespondido(envio))) return NextResponse.json({ error: 'Esta avaliação já foi respondida. Obrigado!' }, { status: 409 })
    const resp: NpsResposta = {
      id: uuid(), clienteId, score,
      comentario: (body.comentario || '').toString().slice(0, 1000),
      periodo: envio || body.periodo === 'trimestral' ? 'trimestral' : 'mensal',
      criadoEm: new Date().toISOString(),
    }
    await redis.set(`nps:${resp.id}`, resp)
    await redis.sadd('nps', resp.id)
    await redis.sadd(`cliente:${clienteId}:nps`, resp.id)
    await avisarSeDetrator(clienteId, score, resp.comentario) // 0 a 6: avisa o responsável na hora
    return NextResponse.json({ ok: true })
  }

  // Geração do link (equipe): { clienteId, acao:'link' }
  const session = await getServerSession(authOptions)
  const role = (session?.user as any)?.role
  if (!session || role === 'cliente') return NextResponse.json({ error: 'não autorizado' }, { status: 401 })
  const cliente = await redis.get<Cliente>(`cliente:${body.clienteId}`)
  if (!cliente) return NextResponse.json({ error: 'cliente não encontrado' }, { status: 404 })
  // Rotação: revoga o token atual (o link antigo para de funcionar) e gera um novo.
  if (body.rotacionar && cliente.npsToken) {
    await redis.del(`npstoken:${cliente.npsToken}`)
    cliente.npsToken = undefined
  }
  let token = cliente.npsToken
  if (!token) {
    token = uuid().replace(/-/g, '').slice(0, 20)
    await redis.set(`cliente:${body.clienteId}`, { ...cliente, npsToken: token })
  }
  await redis.set(`npstoken:${token}`, body.clienteId)
  return NextResponse.json({ ok: true, token })
}
