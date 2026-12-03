import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { redis, Post, Tarefa } from '@/lib/redis'
import { getPostsDoCliente, indexarPost, desindexarPost } from '@/lib/postsIndex'
import { v4 as uuid } from 'uuid'
import { bloqueiaPapel } from '@/lib/permissoesPapel'
import { bloqueiaAcao } from '@/lib/permissoesGranularServer'
import { clienteSuspenso } from '@/lib/suspensao'
import { clientesAtivosIds } from '@/lib/cache'
import { configYouTubeDoCorpo } from '@/lib/youtubePost'
import { patchDoReenvio } from '@/lib/rodadaAjuste'
import { limparColaboradores } from '@/lib/colab'
import { chaveIdemDoPost, nasceComTarefa } from '@/lib/idemPost'
import { statusPeloServidor, INTENCOES_STATUS } from '@/lib/composerPendencias'

function gerarCodigo() {
  return Math.floor(100000 + Math.random() * 900000).toString()
}

// Janela temporal da visão da equipe (todos os clientes): mantém posts recentes,
// agendados/futuros ou atualizados nos últimos N dias. Posts antigos só com ?tudo=1.
// Vale só para o que JÁ FOI PUBLICADO (P4, 03/12/2026): rascunho, agendado ou em aprovação
// parado há mais de 120 dias é trabalho em aberto da equipe e sumia do Programador.
const JANELA_DIAS = 120
function dentroDaJanela(p: Post, cutoff: number): boolean {
  if (p.status !== 'publicado') return true
  const datas = [p.dataAgendada, p.atualizadoEm, p.criadoEm].filter(Boolean).map(d => new Date(d as string).getTime()).filter(t => !isNaN(t))
  return datas.length === 0 ? true : Math.max(...datas) >= cutoff
}

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'não autorizado' }, { status: 401 })

  const role = (session.user as any).role
  let clienteId = req.nextUrl.searchParams.get('clienteId')

  // Cliente suspenso por inadimplência não acessa o próprio conteúdo.
  if (role === 'cliente' && await clienteSuspenso((session.user as any).clienteId)) {
    return NextResponse.json({ error: 'acesso suspenso' }, { status: 403 })
  }

  // LIXEIRA (equipe): pautas soft-deletadas, purgando de vez as com +30 dias.
  // Mesmo padrão da lixeira de Tarefas (posts_excluidos + excluidoEm).
  if (req.nextUrl.searchParams.get('lixeira') === '1' && role !== 'cliente') {
    const filtroCli = req.nextUrl.searchParams.get('clienteId') || ''
    const ids = await redis.smembers('posts_excluidos')
    const posts = ids.length > 0 ? ((await redis.mget<(Post | null)[]>(...ids.map(i => `post:${i}`))).filter(Boolean) as Post[]) : []
    const agora = Date.now()
    const TRINTA_DIAS = 30 * 24 * 60 * 60 * 1000
    const validas: Post[] = []
    for (const p of posts) {
      const ex = (p as any).excluidoEm
      if (ex && agora - new Date(ex).getTime() > TRINTA_DIAS) {
        await redis.del(`post:${p.id}`); await redis.srem('posts_excluidos', p.id)
      } else if (!filtroCli || p.clienteId === filtroCli) {
        validas.push(p)
      }
    }
    validas.sort((a, b) => new Date((b as any).excluidoEm || 0).getTime() - new Date((a as any).excluidoEm || 0).getTime())
    return NextResponse.json(validas)
  }

  // Busca de UM post por id (usado pelo acompanhamento de status da publicacao)
  const id = req.nextUrl.searchParams.get('id')
  if (id) {
    const p = await redis.get<Post>(`post:${id}`)
    if (!p) return NextResponse.json({ error: 'não encontrado' }, { status: 404 })
    if (role === 'cliente' && p.clienteId !== (session.user as any).clienteId) {
      return NextResponse.json({ error: 'não autorizado' }, { status: 403 })
    }
    return NextResponse.json(p)
  }

  // Cliente só pode ver os próprios posts, independente do parâmetro
  if (role === 'cliente') {
    clienteId = (session.user as any).clienteId
  }

  let filtrados: (Post | null)[]
  if (clienteId) {
    // Leitura por cliente: usa o índice por cliente (lazy). Cliente vê todo o histórico dele.
    filtrados = await getPostsDoCliente(clienteId)
  } else {
    // Visão da equipe (todos os clientes): janela de 120 dias por padrão; ?tudo=1 traz tudo.
    const ids = await redis.smembers('posts')
    const posts = ids.length > 0 ? await redis.mget<(Post | null)[]>(...ids.map(id => `post:${id}`)) : []
    filtrados = posts.filter(Boolean)
    if (req.nextUrl.searchParams.get('tudo') !== '1') {
      const cutoff = Date.now() - JANELA_DIAS * 24 * 60 * 60 * 1000
      filtrados = (filtrados as Post[]).filter(p => dentroDaJanela(p, cutoff))
    }
  }

  // Rascunhos internos não devem ser visíveis para o cliente
  if (role === 'cliente') {
    filtrados = filtrados.filter(p => !p!.rascunhoInterno)
  }

  // Posts na esteira: exclui briefing/copy/criativo do Planner, mas MANTEM aprovacao_copy
  // e aprovacao_criativo (necessarios para a tela de aprovacoes do cliente).
  //
  // `?esteira=1` (só EQUIPE) devolve TUDO, inclusive as pautas em produção. Sem isso, telas
  // internas que só contam ficavam cegas: o hub do cliente dizia "0 pautas de setembro" com
  // 12 pautas no Studio, porque quase todas estavam em briefing/copy/criativo (dono, 08/09).
  // O Planner e o cliente continuam com o filtro, que é o motivo de ele existir.
  const verEsteira = req.nextUrl.searchParams.get('esteira') === '1' && role !== 'cliente'
  if (!verEsteira) {
    filtrados = filtrados.filter(p => !p!.etapa || p!.etapa === 'pronto' || p!.etapa === 'aprovacao_copy' || p!.etapa === 'aprovacao_criativo')
  }

  // Esconde da EQUIPE o conteúdo de cliente ARQUIVADO ou já EXCLUÍDO (órfão):
  // post sem clienteId (avulso) ou de cliente ativo permanece. O set vem do
  // servidor com a lista COMPLETA de clientes — nunca esconde cliente ativo.
  if (role !== 'cliente') {
    const ativos = await clientesAtivosIds()
    filtrados = (filtrados as Post[]).filter(p => !p!.clienteId || ativos.has(p!.clienteId))
  }

  return NextResponse.json(filtrados)
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'não autorizado' }, { status: 401 })
  if (await bloqueiaPapel((session.user as any).role, 'producao', 'editar', (session.user as any).permissoes)) {
    return NextResponse.json({ error: 'sem permissao' }, { status: 403 })
  }

  const corpo = await req.json()
  // Cliente logado só cria post para o próprio cliente (P4, 03/12): o corpo podia trazer outro.
  if ((session.user as any).role === 'cliente') {
    const proprio = (session.user as any).clienteId
    if (!proprio) return NextResponse.json({ error: 'não autorizado' }, { status: 403 })
    corpo.clienteId = proprio
  }
  const { clienteId, clienteNome, marcoId, subetapaId, imagens, legenda, dataAgendada, formato, rascunhoInterno, colaboradores, capasVideo, redes, contaIds, statusInicial, planoId, etapa, briefing, headline, sugestaoImagem, textoImagem, sugestaoLegenda } = corpo
  const redesLimpas: ('instagram' | 'facebook' | 'youtube')[] = Array.isArray(redes)
    ? redes.filter((r: string): r is 'instagram' | 'facebook' | 'youtube' => r === 'instagram' || r === 'facebook' || r === 'youtube')
    : ['instagram', 'facebook']
  // Perfis de destino. Vazio/ausente = conta principal (contasAlvo trata isso).
  // Guardado só quando há escolha explícita — post de cliente com uma conta só
  // nunca carrega este campo, e nada muda para ele.
  const contaIdsLimpos: string[] = Array.isArray(contaIds)
    ? Array.from(new Set(contaIds.filter((c: any): c is string => typeof c === 'string' && !!c.trim()).map((c: string) => c.trim())))
    : []
  // Colab: @ limpo, sem repetido, até 3 (limite da Meta — lib/colab).
  const colaboradoresLimpos = limparColaboradores(colaboradores)
  const post: Post = {
    id: uuid(),
    clienteId,
    clienteNome,
    ...(marcoId ? { marcoId } : {}),
    ...(subetapaId ? { subetapaId } : {}),
    imagens,
    legenda,
    status: statusInicial === 'agendado' ? 'agendado' : statusInicial === 'aguardando_aprovacao' ? 'aguardando_aprovacao' : 'rascunho',
    formato: formato || 'feed',
    dataAgendada,
    codigo: gerarCodigo(),
    criadoPor: session.user?.name || '',
    criadoEm: new Date().toISOString(),
    atualizadoEm: new Date().toISOString(),
    ...(rascunhoInterno ? { rascunhoInterno: true } : {}),
    ...(colaboradoresLimpos.length ? { colaboradores: colaboradoresLimpos } : {}),
    ...(capasVideo && typeof capasVideo === 'object' && Object.keys(capasVideo).length ? { capasVideo } : {}),
    redes: redesLimpas.length ? redesLimpas : ['instagram', 'facebook'],
    // Configurações do YouTube (título, descrição, Short/vídeo, visibilidade, data própria...),
    // já limpas. Só grava o que tem valor.
    ...Object.fromEntries(Object.entries(configYouTubeDoCorpo(corpo)).filter(([, v]) => v !== undefined)),
    ...(contaIdsLimpos.length ? { contaIds: contaIdsLimpos } : {}),
    ...(planoId ? { planoId } : {}),
    ...(etapa ? { etapa } : {}),
    ...(briefing ? { briefing } : {}),
    ...(headline ? { headline } : {}),
    ...(sugestaoImagem ? { sugestaoImagem } : {}),
    ...(textoImagem ? { textoImagem } : {}),
    ...(sugestaoLegenda ? { sugestaoLegenda } : {}),
  }

  // UM ENVIO = UM POST (lib/idemPost, 03/12/2026): o mesmo envio chegando de novo (rede caiu depois
  // de gravar, clique duplo, lote recuperado no navegador) devolve o post que já existe.
  const idem = chaveIdemDoPost(corpo)
  if (idem) {
    const ganhou = await redis.set(idem.chave, post.id, { nx: true, ex: idem.ttl })
    if (!ganhou) {
      const idExistente = await redis.get<string>(idem.chave)
      for (let i = 0; i < 4 && idExistente; i++) {
        const existente = await redis.get<Post>(`post:${idExistente}`)
        if (existente && !(existente as any).excluidoEm) return NextResponse.json({ ok: true, post: existente, repetido: true, link: `${process.env.APPROVAL_BASE_URL}/aprovar/${existente.id}` })
        if (existente) break // foi para a lixeira: cria de novo
        await new Promise(r => setTimeout(r, 300)) // o primeiro envio ainda está gravando
      }
      await redis.set(idem.chave, post.id, { ex: idem.ttl })
    }
  }

  await redis.set(`post:${post.id}`, post)
  await redis.sadd('posts', post.id)
  // Índice por cliente (otimização de leitura do portal/cliente)
  await indexarPost(post.clienteId, post.id)
  // Índice de agendados — o cron lê só este conjunto, não todos os posts
  if (post.status === 'agendado') await redis.sadd('agendados', post.id)
  // Índice de pautas por plano (esteira)
  if (planoId) await redis.sadd(`plano:${planoId}:pautas`, post.id)
  // PAUTA NASCE COM A TAREFA (dono, 13/11/2026): "cada pauta criada, automaticamente vira tarefa".
  // Só pauta de produção do Estúdio (lib/idemPost.nasceComTarefa, 03/12): o "Enviar para aprovação"
  // do Programador e do Subir em massa manda etapa aprovacao_criativo e criava, por engano, uma
  // tarefa de "escrever a copy" de uma peça que já está pronta.
  if (nasceComTarefa(post)) {
    try { const { nascerTarefaDaPauta } = await import('@/lib/tarefasDaPauta'); const tid = await nascerTarefaDaPauta(post.id, session.user?.name || ''); if (tid) post.tarefaId = tid } catch { /* segue */ }
  }

  const link = `${process.env.APPROVAL_BASE_URL}/aprovar/${post.id}`
  return NextResponse.json({ ok: true, post, link })
}

export async function PUT(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'não autorizado' }, { status: 401 })
  if (await bloqueiaPapel((session.user as any).role, 'producao', 'editar', (session.user as any).permissoes)) {
    return NextResponse.json({ error: 'sem permissao' }, { status: 403 })
  }

  const { id, ...updates } = await req.json()
  const post = await redis.get<Post>(`post:${id}`)
  if (!post) return NextResponse.json({ error: 'não encontrado' }, { status: 404 })
  // Cliente logado só altera post do próprio cliente e não troca o dono do post (P4, 03/12).
  if ((session.user as any).role === 'cliente') {
    const proprio = (session.user as any).clienteId
    if (!proprio || post.clienteId !== proprio) return NextResponse.json({ error: 'não autorizado' }, { status: 403 })
    delete updates.clienteId
  }

  // Restaurar da lixeira: volta a pauta aos índices. Se o plano sumiu no meio
  // tempo, restaura como pauta AVULSA (sem planoId) em vez de quebrar.
  if (updates.restaurar) {
    const restaurado: any = { ...post, atualizadoEm: new Date().toISOString() }
    delete restaurado.excluidoEm; delete restaurado.excluidoPor
    const planoVivo = post.planoId ? await redis.get(`plano:${post.planoId}`) : null
    if (post.planoId && !planoVivo) restaurado.planoId = undefined
    await redis.set(`post:${id}`, restaurado)
    await redis.srem('posts_excluidos', id)
    await redis.sadd('posts', id)
    await indexarPost(post.clienteId, id)
    if (restaurado.planoId) await redis.sadd(`plano:${restaurado.planoId}:pautas`, id)
    // Pauta e tarefa são uma unidade (13/11): a tarefa volta junto.
    try { const { tarefaDaPautaParaLixeira } = await import('@/lib/tarefasDaPauta'); await tarefaDaPautaParaLixeira(post, session.user?.name || '', true) } catch { /* segue */ }
    return NextResponse.json({ ok: true, post: restaurado })
  }

  // STATUS PELA INTENÇÃO (lib/composerPendencias.statusPeloServidor, P2 03/12): a tela manda o que
  // quer fazer e a regra roda sobre o post GRAVADO, nunca sobre a cópia velha da tela.
  if ('statusPorAcao' in updates) {
    const intencao = updates.statusPorAcao
    delete updates.statusPorAcao
    if ((INTENCOES_STATUS as string[]).includes(intencao)) {
      const temData = 'dataAgendada' in updates ? !!updates.dataAgendada : !!post.dataAgendada
      updates.status = statusPeloServidor(post.status, intencao, temData)
    } else delete updates.status
  }
  // Colab na edição passa pela mesma limpeza da criação (lib/colab): @ válido, até 3.
  if ('colaboradores' in updates) updates.colaboradores = limparColaboradores(updates.colaboradores)
  // Campos do YouTube passam pelo saneador (valor inválido/vazio = volta ao padrão).
  const atualizado: any = { ...post, ...updates, ...configYouTubeDoCorpo(updates), atualizadoEm: new Date().toISOString() }
  // Suspensão (lib/suspenderPost) só é mexida pela rota própria. Mas agendar ou mandar para
  // aprovação de propósito (editor, "Programar novamente") é reativar: a marca sai junto,
  // para não ficar um post "agendado e suspenso" ao mesmo tempo.
  delete atualizado.suspenso
  if (post.suspenso && atualizado.status === 'rascunho') atualizado.suspenso = post.suspenso
  // Rede suspensa que foi remarcada no editor deixa de estar suspensa.
  if (Array.isArray(updates.redes) && Array.isArray(post.redesSuspensas)) {
    const resto = post.redesSuspensas.filter(r => !updates.redes.includes(r))
    atualizado.redesSuspensas = resto.length ? resto : undefined
  }
  // RODADA DE AJUSTE (lib/rodadaAjuste, dono 29/09): a peça volta ao cliente depois de um
  // pedido de ajuste. Regra ÚNICA para os três botões de reenviar (Studio, Planner, editor) e
  // para Solicitações: a versão que o cliente viu vai para o histórico com o pedido dela, a
  // versão nova do designer entra, o pedido é limpo (o link não recarrega pinos velhos), a
  // rodada soma 1 e o prazo de resposta reinicia.
  if (atualizado.status === 'aguardando_aprovacao' && post.status !== 'aguardando_aprovacao') {
    const reenvio = patchDoReenvio(post as any, Array.isArray(updates.imagens) ? updates.imagens : undefined, atualizado.atualizadoEm)
    if (reenvio) {
      Object.assign(atualizado, reenvio)
      for (const k of Object.keys(reenvio)) if (reenvio[k] === undefined) delete atualizado[k]
    }
  }
  // Foi para o cliente ou para a fila de publicação: deixa de ser rascunho interno (P3, 03/12).
  // O portal do cliente logado esconde `rascunhoInterno`; peça enviada pela Fila de programação,
  // pelo editor ou pelo reenvio continuava escondida lá (pelo link aparecia).
  if (atualizado.rascunhoInterno && (['aguardando_aprovacao', 'agendado'].includes(atualizado.status) || String(atualizado.etapa || '').startsWith('aprovacao_'))) {
    delete atualizado.rascunhoInterno
  }
  // SLA de aprovação: marca quando entra numa etapa de aprovação; limpa ao sair
  const ETAPAS_APROVACAO = ['aprovacao_copy', 'aprovacao_criativo']
  if ('etapa' in updates && updates.etapa !== post.etapa) {
    atualizado.etapaDesde = new Date().toISOString()
    if (ETAPAS_APROVACAO.includes(updates.etapa)) atualizado.aguardandoDesde = new Date().toISOString()
    else atualizado.aguardandoDesde = undefined
  }
  // Studio Fase 0 — taxa de edição: humano alterou a matéria-prima da IA?
  if (post.iaGerado && !atualizado.editadoAposIA) {
    const g = post.iaGerado
    const norm = (v: any) => (v || '').toString().trim()
    if (
      norm(atualizado.briefing) !== norm(g.briefing) ||
      norm(atualizado.headline) !== norm(g.headline) ||
      norm(atualizado.subheadline) !== norm(g.subheadline) ||
      norm(atualizado.legenda) !== norm(g.legenda) ||
      norm(atualizado.sugestaoImagem) !== norm(g.sugestaoImagem) ||
      norm(atualizado.textoImagem) !== norm(g.textoImagem) ||
      norm(atualizado.cta) !== norm(g.cta) ||
      norm(atualizado.formato) !== norm(g.formato)
    ) {
      atualizado.editadoAposIA = true
    }
  }
  await redis.set(`post:${id}`, atualizado)
  // Mantém o índice de agendados em dia
  if (atualizado.status === 'agendado') await redis.sadd('agendados', id)
  else await redis.srem('agendados', id)
  // Se o cliente do post mudou (raro), move no índice por cliente
  if ('clienteId' in updates && updates.clienteId !== post.clienteId) {
    await desindexarPost(post.clienteId, id)
    await indexarPost(updates.clienteId, id)
  }
  // Mover pauta entre planos: além de trocar o planoId, move a associação nos
  // índices plano:{id}:pautas (senão a pauta some do plano novo e fica fantasma
  // no antigo). Só quando o planoId realmente muda.
  if ('planoId' in updates && updates.planoId !== post.planoId) {
    if (post.planoId) await redis.srem(`plano:${post.planoId}:pautas`, id)
    if (updates.planoId) await redis.sadd(`plano:${updates.planoId}:pautas`, id)
  }
  // COPY ENVIADA AO CLIENTE (limitador, 15/11): a tarefa da copy vai para Em revisão e libera a
  // vaga do Social Media. Vale no primeiro envio e no reenvio depois de um ajuste.
  const copyEnviada = atualizado.etapa === 'aprovacao_copy' && (post.etapa !== 'aprovacao_copy'
    || (atualizado.status === 'aguardando_aprovacao' && post.status !== 'aguardando_aprovacao'))
  if (post.tarefaId && copyEnviada) {
    try { const { entregarCopyDaPauta } = await import('@/lib/tarefasDaPauta'); await entregarCopyDaPauta(id, session.user?.name || '') } catch { /* segue */ }
  }
  // A pauta mudou de data, formato ou plano: a tarefa da unidade acompanha (13/11).
  if (post.tarefaId && ['dataAgendada', 'formato', 'planoId'].some(k => k in updates)) {
    try { const { sincronizarTarefaComPauta } = await import('@/lib/tarefasDaPauta'); await sincronizarTarefaComPauta(post, atualizado, session.user?.name || '') } catch { /* segue */ }
  }
  return NextResponse.json({ ok: true, post: atualizado })
}

export async function DELETE(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'não autorizado' }, { status: 401 })

  const role = (session.user as any).role
  if (await bloqueiaPapel(role, 'producao', 'excluir', (session.user as any).permissoes)) {
    return NextResponse.json({ error: 'Sem permissão para excluir: falta o nível "Excluir" no módulo Produção.' }, { status: 403 })
  }
  if (await bloqueiaAcao(role, 'excluir', (session.user as any).permissoesGranular)) {
    return NextResponse.json({ error: 'Sem permissão para excluir: a ação "Excluir" está desligada nas permissões detalhadas.' }, { status: 403 })
  }
  const id = req.nextUrl.searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'id obrigatório' }, { status: 400 })

  const post = await redis.get<Post>(`post:${id}`)
  if (!post) return NextResponse.json({ error: 'não encontrado' }, { status: 404 })

  // Cliente só pode excluir o próprio rascunho; equipe exclui qualquer post
  if (role === 'cliente') {
    if (post.clienteId !== (session.user as any).clienteId || post.status !== 'rascunho') {
      return NextResponse.json({ error: 'não autorizado' }, { status: 403 })
    }
  }

  // SOFT-DELETE por padrão: a pauta vai para a LIXEIRA (30 dias), some das views
  // ativas mas é recuperável. `?permanente=true` apaga de vez (usado na lixeira).
  // Pauta não some mais de repente — pedido do dono, 23/07.
  const permanente = req.nextUrl.searchParams.get('permanente') === 'true'
  if (!permanente) {
    const agora = new Date().toISOString()
    await redis.set(`post:${id}`, { ...post, excluidoEm: agora, excluidoPor: session.user?.name || '' })
    await redis.srem('posts', id)
    await redis.srem('agendados', id)
    await desindexarPost(post.clienteId, id)
    if (post.planoId) await redis.srem(`plano:${post.planoId}:pautas`, id)
    await redis.sadd('posts_excluidos', id)
    // Vínculo com a tarefa é PRESERVADO no soft-delete (para restaurar limpo). A tarefa que
    // nasceu com a pauta vai junto para a lixeira (unidade, 13/11).
    try { const { tarefaDaPautaParaLixeira } = await import('@/lib/tarefasDaPauta'); await tarefaDaPautaParaLixeira(post, session.user?.name || '') } catch { /* segue */ }
    return NextResponse.json({ ok: true, lixeira: true })
  }

  await redis.del(`post:${id}`)
  await redis.srem('posts', id)
  await redis.srem('agendados', id)
  await redis.srem('posts_excluidos', id)
  await desindexarPost(post.clienteId, id)
  if (post.planoId) await redis.srem(`plano:${post.planoId}:pautas`, id)

  // Linha de montagem: a pauta morreu, a tarefa fica sabendo — atividade na
  // tarefa vinculada e vínculo limpo (a tarefa segue viva, decisão da equipe).
  if (post.tarefaId) {
    try {
      const t = await redis.get<Tarefa>(`tarefa:${post.tarefaId}`)
      if (t && t.origemPostId === id) {
        const agora = new Date().toISOString()
        await redis.set(`tarefa:${t.id}`, {
          ...t, origemPostId: undefined, atualizadoEm: agora,
          atividades: [...(t.atividades || []), { id: uuid(), tipo: 'status', descricao: 'Pauta de origem excluída do plano — vínculo desfeito', autor: session.user?.name || '', criadoEm: agora }],
        })
      }
    } catch { /* limpeza de vínculo nunca bloqueia a exclusão */ }
  }

  return NextResponse.json({ ok: true })
}
