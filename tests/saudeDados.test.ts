import { describe, it, expect } from 'vitest'
import { normalizarMetas, normalizarLancamento, responsavelDaConta } from '@/lib/saudeDados'

// Mudança 4 (22/11/2026): o que a equipe lança à mão chega limpo ao Redis.

describe('metas do cliente', () => {
  it('até 3, com nome e meta maior que zero; fonte desconhecida vira manual', () => {
    const m = normalizarMetas([
      { id: 'a', nome: 'Leads', meta: 120, fonte: 'anuncios' },
      { nome: '  Vendas  ', meta: '10' },
      { nome: '', meta: 5 },
      { nome: 'Zero', meta: 0 },
      { nome: 'Seguidores', meta: 500, fonte: 'outra' },
      { nome: 'Quarta', meta: 1 },
    ])
    expect(m).toEqual([
      { id: 'a', nome: 'Leads', meta: 120, fonte: 'anuncios' },
      { id: 'meta-2', nome: 'Vendas', meta: 10, fonte: 'manual' },
    ])
    expect(normalizarMetas('lixo')).toEqual([])
  })
})

describe('lançamento do mês', () => {
  it('pagamento válido entra como manual; vazio limpa; realizados numéricos', () => {
    const l = normalizarLancamento({ pagamento: 'atrasou', realizados: [{ metaId: 'a', realizado: '98' }, { metaId: 'b', realizado: 'xx' }, { metaId: 'c', realizado: '' }] }, {}, 'ana@x')
    expect(l.pagamento).toBe('atrasou')
    expect(l.pagamentoFonte).toBe('manual')
    expect(l.realizados).toEqual([{ metaId: 'a', realizado: 98, origem: 'manual' }, { metaId: 'c', realizado: null, origem: 'manual' }])
    expect(l.por).toBe('ana@x')
    const limpo = normalizarLancamento({ pagamento: '' }, l)
    expect(limpo.pagamento).toBeUndefined()
    expect(limpo.realizados).toHaveLength(2) // não mandou realizados: mantém os de antes
  })
})

describe('responsável pela conta', () => {
  it('campo do cliente; senão gestor de projetos; senão gestor de operação', () => {
    expect(responsavelDaConta({ responsavelConta: 'Ana@X', squadPapeis: { gestor_projetos: 'b@x' } } as any)).toBe('ana@x')
    expect(responsavelDaConta({ squadPapeis: { gestor_projetos: 'b@x', gestor_operacao: 'c@x' } } as any)).toBe('b@x')
    expect(responsavelDaConta({ squadPapeis: { gestor_operacao: 'c@x' } } as any)).toBe('c@x')
    expect(responsavelDaConta({} as any)).toBeUndefined()
  })
})
