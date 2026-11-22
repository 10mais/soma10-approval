import { describe, it, expect } from 'vitest'
import { normalizarFuncoes, modeloFuncoes, buscarFuncoes, moverItem, MAX_ITENS_FUNCAO } from '@/lib/funcoes'

const EQUIPE = [
  { email: 'W@x', nome: 'Willian', role: 'admin' },
  { email: 'dra@x', nome: 'Dra. Helena', role: 'usuario', recebeAgenda: true },
  { email: 'bia@x', nome: 'Bia', role: 'usuario', areaSaude: 'Estética' }, // cadastro antigo: vale a área
  { email: 'ger@x', nome: 'Paula', role: 'gerente', recebeAgenda: false },
  { email: 'ana@x', nome: 'Ana', role: 'vendas' },
  { email: 'cli@x', nome: 'Cliente', role: 'cliente' },
]

describe('modelo de partida', () => {
  const modelo = modeloFuncoes(EQUIPE)
  const funcao = (id: string) => modelo.find(f => f.id === id)!
  it('quatro funções, cada uma com objetivo e 5 a 7 itens', () => {
    expect(modelo.map(f => f.nome)).toEqual(['Recepção', 'Comercial', 'Profissionais de saúde', 'Gestão'])
    for (const f of modelo) {
      expect(f.objetivo.length).toBeGreaterThan(10)
      expect(f.itens.length).toBeGreaterThanOrEqual(5)
      expect(f.itens.length).toBeLessThanOrEqual(7)
    }
  })
  it('as pessoas entram pelo papel: comercial, quem atende na Agenda, admin e gerente; cliente fica fora', () => {
    expect(funcao('comercial').pessoas).toEqual(['ana@x'])
    expect(funcao('profissionais').pessoas).toEqual(['dra@x', 'bia@x'])
    expect(funcao('gestao').pessoas).toEqual(['w@x', 'ger@x'])
    expect(funcao('recepcao').pessoas).toEqual([])
  })
  it('o modelo já passa na limpeza do banco sem perder nada', () => {
    expect(normalizarFuncoes(modelo)).toEqual(modelo)
  })
})

describe('limpeza do quadro', () => {
  it('função sem nome sai; id repetido sai; e-mail vira minúsculo e sem repetir; item vazio sai', () => {
    const q = normalizarFuncoes([
      { id: 'a', nome: '  Recepção ', objetivo: 'Receber', pessoas: ['Ana@X', 'ana@x', 'sem-arroba', 3], itens: [{ id: '1', texto: 'Receber' }, { id: '1', texto: 'repetido' }, { id: '2', texto: '  ' }] },
      { id: 'a', nome: 'Repetida' },
      { id: 'b', nome: '' },
      'lixo',
    ])
    expect(q).toEqual([{ id: 'a', nome: 'Recepção', objetivo: 'Receber', pessoas: ['ana@x'], itens: [{ id: '1', texto: 'Receber' }] }])
    expect(normalizarFuncoes('nada')).toEqual([])
  })
  it('lista de itens tem teto', () => {
    const itens = Array.from({ length: 40 }, (_, i) => ({ id: 'i' + i, texto: 'Item ' + i }))
    expect(normalizarFuncoes([{ id: 'x', nome: 'Grande', itens }])[0].itens).toHaveLength(MAX_ITENS_FUNCAO)
  })
})

describe('busca por assunto', () => {
  const quadro = modeloFuncoes(EQUIPE)
  it('acha pela raiz e sem acento: "confirmação" acha "Confirmar as consultas da véspera"', () => {
    const r = buscarFuncoes(quadro, 'confirmação')!
    expect(Array.from(r.funcoes)).toEqual(['comercial'])
    expect(Array.from(r.itens)).toEqual(['comercial-3'])
  })
  it('"estoque" acha quem cuida da sala e quem aprova a compra', () => {
    expect(Array.from(buscarFuncoes(quadro, 'Estoque')!.funcoes)).toEqual(['profissionais', 'gestao'])
  })
  it('várias palavras precisam estar no mesmo cartão', () => {
    expect(Array.from(buscarFuncoes(quadro, 'caixa metas')!.funcoes)).toEqual(['gestao'])
    expect(Array.from(buscarFuncoes(quadro, 'caixa recibo')!.funcoes)).toEqual([])
  })
  it('busca vazia não destaca nada', () => {
    expect(buscarFuncoes(quadro, '  ')).toBeNull()
  })
})

describe('reordenar itens', () => {
  const l = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  it('sobe e desce; nas pontas não muda', () => {
    expect(moverItem(l, 'b', -1).map(x => x.id)).toEqual(['b', 'a', 'c'])
    expect(moverItem(l, 'b', 1).map(x => x.id)).toEqual(['a', 'c', 'b'])
    expect(moverItem(l, 'a', -1)).toBe(l)
    expect(moverItem(l, 'c', 1)).toBe(l)
  })
})
