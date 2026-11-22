import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { redis } from '@/lib/redis'
import { lerConfigSaude, chavesSaude } from '@/lib/saudeDados'
import { normalizarConfigSaude } from '@/lib/saudeCliente'

export const runtime = 'nodejs'

// Pesos dos critérios e cortes do semáforo da saúde do cliente. Lê admin e gerente; muda só admin.
export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session || !['admin', 'gerente'].includes((session.user as any)?.role)) return NextResponse.json({ error: 'nao autorizado' }, { status: 401 })
  return NextResponse.json(await lerConfigSaude())
}

export async function PUT(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session || (session.user as any)?.role !== 'admin') return NextResponse.json({ error: 'nao autorizado' }, { status: 401 })
  const cfg = normalizarConfigSaude(await req.json().catch(() => ({})))
  await redis.set(chavesSaude.config, cfg)
  return NextResponse.json({ ok: true, config: cfg })
}
