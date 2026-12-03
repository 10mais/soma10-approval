import { describe, it, expect } from 'vitest'
import { pecasDoEstudioNoDia, textoAvisoPecaEstudio, rascunhoParaContinuar, trechoLegenda, JANELA_RASCUNHO_RECENTE_MS } from '@/lib/avisosNovoPost'

const posts = [
  { id: 'a', clienteId: 'c1', planoId: 'p1', dataAgendada: '2026-12-05T13:00:00.000Z', legenda: 'Promoção de verão', status: 'agendado' },
  { id: 'b', clienteId: 'c1', dataAgendada: '2026-12-05T15:00:00.000Z', legenda: 'Post avulso', status: 'agendado' },
  { id: 'c', clienteId: 'c2', planoId: 'p2', dataAgendada: '2026-12-05T13:00:00.000Z', legenda: 'Outro cliente', status: 'agendado' },
  // 01:30 UTC do dia 6 ainda é dia 5 em Brasília
  { id: 'd', clienteId: 'c1', planoId: 'p1', dataAgendada: '2026-12-06T01:30:00.000Z', legenda: 'Noite', status: 'rascunho' },
  { id: 'e', clienteId: 'c1', planoId: 'p1', dataAgendada: '2026-12-06T13:00:00.000Z', legenda: 'Dia seguinte', status: 'rascunho' },
]

describe('pecasDoEstudioNoDia', () => {
  it('acha só pauta de plano do mesmo cliente no mesmo dia de Brasília', () => {
    const r = pecasDoEstudioNoDia(posts, 'c1', '2026-12-05T10:00:00-03:00')
    expect(r.map(p => p.id)).toEqual(['a', 'd'])
  })
  it('ignora o próprio post e quem não tem data ou cliente', () => {
    expect(pecasDoEstudioNoDia(posts, 'c1', '2026-12-05T10:00:00-03:00', 'a').map(p => p.id)).toEqual(['d'])
    expect(pecasDoEstudioNoDia(posts, 'c1', '')).toEqual([])
    expect(pecasDoEstudioNoDia(posts, undefined, '2026-12-05T10:00:00-03:00')).toEqual([])
  })
  it('aceita o dia puro', () => {
    expect(pecasDoEstudioNoDia(posts, 'c1', '2026-12-06').map(p => p.id)).toEqual(['e'])
  })
})

describe('textoAvisoPecaEstudio', () => {
  it('vazio sem peças; nomeia a peça pela legenda', () => {
    expect(textoAvisoPecaEstudio([])).toBe('')
    expect(textoAvisoPecaEstudio([posts[0]])).toContain('“Promoção de verão”')
    expect(textoAvisoPecaEstudio([posts[0], posts[3]])).toContain('2 peças do Estúdio')
  })
  it('resume acima de 3', () => {
    const t = textoAvisoPecaEstudio([posts[0], posts[3], posts[4], posts[2]])
    expect(t).toContain('e mais 1')
  })
  it('trecho curto e sem legenda', () => {
    expect(trechoLegenda('')).toBe('sem legenda')
    expect(trechoLegenda('a'.repeat(100)).length).toBe(60)
  })
})

describe('rascunhoParaContinuar', () => {
  const agora = Date.parse('2026-12-03T15:00:00.000Z')
  it('devolve o rascunho guardado há pouco', () => {
    expect(rascunhoParaContinuar(posts, { id: 'd', em: agora - 60_000 }, agora)?.id).toBe('d')
  })
  it('nada quando passou da janela, mudou de status ou sumiu', () => {
    expect(rascunhoParaContinuar(posts, { id: 'd', em: agora - JANELA_RASCUNHO_RECENTE_MS - 1 }, agora)).toBeNull()
    expect(rascunhoParaContinuar(posts, { id: 'a', em: agora - 60_000 }, agora)).toBeNull()
    expect(rascunhoParaContinuar(posts, { id: 'zz', em: agora - 60_000 }, agora)).toBeNull()
    expect(rascunhoParaContinuar(posts, null, agora)).toBeNull()
  })
})
