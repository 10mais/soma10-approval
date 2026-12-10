// Grade do perfil — simulação de como o feed do Instagram fica com as
// postagens programadas (link de aprovação, vista Calendário expandida).
//
// Regras de domínio (vivem aqui, com teste — rótulo/regra repetida em cada
// tela diverge, ver lib/formatoPost):
// - STORY fica de fora: ele some em 24h e o Instagram o mantém fora da grade.
//   Qualquer outro formato (feed, reel, carrossel, gráfico e futuros) entra.
// - Ordem: dataAgendada DECRESCENTE — no perfil real a última publicação
//   ocupa o topo-esquerda, então a mais recente vem primeiro.
// - Data inválida vai para o fim, sem derrubar a ordenação dos demais.

export type ItemGrade = { formato?: string; dataAgendada: string }

/** O formato aparece na grade do perfil? Só o story fica de fora. */
export function entraNaGrade(formato?: string): boolean {
  return (formato || '').trim().toLowerCase() !== 'story'
}

/** Itens da grade na ordem do perfil: mais recente primeiro, sem stories. */
export function ordenarGrade<T extends ItemGrade>(itens: T[]): T[] {
  const tempo = (iso: string) => {
    const t = new Date(iso).getTime()
    return Number.isNaN(t) ? -Infinity : t
  }
  return itens
    .filter(i => entraNaGrade(i.formato))
    .slice()
    .sort((a, b) => tempo(b.dataAgendada) - tempo(a.dataAgendada))
}
