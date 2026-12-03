import { describe, it, expect } from 'vitest'
import { statusPeloServidor } from '@/lib/composerPendencias'
import { publicacaoInterrompida } from '@/lib/publicar'

// P2 do plano de bugs do Programador (03/12/2026): o status sai do post GRAVADO, não da cópia da tela.

describe('salvar não desfaz o que o cliente fez', () => {
  it('cliente aprovou e virou agendado: salvar mantém agendado (a tela ainda achava "aguardando")', () => {
    expect(statusPeloServidor('agendado', 'salvar', true)).toBe('agendado')
  })
  it('cliente pediu ajuste: salvar mantém o pedido em aberto', () => {
    expect(statusPeloServidor('corrigir', 'salvar', true)).toBe('corrigir')
    expect(statusPeloServidor('reprovado', 'salvar', false)).toBe('reprovado')
  })
  it('agendado que perdeu a data volta a rascunho', () => {
    expect(statusPeloServidor('agendado', 'salvar', false)).toBe('rascunho')
  })
})

describe('agendar, programar e remarcar', () => {
  it('Agendar com data agenda; sem data mantém', () => {
    expect(statusPeloServidor('rascunho', 'agendar', true)).toBe('agendado')
    expect(statusPeloServidor('aguardando_aprovacao', 'agendar', true)).toBe('agendado')
    expect(statusPeloServidor('rascunho', 'agendar', false)).toBe('rascunho')
  })
  it('Programar novamente: aprovado ou com falha volta para a fila; o resto só muda de dia', () => {
    expect(statusPeloServidor('aprovado', 'programar', true)).toBe('agendado')
    expect(statusPeloServidor('falha_publicacao', 'programar', true)).toBe('agendado')
    expect(statusPeloServidor('aguardando_aprovacao', 'programar', true)).toBe('aguardando_aprovacao')
  })
  it('arrastar no Calendário nunca promove', () => {
    expect(statusPeloServidor('aprovado', 'remarcar', true)).toBe('aprovado')
    expect(statusPeloServidor('rascunho', 'remarcar', true)).toBe('rascunho')
  })
  it('publicado ou publicando nunca muda por aqui', () => {
    for (const i of ['salvar', 'agendar', 'programar', 'remarcar'] as const) {
      expect(statusPeloServidor('publicado', i, true)).toBe('publicado')
      expect(statusPeloServidor('publicando', i, false)).toBe('publicando')
    }
  })
})

describe('publicação presa', () => {
  it('"Publicando" sem trava viva = interrompida; com trava ainda está publicando', () => {
    expect(publicacaoInterrompida({ status: 'publicando' }, false)).toBe(true)
    expect(publicacaoInterrompida({ status: 'publicando' }, true)).toBe(false)
    expect(publicacaoInterrompida({ status: 'publicado' }, false)).toBe(false)
    expect(publicacaoInterrompida(null, false)).toBe(false)
  })
})
