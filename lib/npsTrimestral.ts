// NPS TRIMESTRAL (Mudança 4, F5, 22/11/2026) — regras puras. Quem envia e grava é lib/npsEnvio.
//
// - Quando: primeira semana de janeiro, abril, julho e outubro (o cron passa uma vez por dia).
// - Para quem: o e-mail de login do cliente. Cliente com menos de 60 dias de casa não recebe;
//   arquivado e projeto interno também não.
// - Um link por envio (npsenvio:{token}, 30 dias): registra quem respondeu e impede resposta em
//   dobro. Lembrete único depois de 7 dias sem resposta. Nota de 0 a 6 avisa o responsável.

const DIA_MS = 86400000
export const DIAS_CASA_MIN = 60
export const DIAS_LEMBRETE = 7
export const DIAS_VALIDADE = 30

export type EnvioNps = { token: string; clienteId: string; email: string; trimestre: string; enviadoEm: string; lembreteEm?: string; respondidoEm?: string }

/** "2026-T4" para qualquer dia de out-dez de 2026. */
export function trimestreDe(dia: string): string {
  return `${dia.slice(0, 4)}-T${Math.floor((Number(dia.slice(5, 7)) - 1) / 3) + 1}`
}

/** Primeira semana do trimestre (dias 1 a 7 de jan, abr, jul e out). */
export function janelaNps(dia: string): boolean {
  return ['01', '04', '07', '10'].includes(dia.slice(5, 7)) && Number(dia.slice(8, 10)) <= 7
}

export function elegivelNps(c: { loginEmail?: string; arquivado?: boolean; tipo?: string; criadoEm?: string }, hoje: string): boolean {
  if (!c || c.arquivado || c.tipo === 'interno' || !(c.loginEmail || '').includes('@')) return false
  const desde = c.criadoEm ? new Date(c.criadoEm.slice(0, 10) + 'T12:00:00Z').getTime() : NaN
  if (!Number.isFinite(desde)) return false
  return new Date(hoje + 'T12:00:00Z').getTime() - desde >= DIAS_CASA_MIN * DIA_MS
}

/** Lembrete: sem resposta, sem lembrete anterior, 7 dias depois do envio e antes de o link vencer. */
export function precisaLembrete(e: EnvioNps, agora: Date): boolean {
  if (e.respondidoEm || e.lembreteEm) return false
  const passou = agora.getTime() - new Date(e.enviadoEm).getTime()
  return passou >= DIAS_LEMBRETE * DIA_MS && passou < DIAS_VALIDADE * DIA_MS
}

export const ehDetrator = (score: number) => score <= 6

const esc = (t: string) => t.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch] as string))

/** E-mail do convite (e do lembrete). Texto curto, um botão. */
export function emailConviteNps(p: { clienteNome: string; agencia: string; link: string; lembrete?: boolean }): { assunto: string; html: string; texto: string } {
  // Sem artigo antes dos nomes: "o 10+" é masculino, o cliente pode ser qualquer um.
  const assunto = p.lembrete ? `Lembrete: sua avaliação do trimestre (${p.clienteNome})` : `Sua avaliação do trimestre (${p.clienteNome})`
  const abertura = p.lembrete ? 'Ainda dá tempo de responder a avaliação do trimestre.' : `A cada trimestre, a equipe ${p.agencia} pede a sua avaliação sobre o trabalho feito para ${p.clienteNome}.`
  const pergunta = 'De 0 a 10, o quanto você recomendaria o nosso trabalho? É uma pergunta, com espaço opcional para comentário.'
  const html = `<div style="font-family:sans-serif;max-width:520px;margin:0 auto;color:#222">
  <p style="font-size:15px;line-height:1.5">${esc(abertura)}</p>
  <p style="font-size:15px;line-height:1.5">${esc(pergunta)}</p>
  <p style="margin:24px 0"><a href="${esc(p.link)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;font-weight:700;padding:13px 22px;border-radius:10px">Responder agora</a></p>
  <p style="font-size:12.5px;color:#888">O link vale por ${DIAS_VALIDADE} dias e aceita uma resposta.</p>
</div>`
  return { assunto, html, texto: `${abertura}\n\n${pergunta}\n\n${p.link}\n\nO link vale por ${DIAS_VALIDADE} dias e aceita uma resposta.` }
}
