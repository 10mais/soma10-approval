import { describe, it, expect } from 'vitest'
import { chaveIdemDoPost, nasceComTarefa, resumo, TTL_IDEM_AUTO, TTL_IDEM_EXPLICITA } from '@/lib/idemPost'

// P1 do plano de bugs do Programador (03/12/2026): um envio = um post.
const base = { clienteId: 'c1', imagens: ['https://blob/a.jpg'], legenda: 'Oi', formato: 'feed', dataAgendada: '2026-12-10T13:00:00.000Z', statusInicial: 'agendado' }

describe('chave do envio', () => {
  it('chave explícita (lote) vale 1 dia; inválida cai na automática', () => {
    expect(chaveIdemDoPost({ ...base, chaveIdem: 'lote-abc123' })).toEqual({ chave: 'post_idem:x:lote-abc123', ttl: TTL_IDEM_EXPLICITA })
    expect(chaveIdemDoPost({ ...base, chaveIdem: 'x y' })?.ttl).toBe(TTL_IDEM_AUTO)
  })
  it('mesmo envio = mesma chave; qualquer diferença real = outra chave', () => {
    const a = chaveIdemDoPost(base)!.chave
    expect(chaveIdemDoPost({ ...base }).chave).toBe(a)
    expect(chaveIdemDoPost({ ...base, legenda: 'Oi!' })!.chave).not.toBe(a)
    expect(chaveIdemDoPost({ ...base, formato: 'reels' })!.chave).not.toBe(a) // reaproveitar em outro formato
    expect(chaveIdemDoPost({ ...base, imagens: ['https://blob/b.jpg'] })!.chave).not.toBe(a)
    expect(chaveIdemDoPost({ ...base, statusInicial: 'aguardando_aprovacao' })!.chave).not.toBe(a)
    expect(chaveIdemDoPost({ ...base, clienteId: 'c2' })!.chave).not.toBe(a)
  })
  it('sem mídia ou sem cliente: sem proteção automática', () => {
    expect(chaveIdemDoPost({ ...base, imagens: [] })).toBeNull()
    expect(chaveIdemDoPost({ ...base, clienteId: '' })).toBeNull()
  })
  it('resumo é estável', () => {
    expect(resumo('abc')).toBe(resumo('abc'))
    expect(resumo('abc')).not.toBe(resumo('abd'))
  })
})

describe('tarefa automática só para pauta do Estúdio', () => {
  it('pauta do plano em produção nasce com tarefa; post do Programador não', () => {
    expect(nasceComTarefa({ planoId: 'p1', etapa: 'briefing' })).toBe(true)
    expect(nasceComTarefa({ planoId: 'p1', etapa: 'criativo' })).toBe(true)
    expect(nasceComTarefa({ etapa: 'aprovacao_criativo' })).toBe(false) // "Enviar para aprovação" do Programador
    expect(nasceComTarefa({ planoId: 'p1', etapa: 'aprovacao_criativo' })).toBe(false)
    expect(nasceComTarefa({ planoId: 'p1', etapa: 'pronto' })).toBe(false)
    expect(nasceComTarefa({ etapa: 'briefing' })).toBe(false)
  })
})
