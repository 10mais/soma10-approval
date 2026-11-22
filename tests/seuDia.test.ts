import { describe, it, expect } from 'vitest'
import {
  normalizarDia, virarDia, sobrasSaoDeOntem, trazerSobras, adicionarPrioridade, adicionarItem, alternarItem,
  alternarAuto, adicionarIdeia, feitosPorUltimo, itensAutomaticos, recebeConfirmacoes, estadoVazio, MAX_PRIORIDADES,
  type EstadoDia, type AgendamentoDia, type NegocioDia,
} from '@/lib/seuDia'

// O dia é o de Brasília (lib/datas): os instantes levam o fuso explícito para o
// teste valer igual na máquina do dono e no build da Vercel, que roda em UTC.
const HOJE = '2026-11-22'
const br = (dia: string, hora: string) => `${dia}T${hora}:00-03:00`

const estado = (parcial: Partial<EstadoDia>): EstadoDia => ({ ...estadoVazio('2026-11-21'), ...parcial })

describe('virada do dia', () => {
  it('no mesmo dia nada muda', () => {
    const e = estado({ dia: HOJE, itens: [{ id: 'a', texto: 'Ligar para o laboratório' }] })
    expect(virarDia(e, HOJE)).toBe(e)
  })
  it('no dia seguinte o que ficou aberto vira "Ficou de ontem"; feito some; checks recomeçam; ideias ficam', () => {
    const e = estado({
      prioridades: [{ id: 'p1', texto: 'Fechar a escala de sábado' }, { id: 'p2', texto: 'Pagar o fornecedor', feito: true }],
      itens: [{ id: 'i1', texto: 'Separar fotos de antes e depois' }],
      feitosAuto: ['tar:9'],
      ideias: [{ id: 'd1', texto: 'Pacote de verão' }],
    })
    const v = virarDia(e, HOJE)
    expect(v.dia).toBe(HOJE)
    expect(v.prioridades).toEqual([])
    expect(v.itens).toEqual([])
    expect(v.feitosAuto).toEqual([])
    expect(v.sobras.map(s => s.texto)).toEqual(['Fechar a escala de sábado', 'Separar fotos de antes e depois'])
    expect(v.sobras.every(s => s.dia === '2026-11-21')).toBe(true)
    expect(v.ideias).toEqual(e.ideias)
    expect(sobrasSaoDeOntem(v, HOJE)).toBe(true)
  })
  it('o que não foi trazido continua guardado e não repete o mesmo texto (com ou sem acento)', () => {
    const e = estado({
      dia: '2026-11-20',
      sobras: [{ id: 's1', texto: 'Conferir estoque', dia: '2026-11-19' }],
      itens: [{ id: 'i2', texto: 'conferir ESTOQUE' }, { id: 'i3', texto: 'Ligar para a Ana' }],
    })
    const v = virarDia(e, HOJE)
    expect(v.sobras.map(s => s.id)).toEqual(['s1', 'i3'])
    expect(sobrasSaoDeOntem(v, HOJE)).toBe(false)
  })
  it('trazer para hoje põe as sobras no topo da lista e esvazia a faixa', () => {
    const e: EstadoDia = { ...estadoVazio(HOJE), sobras: [{ id: 's1', texto: 'Conferir estoque', dia: '2026-11-21' }], itens: [{ id: 'i1', texto: 'Novo item' }] }
    const t = trazerSobras(e)
    expect(t.itens.map(i => i.id)).toEqual(['s1', 'i1'])
    expect(t.sobras).toEqual([])
  })
})

describe('operações do dia', () => {
  it('até 3 prioridades; texto vazio não entra', () => {
    let e = estadoVazio(HOJE)
    for (let i = 0; i < 5; i++) e = adicionarPrioridade(e, 'p' + i, `Prioridade ${i}`)
    expect(e.prioridades).toHaveLength(MAX_PRIORIDADES)
    expect(adicionarItem(e, 'x', '   ').itens).toHaveLength(0)
  })
  it('marcar alterna; o feito desce para o fim sem bagunçar o resto', () => {
    let e = adicionarItem(adicionarItem(adicionarItem(estadoVazio(HOJE), 'a', 'A'), 'b', 'B'), 'c', 'C') // novo entra no topo: C, B, A
    e = alternarItem(e, 'itens', 'c')
    expect(feitosPorUltimo(e.itens).map(i => i.id)).toEqual(['b', 'a', 'c'])
    expect(alternarItem(e, 'itens', 'c').itens.find(i => i.id === 'c')?.feito).toBe(false)
  })
  it('item automático marcado fica guardado pelo id só no dia', () => {
    const e = alternarAuto(estadoVazio(HOJE), 'ag:1')
    expect(e.feitosAuto).toEqual(['ag:1'])
    expect(alternarAuto(e, 'ag:1').feitosAuto).toEqual([])
  })
  it('ideia nova entra no topo', () => {
    const e = adicionarIdeia(adicionarIdeia(estadoVazio(HOJE), 'd1', 'Primeira', 'x'), 'd2', 'Segunda', 'y')
    expect(e.ideias.map(i => i.texto)).toEqual(['Segunda', 'Primeira'])
  })
  it('o que vem da tela é limpo: dia no futuro vira hoje, lixo e id repetido saem, prioridade passa de 3 não', () => {
    const n = normalizarDia({
      dia: '2026-11-30',
      prioridades: [{ id: '1', texto: 'a' }, { id: '2', texto: 'b' }, { id: '3', texto: 'c' }, { id: '4', texto: 'd' }],
      itens: [{ id: 'x', texto: 'ok' }, { id: 'x', texto: 'repetido' }, { id: '', texto: 'sem id' }, { id: 'y', texto: '   ' }, 'lixo'],
      feitosAuto: ['ag:1', 'ag:1', 7, ''],
      ideias: 'nao e lista',
    }, HOJE)
    expect(n.dia).toBe(HOJE)
    expect(n.prioridades).toHaveLength(3)
    expect(n.itens).toEqual([{ id: 'x', texto: 'ok' }])
    expect(n.feitosAuto).toEqual(['ag:1', '7'])
    expect(n.ideias).toEqual([])
  })
})

describe('o que entra sozinho em "Fazer hoje"', () => {
  const equipe = [{ email: 'dra@x', role: 'usuario' }, { email: 'ana@x', role: 'vendas' }, { email: 'w@x', role: 'admin' }]
  const ag = (id: string, prof: string, status: string, dataInicio: string, pacienteNome = 'Paciente ' + id): AgendamentoDia => ({ id, status, dataInicio, profissionalEmail: prof, pacienteNome })
  const AGENDA: AgendamentoDia[] = [
    ag('a1', 'dra@x', 'confirmado', br(HOJE, '10:00')),
    ag('a2', 'DRA@x', 'agendado', br(HOJE, '23:30')),       // 02:30 UTC do dia 23: ainda é hoje em Brasília
    ag('a3', 'dra@x', 'agendado', br('2026-11-23', '00:30')), // amanhã
    ag('a4', 'dra@x', 'atendido', br(HOJE, '08:00')),
    ag('a5', 'dra@x', 'cancelado', br(HOJE, '09:00')),
    ag('a6', 'outra@x', 'agendado', br(HOJE, '11:00')),
  ]
  const base = { equipe, agendamentos: AGENDA, tarefas: [], negocios: [], hoje: HOJE }

  it('consultas da profissional hoje que ainda vão acontecer, na ordem do horário', () => {
    const itens = itensAutomaticos({ ...base, pessoa: { email: 'dra@x', role: 'usuario' } })
    expect(itens.filter(i => i.origem === 'agenda').map(i => i.refId)).toEqual(['a1', 'a2'])
    expect(itens.some(i => i.origem === 'confirmacao')).toBe(false)
  })
  it('a Comercial recebe as confirmações de hoje e de amanhã ainda "agendado"', () => {
    const conf = itensAutomaticos({ ...base, pessoa: { email: 'ana@x', role: 'vendas' } }).filter(i => i.origem === 'confirmacao')
    expect(conf.map(i => i.refId)).toEqual(['a6', 'a2', 'a3'])
    expect(conf.find(i => i.refId === 'a3')?.amanha).toBe(true)
  })
  it('sem Comercial na equipe, as confirmações vão para o admin', () => {
    expect(recebeConfirmacoes({ email: 'w@x', role: 'admin' }, equipe)).toBe(false)
    expect(recebeConfirmacoes({ email: 'w@x', role: 'admin' }, equipe.filter(u => u.role !== 'vendas'))).toBe(true)
    expect(recebeConfirmacoes({ email: 'dra@x', role: 'usuario' }, [])).toBe(false)
  })
  it('tarefas abertas da pessoa que vencem hoje ou já venceram; a atrasada primeiro', () => {
    const tarefas = [
      { id: 't1', titulo: 'Repor luvas', status: 'a_fazer', responsavelEmail: 'dra@x', prazo: br(HOJE, '23:59') },
      { id: 't2', titulo: 'Revisar fotos', status: 'em_andamento', responsavelEmail: 'dra@x', prazo: br('2026-11-20', '23:59') },
      { id: 't3', titulo: 'Amanhã', status: 'a_fazer', responsavelEmail: 'dra@x', prazo: br('2026-11-23', '23:59') },
      { id: 't4', titulo: 'Feita', status: 'concluido', responsavelEmail: 'dra@x', prazo: br(HOJE, '23:59') },
      { id: 't5', titulo: 'De outra pessoa', status: 'a_fazer', responsavelEmail: 'ana@x', prazo: br(HOJE, '23:59') },
      { id: 't6', titulo: 'Excluída', status: 'a_fazer', responsavelEmail: 'dra@x', prazo: br(HOJE, '23:59'), excluidoEm: 'x' },
    ]
    const itens = itensAutomaticos({ ...base, agendamentos: [], tarefas, pessoa: { email: 'dra@x', role: 'usuario' } })
    expect(itens.map(i => i.refId)).toEqual(['t2', 't1'])
    expect(itens[0].atrasado).toBe(true)
    expect(itens[1].atrasado).toBeUndefined()
  })
  it('funil: próximo contato e toques da cadência vencidos das oportunidades abertas da pessoa', () => {
    const negocios: NegocioDia[] = [
      { id: 'n1', titulo: 'Harmonização da Bia', status: 'aberto', dono: 'ana@x', contatoId: 'c1', proximoFollowUp: '2026-11-21', agendamentos: [{ id: 'k1', quando: HOJE, titulo: 'Mandar orçamento' }, { id: 'k2', quando: '2026-11-25', titulo: 'Depois' }, { id: 'k3', quando: HOJE, titulo: 'Feito', feito: true }] },
      { id: 'n2', titulo: 'Ganho', status: 'ganho', dono: 'ana@x', proximoFollowUp: HOJE },
      { id: 'n3', titulo: 'De outro dono', status: 'aberto', dono: 'w@x', proximoFollowUp: HOJE },
    ]
    const funil = itensAutomaticos({ ...base, agendamentos: [], negocios, pessoa: { email: 'ana@x', role: 'vendas' } })
    expect(funil.map(i => i.id)).toEqual(['neg:n1', 'cad:n1:k1'])
    expect(funil[0]).toMatchObject({ atrasado: true, contatoId: 'c1', titulo: 'Harmonização da Bia' })
    expect(funil[1]).toMatchObject({ titulo: 'Mandar orçamento', contexto: 'Harmonização da Bia' })
    expect(funil[1].atrasado).toBeUndefined()
  })
  it('sem e-mail ou sem dia válido, nada entra', () => {
    expect(itensAutomaticos({ ...base, pessoa: { email: '' } })).toEqual([])
    expect(itensAutomaticos({ ...base, hoje: 'ontem', pessoa: { email: 'dra@x' } })).toEqual([])
  })
})
