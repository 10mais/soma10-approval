// Busca de documentos: título, cliente e texto do conteúdo, sem diferenciar
// maiúsculas nem acentos ("eskimo" acha "Eskimó"). Vários termos = todos precisam
// bater ("rb agro" acha os docs da RB Agro).

export type DocBuscavel = { titulo?: string; clienteNome?: string; conteudo?: string }

export function normalizarBusca(s: string): string {
  return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

export function textoDoHtml(html: string): string {
  return (html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
}

export function filtrarDocumentos<T extends DocBuscavel>(docs: T[], termo: string): T[] {
  const q = normalizarBusca(termo).trim()
  if (!q) return docs
  const partes = q.split(/\s+/)
  return docs.filter(d => {
    const alvo = normalizarBusca(`${d.titulo || ''} ${d.clienteNome || ''} ${textoDoHtml(d.conteudo || '')}`)
    return partes.every(p => alvo.includes(p))
  })
}
