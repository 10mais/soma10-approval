import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { v4 as uuid } from 'uuid'
import { authOptions } from '@/lib/auth'
import { type Agendamento, type CrmContato } from '@/lib/redis'
import { getPerfilInstancia } from '@/lib/perfisInstancia'
import { normNome } from '@/lib/painelClinica'
import { consultaDaLinha, chaveConsulta, IndiceContatos, STATUS_IMPORT, type StatusImport } from '@/lib/importacao'
import { carregarContatos, carregarAgendamentos, carregarEquipe, gravarEmBloco, salvarLote, type LoteImportacao } from '@/lib/importacaoServidor'

export const runtime = 'nodejs'
export const maxDuration = 300

// IMPORTAR A AGENDA DO SISTEMA ANTERIOR (pedido do dono em 22/11/2026; regras
// em lib/importacao). Só o admin, só na clínica. `simular: true` só conta.
// - Consultas futuras e o histórico entram na Agenda com a marca `importacao`
//   (fora do "agendou" do painel e das metas).
// - A paciente é achada pelo CPF, telefone ou nome (único); sem achar, é criada
//   quando `criarPacientes` está ligado.
// - Mesma paciente no mesmo minuto = consulta repetida, fica de fora.
const MAX_LINHAS = 20000

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session || (session.user as any).role !== 'admin') return NextResponse.json({ error: 'só o admin importa dados' }, { status: 403 })
  if ((await getPerfilInstancia()) !== 'clinica') return NextResponse.json({ error: 'a importação do sistema anterior é do perfil clínica' }, { status: 404 })
  const b = await req.json().catch(() => null)
  const linhas: Record<string, string>[] = Array.isArray(b?.linhas) ? b.linhas.slice(0, MAX_LINHAS) : []
  if (!linhas.length) return NextResponse.json({ error: 'nenhuma linha para importar' }, { status: 400 })
  const simular = !!b?.simular
  const criarPacientes = b?.criarPacientes !== false
  const autor = String(session.user?.name || session.user?.email || 'Importação')

  const [contatos, agendamentos, equipe] = await Promise.all([carregarContatos(), carregarAgendamentos(), carregarEquipe()])
  // Escolhas da tela, conferidas aqui: profissional tem de ser alguém da equipe; situação tem de existir.
  const porEmail = new Map(equipe.map(u => [u.email.toLowerCase(), u]))
  const profissionais: Record<string, { email: string; nome: string }> = {}
  for (const [valor, email] of Object.entries((b?.profissionais || {}) as Record<string, string>)) {
    const u = porEmail.get(String(email || '').toLowerCase())
    if (u) profissionais[valor] = { email: u.email, nome: u.nome || u.email }
  }
  const status: Record<string, StatusImport> = {}
  for (const [valor, st] of Object.entries((b?.status || {}) as Record<string, string>)) if (STATUS_IMPORT.includes(st as StatusImport)) status[valor] = st as StatusImport

  const indice = new IndiceContatos(contatos)
  const vistas = new Set(agendamentos.map(a => chaveConsulta(a.contatoId || normNome(a.pacienteNome), a.dataInicio)))
  const agora = new Date()
  const agoraIso = agora.toISOString()
  const loteId = uuid()
  const novosContatos: CrmContato[] = []
  const novas: Agendamento[] = []
  let repetidas = 0, semHora = 0, semProfissional = 0
  const porStatus: Record<string, number> = {}
  const invalidas: { linha: number; motivo: string }[] = []

  linhas.forEach((l, i) => {
    const r = consultaDaLinha(l, { profissionais, status, agoraMs: agora.getTime() })
    if (r.ok === false) { invalidas.push({ linha: i + 1, motivo: r.motivo }); return }
    const c = r.c
    let contatoId = indice.achar({ cpf: c.cpf, telefone: c.pacienteTelefone, nome: c.pacienteNome }, true) || undefined
    if (!contatoId && criarPacientes) {
      const novo = {
        id: uuid(), nome: c.pacienteNome, tipo: c.status === 'atendido' ? 'paciente' : 'lead',
        ...(c.pacienteTelefone ? { telefone: c.pacienteTelefone } : {}), ...(c.cpf ? { cpfCnpj: c.cpf } : {}),
        criadoPor: 'Importação', criadoEm: agoraIso, atualizadoEm: agoraIso,
      } as CrmContato
      novosContatos.push(novo)
      indice.registrar(novo)
      contatoId = novo.id
    } else if (contatoId && c.status === 'atendido') {
      // Quem veio a uma consulta é paciente: o lead criado nesta mesma importação sobe de tipo.
      const criado = novosContatos.find(n => n.id === contatoId)
      if (criado && criado.tipo === 'lead') criado.tipo = 'paciente'
    }
    const chave = chaveConsulta(contatoId || normNome(c.pacienteNome), c.dataInicio)
    if (vistas.has(chave)) { repetidas++; return }
    vistas.add(chave)
    if (c.semHora) semHora++
    if (!c.profissionalEmail) semProfissional++
    porStatus[c.status] = (porStatus[c.status] || 0) + 1
    const { cpf: _cpf, semHora: _sh, ...resto } = c
    novas.push({ id: uuid(), ...resto, ...(contatoId ? { contatoId } : {}), criadoEm: agoraIso, criadoPor: 'Importação', importacao: loteId } as Agendamento)
  })

  const futuras = novas.filter(a => new Date(a.dataInicio).getTime() >= agora.getTime()).length
  const resumo = {
    total: linhas.length, novas: novas.length, repetidas, futuras, passadas: novas.length - futuras, porStatus,
    pacientesNovos: novosContatos.length, semHora, semProfissional, invalidas: invalidas.length, exemplosInvalidas: invalidas.slice(0, 10),
  }
  if (simular) return NextResponse.json({ ok: true, simulacao: true, ...resumo })

  await gravarEmBloco('contato:', 'crm:contatos', novosContatos)
  await gravarEmBloco('agendamento:', 'agendamentos', novas)
  const lote: LoteImportacao = {
    id: loteId, tipo: 'agenda', em: agoraIso, porNome: autor, arquivo: String(b?.arquivo || '').slice(0, 120),
    contatos: novosContatos.map(c => c.id), agendamentos: novas.map(a => a.id), completados: 0,
  }
  await salvarLote(lote)
  return NextResponse.json({ ok: true, ...resumo, loteId })
}
