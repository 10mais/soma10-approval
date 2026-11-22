import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { redis, type Usuario } from '@/lib/redis'
import { ehProfissionalAgenda } from '@/lib/agenda'
import { normalizaMetasSemana, type MetasSemana } from '@/lib/painelClinica'

export const runtime = 'nodejs'

// METAS DA SEMANA da clínica (quantidade): consultas novas, retornos e
// comparecimentos — plano aprovado pelo dono em 13/11/2026. Valem para toda
// semana; o Painel do CRM leva a meta para o mês na proporção dos dias.
// Desde 22/11/2026 também a meta de consultas por semana de CADA profissional
// (`porProfissional`, e-mail → número).
//
// Quem VÊ: a equipe. Quem DEFINE: só o admin (mesma regra da meta em R$, em
// /api/metas). O realizado não fica aqui: sai da Agenda na hora de mostrar.
const CHAVE = 'meta:semana-clinica'

// Quem entra na meta por profissional: quem atende na Agenda e quem já tem meta
// gravada — inclusive quem saiu do cadastro, que aparece pelo e-mail.
async function profissionais(metas: MetasSemana): Promise<{ email: string; nome: string }[]> {
  const emails = await redis.smembers('usuarios').catch(() => [] as string[])
  const usuarios: (Usuario | null)[] = []
  for (let i = 0; i < emails.length; i += 500) {
    const lote = emails.slice(i, i + 500)
    if (lote.length) usuarios.push(...(await redis.mget<(Usuario | null)[]>(...lote.map(e => `usuario:${e}`))))
  }
  const comMeta = metas.porProfissional || {}
  const saida = new Map<string, { email: string; nome: string }>()
  for (const u of usuarios) {
    if (!u?.email || u.role === 'cliente') continue
    const email = u.email.toLowerCase()
    if (ehProfissionalAgenda(u) || comMeta[email]) saida.set(email, { email, nome: u.nome || u.email })
  }
  for (const email of Object.keys(comMeta)) if (!saida.has(email)) saida.set(email, { email, nome: email })
  return Array.from(saida.values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt'))
}

export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session || (session.user as any).role === 'cliente') return NextResponse.json({ error: 'não autorizado' }, { status: 401 })
  const metas = normalizaMetasSemana(await redis.get<MetasSemana>(CHAVE).catch(() => null))
  return NextResponse.json({ metas, profissionais: await profissionais(metas).catch(() => []) })
}

export async function PUT(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session || (session.user as any).role !== 'admin') return NextResponse.json({ error: 'só o admin define as metas' }, { status: 403 })
  const b = await req.json().catch(() => null)
  if (!b || typeof b !== 'object') return NextResponse.json({ error: 'corpo inválido' }, { status: 400 })
  // Junta com o que já está salvo: quem manda só uma parte (uma aba antiga
  // aberta, por exemplo) não apaga a outra.
  const atual = await redis.get<MetasSemana>(CHAVE).catch(() => null)
  const metas = normalizaMetasSemana({
    ...(atual && typeof atual === 'object' ? atual : {}),
    ...b,
    atualizadoEm: new Date().toISOString(),
    atualizadoPorNome: String((session.user as any)?.name || ''),
  })
  await redis.set(CHAVE, metas)
  return NextResponse.json({ ok: true, metas })
}
