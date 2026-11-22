import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { v4 as uuid } from 'uuid'
import { authOptions } from '@/lib/auth'
import { type CrmContato } from '@/lib/redis'
import { getPerfilInstancia } from '@/lib/perfisInstancia'
import { pacienteDaLinha, completarContato, IndiceContatos } from '@/lib/importacao'
import { carregarContatos, gravarEmBloco, salvarLote, type LoteImportacao } from '@/lib/importacaoServidor'

export const runtime = 'nodejs'
export const maxDuration = 300

// IMPORTAR PACIENTES DO SISTEMA ANTERIOR (pedido do dono em 22/11/2026; regras
// em lib/importacao). Só o admin, só na clínica. `simular: true` só conta.
// Paciente que já existe (mesmo CPF ou telefone; sem os dois, mesmo nome) só
// ganha o que estava em branco. Tudo o que for criado entra num lote que pode
// ser desfeito.
const MAX_LINHAS = 20000

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session || (session.user as any).role !== 'admin') return NextResponse.json({ error: 'só o admin importa dados' }, { status: 403 })
  if ((await getPerfilInstancia()) !== 'clinica') return NextResponse.json({ error: 'a importação do sistema anterior é do perfil clínica' }, { status: 404 })
  const b = await req.json().catch(() => null)
  const linhas: Record<string, string>[] = Array.isArray(b?.linhas) ? b.linhas.slice(0, MAX_LINHAS) : []
  if (!linhas.length) return NextResponse.json({ error: 'nenhuma linha para importar' }, { status: 400 })
  const tipo: 'paciente' | 'lead' = b?.tipo === 'lead' ? 'lead' : 'paciente'
  const simular = !!b?.simular
  const autor = String(session.user?.name || session.user?.email || 'Importação')

  const existentes = await carregarContatos()
  const porId = new Map(existentes.map(c => [c.id, c]))
  const indice = new IndiceContatos(existentes)
  const agora = new Date().toISOString()
  const novos: CrmContato[] = []
  const completados = new Map<string, CrmContato>()
  let iguais = 0
  const invalidas: { linha: number; motivo: string }[] = []

  linhas.forEach((l, i) => {
    const r = pacienteDaLinha(l, tipo)
    if (r.ok === false) { invalidas.push({ linha: i + 1, motivo: r.motivo }); return }
    const semChave = !r.p.cpfCnpj && !r.p.telefone
    const id = indice.achar({ cpf: r.p.cpfCnpj, telefone: r.p.telefone, nome: r.p.nome }, semChave)
    if (id) {
      const atual = completados.get(id) || porId.get(id) || novos.find(n => n.id === id)
      if (!atual) return
      const { contato, mudou } = completarContato(atual, r.p)
      if (!mudou) { iguais++; return }
      if (novos.some(n => n.id === id)) novos.splice(novos.findIndex(n => n.id === id), 1, contato)
      else completados.set(id, { ...contato, atualizadoEm: agora })
      return
    }
    const novo: CrmContato = { id: uuid(), ...r.p, tipo: r.p.tipo as any, criadoPor: 'Importação', criadoEm: agora, atualizadoEm: agora } as CrmContato
    novos.push(novo)
    indice.registrar(novo)
  })

  const resumo = { total: linhas.length, novos: novos.length, completados: completados.size, iguais, invalidas: invalidas.length, exemplosInvalidas: invalidas.slice(0, 10) }
  if (simular) return NextResponse.json({ ok: true, simulacao: true, ...resumo })

  await gravarEmBloco('contato:', 'crm:contatos', novos)
  await gravarEmBloco('contato:', null, Array.from(completados.values()))
  const lote: LoteImportacao = {
    id: uuid(), tipo: 'pacientes', em: agora, porNome: autor, arquivo: String(b?.arquivo || '').slice(0, 120),
    contatos: novos.map(c => c.id), agendamentos: [], completados: completados.size,
  }
  await salvarLote(lote)
  return NextResponse.json({ ok: true, ...resumo, loteId: lote.id })
}
