import { describe, it, expect } from 'vitest'
import { normalizarMetas, normalizarLancamento, responsavelDaConta, normalizarReuniao, textoAlertaCor } from '@/lib/saudeDados'

// Mudança 4 (22/11/2026): o que a equipe lança à mão chega limpo ao Redis.

describe('metas do cliente', () => {
  it('até 3, com nome e meta maior que zero; fonte desconhecida vira manual', () => {
    const m = normalizarMetas([
      { id: 'a', nome: 'Leads', meta: 120, fonte: 'anuncios', objetivo: 'leads' },
      { nome: '  Vendas  ', meta: '10' },
      { nome: '', meta: 5 },
      { nome: 'Zero', meta: 0 },
      { nome: 'Seguidores', meta: 500, fonte: 'outra' },
      { nome: 'Quarta', meta: 1 },
    ])
    expect(m).toEqual([
      { id: 'a', nome: 'Leads', meta: 120, fonte: 'anuncios', objetivo: 'leads' },
      { id: 'meta-2', nome: 'Vendas', meta: 10, fonte: 'manual' },
    ])
    expect(normalizarMetas('lixo')).toEqual([])
  })
  it('meta dos anúncios sem objetivo vira manual (não teria de onde ler o número)', () => {
    expect(normalizarMetas([{ id: 'a', nome: 'Leads', meta: 10, fonte: 'anuncios' }])).toEqual([{ id: 'a', nome: 'Leads', meta: 10, fonte: 'manual' }])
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

describe('reunião com o cliente (F3)', () => {
  it('pauta padrão limpa; data no futuro ou inválida vira hoje; percepção só de 1 a 5', () => {
    const r = normalizarReuniao({ data: '2026-11-20', presente: true, resultados: '  Leads subiram  ', entregas: '', proximosPassos: 'Nova campanha', percepcao: 4 }, '2026-11-22', 'ana@x', 'r1')
    expect(r).toMatchObject({ id: 'r1', data: '2026-11-20', presente: true, resultados: 'Leads subiram', proximosPassos: 'Nova campanha', percepcao: 4, por: 'ana@x' })
    expect(r.entregas).toBeUndefined()
    expect(normalizarReuniao({ data: '2026-12-01', presente: 'nao', percepcao: 9 }, '2026-11-22')).toMatchObject({ data: '2026-11-22', presente: false })
    expect(normalizarReuniao({ data: 'ontem', percepcao: 0 }, '2026-11-22').percepcao).toBeUndefined()
  })
})

describe('alerta de piora de cor (F4)', () => {
  it('diz para onde foi, de onde veio, o motivo e se há plano', () => {
    const sem = textoAlertaCor({ nome: 'Clínica X', nota: 48, cor: 'vermelho', motivo: 'Entregas no prazo: 40%' }, 'amarelo')
    expect(sem.titulo).toBe('Clínica X passou para em risco')
    expect(sem.mensagem).toBe('Nota 48 (antes: em atenção). Principal motivo: Entregas no prazo: 40%. Ainda sem plano de ação. Abra Saúde dos clientes e registre o que será feito.')
    const com = textoAlertaCor({ nome: 'Loja Y', nota: 70, cor: 'amarelo', motivo: '', acao: { id: 't', titulo: 'Reunião de alinhamento', responsavel: 'Ana', prazo: '2026-11-28', status: 'a_fazer' } }, 'verde')
    expect(com.mensagem).toBe('Nota 70 (antes: saudável). Plano em andamento: Reunião de alinhamento.')
  })
})
