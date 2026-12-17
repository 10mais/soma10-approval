import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
vi.mock('@/lib/redis', () => ({ redis: {} }))
vi.mock('@vercel/blob', () => ({ del: vi.fn() }))
import { planoFacebook, videoViraCapaNoFacebook } from '@/lib/carrosselFacebook'
import { publishToFacebook } from '@/lib/publicar'

const capas = { 'https://x/2.mp4': 'https://x/c2.jpg', 'https://x/3.mp4': 'https://x/c3.jpg', 'https://x/4.mp4': 'https://x/c4.jpg' }
// O carrossel da Fenamilho: foto, 3 vídeos, foto
const fenamilho = ['https://x/1.jpg', 'https://x/2.mp4', 'https://x/3.mp4', 'https://x/4.mp4', 'https://x/5.jpg']

describe('planoFacebook', () => {
  it('carrossel com vídeo vira um álbum só, na ordem, com a capa no lugar do vídeo', () => {
    expect(planoFacebook(fenamilho, capas)).toEqual({ tipo: 'album', fotos: ['https://x/1.jpg', 'https://x/c2.jpg', 'https://x/c3.jpg', 'https://x/c4.jpg', 'https://x/5.jpg'] })
  })
  it('mídia única segue como foto ou vídeo', () => {
    expect(planoFacebook(['https://x/1.jpg'], {})).toEqual({ tipo: 'foto', url: 'https://x/1.jpg' })
    expect(planoFacebook(['https://x/2.mp4'], {})).toEqual({ tipo: 'video', url: 'https://x/2.mp4' })
    expect(planoFacebook([], {})).toEqual({ tipo: 'vazio' })
  })
  it('diz quais cartões estão sem capa', () => {
    expect(planoFacebook(fenamilho, { 'https://x/3.mp4': 'https://x/c3.jpg' })).toEqual({ tipo: 'sem_capa', cartoes: [2, 4] })
  })
  it('avisa só quando o vídeo do carrossel vai mesmo para o Facebook', () => {
    expect(videoViraCapaNoFacebook(['instagram', 'facebook'], 'feed', fenamilho)).toBe(true)
    expect(videoViraCapaNoFacebook(['instagram'], 'feed', fenamilho)).toBe(false)
    expect(videoViraCapaNoFacebook(['facebook'], 'story', fenamilho)).toBe(false)
    expect(videoViraCapaNoFacebook(['facebook'], 'feed', ['https://x/2.mp4'])).toBe(false)
    expect(videoViraCapaNoFacebook(['facebook'], 'feed', ['https://x/1.jpg', 'https://x/5.jpg'])).toBe(false)
  })
})

describe('publishToFacebook', () => {
  const cliente = { metaConectado: true, facebookPageToken: 't', facebookPageId: 'p' }
  let chamadas: { url: string; body: any }[] = []
  beforeEach(() => {
    chamadas = []
    let n = 0
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: any) => {
      if (init?.method !== 'POST') return new Response(new Uint8Array([1, 2, 3]))
      chamadas.push({ url: String(url), body: init.body })
      return new Response(JSON.stringify({ id: `f${++n}` }))
    }))
  })
  afterEach(() => vi.unstubAllGlobals())
  const rotas = () => chamadas.map(c => c.url.split('/').pop())

  it('carrossel com vídeo cria UM post na Página', async () => {
    const r = await publishToFacebook({ id: 'a', imagens: fenamilho, capasVideo: capas, legenda: 'Oi', formato: 'carrossel' } as any, cliente)
    expect(r).toEqual({ ok: true })
    expect(rotas()).toEqual(['photos', 'photos', 'photos', 'photos', 'photos', 'feed'])
    expect(chamadas.slice(0, 5).every(c => c.body.get('published') === 'false')).toBe(true)
    expect(JSON.parse(chamadas[5].body.get('attached_media')).map((m: any) => m.media_fbid)).toEqual(['f1', 'f2', 'f3', 'f4', 'f5'])
    expect(chamadas[5].body.get('message')).toBe('Oi')
  })
  it('sem capa, não publica nada e diz o que falta', async () => {
    const r = await publishToFacebook({ id: 'a', imagens: fenamilho, capasVideo: {}, legenda: 'Oi' } as any, cliente)
    expect(r.ok).toBe(false)
    expect(r.error).toContain('2, 3, 4')
    expect(chamadas).toEqual([])
  })
  it('vídeo sozinho continua indo como vídeo', async () => {
    expect(await publishToFacebook({ id: 'a', imagens: ['https://x/2.mp4'], legenda: 'Oi', formato: 'reel' } as any, cliente)).toEqual({ ok: true })
    expect(rotas()).toEqual(['videos'])
  })
})
