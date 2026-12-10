import { describe, it, expect } from 'vitest'
import { entraNaGrade, ordenarGrade } from '@/lib/gradePerfil'

// Grade do perfil (link de aprovação): simulação do feed do Instagram.
// Story fica de fora; a ordem é a do perfil real (mais recente no topo).

describe('gradePerfil', () => {
  it('story fica de fora; os demais formatos entram, inclusive desconhecidos e vazio', () => {
    expect(entraNaGrade('story')).toBe(false)
    expect(entraNaGrade(' STORY ')).toBe(false)
    expect(entraNaGrade('feed')).toBe(true)
    expect(entraNaGrade('reel')).toBe(true)
    expect(entraNaGrade('carrossel')).toBe(true)
    expect(entraNaGrade('grafico')).toBe(true)
    expect(entraNaGrade('formato_novo')).toBe(true)
    expect(entraNaGrade(undefined)).toBe(true)
  })

  it('ordena do mais recente para o mais antigo e filtra stories', () => {
    const itens = [
      { id: 'a', formato: 'feed', dataAgendada: '2026-12-09T14:06:00' },
      { id: 'b', formato: 'story', dataAgendada: '2026-12-25T10:00:00' },
      { id: 'c', formato: 'carrossel', dataAgendada: '2026-12-23T10:00:00' },
      { id: 'd', formato: 'reel', dataAgendada: '2026-12-17T12:00:00' },
    ]
    expect(ordenarGrade(itens).map(i => i.id)).toEqual(['c', 'd', 'a'])
  })

  it('data inválida vai para o fim e a lista original fica intacta', () => {
    const itens = [
      { id: 'quebrado', formato: 'feed', dataAgendada: 'sem-data' },
      { id: 'novo', formato: 'feed', dataAgendada: '2026-12-20T09:00:00' },
      { id: 'velho', formato: 'feed', dataAgendada: '2026-12-01T09:00:00' },
    ]
    expect(ordenarGrade(itens).map(i => i.id)).toEqual(['novo', 'velho', 'quebrado'])
    expect(itens[0].id).toBe('quebrado')
  })
})
