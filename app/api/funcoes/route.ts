import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { redis, type Usuario } from '@/lib/redis'
import { normalizarFuncoes, modeloFuncoes, type Funcao } from '@/lib/funcoes'

export const runtime = 'nodejs'

// QUADRO DE FUNÇÕES (pedido do dono em 22/11/2026; regras em lib/funcoes).
// GET: a equipe inteira vê o quadro e quem é quem. PUT: só o admin grava — o
// quadro inteiro, ou `usarModelo` para começar pelas quatro funções sugeridas
// (só com o quadro vazio, para o modelo nunca passar por cima do que existe).
const CHAVE = 'config:quadroFuncoes'
type Salvo = { funcoes: Funcao[]; atualizadoEm?: string; atualizadoPorNome?: string }

async function equipe(): Promise<Usuario[]> {
  const emails = await redis.smembers('usuarios').catch(() => [] as string[])
  const saida: Usuario[] = []
  for (let i = 0; i < emails.length; i += 500) {
    const lote = emails.slice(i, i + 500)
    if (!lote.length) continue
    for (const u of await redis.mget<(Usuario | null)[]>(...lote.map(e => `usuario:${e}`))) if (u?.email && u.role !== 'cliente') saida.push(u)
  }
  return saida
}

async function lerQuadro(): Promise<Salvo> {
  const s = await redis.get<Salvo>(CHAVE).catch(() => null)
  return { funcoes: normalizarFuncoes(s?.funcoes), ...(s?.atualizadoEm ? { atualizadoEm: s.atualizadoEm } : {}), ...(s?.atualizadoPorNome ? { atualizadoPorNome: s.atualizadoPorNome } : {}) }
}

export async function GET() {
  const session = await getServerSession(authOptions)
  const role = String((session?.user as any)?.role || '')
  if (!session || role === 'cliente') return NextResponse.json({ error: 'não autorizado' }, { status: 401 })
  const [quadro, time] = await Promise.all([lerQuadro(), equipe()])
  return NextResponse.json({
    ...quadro,
    podeEditar: role === 'admin',
    equipe: time
      .map(u => ({ email: u.email.trim().toLowerCase(), nome: u.nome || u.email, role: u.role, ...(u.foto ? { foto: u.foto } : {}) }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt')),
  })
}

export async function PUT(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session || (session.user as any).role !== 'admin') return NextResponse.json({ error: 'só o admin edita o quadro de funções' }, { status: 403 })
  const b = await req.json().catch(() => null)
  if (!b || typeof b !== 'object') return NextResponse.json({ error: 'corpo inválido' }, { status: 400 })
  let funcoes: Funcao[]
  if (b.usarModelo) {
    const atual = await lerQuadro()
    if (atual.funcoes.length) return NextResponse.json({ error: 'o quadro já tem funções; o modelo só entra com ele vazio' }, { status: 409 })
    funcoes = modeloFuncoes(await equipe())
  } else {
    if (!Array.isArray(b.funcoes)) return NextResponse.json({ error: 'faltou a lista de funções' }, { status: 400 })
    funcoes = normalizarFuncoes(b.funcoes)
  }
  const salvo: Salvo = { funcoes, atualizadoEm: new Date().toISOString(), atualizadoPorNome: String(session.user?.name || '') }
  await redis.set(CHAVE, salvo)
  return NextResponse.json({ ok: true, ...salvo })
}
