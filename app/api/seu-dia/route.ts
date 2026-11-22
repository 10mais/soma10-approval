import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { redis, type Usuario, type Agendamento, type Tarefa, type CrmNegocio } from '@/lib/redis'
import { clientesAtivosIds } from '@/lib/cache'
import { diaDoInstante } from '@/lib/datas'
import { normalizarDia, virarDia, itensAutomaticos, type EstadoDia } from '@/lib/seuDia'

export const runtime = 'nodejs'

// SEU DIA (pedido do dono em 22/11/2026; regras em lib/seuDia).
// GET: o dia de quem está logado — ou, para o admin, o de outra pessoa
// (`?email=`), só para ler — com o que entra sozinho em "Fazer hoje".
// PUT: grava o próprio dia. Ninguém grava o dia de outra pessoa.
// Chave: `seudia:{email}`. O dia é o de Brasília: a rota roda em UTC.

const chave = (email: string) => `seudia:${email.trim().toLowerCase()}`

async function porSet<T>(set: string, prefixo: string): Promise<T[]> {
  const ids = await redis.smembers(set).catch(() => [] as string[])
  const saida: T[] = []
  for (let i = 0; i < ids.length; i += 500) {
    const lote = ids.slice(i, i + 500)
    if (!lote.length) continue
    const regs = await redis.mget<(T | null)[]>(...lote.map(id => `${prefixo}${id}`))
    for (const r of regs) if (r) saida.push(r)
  }
  return saida
}

const hojeBR = () => diaDoInstante(new Date().toISOString())

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions)
  const role = String((session?.user as any)?.role || '')
  if (!session || role === 'cliente') return NextResponse.json({ error: 'não autorizado' }, { status: 401 })
  const eu = String(session.user?.email || '').trim().toLowerCase()
  const pedido = String(req.nextUrl.searchParams.get('email') || '').trim().toLowerCase()
  const alvo = pedido || eu
  const deOutro = alvo !== eu
  if (!alvo) return NextResponse.json({ error: 'sem e-mail na sessão' }, { status: 400 })
  if (deOutro && role !== 'admin') return NextResponse.json({ error: 'só o admin vê o dia de outra pessoa' }, { status: 403 })

  const hoje = hojeBR()
  const usuarios = (await porSet<Usuario>('usuarios', 'usuario:')).filter(u => u?.email && u.role !== 'cliente')
  const dono = usuarios.find(u => u.email.trim().toLowerCase() === alvo)
  if (deOutro && !dono) return NextResponse.json({ error: 'pessoa não encontrada' }, { status: 404 })

  const bruto = await redis.get<EstadoDia>(chave(alvo)).catch(() => null)
  const estado = virarDia(normalizarDia(bruto, hoje), hoje)
  // A virada fica gravada só quando é o próprio dia: olhar o dia de alguém não mexe nele.
  if (!deOutro && bruto && (bruto as any).dia !== estado.dia) {
    await redis.set(chave(alvo), { ...estado, atualizadoEm: new Date().toISOString() }).catch(() => {})
  }

  const [agendamentos, tarefasTodas, negocios, ativos] = await Promise.all([
    porSet<Agendamento>('agendamentos', 'agendamento:'),
    porSet<Tarefa>('tarefas', 'tarefa:'),
    porSet<CrmNegocio>('crm:negocios', 'negocio:'),
    clientesAtivosIds(),
  ])
  // Mesma regra da lista de tarefas: cliente arquivado/excluído some (tarefa interna fica).
  const tarefas = tarefasTodas.filter(t => !t.clienteId || ativos.has(t.clienteId))
  const auto = itensAutomaticos({
    pessoa: { email: alvo, nome: dono?.nome, role: dono?.role || role },
    equipe: usuarios.map(u => ({ role: u.role })),
    // Só o que a regra lê: o prontuário da consulta nunca passa por aqui.
    agendamentos: agendamentos.map(a => ({ id: a.id, status: a.status, dataInicio: a.dataInicio, pacienteNome: a.pacienteNome, servico: a.servico, profissionalEmail: a.profissionalEmail, contatoId: a.contatoId })),
    tarefas: tarefas as any,
    negocios: negocios as any,
    hoje,
  })

  return NextResponse.json({
    hoje,
    estado,
    auto,
    pessoa: { email: alvo, nome: dono?.nome || String(session.user?.name || alvo) },
    ...(role === 'admin' ? {
      equipe: usuarios.map(u => ({ email: u.email.trim().toLowerCase(), nome: u.nome || u.email })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt')),
    } : {}),
  })
}

export async function PUT(req: NextRequest) {
  const session = await getServerSession(authOptions)
  const role = String((session?.user as any)?.role || '')
  if (!session || role === 'cliente') return NextResponse.json({ error: 'não autorizado' }, { status: 401 })
  const eu = String(session.user?.email || '').trim().toLowerCase()
  if (!eu) return NextResponse.json({ error: 'sem e-mail na sessão' }, { status: 400 })
  const b = await req.json().catch(() => null)
  if (!b || typeof b !== 'object') return NextResponse.json({ error: 'corpo inválido' }, { status: 400 })
  const hoje = hojeBR()
  // Aba aberta desde ontem: o que ela manda passa pela virada antes de gravar.
  const estado = virarDia(normalizarDia(b, hoje), hoje)
  await redis.set(chave(eu), { ...estado, atualizadoEm: new Date().toISOString() })
  return NextResponse.json({ ok: true, estado })
}
