import { describe, it, expect } from 'vitest'
import {
  notaDaSaude, corDaNota, normalizarConfigSaude, CONFIG_SAUDE_PADRAO,
  criterioEntregas, criterioNps, criterioPagamento, criterioResultado, criterioEngajamento,
  resumoSaude, ordenarPorRisco, variacao, mesesAnteriores, piorou, acaoDaTarefa, type ValorCriterio,
  realizadosDosAnuncios, juntarRealizados, horasDeEspera,
} from '@/lib/saudeCliente'

// Mudança 4 (22/11/2026): saúde do cliente com critérios objetivos.
const v = (chave: ValorCriterio['chave'], valor: number | null): ValorCriterio => ({ chave, valor, origem: valor == null ? 'sem_dado' : 'automatico', detalhe: '' })

describe('nota e semáforo', () => {
  it('média ponderada com os pesos padrão (30/25/20/15/10)', () => {
    const n = notaDaSaude([v('resultado', 100), v('entregas', 60), v('engajamento', 80), v('pagamento', 100), v('nps', 90)])
    expect(n.nota).toBe(85) // (3000 + 1500 + 1600 + 1500 + 900) / 100
    expect(n.cor).toBe('verde')
  })
  it('critério sem dado não derruba: o peso dele se divide entre os outros', () => {
    const n = notaDaSaude([v('resultado', null), v('entregas', 60), v('engajamento', null), v('pagamento', 100), v('nps', null)])
    expect(n.nota).toBe(75) // (60·25 + 100·15) / (25 + 15)
    expect(n.cor).toBe('verde')
  })
  it('motivo = o critério com dado de menor valor', () => {
    const n = notaDaSaude([v('entregas', 40), v('pagamento', 100), v('nps', 70)])
    expect(n.motivo).toBe('Entregas no prazo: 40%')
    expect(n.criterios.find(c => c.chave === 'resultado')?.origem).toBe('sem_dado')
  })
  it('sem nenhum dado, sem nota', () => {
    expect(notaDaSaude([]).nota).toBeNull()
    expect(notaDaSaude([]).cor).toBeNull()
  })
  it('cortes: verde ≥ 75, amarelo 50-74, vermelho < 50', () => {
    expect(corDaNota(75)).toBe('verde')
    expect(corDaNota(74)).toBe('amarelo')
    expect(corDaNota(50)).toBe('amarelo')
    expect(corDaNota(49)).toBe('vermelho')
  })
})

describe('configuração', () => {
  it('valor inválido volta ao padrão; corte invertido volta ao padrão; tudo zero volta ao padrão', () => {
    const c = normalizarConfigSaude({ pesos: { resultado: 'x', nps: 40 }, verdeMin: 40, amareloMin: 60 })
    expect(c.pesos.resultado).toBe(30)
    expect(c.pesos.nps).toBe(40)
    expect([c.verdeMin, c.amareloMin]).toEqual([75, 50])
    expect(normalizarConfigSaude({ pesos: { resultado: 0, entregas: 0, engajamento: 0, pagamento: 0, nps: 0 } }).pesos).toEqual(CONFIG_SAUDE_PADRAO.pesos)
    expect(normalizarConfigSaude(null)).toEqual(CONFIG_SAUDE_PADRAO)
  })
})

describe('critério: entregas no prazo', () => {
  const T = (prazoDia: string, status: string, concluidoDia?: string) => ({ status, prazo: `${prazoDia}T23:59:59-03:00`, concluidoEm: concluidoDia ? `${concluidoDia}T15:00:00-03:00` : undefined })
  it('conta só o que venceu no mês e já passou; descartada fica de fora', () => {
    const r = criterioEntregas([
      T('2026-11-05', 'concluido', '2026-11-04'), T('2026-11-10', 'concluido', '2026-11-12'), T('2026-11-15', 'em_andamento'),
      T('2026-11-28', 'a_fazer'), T('2026-10-30', 'concluido', '2026-10-29'), T('2026-11-06', 'descartado'),
    ], [], '2026-11', '2026-11-22')
    expect(r.valor).toBeCloseTo(33.33, 1)
    expect(r.detalhe).toBe('1 de 3 entregas no prazo')
  })
  it('entrega do plano conta; a ligada a tarefa não conta duas vezes', () => {
    const r = criterioEntregas([], [
      { status: 'concluido', dataFim: '2026-11-13', concluidaEm: '2026-11-12' },
      { status: 'pendente', dataFim: '2026-11-16' },
      { status: 'concluido', dataFim: '2026-11-14', ligadaATarefa: true },
    ], '2026-11', '2026-11-22')
    expect(r.detalhe).toBe('1 de 2 entregas no prazo')
  })
  it('mês fechado usa o mês inteiro; nada vencido = sem dado', () => {
    expect(criterioEntregas([T('2026-10-31', 'concluido', '2026-10-31')], [], '2026-10', '2026-11-22').valor).toBe(100)
    expect(criterioEntregas([], [], '2026-11', '2026-11-22').valor).toBeNull()
  })
})

describe('critério: NPS, pagamento, resultado, engajamento', () => {
  it('NPS: a mais recente × 10, válida por 4 meses', () => {
    expect(criterioNps([{ score: 6, criadoEm: '2026-08-01T10:00:00Z' }, { score: 9, criadoEm: '2026-10-01T10:00:00Z' }], '2026-11-22').valor).toBe(90)
    expect(criterioNps([{ score: 9, criadoEm: '2026-05-01T10:00:00Z' }], '2026-11-22').valor).toBeNull()
    expect(criterioNps([], '2026-11-22').detalhe).toBe('Ainda não respondeu')
  })
  it('pagamento: marcado vale; sem marcação = em dia, salvo inadimplente', () => {
    expect(criterioPagamento('atrasou', 'manual', false)).toMatchObject({ valor: 50, origem: 'manual' })
    expect(criterioPagamento('em_dia', 'stripe', true)).toMatchObject({ valor: 100, origem: 'automatico' })
    expect(criterioPagamento(undefined, undefined, true).valor).toBe(0)
    expect(criterioPagamento(undefined, undefined, false).valor).toBe(100)
  })
  it('resultado: média de realizado ÷ meta, cada uma limitada a 100%', () => {
    const metas = [{ id: 'a', nome: 'Leads', meta: 100, fonte: 'anuncios' as const }, { id: 'b', nome: 'Vendas', meta: 10, fonte: 'manual' as const }]
    const r = criterioResultado(metas, [{ metaId: 'a', realizado: 150, origem: 'automatico' }, { metaId: 'b', realizado: 5, origem: 'manual' }])
    expect(r.valor).toBe(75)
    expect(r.origem).toBe('manual')
    expect(r.detalhe).toBe('Leads: 150 de 100 · Vendas: 5 de 10')
    expect(criterioResultado([], []).detalhe).toBe('Sem meta cadastrada')
    expect(criterioResultado(metas, []).valor).toBeNull()
  })
  it('engajamento: presença e velocidade de aprovação contra o SLA', () => {
    expect(criterioEngajamento([{ presente: true }, { presente: false }], [], 24).valor).toBe(50)
    expect(criterioEngajamento([], [12, 20], 24).valor).toBe(100)
    expect(criterioEngajamento([], [36], 24).valor).toBe(50)
    expect(criterioEngajamento([], [60], 24).valor).toBe(0)
    const ambos = criterioEngajamento([{ presente: true }], [36], 24)
    expect(ambos.valor).toBe(75)
    expect(ambos.detalhe).toBe('Presente em 1 de 1 reunião, aprova em 36 h em média')
    expect(criterioEngajamento([], [], 24).valor).toBeNull()
  })
})

describe('plano de ação (é uma tarefa)', () => {
  it('título sem o prefixo, status simplificado, prazo como dia; descartada some', () => {
    const a = acaoDaTarefa({ id: 't1', titulo: 'Plano de saúde: Reunião de alinhamento', status: 'em_revisao', responsavelNome: 'Ana', prazo: '2026-11-28T23:59:59-03:00' })
    expect(a).toEqual({ id: 't1', titulo: 'Reunião de alinhamento', responsavel: 'Ana', responsavelEmail: undefined, prazo: '2026-11-28', status: 'em_andamento' })
    expect(acaoDaTarefa({ id: 't2', titulo: 'x', status: 'concluido' })?.status).toBe('concluido')
    expect(acaoDaTarefa({ id: 't3', titulo: 'x', status: 'descartado' })).toBeUndefined()
    expect(acaoDaTarefa(null)).toBeUndefined()
  })
})

describe('painel', () => {
  const linhas = [
    { clienteId: 'a', nome: 'A', nota: 82, cor: 'verde' as const, fee: 3000 },
    { clienteId: 'b', nome: 'B', nota: 60, cor: 'amarelo' as const, fee: 2500 },
    { clienteId: 'c', nome: 'C', nota: 40, cor: 'vermelho' as const, fee: 5000 },
    { clienteId: 'd', nome: 'D', nota: 55, cor: 'amarelo' as const, fee: 1800 },
    { clienteId: 'e', nome: 'E', nota: null, cor: null, fee: 1000 },
  ]
  it('MRR em risco = fee de amarelo + vermelho', () => {
    expect(resumoSaude(linhas)).toEqual({ verde: 1, amarelo: 2, vermelho: 1, semNota: 1, mrrTotal: 13300, mrrEmRisco: 9300 })
  })
  it('ordem por risco: vermelho, amarelo (menor nota primeiro), verde, sem nota', () => {
    expect(ordenarPorRisco(linhas).map(l => l.clienteId)).toEqual(['c', 'd', 'b', 'a', 'e'])
  })
  it('variação contra o último mês gravado; meses anteriores atravessam o ano', () => {
    expect(variacao([{ mes: '2026-09', nota: 70 }, { mes: '2026-10', nota: 80 }], 72)).toBe(-8)
    expect(variacao([], 72)).toBeNull()
    expect(mesesAnteriores('2026-02', 3)).toEqual(['2025-11', '2025-12', '2026-01'])
  })
  it('piorou: verde→amarelo e qualquer→vermelho; melhorar não alerta', () => {
    expect(piorou('verde', 'amarelo')).toBe(true)
    expect(piorou('amarelo', 'vermelho')).toBe(true)
    expect(piorou('vermelho', 'amarelo')).toBe(false)
    expect(piorou(null, 'amarelo')).toBe(true)
    expect(piorou('amarelo', 'amarelo')).toBe(false)
    expect(piorou('amarelo', 'verde')).toBe(false)
  })
})

describe('F3: meta dos anúncios e tempo de aprovação', () => {
  const metas = [
    { id: 'l', nome: 'Leads', meta: 100, fonte: 'anuncios' as const, objetivo: 'leads' },
    { id: 'a', nome: 'Alcance', meta: 5000, fonte: 'anuncios' as const, objetivo: 'reconhecimento' },
    { id: 'm', nome: 'Vendas', meta: 10, fonte: 'manual' as const },
    { id: 'v', nome: 'Visitas', meta: 50, fonte: 'anuncios' as const, objetivo: 'visitas_perfil' },
  ]
  const campanhas = [{ id: 'c1', objetivo: 'leads' }, { id: 'c2', objetivo: 'leads' }, { id: 'c3', objetivo: 'reconhecimento' }, { id: 'c4', objetivo: 'leads', excluidoEm: '2026-11-01' }]
  const metricas = [
    { campanhaId: 'c1', nivel: 'campanha', data: '2026-11-03', resultados: 30 },
    { campanhaId: 'c2', nivel: 'campanha', data: '2026-11-10', resultados: 25 },
    { campanhaId: 'c1', nivel: 'publico', data: '2026-11-03', resultados: 30 }, // repete a campanha: não soma
    { campanhaId: 'c1', nivel: 'campanha', data: '2026-10-28', resultados: 99 }, // outro mês
    { campanhaId: 'c4', nivel: 'campanha', data: '2026-11-05', resultados: 70 }, // campanha excluída
    { campanhaId: 'c3', nivel: 'campanha', data: '2026-11-05', resultados: 1, alcance: 4200 },
  ]
  it('soma o resultado do objetivo no mês, só no nível de campanha; reconhecimento usa alcance; sem lançamento = sem número', () => {
    expect(realizadosDosAnuncios(metas, campanhas, metricas, '2026-11')).toEqual([
      { metaId: 'l', realizado: 55, origem: 'automatico' },
      { metaId: 'a', realizado: 4200, origem: 'automatico' },
    ])
  })
  it('o automático vence o manual da mesma meta; o resto do manual fica', () => {
    const r = juntarRealizados([{ metaId: 'l', realizado: 10, origem: 'manual' }, { metaId: 'm', realizado: 8, origem: 'manual' }], [{ metaId: 'l', realizado: 55, origem: 'automatico' }])
    expect(r).toEqual([{ metaId: 'm', realizado: 8, origem: 'manual' }, { metaId: 'l', realizado: 55, origem: 'automatico' }])
  })
  it('horas de espera com uma casa; data inválida ou no futuro = null', () => {
    const agora = new Date('2026-11-22T15:00:00Z')
    expect(horasDeEspera('2026-11-21T12:30:00Z', agora)).toBe(26.5)
    expect(horasDeEspera(undefined, agora)).toBeNull()
    expect(horasDeEspera('xx', agora)).toBeNull()
    expect(horasDeEspera('2026-11-23T00:00:00Z', agora)).toBeNull()
  })
})
