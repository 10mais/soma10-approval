// Vídeo pesado demais trava no CELULAR do cliente (link de aprovação) — caso
// Eskimó, 11/12/2026: reel de 41 s com 110 MB (~21 Mbps) rodava no desktop e
// engasgava no telefone. O arquivo estava perfeito de formato (H.264/AAC,
// moov no início); o peso por segundo é que afoga a conexão do celular.
//
// O upload AVISA e deixa subir (regra nova não trava item antigo nem a
// operação; o aviso orienta a exportação). Teto: TETO_MBPS de taxa média.
// O Instagram entrega por volta de 5 Mbps em 1080×1920 — 12 Mbps já é folga
// boa para aprovar no celular.

export const TETO_MBPS = 12

/** Taxa média em Mbps; null sem tamanho ou duração válidos. */
export function bitrateMbps(bytes: number, segundos?: number | null): number | null {
  if (!bytes || bytes <= 0 || !segundos || !Number.isFinite(segundos) || segundos <= 0) return null
  return (bytes * 8) / segundos / 1_000_000
}

/** Mensagem de aviso quando o vídeo passa do teto; null quando está de bom tamanho (ou sem duração legível). */
export function avisoVideoPesado(nome: string, bytes: number, segundos?: number | null): string | null {
  const taxa = bitrateMbps(bytes, segundos)
  if (taxa === null || taxa <= TETO_MBPS) return null
  const mb = Math.round(bytes / 1024 / 1024)
  const s = Math.round(segundos as number)
  return `"${nome}" está pesado para o celular do cliente: ${mb} MB em ${s} s (~${Math.round(taxa)} Mbps). O envio continua, mas no telefone o vídeo trava fácil. Exporte em H.264 com taxa até ${TETO_MBPS} Mbps (1080×1920 basta) e suba de novo.`
}

/** Duração em segundos lida do próprio arquivo, no navegador; null quando ele não consegue ler. */
export async function duracaoDoVideoLocal(file: File): Promise<number | null> {
  if (typeof document === 'undefined') return null
  const url = URL.createObjectURL(file)
  const v = document.createElement('video')
  v.preload = 'metadata'
  v.muted = true
  v.src = url
  try {
    await new Promise<void>((res, rej) => {
      const t = setTimeout(() => rej(new Error('timeout')), 8000)
      v.onloadedmetadata = () => { clearTimeout(t); res() }
      v.onerror = () => { clearTimeout(t); rej(new Error('video')) }
    })
    return Number.isFinite(v.duration) && v.duration > 0 ? v.duration : null
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}
