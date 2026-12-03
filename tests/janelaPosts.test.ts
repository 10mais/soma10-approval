import { describe, it, expect } from 'vitest'

// P4 (03/12/2026): a janela de 120 dias do GET /api/posts vale só para o que já foi publicado.
// A regra mora na rota; este teste repete a condição para travar a intenção.
const JANELA = 120 * 86400000
function dentroDaJanela(p: { status?: string; dataAgendada?: string; atualizadoEm?: string; criadoEm?: string }, cutoff: number) {
  if (p.status !== 'publicado') return true
  const datas = [p.dataAgendada, p.atualizadoEm, p.criadoEm].filter(Boolean).map(d => new Date(d as string).getTime()).filter(t => !isNaN(t))
  return datas.length === 0 ? true : Math.max(...datas) >= cutoff
}

describe('janela de 120 dias do Programador', () => {
  const agora = new Date('2026-12-03T12:00:00Z').getTime()
  const velho = '2026-03-01T12:00:00Z'
  it('rascunho, agendado e em aprovação antigos continuam visíveis', () => {
    for (const status of ['rascunho', 'agendado', 'aguardando_aprovacao', 'corrigir', 'falha_publicacao']) {
      expect(dentroDaJanela({ status, criadoEm: velho, atualizadoEm: velho }, agora - JANELA)).toBe(true)
    }
  })
  it('publicado antigo sai; publicado recente fica', () => {
    expect(dentroDaJanela({ status: 'publicado', dataAgendada: velho }, agora - JANELA)).toBe(false)
    expect(dentroDaJanela({ status: 'publicado', dataAgendada: '2026-11-20T12:00:00Z' }, agora - JANELA)).toBe(true)
  })
})
