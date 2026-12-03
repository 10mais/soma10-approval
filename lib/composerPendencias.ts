// O QUE FALTA PARA O POST SAIR — dono, 17/09/2026 (print de um post agendado): "não está
// permitindo alterar a data de posts agendados. Quando troco a data, não posso clicar em
// confirmar."
//
// Os botões Salvar / Enviar para aprovação / Agendar ficavam apagados SEM dizer por quê. A
// regra que os desliga (etapa do Playbook obrigatória desde 09/09, legenda, mídia, rede,
// capa do vídeo...) continua valendo — o que muda é que ela vira uma LISTA escrita que a tela
// mostra embaixo dos botões. Post agendado antes da etapa virar obrigatória é o caso típico:
// tudo preenchido, menos a etapa, e nenhum aviso.

export type EstadoComposer = {
  clienteId: string
  marcoId?: string
  multiPerfil?: boolean
  contaIds?: string[]
  ehStory?: boolean
  legenda?: string
  totalMidias: number
  redes: string[]
  videosSemCapa: number
  enviandoArquivo?: boolean
  // YouTube: só entra vídeo, e um de cada vez (lib/youtubePost explica o porquê).
  totalVideos?: number
  // Data própria do YouTube que não faz sentido (lib/youtubePost.conferirAgendaYouTube).
  ytAgenda?: 'yt-agenda-passada' | 'yt-agenda-antes-do-post' | null
}

// A pendência devolve só a CHAVE; o texto sai do dicionário (lib/i18n, 'pend.<chave>'), para
// a tela falar o idioma de quem está usando.
export type ChavePendencia = 'cliente' | 'etapa' | 'perfil' | 'legenda' | 'midia' | 'rede' | 'capa' | 'capa-varias' | 'upload' | 'yt-sem-video' | 'yt-varios-videos' | 'yt-agenda-passada' | 'yt-agenda-antes-do-post'
export type Pendencia = { chave: ChavePendencia }

/** Tudo o que impede publicar, agendar ou enviar para aprovação, na ordem em que aparece na tela. */
export function pendenciasDoPost(e: EstadoComposer): Pendencia[] {
  const out: Pendencia[] = []
  if (!e.clienteId) { out.push({ chave: 'cliente' }); return out }
  if (!e.marcoId) out.push({ chave: 'etapa' })
  if (e.multiPerfil && !(e.contaIds || []).length) out.push({ chave: 'perfil' })
  if (e.totalMidias <= 0) out.push({ chave: 'midia' })
  // Legenda e capa são exigências de Instagram/Facebook. Post SÓ de YouTube não depende
  // delas (dono, 27/09: as redes são independentes) — lá a descrição pode ficar vazia e a
  // miniatura é opcional.
  const temMeta = e.redes.includes('instagram') || e.redes.includes('facebook')
  if (temMeta && !e.ehStory && !String(e.legenda || '').trim()) out.push({ chave: 'legenda' })
  if (!e.redes.length) out.push({ chave: 'rede' })
  if (temMeta && !e.ehStory && e.videosSemCapa > 0) out.push({ chave: e.videosSemCapa > 1 ? 'capa-varias' : 'capa' })
  // YouTube pedido: o post PRECISA ter exatamente um vídeo. Descobrir isso na hora da
  // publicação é descobrir tarde — o post fica em falha e ninguém vê até alguém abrir.
  if (e.redes.includes('youtube')) {
    const videos = Number(e.totalVideos || 0)
    if (videos <= 0) out.push({ chave: 'yt-sem-video' })
    else if (videos > 1) out.push({ chave: 'yt-varios-videos' })
    if (e.ytAgenda) out.push({ chave: e.ytAgenda })
  }
  if (e.enviandoArquivo) out.push({ chave: 'upload' })
  return out
}

/** Junta o que falta numa frase: "Para agendar: escolher a etapa e escrever a legenda."
 *  Recebe os textos JÁ traduzidos (a tela pega cada um em lib/i18n) e a conjunção do idioma. */
export function frasePendencias(textos: string[], prefixo: string, conjuncao = 'e'): string {
  const limpos = textos.filter(Boolean)
  if (!limpos.length) return ''
  const lista = limpos.length === 1 ? limpos[0] : `${limpos.slice(0, -1).join(', ')} ${conjuncao} ${limpos[limpos.length - 1]}`
  return `${prefixo}: ${lista}.`
}

/** O que bloqueia CADA botão. Dono, 17/09, depois de ver o aviso: "não ativa o botão de
 *  agendar quando edito a data. Faça isso acontecer."
 *  - Post NOVO: tudo bloqueia tudo, como antes (a etapa é obrigatória para nascer vinculado).
 *  - Post que JÁ EXISTE (edição): trocar a data e salvar/agendar não trava pela etapa do
 *    Playbook — post agendado antes de a etapa virar obrigatória precisa poder mudar de dia.
 *    "Salvar alterações" só espera o envio de arquivos terminar: salvar mantém o status do post
 *    (statusAoSalvarEdicao), então não é por ele que conteúdo incompleto vai ao ar.
 *  - Enviar para aprovação continua exigindo a etapa (o cliente vê o material pela etapa). */
export function pendenciasDaAcao(p: Pendencia[], acao: 'salvar' | 'agendar' | 'publicar' | 'aprovacao', modoEdicao: boolean): Pendencia[] {
  if (!modoEdicao) return p
  if (acao === 'salvar') return p.filter(x => x.chave === 'cliente' || x.chave === 'upload')
  if (acao === 'aprovacao') return p
  return p.filter(x => x.chave !== 'etapa')
}

/** Status do post ao SALVAR uma edição. Salvar não muda o estado do post: agendado continua
 *  agendado (com a data nova), em aprovação continua em aprovação. Só um agendado que perdeu a
 *  data volta a rascunho — não existe agendamento sem horário. Antes, no Planner do cliente,
 *  "Salvar alterações" jogava todo post para rascunho e tirava o agendamento. */
export function statusAoSalvarEdicao(atual: string | undefined, acao: string | undefined, temData: boolean): string {
  const s = atual || 'rascunho'
  if (acao === 'aprovacao') return 'aguardando_aprovacao'
  if (acao === 'agendar') return temData ? 'agendado' : s
  if (s === 'agendado' && !temData) return 'rascunho'
  return s
}

/** STATUS DECIDIDO NO SERVIDOR (P2, 03/12/2026). A tela carregava os posts uma vez e mandava o
 *  status dessa cópia velha ao salvar: o cliente aprovava pelo link, alguém abria o editor e
 *  fechava (salva sozinho), e o post voltava para "aguardando aprovação", saindo da fila; um
 *  pedido de ajuste ia para o histórico e as marcações sumiam. Agora a tela diz só a INTENÇÃO e o
 *  servidor aplica a regra sobre o post gravado:
 *   - salvar    mantém o estado (statusAoSalvarEdicao)
 *   - agendar   com data vira agendado (o botão "Agendar" é a decisão da equipe)
 *   - programar "Programar novamente": aprovado ou com falha volta para a fila; o resto só muda de dia
 *   - remarcar  arrastar no Calendário: só muda o dia, nunca promove
 *  Publicado ou publicando nunca muda por aqui. Enviar para aprovação continua explícito. */
export type IntencaoStatus = 'salvar' | 'agendar' | 'programar' | 'remarcar'
export const INTENCOES_STATUS: IntencaoStatus[] = ['salvar', 'agendar', 'programar', 'remarcar']
export function statusPeloServidor(atual: string | undefined, intencao: IntencaoStatus, temData: boolean): string {
  const s = atual || 'rascunho'
  if (s === 'publicado' || s === 'publicando') return s
  if (intencao === 'salvar') return statusAoSalvarEdicao(s, 'salvar', temData)
  if (intencao === 'agendar') return temData ? 'agendado' : s
  if (intencao === 'programar') return temData && (s === 'aprovado' || s === 'falha_publicacao') ? 'agendado' : s
  return s
}

/** Valor mínimo do <input type="datetime-local"> no fuso de quem usa (toISOString é UTC e,
 *  no Brasil, travava as três horas seguintes). */
export function minimoDatetimeLocal(agora: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${agora.getFullYear()}-${p(agora.getMonth() + 1)}-${p(agora.getDate())}T${p(agora.getHours())}:${p(agora.getMinutes())}`
}
