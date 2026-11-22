import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { v4 as uuid } from 'uuid'
import { authOptions } from '@/lib/auth'
import { redis, Cliente, Tarefa, Usuario } from '@/lib/redis'
import { chavesSaude } from '@/lib/saudeDados'
import { PREFIXO_ACAO } from '@/lib/saudeCliente'
import { fimDoDiaBR, inicioDoDiaBR, diaDoInstante, ehData } from '@/lib/datas'
import { notificar } from '@/lib/notificacoes'

export const runtime = 'nodejs'

// PLANO DE AÇÃO da saúde do cliente (Mudança 4, decisão 7 de 22/11): a ação vira uma TAREFA do
// cliente — aparece no quadro, ganha aviso de prazo, conta nas vagas — e o painel acompanha o
// status dela até a conclusão. Um plano por cliente por vez; criar outro substitui o vínculo.
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  const role = (session?.user as any)?.role
  if (!session || !['admin', 'gerente'].includes(role)) return NextResponse.json({ error: 'nao autorizado' }, { status: 401 })
  const b = await req.json().catch(() => ({}))
  const titulo = typeof b.titulo === 'string' ? b.titulo.trim().slice(0, 160) : ''
  const email = typeof b.responsavelEmail === 'string' ? b.responsavelEmail.trim().toLowerCase() : ''
  const prazo = typeof b.prazo === 'string' && ehData(b.prazo) ? b.prazo : ''
  if (!titulo || !email || !prazo) return NextResponse.json({ error: 'Preencha o que fazer, o responsável e o prazo.' }, { status: 400 })
  const cliente = await redis.get<Cliente>(`cliente:${b.clienteId}`)
  if (!cliente) return NextResponse.json({ error: 'cliente não encontrado' }, { status: 404 })
  const resp = await redis.get<Usuario>(`usuario:${email}`)
  if (!resp) return NextResponse.json({ error: 'responsável não encontrado' }, { status: 400 })

  const agora = new Date().toISOString()
  const autor = session.user?.name || 'Saúde dos clientes'
  const tarefa: Tarefa = {
    id: uuid(), titulo: `${PREFIXO_ACAO}${titulo}`,
    descricao: `Plano de ação da saúde do cliente${typeof b.motivo === 'string' && b.motivo ? ` (motivo: ${b.motivo.slice(0, 120)})` : ''}. Concluir esta tarefa conclui o plano no painel Saúde dos clientes.`,
    tipo: 'estrategia', status: 'a_fazer', prioridade: 'alta',
    responsavelEmail: email, responsavelNome: resp.nome || email,
    clienteId: cliente.id, clienteNome: cliente.nome,
    dataInicio: inicioDoDiaBR(diaDoInstante(agora)), prazo: fimDoDiaBR(prazo),
    criadoPor: autor, criadoEm: agora, atualizadoEm: agora,
    atividades: [{ id: uuid(), tipo: 'criacao', descricao: 'Criada pelo plano de ação da saúde do cliente', autor, criadoEm: agora }],
    comentarios: [],
  }
  await redis.set(`tarefa:${tarefa.id}`, tarefa)
  await redis.sadd('tarefas', tarefa.id)
  await redis.set(chavesSaude.acao(cliente.id), { tarefaId: tarefa.id, criadoEm: agora, por: (session.user as any)?.email })
  if (email !== (session.user as any)?.email) await notificar(email, 'tarefa_atribuida', `Plano de ação: ${cliente.nome}`, titulo, undefined, tarefa.id).catch(() => {})
  return NextResponse.json({ ok: true, tarefaId: tarefa.id })
}
