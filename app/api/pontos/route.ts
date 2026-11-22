import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { v4 as uuid } from 'uuid'
import { authOptions } from '@/lib/auth'
import { redis } from '@/lib/redis'
import { novoTokenCurto } from '@/lib/tokenLink'
import { resumoPontos, podeResgatar, type ConfigPontos } from '@/lib/pontos'
import { lerConfigPontos, lerRegistroPontos, agendamentosDoContato, chavePontos, chaveLinkPontos, hojeBR, type RegistroPontos } from '@/lib/pontosServidor'

export const runtime = 'nodejs'

// PONTOS NA FICHA DA PACIENTE (pedido do dono em 22/11/2026; regras em lib/pontos).
// GET ?contatoId=  → saldo, extrato, o que vence e o próximo resgate.
// POST { acao: 'resgatar', contatoId, itemId }   → admin ou comercial.
// POST { acao: 'cancelar', contatoId, resgateId } → só o admin (resgate lançado por engano).
// POST { acao: 'link', contatoId }                → o link que a paciente recebe (sempre o mesmo).

async function resumoDo(contatoId: string, config: ConfigPontos, registro?: RegistroPontos) {
  const [reg, agendamentos] = await Promise.all([registro ? Promise.resolve(registro) : lerRegistroPontos(contatoId), agendamentosDoContato(contatoId)])
  return { registro: reg, resumo: resumoPontos({ config, agendamentos, resgates: reg.resgates, hoje: hojeBR() }) }
}

function corpoResposta(config: ConfigPontos, registro: RegistroPontos, resumo: ReturnType<typeof resumoPontos>, role: string) {
  return {
    ativo: true,
    resumo,
    catalogo: config.catalogo,
    reaisPorPonto: config.reaisPorPonto,
    validadeMeses: config.validadeMeses,
    inicio: config.inicio,
    podeResgatar: podeResgatar(role),
    podeCancelar: role === 'admin',
    token: registro.token || null,
  }
}

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions)
  const role = String((session?.user as any)?.role || '')
  if (!session || role === 'cliente') return NextResponse.json({ error: 'não autorizado' }, { status: 401 })
  const contatoId = String(req.nextUrl.searchParams.get('contatoId') || '').trim()
  if (!contatoId) return NextResponse.json({ error: 'contatoId obrigatório' }, { status: 400 })
  const config = await lerConfigPontos()
  if (!config.ativo) return NextResponse.json({ ativo: false, podeConfigurar: role === 'admin' })
  const { registro, resumo } = await resumoDo(contatoId, config)
  return NextResponse.json(corpoResposta(config, registro, resumo, role))
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  const role = String((session?.user as any)?.role || '')
  if (!session || role === 'cliente') return NextResponse.json({ error: 'não autorizado' }, { status: 401 })
  const b = await req.json().catch(() => null)
  const contatoId = String(b?.contatoId || '').trim()
  if (!contatoId) return NextResponse.json({ error: 'contatoId obrigatório' }, { status: 400 })
  if (!(await redis.get(`contato:${contatoId}`))) return NextResponse.json({ error: 'contato não encontrado' }, { status: 404 })
  const config = await lerConfigPontos()
  if (!config.ativo) return NextResponse.json({ error: 'o programa de pontos está desligado' }, { status: 409 })

  if (b?.acao === 'link') {
    const registro = await lerRegistroPontos(contatoId)
    if (registro.token) return NextResponse.json({ ok: true, token: registro.token })
    const token = novoTokenCurto(uuid)
    await redis.set(chaveLinkPontos(token), contatoId)
    await redis.set(chavePontos(contatoId), { ...registro, token })
    return NextResponse.json({ ok: true, token })
  }

  if (b?.acao === 'resgatar') {
    if (!podeResgatar(role)) return NextResponse.json({ error: 'só o admin e a comercial registram resgate' }, { status: 403 })
    const item = config.catalogo.find(i => i.id === String(b?.itemId || ''))
    if (!item) return NextResponse.json({ error: 'item fora do catálogo' }, { status: 400 })
    const { registro, resumo } = await resumoDo(contatoId, config)
    if (item.pontos > resumo.saldo) return NextResponse.json({ error: `saldo insuficiente: faltam ${item.pontos - resumo.saldo} pontos` }, { status: 409 })
    const novo: RegistroPontos = {
      ...registro,
      resgates: [...registro.resgates, { id: uuid(), itemId: item.id, itemNome: item.nome, pontos: item.pontos, em: new Date().toISOString(), porNome: String(session.user?.name || ''), porEmail: String(session.user?.email || '') }],
    }
    await redis.set(chavePontos(contatoId), novo)
    const depois = await resumoDo(contatoId, config, novo)
    return NextResponse.json({ ok: true, ...corpoResposta(config, depois.registro, depois.resumo, role) })
  }

  if (b?.acao === 'cancelar') {
    if (role !== 'admin') return NextResponse.json({ error: 'só o admin cancela um resgate' }, { status: 403 })
    const registro = await lerRegistroPontos(contatoId)
    const resgates = registro.resgates.filter(r => r.id !== String(b?.resgateId || ''))
    if (resgates.length === registro.resgates.length) return NextResponse.json({ error: 'resgate não encontrado' }, { status: 404 })
    const novo: RegistroPontos = { ...registro, resgates }
    await redis.set(chavePontos(contatoId), novo)
    const depois = await resumoDo(contatoId, config, novo)
    return NextResponse.json({ ok: true, ...corpoResposta(config, depois.registro, depois.resumo, role) })
  }

  return NextResponse.json({ error: 'ação desconhecida' }, { status: 400 })
}
