import { describe, expect, it } from 'vitest'
import { filtrarDocumentos, normalizarBusca, textoDoHtml } from '@/lib/buscaDocumentos'

const docs = [
  { id: '1', titulo: 'ESKIMÓ (CAPTAÇÃO 09/12)', clienteNome: '', conteudo: '<p>ROTEIRO 01 — Vim comprar só um picolé</p>' },
  { id: '2', titulo: 'RB AGRO (CAPTAÇÃO 15/12)', clienteNome: 'RB Agro', conteudo: '<p>VÍDEO 01 - O que faz um brinde ser realmente bom?</p>' },
  { id: '3', titulo: 'KICKOFF LA BOUTIQUE', clienteNome: 'La Boutique', conteudo: '<p>REVISÃO DAS ENTREGAS NO CONTRATO</p>' },
  { id: '4', titulo: '', clienteNome: '', conteudo: '' },
]

describe('normalizarBusca', () => {
  it('derruba acento e maiúscula', () => {
    expect(normalizarBusca('ESKIMÓ Captação')).toBe('eskimo captacao')
  })
})

describe('textoDoHtml', () => {
  it('tira as tags e entidades', () => {
    expect(textoDoHtml('<p>Oi&nbsp;&amp; tchau</p>')).toBe('Oi & tchau')
  })
})

describe('filtrarDocumentos', () => {
  it('vazio devolve a lista inteira, na mesma ordem', () => {
    expect(filtrarDocumentos(docs, '')).toEqual(docs)
    expect(filtrarDocumentos(docs, '   ')).toEqual(docs)
  })
  it('acha por título sem acento', () => {
    expect(filtrarDocumentos(docs, 'eskimo').map(d => d.id)).toEqual(['1'])
  })
  it('acha por cliente', () => {
    expect(filtrarDocumentos(docs, 'boutique').map(d => d.id)).toEqual(['3'])
  })
  it('acha por palavra do conteúdo (sem as tags)', () => {
    expect(filtrarDocumentos(docs, 'picolé').map(d => d.id)).toEqual(['1'])
    expect(filtrarDocumentos(docs, '<p>').map(d => d.id)).toEqual([])
  })
  it('vários termos exigem todos (em campos diferentes vale)', () => {
    expect(filtrarDocumentos(docs, 'rb brinde').map(d => d.id)).toEqual(['2'])
    expect(filtrarDocumentos(docs, 'rb picolé')).toEqual([])
  })
})
