// QUADRO DE FUNÇÕES — pedido do dono em 22/11/2026 (item 9 da revisão dos
// ajustes da Norah), desenho aprovado pelo protótipo do Lovable ("Sim,
// construir o 9"). A tela responde "quem faz o quê na clínica?": um cartão por
// função, com quem ocupa, o objetivo numa frase e a lista "Responde por".
//
// Regras:
// - Toda a equipe vê; só o admin edita (rota /api/funcoes).
// - Uma pessoa pode estar em mais de uma função.
// - O quadro nasce vazio. O admin pode começar pelo MODELO (quatro funções com
//   responsabilidades sugeridas e as pessoas encaixadas pelo papel) e ajustar;
//   nada aparece para a equipe como regra da clínica sem passar por ele.
// - A busca acha a função pelo assunto, sem acento e pela raiz da palavra
//   ("confirmação" acha "Confirmar as consultas").
//
// Puro (sem Redis, sem React): a rota grava, a tela usa, o teste cobre.

export type ItemFuncao = { id: string; texto: string }
export type Funcao = { id: string; nome: string; objetivo: string; pessoas: string[]; itens: ItemFuncao[] }
export type PessoaEquipe = { email: string; nome?: string; role?: string; recebeAgenda?: boolean; areaSaude?: string }

export const MAX_FUNCOES = 20
export const MAX_ITENS_FUNCAO = 15
const MAX_PESSOAS = 50

const limpo = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
const idValido = (v: unknown) => { const s = String(v ?? '').trim(); return s && s.length <= 120 ? s : '' }

/** Limpa o quadro que veio do banco ou da tela. Função sem nome sai. */
export function normalizarFuncoes(bruto: unknown): Funcao[] {
  if (!Array.isArray(bruto)) return []
  const saida: Funcao[] = []
  const ids = new Set<string>()
  for (const f of bruto as any[]) {
    const id = idValido(f?.id), nome = limpo(f?.nome, 60)
    if (!id || !nome || ids.has(id)) continue
    ids.add(id)
    const itens: ItemFuncao[] = []
    const idsItem = new Set<string>()
    for (const i of Array.isArray(f?.itens) ? f.itens : []) {
      const iid = idValido(i?.id), texto = limpo(i?.texto, 200)
      if (!iid || !texto || idsItem.has(iid)) continue
      idsItem.add(iid)
      itens.push({ id: iid, texto })
      if (itens.length >= MAX_ITENS_FUNCAO) break
    }
    const pessoas = Array.from(new Set((Array.isArray(f?.pessoas) ? f.pessoas : [])
      .map((e: unknown) => String(e ?? '').trim().toLowerCase())
      .filter((e: string) => e.includes('@') && e.length <= 200))).slice(0, MAX_PESSOAS) as string[]
    saida.push({ id, nome, objetivo: limpo(f?.objetivo, 240), pessoas, itens })
    if (saida.length >= MAX_FUNCOES) break
  }
  return saida
}

// ── Modelo para começar (o admin ajusta) ─────────────────────────────────────
const atendeNaAgenda = (u: PessoaEquipe) => (typeof u.recebeAgenda === 'boolean' ? u.recebeAgenda : !!u.areaSaude)

const MODELO: { id: string; nome: string; objetivo: string; itens: string[]; quem: (u: PessoaEquipe) => boolean }[] = [
  {
    id: 'recepcao', nome: 'Recepção', objetivo: 'Receber bem cada paciente e manter a agenda do dia em ordem.',
    itens: ['Receber a paciente e conferir os dados da ficha', 'Avisar a profissional quando a paciente chega', 'Registrar o pagamento e entregar o recibo', 'Reorganizar a agenda quando houver falta ou atraso', 'Manter a recepção e a sala de espera prontas'],
    quem: () => false,
  },
  {
    id: 'comercial', nome: 'Comercial', objetivo: 'Transformar contato em consulta paga e acompanhar cada paciente até o tratamento.',
    itens: ['Responder as conversas em até 15 minutos', 'Conduzir o funil Agendamentos até a consulta paga', 'Confirmar as consultas da véspera', 'Fazer os follow-ups do dia', 'Registrar o motivo de cada perda', 'Reabordar quem está parada há 7 dias ou mais'],
    quem: u => u.role === 'vendas',
  },
  {
    id: 'profissionais', nome: 'Profissionais de saúde', objetivo: 'Atender com segurança e registrar cada atendimento.',
    itens: ['Atender no horário marcado', 'Escrever o registro do atendimento no mesmo dia', 'Marcar na Agenda os procedimentos feitos e o valor', 'Indicar o retorno e o próximo passo do tratamento', 'Avisar a gestão sobre material e estoque da sala'],
    quem: u => u.role !== 'vendas' && atendeNaAgenda(u),
  },
  {
    id: 'gestao', nome: 'Gestão', objetivo: 'Definir as metas, cuidar do caixa e garantir que cada função funcione.',
    itens: ['Definir as metas da semana e do mês', 'Lançar os ganhos no caixa e acompanhar o financeiro', 'Aprovar compras e controlar o estoque', 'Conduzir a reunião da semana', 'Acompanhar a satisfação das pacientes', 'Manter o quadro de funções atualizado'],
    quem: u => u.role === 'admin' || u.role === 'gerente',
  },
]

/** As quatro funções de partida, com as pessoas encaixadas pelo papel de cada uma. */
export function modeloFuncoes(equipe: PessoaEquipe[]): Funcao[] {
  const time = (equipe || []).filter(u => u?.email && u.role !== 'cliente')
  return MODELO.map(m => ({
    id: m.id, nome: m.nome, objetivo: m.objetivo,
    pessoas: time.filter(m.quem).map(u => u.email.trim().toLowerCase()),
    itens: m.itens.map((texto, i) => ({ id: `${m.id}-${i + 1}`, texto })),
  }))
}

// ── Busca por assunto ────────────────────────────────────────────────────────
const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
// Raiz curta para "confirmação" achar "confirmar" e "pagamentos" achar "pagamento".
const raiz = (p: string) => (p.length <= 5 ? p : p.slice(0, Math.max(5, p.length - 3)))
const palavras = (termo: string) => semAcento(termo).split(/[^a-z0-9]+/).filter(p => p.length >= 2).map(raiz)

/** Funções que respondem pelo assunto (todas as palavras em algum lugar do cartão) e os itens que falam dele. */
export function buscarFuncoes(funcoes: Funcao[], termo: string): { funcoes: Set<string>; itens: Set<string> } | null {
  const ps = palavras(termo)
  if (!ps.length) return null
  const achadas = new Set<string>(), itens = new Set<string>()
  for (const f of funcoes) {
    const cartao = semAcento([f.nome, f.objetivo, ...f.itens.map(i => i.texto)].join(' '))
    if (!ps.every(p => cartao.includes(p))) continue
    achadas.add(f.id)
    for (const i of f.itens) { const t = semAcento(i.texto); if (ps.some(p => t.includes(p))) itens.add(i.id) }
  }
  return { funcoes: achadas, itens }
}

/** Sobe (-1) ou desce (+1) um item da lista; nas pontas, nada muda. */
export function moverItem<T extends { id: string }>(lista: T[], id: string, passo: -1 | 1): T[] {
  const i = lista.findIndex(x => x.id === id)
  const j = i + passo
  if (i < 0 || j < 0 || j >= lista.length) return lista
  const nova = [...lista]
  ;[nova[i], nova[j]] = [nova[j], nova[i]]
  return nova
}
