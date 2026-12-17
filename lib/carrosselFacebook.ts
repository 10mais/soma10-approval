// O que vai para a Página do Facebook, a partir das mídias do post (caso Fenamilho, 17/12/2026).
//
// O Facebook não aceita foto e vídeo no mesmo post pela API: só as fotos podem ser agrupadas.
// O publicador mandava cada vídeo do carrossel num post próprio, com a legenda repetida, e as
// fotos em outro: um carrossel de 5 cartões virou 4 posts na Página.
//
// Regra: um post do Soma10 = um post na Página. Carrossel com vídeo vai como álbum de fotos, na
// ordem dos cartões, e cada vídeo entra pela capa. No Instagram o vídeo continua em movimento.
const ehVideo = (url: string) => /\.(mp4|mov|m4v)(\?|$)/i.test(url)

export type PlanoFacebook =
  | { tipo: 'vazio' }
  | { tipo: 'foto'; url: string }
  | { tipo: 'video'; url: string }
  | { tipo: 'album'; fotos: string[] }
  | { tipo: 'sem_capa'; cartoes: number[] } // posição (1, 2, 3...) dos vídeos sem capa

export function planoFacebook(midias: string[] | undefined, capas: Record<string, string> | undefined): PlanoFacebook {
  const lista = (midias || []).filter(Boolean)
  if (!lista.length) return { tipo: 'vazio' }
  if (lista.length === 1) return { tipo: ehVideo(lista[0]) ? 'video' : 'foto', url: lista[0] }
  const semCapa = lista.map((m, i) => (ehVideo(m) && !capas?.[m] ? i + 1 : 0)).filter(Boolean)
  if (semCapa.length) return { tipo: 'sem_capa', cartoes: semCapa }
  return { tipo: 'album', fotos: lista.map(m => (ehVideo(m) ? capas![m] : m)) }
}

/** Carrossel com vídeo indo para o Facebook: a equipe precisa saber que lá ele fica parado. */
export function videoViraCapaNoFacebook(redes: string[] | undefined, formato: string | undefined, midias: string[]): boolean {
  return !!redes?.includes('facebook') && formato !== 'story' && midias.length > 1 && midias.some(ehVideo)
}
