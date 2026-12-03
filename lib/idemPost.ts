// UM ENVIO = UM POST (dono, 02/12/2026: "confira se na hora de subir as postagens no planner eles
// estão duplicando"). POST /api/posts não tinha proteção contra o mesmo envio chegando duas vezes:
// rede caindo depois de o servidor gravar ("tentar de novo"), clique duplo no Reaproveitar, o lote
// do "Subir em massa" recuperado no navegador com posts que já tinham saído.
//
// A rota guarda `post_idem:{chave}` → id do post. Chegou de novo com a mesma chave: devolve o post
// que já existe em vez de criar outro.
//   - chave EXPLÍCITA (`chaveIdem` no corpo): o lote manda o id do item; vale 1 dia.
//   - chave AUTOMÁTICA: mesmo cliente + mesmas mídias + mesma legenda + formato + data + status.
//     As URLs das mídias são únicas por upload, então repetir tudo isso em 10 minutos é o mesmo
//     envio. Sem mídia não há chave automática (rascunho só de texto pode se repetir de propósito).

export const TTL_IDEM_EXPLICITA = 24 * 3600
export const TTL_IDEM_AUTO = 10 * 60

const RE_CHAVE = /^[A-Za-z0-9:_-]{6,100}$/

/** FNV-1a de 53 bits em base 36 (puro e estável; não precisa ser criptográfico). */
export function resumo(texto: string): string {
  let h1 = 0xdeadbeef ^ texto.length, h2 = 0x41c6ce57 ^ texto.length
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 2654435761)
    h2 = Math.imul(h2 ^ c, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

export type CorpoIdem = {
  chaveIdem?: unknown; clienteId?: unknown; imagens?: unknown; legenda?: unknown
  formato?: unknown; dataAgendada?: unknown; statusInicial?: unknown; rascunhoInterno?: unknown; etapa?: unknown
}

/** A chave do envio e por quanto tempo vale; null = sem proteção (envio sem mídia e sem chave). */
export function chaveIdemDoPost(c: CorpoIdem): { chave: string; ttl: number } | null {
  if (typeof c.chaveIdem === 'string' && RE_CHAVE.test(c.chaveIdem)) return { chave: `post_idem:x:${c.chaveIdem}`, ttl: TTL_IDEM_EXPLICITA }
  const imagens = Array.isArray(c.imagens) ? c.imagens.filter(u => typeof u === 'string' && u) as string[] : []
  if (!imagens.length || typeof c.clienteId !== 'string' || !c.clienteId) return null
  const partes = [
    c.clienteId, imagens.join('|'), typeof c.legenda === 'string' ? c.legenda.trim() : '',
    typeof c.formato === 'string' ? c.formato : 'feed', typeof c.dataAgendada === 'string' ? c.dataAgendada : '',
    typeof c.statusInicial === 'string' ? c.statusInicial : c.rascunhoInterno ? 'rascunho_interno' : 'rascunho',
    typeof c.etapa === 'string' ? c.etapa : '',
  ]
  return { chave: `post_idem:a:${resumo(partes.join('\u0001'))}`, ttl: TTL_IDEM_AUTO }
}

/** Tarefa automática só para pauta de produção do Estúdio (D7, 03/12): post do Programador não. */
export const ETAPAS_COM_TAREFA = ['briefing', 'copy', 'aprovacao_copy', 'criativo'] as const
export function nasceComTarefa(p: { planoId?: unknown; etapa?: unknown }): boolean {
  return typeof p.planoId === 'string' && !!p.planoId && (ETAPAS_COM_TAREFA as readonly string[]).includes(String(p.etapa || ''))
}
