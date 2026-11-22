// E-MAIL EM UM LUGAR SÓ (Mudança 4, F5, 22/11/2026). Antes, cinco arquivos montavam o envio
// SMTP sozinhos, cada um com o seu remetente. Agora todos passam por aqui:
//
//   - com RESEND_API_KEY: envia pelo Resend (API HTTP, sem SDK). Remetente = RESEND_FROM
//     (ex.: "nao-responda@soma10.com.br", domínio verificado no Resend); sem ele, SMTP_USER.
//   - sem a chave: o SMTP de sempre (SMTP_HOST/PORT/USER/PASS, padrão Titan).
//   - sem nenhum dos dois: não envia e devolve { ok: false }.
//
// `enviarEmail` nunca lança: quem chama decide o que fazer com { ok, erro }.

export type Provedor = 'resend' | 'smtp'
export type Email = { para: string | string[]; assunto: string; html?: string; texto?: string; nomeRemetente?: string; responderPara?: string }
export type ResultadoEmail = { ok: boolean; provedor?: Provedor; erro?: string }
type Env = Record<string, string | undefined>

export function provedorEmail(env: Env = process.env): Provedor | null {
  if (env.RESEND_API_KEY) return 'resend'
  if (env.SMTP_USER) return 'smtp'
  return null
}
export const emailConfigurado = (env: Env = process.env) => provedorEmail(env) !== null

/** "Nome" <endereço>. O endereço do Resend precisa ser de domínio verificado lá. */
export function remetente(nome: string, provedor: Provedor, env: Env = process.env): string {
  const endereco = (provedor === 'resend' ? env.RESEND_FROM || env.SMTP_USER : env.SMTP_USER) || ''
  const limpo = nome.replace(/["<>]/g, '').trim() || 'Soma10'
  return `"${limpo}" <${endereco}>`
}

/** Corpo da chamada ao Resend (separado para teste). */
export function corpoResend(e: Email, env: Env = process.env) {
  return {
    from: remetente(e.nomeRemetente || 'Soma10 Approval', 'resend', env),
    to: Array.isArray(e.para) ? e.para : [e.para],
    subject: e.assunto,
    ...(e.html ? { html: e.html } : {}),
    ...(e.texto ? { text: e.texto } : {}),
    ...(e.responderPara ? { reply_to: e.responderPara } : {}),
  }
}

export async function enviarEmail(e: Email, env: Env = process.env): Promise<ResultadoEmail> {
  const provedor = provedorEmail(env)
  if (!provedor) return { ok: false, erro: 'E-mail não configurado no servidor.' }
  const para = (Array.isArray(e.para) ? e.para : [e.para]).map(x => (x || '').trim()).filter(Boolean)
  if (!para.length) return { ok: false, provedor, erro: 'Sem destinatário.' }
  try {
    if (provedor === 'resend') {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(corpoResend({ ...e, para }, env)),
      })
      if (!r.ok) return { ok: false, provedor, erro: `Resend ${r.status}: ${(await r.text().catch(() => '')).slice(0, 200)}` }
      return { ok: true, provedor }
    }
    const nodemailer = (await import('nodemailer')).default
    const t = nodemailer.createTransport({ host: env.SMTP_HOST || 'smtp.titan.email', port: Number(env.SMTP_PORT) || 587, auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } })
    await t.sendMail({
      from: remetente(e.nomeRemetente || 'Soma10 Approval', 'smtp', env), to: para.join(', '), subject: e.assunto,
      ...(e.html ? { html: e.html } : {}), ...(e.texto ? { text: e.texto } : {}), ...(e.responderPara ? { replyTo: e.responderPara } : {}),
    })
    return { ok: true, provedor }
  } catch (err: any) {
    return { ok: false, provedor, erro: String(err?.message || err).slice(0, 200) }
  }
}
