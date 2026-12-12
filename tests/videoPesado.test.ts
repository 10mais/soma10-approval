import { describe, it, expect } from 'vitest'
import { TETO_MBPS, bitrateMbps, avisoVideoPesado } from '@/lib/videoPesado'

// Vídeo pesado no celular do cliente (caso Eskimó 11/12/2026): o upload avisa
// quando a taxa média passa do teto, sem travar o envio.

describe('videoPesado', () => {
  it('calcula a taxa média em Mbps', () => {
    // Caso real: 110.386.678 bytes em 41,93 s ≈ 21 Mbps
    expect(bitrateMbps(110_386_678, 41.93)).toBeCloseTo(21.06, 1)
    // Recomprimido: 22.848.866 bytes em 41,94 s ≈ 4,4 Mbps
    expect(bitrateMbps(22_848_866, 41.94)).toBeCloseTo(4.36, 1)
  })

  it('sem duração legível (null, 0, NaN) devolve null e nenhum aviso', () => {
    expect(bitrateMbps(1000, null)).toBeNull()
    expect(bitrateMbps(1000, 0)).toBeNull()
    expect(bitrateMbps(1000, NaN)).toBeNull()
    expect(bitrateMbps(0, 10)).toBeNull()
    expect(avisoVideoPesado('a.mp4', 1000, null)).toBeNull()
  })

  it('no teto passa sem aviso; acima do teto avisa com MB, segundos e Mbps', () => {
    const noTeto = (TETO_MBPS * 1_000_000 / 8) * 10 // 10 s exatamente no teto
    expect(avisoVideoPesado('ok.mp4', noTeto, 10)).toBeNull()
    const aviso = avisoVideoPesado('reel.mp4', 110_386_678, 41.93)
    expect(aviso).toContain('reel.mp4')
    expect(aviso).toContain('105 MB')
    expect(aviso).toContain('42 s')
    expect(aviso).toContain('21 Mbps')
    expect(aviso).toContain(`${TETO_MBPS} Mbps`)
  })

  it('vídeo leve (caso recomprimido) passa sem aviso', () => {
    expect(avisoVideoPesado('leve.mp4', 22_848_866, 41.94)).toBeNull()
  })
})
