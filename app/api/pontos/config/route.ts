import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { redis } from '@/lib/redis'
import { normalizarConfig } from '@/lib/pontos'
import { CHAVE_CONFIG_PONTOS, lerConfigPontos, hojeBR } from '@/lib/pontosServidor'

export const runtime = 'nodejs'

// PROGRAMA DE PONTOS — configuração (pedido do dono em 22/11/2026; regras em
// lib/pontos). A equipe lê (a ficha da paciente usa o catálogo); só o admin grava.
export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session || (session.user as any).role === 'cliente') return NextResponse.json({ error: 'não autorizado' }, { status: 401 })
  return NextResponse.json({ config: await lerConfigPontos() })
}

export async function PUT(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session || (session.user as any).role !== 'admin') return NextResponse.json({ error: 'só o admin configura o programa de pontos' }, { status: 403 })
  const b = await req.json().catch(() => null)
  if (!b || typeof b !== 'object') return NextResponse.json({ error: 'corpo inválido' }, { status: 400 })
  const config = normalizarConfig({ ...b, atualizadoEm: new Date().toISOString(), atualizadoPorNome: String(session.user?.name || '') }, hojeBR())
  await redis.set(CHAVE_CONFIG_PONTOS, config)
  return NextResponse.json({ ok: true, config })
}
