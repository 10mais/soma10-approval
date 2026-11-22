import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { painelSaude, mesAtual } from '@/lib/saudeDados'

export const runtime = 'nodejs'

// SAÚDE DOS CLIENTES (Mudança 4, 22/11/2026): o painel do mês. Interno: só admin e gerente
// (decisão 8 do plano: o colaborador comum não vê fee nem MRR; o cliente nunca vê).
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions)
  const role = (session?.user as any)?.role
  if (!session || !['admin', 'gerente'].includes(role)) return NextResponse.json({ error: 'nao autorizado' }, { status: 401 })
  const pedido = req.nextUrl.searchParams.get('mes') || ''
  const mes = /^\d{4}-\d{2}$/.test(pedido) && pedido <= mesAtual() ? pedido : mesAtual()
  return NextResponse.json(await painelSaude(mes))
}
