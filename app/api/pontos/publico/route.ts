import { NextRequest, NextResponse } from 'next/server'
import { redis, type CrmContato } from '@/lib/redis'
import { getConfigCache } from '@/lib/cache'
import { resumoPontos, jornadaDaPaciente, proximaConsulta, primeiroNome } from '@/lib/pontos'
import { lerConfigPontos, lerRegistroPontos, agendamentosDoContato, chaveLinkPontos, hojeBR } from '@/lib/pontosServidor'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// O QUE A PACIENTE VÊ PELO LINK (público, sem login; pedido do dono em 22/11/2026).
// Os campos saem UM A UM de propósito: primeiro nome, saldo, catálogo, a jornada
// (data, procedimentos e pontos) e a próxima consulta. Prontuário, anamnese,
// valor pago, telefone e dados de outra paciente nunca passam por aqui.
const SEM_CACHE = { 'Cache-Control': 'no-store' }

export async function GET(req: NextRequest) {
  const token = String(req.nextUrl.searchParams.get('t') || '').trim().toLowerCase()
  if (!/^[a-f0-9]{16,64}$/.test(token)) return NextResponse.json({ error: 'Link inválido.' }, { status: 404, headers: SEM_CACHE })
  const contatoId = await redis.get<string>(chaveLinkPontos(token)).catch(() => null)
  const contato = contatoId ? await redis.get<CrmContato>(`contato:${contatoId}`).catch(() => null) : null
  if (!contatoId || !contato) return NextResponse.json({ error: 'Este link não está mais ativo. Fale com a clínica.' }, { status: 404, headers: SEM_CACHE })

  const [config, marca] = await Promise.all([lerConfigPontos(), getConfigCache().catch(() => null)])
  const clinica = { nome: (marca as any)?.nomeAgencia || '', logo: (marca as any)?.logo || '', cor: (marca as any)?.corPrimaria || '' }
  if (!config.ativo) return NextResponse.json({ ativo: false, clinica }, { headers: SEM_CACHE })

  const [registro, agendamentos] = await Promise.all([lerRegistroPontos(contatoId), agendamentosDoContato(contatoId)])
  const resumo = resumoPontos({ config, agendamentos, resgates: registro.resgates, hoje: hojeBR() })
  const proxima = proximaConsulta(agendamentos, Date.now())
  return NextResponse.json({
    ativo: true,
    clinica,
    paciente: primeiroNome(contato.nome),
    saldo: resumo.saldo,
    proximo: resumo.proximo ? { nome: resumo.proximo.item.nome, pontos: resumo.proximo.item.pontos, faltam: resumo.proximo.faltam } : null,
    vencendo: resumo.vencendo,
    catalogo: [...config.catalogo].sort((a, b) => a.pontos - b.pontos).map(i => ({ nome: i.nome, pontos: i.pontos, disponivel: i.pontos <= resumo.saldo })),
    jornada: jornadaDaPaciente(agendamentos, resumo).map(({ t, ...m }) => m),
    proximaConsulta: proxima ? { dataInicio: proxima.dataInicio, ...(proxima.servico ? { servico: proxima.servico } : {}) } : null,
    regra: { reaisPorPonto: config.reaisPorPonto, validadeMeses: config.validadeMeses },
    ...(config.whatsapp ? { whatsapp: config.whatsapp } : {}),
  }, { headers: SEM_CACHE })
}
