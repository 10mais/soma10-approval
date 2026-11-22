import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { redis } from '@/lib/redis'
import { listarLotes, desfazerLote, type LoteImportacao } from '@/lib/importacaoServidor'

export const runtime = 'nodejs'
export const maxDuration = 300

// IMPORTAÇÕES FEITAS (pedido do dono em 22/11/2026). GET lista os lotes; DELETE
// ?id= desfaz um lote (apaga o que ele criou). Só o admin.
export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session || (session.user as any).role !== 'admin') return NextResponse.json({ error: 'só o admin' }, { status: 403 })
  const lotes = await listarLotes()
  return NextResponse.json({
    lotes: lotes.map(l => ({ id: l.id, tipo: l.tipo, em: l.em, porNome: l.porNome, arquivo: l.arquivo, contatos: l.contatos.length, agendamentos: l.agendamentos.length, completados: l.completados, desfeitoEm: l.desfeitoEm })),
  })
}

export async function DELETE(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session || (session.user as any).role !== 'admin') return NextResponse.json({ error: 'só o admin' }, { status: 403 })
  const id = String(req.nextUrl.searchParams.get('id') || '').trim()
  const lote = id ? await redis.get<LoteImportacao>(`importacao:${id}`) : null
  if (!lote) return NextResponse.json({ error: 'importação não encontrada' }, { status: 404 })
  if (lote.desfeitoEm) return NextResponse.json({ error: 'esta importação já foi desfeita' }, { status: 409 })
  const desfeito = await desfazerLote(lote, String(session.user?.name || ''))
  return NextResponse.json({ ok: true, contatos: desfeito.contatos.length, agendamentos: desfeito.agendamentos.length })
}
