import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { redis } from '@/lib/redis'
import { salvarMetas, salvarLancamento, salvarResponsavelConta, mesAtual } from '@/lib/saudeDados'

export const runtime = 'nodejs'

// SAÚDE DOS CLIENTES: o que a equipe lança à mão para um cliente — as metas (até 3) e, no mês,
// o pagamento e o realizado de cada meta. Admin e gerente.
export async function PUT(req: NextRequest) {
  const session = await getServerSession(authOptions)
  const role = (session?.user as any)?.role
  if (!session || !['admin', 'gerente'].includes(role)) return NextResponse.json({ error: 'nao autorizado' }, { status: 401 })
  const b = await req.json().catch(() => ({}))
  const clienteId = typeof b.clienteId === 'string' ? b.clienteId : ''
  if (!clienteId || !(await redis.exists(`cliente:${clienteId}`))) return NextResponse.json({ error: 'cliente não encontrado' }, { status: 404 })
  const mes = typeof b.mes === 'string' && /^\d{4}-\d{2}$/.test(b.mes) && b.mes <= mesAtual() ? b.mes : mesAtual()
  const out: Record<string, unknown> = { ok: true, mes }
  if ('metas' in b) out.metas = await salvarMetas(clienteId, b.metas)
  if (b.lancamento && typeof b.lancamento === 'object') out.lancamento = await salvarLancamento(clienteId, mes, b.lancamento, (session.user as any)?.email)
  // F4: quem responde pela conta ('' volta ao padrão: gestor de projetos do squad).
  if (typeof b.responsavelConta === 'string') out.responsavelConta = (await salvarResponsavelConta(clienteId, b.responsavelConta)) ? b.responsavelConta.trim().toLowerCase() : null
  return NextResponse.json(out)
}
