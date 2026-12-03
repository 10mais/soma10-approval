import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { redis, Post, Cliente, podeCliente } from '@/lib/redis'
import { notificarDono, notificar } from '@/lib/notificacoes'
import { bloqueiaPapel } from '@/lib/permissoesPapel'
import { bloqueiaAcao } from '@/lib/permissoesGranularServer'
import { feedbackParaTarefa, emRodadaDeAjuste, descartarVersaoNova, versaoNaAprovacao } from '@/lib/rodadaAjuste'

export const runtime = 'nodejs'

// POST /api/esteira/aprovar
// Ações do cliente: aprovar ou pedir ajuste na copy ou no criativo.
// Automação total: ao aprovar, avança a etapa automaticamente.
// Ao aprovar criativo, agenda o post automaticamente.
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'não autorizado' }, { status: 401 })
  // Equipe (gerente/usuario) precisa de 'editar' em produção; cliente segue as regras próprias abaixo.
  if (await bloqueiaPapel((session.user as any).role, 'producao', 'editar', (session.user as any).permissoes)) {
    return NextResponse.json({ error: 'sem permissao' }, { status: 403 })
  }
  // Ação granular "aprovar": só afeta gerente/usuario; cliente/admin passam direto.
  if (await bloqueiaAcao((session.user as any).role, 'aprovar', (session.user as any).permissoesGranular)) {
    return NextResponse.json({ error: 'sem permissão para aprovar' }, { status: 403 })
  }

  const { postId, acao, comentario, novaLegenda, novaData, annotations } = await req.json()
  // acao: 'aprovar_copy' | 'ajuste_copy' | 'aprovar_criativo' | 'ajuste_criativo' | 'corrigir_legenda'
  // O ajuste é CONSOLIDADO: pode vir novaLegenda + novaData + annotations junto do comentário.
  if (!postId || !acao) return NextResponse.json({ error: 'postId e acao são obrigatórios' }, { status: 400 })

  const post = await redis.get<Post>(`post:${postId}`)
  if (!post) return NextResponse.json({ error: 'post não encontrado' }, { status: 404 })
  // Post SUSPENSO pela equipe (lib/suspenderPost) não volta à fila por uma aprovação: é
  // preciso reativar antes — senão aprovar desfazia a suspensão sem ninguém perceber.
  if ((post as any).suspenso) return NextResponse.json({ error: 'Este post está suspenso pela equipe. Reative antes de aprovar.', suspenso: true }, { status: 409 })

  // Verificar permissão: admin/gerente podem aprovar; cliente só do seu próprio
  const role = (session.user as any).role
  const clienteId = (session.user as any).clienteId
  if (role === 'cliente' && post.clienteId !== clienteId) {
    return NextResponse.json({ error: 'não autorizado' }, { status: 403 })
  }
  // Permissao do portal: cliente sem "aprovar" pode visualizar, mas nao decidir
  if (role === 'cliente') {
    const cli = await redis.get<Cliente>(`cliente:${clienteId}`)
    if (cli?.inadimplente) {
      return NextResponse.json({ error: 'acesso suspenso por pendência de pagamento' }, { status: 403 })
    }
    if (!podeCliente(cli?.permissoes, 'aprovar')) {
      return NextResponse.json({ error: 'sem permissao para aprovar conteudo' }, { status: 403 })
    }
  }

  const agora = new Date().toISOString()
  const nome = post.clienteNome || 'Cliente'
  const quem = session.user?.name || 'Usuário'

  // LOG das solicitações do cliente (30 dias) — só ações iniciadas pelo próprio cliente,
  // e não a aprovação de criativo sem data (que falha logo abaixo).
  if (role === 'cliente' && !(acao === 'aprovar_criativo' && !post.dataAgendada)) {
    try {
      const { registrarLogCliente } = await import('@/lib/logCliente')
      const mapa: Record<string, { tipo: any; label: string }> = {
        aprovar_copy: { tipo: 'aprovacao', label: 'Aprovou a copy' },
        aprovar_criativo: { tipo: 'aprovacao', label: 'Aprovou o criativo' },
        ajuste_copy: { tipo: 'ajuste_copy', label: 'Pediu ajuste na copy' },
        ajuste_criativo: { tipo: 'ajuste_layout', label: 'Pediu ajuste no layout' },
        corrigir_legenda: { tipo: 'corrigir_legenda', label: 'Corrigiu a legenda' },
      }
      const m = mapa[acao] || { tipo: 'aprovacao', label: String(acao) }
      await registrarLogCliente({ clienteId: post.clienteId || '', clienteNome: nome, tipo: m.tipo, acao: m.label, postId, resumo: (post.legenda || post.briefing || '').slice(0, 140), motivo: comentario || undefined, origem: 'portal' })
    } catch { /* nunca bloqueia */ }
  }

  // SAÚDE DO CLIENTE (Mudança 4, F3): quanto tempo o cliente levou para decidir. Grava antes
  // de `aguardandoDesde` ser apagado abaixo; só decisão do próprio cliente, e nunca bloqueia.
  const semDataNoCriativo = !post.dataAgendada && (acao === 'aprovar_criativo' || (acao === 'corrigir_legenda' && post.etapa !== 'aprovacao_copy'))
  if (role === 'cliente' && ['aprovar_copy', 'ajuste_copy', 'aprovar_criativo', 'ajuste_criativo', 'corrigir_legenda'].includes(acao) && !semDataNoCriativo) {
    const { registrarTempoAprovacao } = await import('@/lib/saudeDados')
    await registrarTempoAprovacao(post as any)
  }

  // APROVACAO INTERNA E SOBERANA (decisao do dono, 07/09): a equipe pode tirar
  // uma peca de 'reprovado' / 'corrigir' e seguir. A decisao anterior do cliente
  // fica registrada (log dele) mas deixa de travar a linha; o motivo e limpo e o
  // que ele pediu passa a contar como atendido.
  const sobrepoe = role !== 'cliente' && (post.status === 'reprovado' || post.status === 'corrigir')
  const limparDecisaoCliente = () => {
    ;(post as any).motivoReprovacao = undefined
    ;(post as any).motivoResolvido = true
    if (Array.isArray((post as any).anotacoes)) (post as any).anotacoes = (post as any).anotacoes.map((a: any) => ({ ...a, resolvido: true }))
  }

  if (acao === 'aprovar_copy') {
    post.etapa = 'criativo'
    post.copyAprovadaEm = agora
    post.ajusteCopy = undefined
    if (sobrepoe) limparDecisaoCliente()
    // O envio da copy marca aguardando_aprovacao (link público); aprovada, volta a rascunho.
    if (post.status === 'aguardando_aprovacao' || post.status === 'corrigir' || post.status === 'reprovado') post.status = 'rascunho'
    post.etapaDesde = agora; post.aguardandoDesde = undefined
    await redis.set(`post:${postId}`, post)
    // Linha de montagem: copy aprovada -> nasce a tarefa do designer (com a
    // copy e os anexos dentro). Falha aqui NUNCA derruba a aprovação.
    try { const { nascerTarefaDesigner } = await import('@/lib/tarefasDaPauta'); await nascerTarefaDesigner(postId, quem) } catch { /* segue */ }
    await notificarDono(post.criadoPor, 'geral', `Copy aprovada — ${nome}`, `${quem} aprovou a copy da pauta "${post.briefing || post.legenda || 'sem título'}"${sobrepoe ? ' internamente, sobrepondo a decisão do cliente' : ''}. Etapa avançou para Criativo.`, postId)
    return NextResponse.json({ ok: true, etapa: post.etapa })
  }

  if (acao === 'ajuste_copy') {
    // Mantém 'aprovacao_copy' para não sumir das Aprovações; fica EM AJUSTE.
    post.etapa = 'aprovacao_copy'
    post.ajusteCopy = comentario || 'Ajuste solicitado'
    if (typeof novaLegenda === 'string' && novaLegenda.trim()) post.legenda = novaLegenda
    post.status = 'corrigir'
    post.etapaDesde = agora; post.aguardandoDesde = undefined
    await redis.set(`post:${postId}`, post)
    // Limitador (15/11): a tarefa da copy (entregue ao enviar) volta ao Social Media.
    try { const { reabrirTarefaDaPauta } = await import('@/lib/tarefasDaPauta'); await reabrirTarefaDaPauta(postId, comentario || '', quem) } catch { /* segue */ }
    await notificarDono(post.criadoPor, 'geral', `Ajuste de copy — ${nome}`, `${quem} pediu ajuste na copy: "${comentario || 'sem comentário'}".`, postId)
    return NextResponse.json({ ok: true, etapa: post.etapa })
  }

  if (acao === 'aprovar_criativo') {
    // Obrigatorio ter data/horario para aprovar o criativo
    if (!post.dataAgendada) {
      return NextResponse.json({ error: 'Defina a data e horario da postagem antes de aprovar o criativo.', semData: true }, { status: 400 })
    }
    // Versão do designer ainda pendente de revisão (lib/rodadaAjuste): o cliente aprovou o que
    // viu (a anterior); a equipe, por cima, aprova a nova.
    Object.assign(post, versaoNaAprovacao(post as any, role !== 'cliente', agora))
    post.etapa = 'pronto'
    post.criativoAprovadoEm = agora
    post.ajusteCriativo = undefined
    if (sobrepoe) limparDecisaoCliente()
    post.status = 'agendado'
    post.rascunhoInterno = false
    await redis.sadd('agendados', postId)
    post.etapaDesde = agora; post.aguardandoDesde = undefined
    await redis.set(`post:${postId}`, post)
    // Cliente (ou a equipe por ele) aprovou o criativo: a tarefa da pauta conclui (dono, 13/11).
    try { const { concluirTarefaDaPauta } = await import('@/lib/tarefasDaPauta'); await concluirTarefaDaPauta(postId, quem, role === 'cliente' ? 'Cliente aprovou o criativo' : 'Criativo aprovado pela equipe') } catch { /* segue */ }
    const msg = `${quem} aprovou o criativo${sobrepoe ? ' internamente, sobrepondo a decisão do cliente,' : ''} e o post foi agendado para ${new Date(post.dataAgendada).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.`
    await notificarDono(post.criadoPor, 'geral', `Criativo aprovado — ${nome}`, msg, postId)
    return NextResponse.json({ ok: true, etapa: post.etapa, status: post.status })
  }

  // Cliente corrigiu APENAS a legenda: substitui o texto e SEGUE a programação
  // (aprova o estágio atual — na copy avança, no criativo agenda pela data).
  if (acao === 'corrigir_legenda') {
    if (typeof novaLegenda === 'string') post.legenda = novaLegenda
    if (post.etapa === 'aprovacao_copy') {
      post.etapa = 'criativo'; post.copyAprovadaEm = agora; post.ajusteCopy = undefined
      if (post.status === 'aguardando_aprovacao' || post.status === 'corrigir') post.status = 'rascunho'
      post.etapaDesde = agora; post.aguardandoDesde = undefined
      await redis.set(`post:${postId}`, post)
      // Mesma transição do aprovar_copy: a tarefa do designer nasce aqui também.
      try { const { nascerTarefaDesigner } = await import('@/lib/tarefasDaPauta'); await nascerTarefaDesigner(postId, quem) } catch { /* segue */ }
      await notificarDono(post.criadoPor, 'geral', `Legenda ajustada e copy aprovada — ${nome}`, `${quem} ajustou a legenda e aprovou a copy. Etapa avançou para Criativo.`, postId)
      return NextResponse.json({ ok: true, etapa: post.etapa })
    }
    // Criativo: precisa de data para agendar (segue a programação).
    if (!post.dataAgendada) {
      return NextResponse.json({ error: 'Defina a data e horário da postagem antes de aprovar.', semData: true }, { status: 400 })
    }
    Object.assign(post, versaoNaAprovacao(post as any, role !== 'cliente', agora))
    post.etapa = 'pronto'; post.criativoAprovadoEm = agora; post.ajusteCriativo = undefined
    post.status = 'agendado'; post.rascunhoInterno = false
    await redis.sadd('agendados', postId)
    post.etapaDesde = agora; post.aguardandoDesde = undefined
    await redis.set(`post:${postId}`, post)
    try { const { concluirTarefaDaPauta } = await import('@/lib/tarefasDaPauta'); await concluirTarefaDaPauta(postId, quem, 'Cliente ajustou a legenda e aprovou o criativo') } catch { /* segue */ }
    await notificarDono(post.criadoPor, 'geral', `Legenda ajustada e aprovado — ${nome}`, `${quem} ajustou a legenda e aprovou. Agendado para ${new Date(post.dataAgendada).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.`, postId)
    return NextResponse.json({ ok: true, etapa: post.etapa, status: post.status })
  }

  if (acao === 'ajuste_criativo') {
    // MANTÉM a etapa 'aprovacao_criativo' para o criativo NÃO sumir das Aprovações
    // (a tela filtra por etapa). Fica EM AJUSTE (status corrigir) e visível.
    post.etapa = 'aprovacao_criativo'
    post.ajusteCriativo = comentario || 'Ajuste solicitado'
    // Solicitação consolidada: aplica a legenda/data pedidas e guarda as marcações.
    if (typeof novaLegenda === 'string' && novaLegenda.trim()) post.legenda = novaLegenda
    if (novaData) { const d = new Date(novaData); if (!isNaN(d.getTime())) post.dataAgendada = d.toISOString() }
    if (Array.isArray(annotations)) (post as any).anotacoes = annotations
    // Ajuste de LAYOUT cancela a programação: sai dos agendados e volta pra correção.
    await redis.srem('agendados', postId)
    post.status = 'corrigir'
    post.etapaDesde = agora; post.aguardandoDesde = undefined
    await redis.set(`post:${postId}`, post)
    // Linha de montagem: devolve a peça pra estação do designer (reabre a tarefa).
    // Mesmo texto do link público (lib/rodadaAjuste.feedbackParaTarefa): o recado E os pontos
    // marcados na arte. Antes, pelo portal, os pinos nunca chegavam ao designer.
    try { const { reabrirTarefaDaPauta } = await import('@/lib/tarefasDaPauta'); await reabrirTarefaDaPauta(postId, feedbackParaTarefa(comentario, Array.isArray(annotations) ? annotations : []), quem) } catch { /* segue */ }
    // Notifica o responsável pela pauta: criador + squad do cliente.
    const msg = `${quem} pediu ajuste no layout: "${comentario || 'sem comentário'}". A programação foi cancelada.`
    await notificarDono(post.criadoPor, 'geral', `Ajuste de layout — ${nome}`, msg, postId)
    const cli = post.clienteId ? await redis.get<Cliente>(`cliente:${post.clienteId}`) : null
    for (const email of (cli?.squad || [])) {
      if (email && email !== post.criadoPor) await notificar(email, 'geral', `Ajuste de layout — ${nome}`, msg, postId)
    }
    return NextResponse.json({ ok: true, etapa: post.etapa, status: post.status })
  }

  // REVISÃO INTERNA do criativo (dono, 07/09: "a aprovação do criativo é primeiro
  // interna, a equipe conduz"). Só equipe. 'revisar_criativo' libera o envio ao
  // cliente; 'ajuste_interno' devolve a peça ao designer (reabre a tarefa com o
  // feedback) e limpa a entrega — a pauta continua no Studio, em 'criativo'.
  if (acao === 'revisar_criativo' || acao === 'ajuste_interno') {
    if (role === 'cliente') return NextResponse.json({ error: 'ação da equipe' }, { status: 403 })
    const titulo = post.briefing || post.legenda || 'sem título'
    if (acao === 'revisar_criativo') {
      post.criativoRevisaoInternaEm = agora
      post.criativoRevisaoInternaPor = quem
      post.ajusteInterno = undefined
      post.atualizadoEm = agora
      await redis.set(`post:${postId}`, post)
      await notificarDono(post.criadoPor, 'geral', `Criativo revisado — ${nome}`, `${quem} aprovou internamente o criativo da pauta "${titulo}". Pode ir para o cliente.`, postId)
      return NextResponse.json({ ok: true, revisao: 'aprovada' })
    }
    post.ajusteInterno = comentario || 'Ajuste solicitado pela equipe'
    post.criativoEntregueEm = undefined
    post.criativoRevisaoInternaEm = undefined
    if (emRodadaDeAjuste(post)) {
      // RODADA DE AJUSTE (lib/rodadaAjuste): a equipe devolveu a versão nova ao designer. A
      // peça CONTINUA em ajuste com o cliente (etapa e status ficam) — mandar para
      // 'criativo'/'rascunho' a tirava do link do cliente e a próxima entrega não trocava a
      // arte. A versão devolvida fica registrada para não voltar como "nova".
      Object.assign(post, descartarVersaoNova(post as any, `Devolvida ao designer pela revisão interna: ${comentario || 'sem comentário'}`, agora))
      post.atualizadoEm = agora
    } else {
      post.etapa = 'criativo'
      post.status = 'rascunho'
      post.etapaDesde = agora; post.aguardandoDesde = undefined; post.atualizadoEm = agora
    }
    await redis.set(`post:${postId}`, post)
    let reaberta = false
    try { const { reabrirTarefaDaPauta } = await import('@/lib/tarefasDaPauta'); reaberta = await reabrirTarefaDaPauta(postId, comentario || '', quem, 'equipe') } catch { /* segue */ }
    await notificarDono(post.criadoPor, 'geral', `Ajuste interno no criativo — ${nome}`, `${quem} pediu ajuste ao designer na pauta "${titulo}": "${comentario || 'sem comentário'}".${reaberta ? ' A tarefa foi reaberta.' : ''}`, postId)
    return NextResponse.json({ ok: true, revisao: 'pendente', tarefaReaberta: reaberta })
  }

  return NextResponse.json({ error: 'ação inválida' }, { status: 400 })
}
