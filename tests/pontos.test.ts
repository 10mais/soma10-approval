import { describe, it, expect } from 'vitest'
import {
  normalizarConfig, somarMeses, lotesGanhos, resumoPontos, podeResgatar, jornadaDaPaciente, proximaConsulta, primeiroNome,
  type ConfigPontos, type AgendamentoPontos, type ResgatePontos,
} from '@/lib/pontos'

// Instantes com o fuso de Brasília explícito: o teste vale igual aqui e na Vercel (UTC).
const br = (dia: string, hora = '10:00') => `${dia}T${hora}:00-03:00`
const HOJE = '2026-11-22'
const config = (parcial: Partial<ConfigPontos> = {}): ConfigPontos => ({
  ...normalizarConfig({ ativo: true, inicio: '2025-01-01' }, HOJE),
  catalogo: [{ id: 'limpeza', nome: 'Limpeza de pele', pontos: 250 }, { id: 'botox', nome: 'Toxina botulínica (uma área)', pontos: 1200 }],
  ...parcial,
})
const at = (id: string, dia: string, valor: number, procs: string[] = ['Limpeza de pele'], status = 'atendido'): AgendamentoPontos =>
  ({ id, status, dataInicio: br(dia), valorInvestido: valor, procedimentosRealizados: procs })
const resgate = (id: string, dia: string, pontos: number, itemNome = 'Limpeza de pele'): ResgatePontos =>
  ({ id, itemId: 'limpeza', itemNome, pontos, em: br(dia, '15:00'), porNome: 'Ana' })

describe('configuração', () => {
  it('nasce desligada: 1 ponto a cada R$ 10, 12 meses, valendo a partir de hoje', () => {
    expect(normalizarConfig(null, HOJE)).toEqual({ ativo: false, reaisPorPonto: 10, validadeMeses: 12, inicio: HOJE, catalogo: [] })
  })
  it('limpa o catálogo e o WhatsApp', () => {
    const c = normalizarConfig({ catalogo: [{ id: 'a', nome: ' Limpeza ', pontos: '250' }, { id: 'a', nome: 'Repetido', pontos: 9 }, { id: 'b', nome: 'Sem pontos', pontos: 0 }, { id: '', nome: 'x', pontos: 5 }], whatsapp: '+55 (55) 99999-0000' }, HOJE)
    expect(c.catalogo).toEqual([{ id: 'a', nome: 'Limpeza', pontos: 250 }])
    expect(c.whatsapp).toBe('5555999990000')
  })
  it('vencimento: o mesmo dia N meses depois, respeitando o fim do mês', () => {
    expect(somarMeses('2026-11-22', 12)).toBe('2027-11-22')
    expect(somarMeses('2026-01-31', 1)).toBe('2026-02-28')
    expect(somarMeses('2027-12-15', 2)).toBe('2028-02-15')
  })
})

describe('pontos ganhos', () => {
  it('só atendimento pago, a partir do início, 1 ponto a cada R$ 10 (sobra de centavos e reais não vira ponto)', () => {
    const lotes = lotesGanhos([
      at('a1', '2026-10-05', 1255),
      at('a2', '2026-10-06', 9),                        // menos de R$ 10: nenhum ponto
      at('a3', '2026-10-07', 800, [], 'confirmado'),     // não atendido
      at('a4', '2024-12-30', 5000),                      // antes do início do programa
      { id: 'a5', status: 'atendido', dataInicio: br('2026-10-08'), servico: 'Peeling' }, // sem valor
    ], config())
    expect(lotes.map(l => [l.id, l.pontos, l.vence])).toEqual([['a1', 125, '2027-10-05']])
  })
  it('sem procedimento anotado, vale o serviço da consulta', () => {
    const [l] = lotesGanhos([{ id: 'a', status: 'atendido', dataInicio: br('2026-10-05'), valorInvestido: 300, servico: 'Avaliação' }], config())
    expect(l.procedimentos).toEqual(['Avaliação'])
  })
})

describe('saldo, resgate e vencimento', () => {
  it('soma os lotes válidos e mostra o próximo resgate', () => {
    const r = resumoPontos({ config: config(), agendamentos: [at('a1', '2026-10-05', 1500), at('a2', '2026-11-10', 700)], resgates: [], hoje: HOJE })
    expect(r.saldo).toBe(220)
    expect(r.proximo).toEqual({ item: { id: 'limpeza', nome: 'Limpeza de pele', pontos: 250 }, faltam: 30 })
    expect(r.disponiveis).toEqual([])
  })
  it('o resgate gasta primeiro o lote mais antigo e entra no extrato', () => {
    const r = resumoPontos({ config: config(), agendamentos: [at('a1', '2026-03-01', 2000), at('a2', '2026-11-01', 1500)], resgates: [resgate('r1', '2026-11-15', 250)], hoje: HOJE })
    expect(r.saldo).toBe(100)
    expect(r.extrato.map(e => e.tipo)).toEqual(['resgate', 'ganho', 'ganho'])
    expect(r.disponiveis).toEqual([])
  })
  it('lote vencido sai do saldo e aparece no extrato no dia seguinte ao vencimento', () => {
    const r = resumoPontos({ config: config({ validadeMeses: 12 }), agendamentos: [at('velho', '2025-10-01', 1000), at('novo', '2026-11-01', 500)], resgates: [resgate('r1', '2025-12-01', 40)], hoje: HOJE })
    expect(r.saldo).toBe(50)
    const vencido = r.extrato.find(e => e.tipo === 'vencido')!
    expect(vencido).toMatchObject({ dia: '2026-10-02', pontos: 60, refId: 'velho' })
  })
  it('avisa o que vence nos próximos 30 dias', () => {
    const r = resumoPontos({ config: config(), agendamentos: [at('a1', '2025-12-10', 800), at('a2', '2026-06-01', 300)], resgates: [], hoje: HOJE })
    expect(r.vencendo).toEqual([{ pontos: 80, vence: '2026-12-10' }])
  })
  it('resgate que passou do saldo da época (valor do ponto mudou depois) sai do saldo de hoje, sem ficar negativo', () => {
    const r = resumoPontos({ config: config({ reaisPorPonto: 20 }), agendamentos: [at('a1', '2026-10-01', 2500)], resgates: [resgate('r1', '2026-10-10', 250)], hoje: HOJE })
    expect(r.saldo).toBe(0)
  })
  it('quem registra o resgate: admin e comercial', () => {
    expect(['admin', 'vendas', 'gerente', 'usuario', undefined].map(podeResgatar)).toEqual([true, true, false, false, false])
  })
})

describe('o que a paciente vê pelo link', () => {
  const ags = [at('a1', '2026-10-05', 1500, ['Limpeza de pele', 'Peeling']), at('antes', '2024-05-01', 900, ['Avaliação']), { id: 'f', status: 'confirmado', dataInicio: br('2026-12-02', '14:30'), servico: 'Retorno' }]
  const resumo = resumoPontos({ config: config(), agendamentos: ags, resgates: [resgate('r1', '2026-11-20', 100, 'Brinde')], hoje: HOJE })
  it('a jornada traz atendimentos com procedimentos e pontos, e os resgates; valor pago fica de fora', () => {
    const j = jornadaDaPaciente(ags, resumo)
    expect(j.map(m => [m.tipo, m.dia, m.pontos ?? null])).toEqual([['resgate', '2026-11-20', 100], ['atendimento', '2026-10-05', 150], ['atendimento', '2024-05-01', null]])
    expect(JSON.stringify(j)).not.toContain('1500')
    expect(j[1].procedimentos).toEqual(['Limpeza de pele', 'Peeling'])
  })
  it('próxima consulta marcada e só o primeiro nome', () => {
    expect(proximaConsulta(ags, new Date(br(HOJE)).getTime())).toEqual({ dataInicio: br('2026-12-02', '14:30'), servico: 'Retorno' })
    expect(primeiroNome('  Maria   Souza Lima ')).toBe('Maria')
  })
})
