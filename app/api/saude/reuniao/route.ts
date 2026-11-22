import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { redis } from '@/lib/redis'
import { registrarReuniao, excluirReuniao } from '@/lib/saudeDados'

export const runtime = 'nodejs'

// SAÚDE DOS CLIENTES (F3): reunião com o cliente, com a pauta padrão (resultados, entregas,
// próximos passos, percepção de 1 a 5 e se o cliente esteve presente). A presença entra no
// critério de engajamento. Admin e gerente.
async function equipe() {
  const session = await getServerSession(authOptions)
  const role = (session?.user as any)?.role
  return session && ['admin', 'gerente'].includes(role) ? session : null
}

export async function POST(req: NextRequest) {
  const session = await equipe()
  if (!session) return NextResponse.json({ error: 'nao autorizado' }, { status: 401 })
  const b = await req.json().catch(() => ({}))
  const clienteId = typeof b.clienteId === 'string' ? b.clienteId : ''
  if (!clienteId || !(await redis.exists(`cliente:${clienteId}`))) return NextResponse.json({ error: 'cliente não encontrado' }, { status: 404 })
  const reuniao = await registrarReuniao(clienteId, b, (session.user as any)?.email)
  return NextResponse.json({ ok: true, reuniao })
}

export async function DELETE(req: NextRequest) {
  const session = await equipe()
  if (!session) return NextResponse.json({ error: 'nao autorizado' }, { status: 401 })
  const b = await req.json().catch(() => ({}))
  if (typeof b.clienteId !== 'string' || typeof b.id !== 'string') return NextResponse.json({ error: 'clienteId e id são obrigatórios' }, { status: 400 })
  const ok = await excluirReuniao(b.clienteId, b.id)
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'reunião não encontrada' }, { status: 404 })
}
