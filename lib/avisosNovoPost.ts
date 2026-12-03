// Avisos do "Novo post" contra post repetido (P5 do PLANO-BUGS-PROGRAMADOR, 03/12/2026).
//
// D4: a peça do Estúdio chega sozinha ao Programador quando o designer entrega, e a equipe
// subia a mesma arte de novo por "Novo post" ou "Subir em massa". Ao criar, avisamos quando o
// cliente já tem peça do Estúdio (pauta de um plano) marcada para o mesmo dia.
//
// D6: "Voltar" no "Novo post" guarda o que foi preenchido como rascunho (regra de 16/07). Quem
// voltava e refazia o post do zero ficava com os dois. Ao abrir "Novo post" de novo, oferecemos
// continuar o rascunho guardado há pouco.
import { diaDoInstante } from './datas'

export type PostAviso = {
  id?: string
  clienteId?: string
  clienteNome?: string
  planoId?: string
  dataAgendada?: string
  legenda?: string
  status?: string
}

/** Peças do Estúdio (pautas de plano) do mesmo cliente no mesmo dia, em Brasília. */
export function pecasDoEstudioNoDia<T extends PostAviso>(posts: T[], clienteId: string | undefined, instante: string | undefined, ignorarId?: string): T[] {
  const dia = diaDoInstante(instante)
  if (!clienteId || !dia) return []
  return (posts || []).filter(p => !!p && !!p.planoId && p.clienteId === clienteId && p.id !== ignorarId && diaDoInstante(p.dataAgendada) === dia)
}

/** Trecho curto da legenda para nomear a peça no aviso. */
export function trechoLegenda(legenda?: string, max = 60): string {
  const t = String(legenda || '').replace(/\s+/g, ' ').trim()
  if (!t) return 'sem legenda'
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t
}

/** Texto do aviso de peça do Estúdio no mesmo dia (vazio quando não há). */
export function textoAvisoPecaEstudio(pecas: PostAviso[]): string {
  if (!pecas.length) return ''
  const nomes = pecas.slice(0, 3).map(p => `“${trechoLegenda(p.legenda)}”`).join(', ')
  const resto = pecas.length > 3 ? ` e mais ${pecas.length - 3}` : ''
  const qual = pecas.length === 1 ? 'Este cliente já tem a peça do Estúdio' : `Este cliente já tem ${pecas.length} peças do Estúdio`
  return `${qual} para este dia: ${nomes}${resto}. A peça do Estúdio chega ao Programador quando o designer entrega. Confira se este post é outro conteúdo antes de criar.`
}

export type RascunhoRecente = { id: string; em: number }

/** Quanto tempo o "continuar o rascunho" fica oferecido depois de sair do editor. */
export const JANELA_RASCUNHO_RECENTE_MS = 12 * 60 * 60 * 1000

/** O rascunho guardado há pouco ao sair do "Novo post", se ainda for rascunho. */
export function rascunhoParaContinuar<T extends PostAviso>(posts: T[], registro: RascunhoRecente | null | undefined, agora: number): T | null {
  if (!registro?.id || typeof registro.em !== 'number') return null
  if (agora - registro.em > JANELA_RASCUNHO_RECENTE_MS || agora < registro.em) return null
  const p = (posts || []).find(x => x?.id === registro.id)
  return p && p.status === 'rascunho' ? p : null
}
