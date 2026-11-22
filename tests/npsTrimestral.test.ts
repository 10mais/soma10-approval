import { describe, it, expect } from 'vitest'
import { trimestreDe, janelaNps, elegivelNps, precisaLembrete, ehDetrator, emailConviteNps } from '@/lib/npsTrimestral'
import { provedorEmail, remetente, corpoResend, enviarEmail } from '@/lib/email'

// Mudança 4, F5 (22/11/2026): NPS trimestral automático e e-mail em um lugar só.

describe('NPS trimestral: quando e para quem', () => {
  it('trimestre e janela da primeira semana', () => {
    expect(trimestreDe('2026-11-22')).toBe('2026-T4')
    expect(trimestreDe('2027-01-03')).toBe('2027-T1')
    expect(janelaNps('2027-01-07')).toBe(true)
    expect(janelaNps('2027-01-08')).toBe(false)
    expect(janelaNps('2026-11-02')).toBe(false)
    expect(janelaNps('2026-10-01')).toBe(true)
  })
  it('só cliente com e-mail, ativo, de fora e com 60 dias de casa', () => {
    const base = { loginEmail: 'a@b.com', criadoEm: '2026-11-01T10:00:00Z' }
    expect(elegivelNps(base, '2026-12-31')).toBe(true)
    expect(elegivelNps(base, '2026-12-29')).toBe(false) // 58 dias
    expect(elegivelNps({ ...base, arquivado: true }, '2027-04-01')).toBe(false)
    expect(elegivelNps({ ...base, tipo: 'interno' }, '2027-04-01')).toBe(false)
    expect(elegivelNps({ ...base, loginEmail: '' }, '2027-04-01')).toBe(false)
    expect(elegivelNps({ loginEmail: 'a@b.com' }, '2027-04-01')).toBe(false)
  })
  it('lembrete uma vez, 7 dias depois, antes de o link vencer, só sem resposta', () => {
    const e = { token: 't', clienteId: 'c', email: 'a@b', trimestre: '2027-T1', enviadoEm: '2027-01-02T12:00:00Z' }
    expect(precisaLembrete(e, new Date('2027-01-08T12:00:00Z'))).toBe(false)
    expect(precisaLembrete(e, new Date('2027-01-09T12:00:00Z'))).toBe(true)
    expect(precisaLembrete({ ...e, lembreteEm: '2027-01-09T12:00:00Z' }, new Date('2027-01-10T12:00:00Z'))).toBe(false)
    expect(precisaLembrete({ ...e, respondidoEm: '2027-01-03T12:00:00Z' }, new Date('2027-01-10T12:00:00Z'))).toBe(false)
    expect(precisaLembrete(e, new Date('2027-02-02T12:00:00Z'))).toBe(false)
  })
  it('detrator = 0 a 6', () => {
    expect(ehDetrator(6)).toBe(true)
    expect(ehDetrator(7)).toBe(false)
  })
  it('convite com o link e sem HTML injetado pelo nome', () => {
    const m = emailConviteNps({ clienteNome: 'Loja <b>X</b>', agencia: '10+', link: 'https://app/nps/abc?p=trimestral' })
    expect(m.assunto).toBe('Sua avaliação do trimestre (Loja <b>X</b>)')
    expect(m.html).toContain('href="https://app/nps/abc?p=trimestral"')
    expect(m.html).toContain('Loja &lt;b&gt;X&lt;/b&gt;')
    expect(emailConviteNps({ clienteNome: 'X', agencia: '10+', link: 'l', lembrete: true }).assunto).toBe('Lembrete: sua avaliação do trimestre (X)')
  })
})

describe('e-mail em um lugar só', () => {
  it('Resend quando há chave; senão SMTP; senão nada', () => {
    expect(provedorEmail({ RESEND_API_KEY: 'k', SMTP_USER: 'a@b' })).toBe('resend')
    expect(provedorEmail({ SMTP_USER: 'a@b' })).toBe('smtp')
    expect(provedorEmail({})).toBeNull()
  })
  it('remetente: Resend usa RESEND_FROM; SMTP usa o usuário; aspas do nome saem', () => {
    expect(remetente('Soma10 "App"', 'resend', { RESEND_FROM: 'nao-responda@x.com', SMTP_USER: 'a@b' })).toBe('"Soma10 App" <nao-responda@x.com>')
    expect(remetente('Soma10', 'resend', { SMTP_USER: 'a@b' })).toBe('"Soma10" <a@b>')
    expect(remetente('Soma10', 'smtp', { RESEND_FROM: 'n@x', SMTP_USER: 'a@b' })).toBe('"Soma10" <a@b>')
  })
  it('corpo do Resend', () => {
    expect(corpoResend({ para: 'c@d', assunto: 'Oi', texto: 't' }, { RESEND_FROM: 'n@x' })).toEqual({ from: '"Soma10 Approval" <n@x>', to: ['c@d'], subject: 'Oi', text: 't' })
  })
  it('sem configuração não envia e não lança', async () => {
    expect(await enviarEmail({ para: 'c@d', assunto: 'x' }, {})).toEqual({ ok: false, erro: 'E-mail não configurado no servidor.' })
    expect((await enviarEmail({ para: ' ', assunto: 'x' }, { SMTP_USER: 'a@b' })).erro).toBe('Sem destinatário.')
  })
})
