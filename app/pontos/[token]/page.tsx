'use client'
import { useParams } from 'next/navigation'
import { useEffect, useState } from 'react'

export const dynamic = 'force-dynamic'

// PONTOS DA PACIENTE — a página que ela abre pelo link do WhatsApp (pública, sem
// login; pedido do dono em 22/11/2026). Pensada primeiro para o celular. Os
// dados vêm de /api/pontos/publico, que entrega só o primeiro nome, o saldo, o
// catálogo, a jornada e a próxima consulta: prontuário, anamnese e valor pago
// nunca chegam aqui.

type Dados = {
  ativo: boolean
  clinica: { nome: string; logo: string; cor: string }
  paciente?: string
  saldo?: number
  proximo?: { nome: string; pontos: number; faltam: number } | null
  vencendo?: { pontos: number; vence: string }[]
  catalogo?: { nome: string; pontos: number; disponivel: boolean }[]
  jornada?: { tipo: 'atendimento' | 'resgate'; dia: string; procedimentos?: string[]; pontos?: number; item?: string }[]
  proximaConsulta?: { dataInicio: string; servico?: string } | null
  regra?: { reaisPorPonto: number; validadeMeses: number }
  whatsapp?: string
}

const TINTA = '#17150E', TINTA2 = '#5C5849', TINTA3 = '#6D6A5D', FUNDO = '#F5F4EF', CARTAO = '#FFFFFF', LINHA = '#E6E3DA'
const num = (n: number) => n.toLocaleString('pt-BR')
const dataCurta = (ymd: string) => new Date(ymd + 'T12:00').toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })

export default function PontosPaciente() {
  const { token } = useParams()
  const [dados, setDados] = useState<Dados | null>(null)
  const [erro, setErro] = useState('')

  useEffect(() => {
    fetch(`/api/pontos/publico?t=${encodeURIComponent(String(token || ''))}`)
      .then(r => r.json().then(d => ({ ok: r.ok, d })))
      .then(({ ok, d }) => { if (!ok || d?.error) setErro(d?.error || 'Não foi possível abrir.'); else setDados(d) })
      .catch(() => setErro('Não foi possível abrir. Verifique a conexão e tente de novo.'))
  }, [token])

  const cor = /^#[0-9a-f]{6}$/i.test(dados?.clinica.cor || '') ? dados!.clinica.cor : '#F8B311'
  const cartao: React.CSSProperties = { background: CARTAO, borderRadius: 18, padding: 18, boxShadow: '0 10px 30px -24px rgba(0,0,0,0.35)', marginTop: 12 }
  const titulo: React.CSSProperties = { margin: '0 0 10px', fontSize: 15, fontWeight: 700, color: TINTA }

  return (
    <div style={{ minHeight: '100vh', background: FUNDO, padding: '20px 16px 32px', fontFamily: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif', color: TINTA, boxSizing: 'border-box' }}>
      <div style={{ maxWidth: 480, margin: '0 auto' }}>
        {dados?.clinica && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'center', marginBottom: 6 }}>
            {dados.clinica.logo
              ? <img src={dados.clinica.logo} alt={dados.clinica.nome || 'Logo da clínica'} style={{ maxHeight: 44, maxWidth: 180, objectFit: 'contain' }} />
              : <span style={{ fontSize: 16, fontWeight: 700 }}>{dados.clinica.nome}</span>}
          </div>
        )}

        {erro ? (
          <div style={{ ...cartao, textAlign: 'center' }}><p style={{ margin: 0, fontSize: 15, color: TINTA2 }}>{erro}</p></div>
        ) : !dados ? (
          <div style={{ ...cartao, textAlign: 'center' }}><p style={{ margin: 0, color: TINTA3 }}>Carregando…</p></div>
        ) : !dados.ativo ? (
          <div style={{ ...cartao, textAlign: 'center' }}><p style={{ margin: 0, fontSize: 15, color: TINTA2 }}>O programa de pontos está pausado no momento. Fale com a clínica para saber mais.</p></div>
        ) : (<>
          <div style={{ ...cartao, textAlign: 'center' }}>
            <p style={{ margin: 0, fontSize: 15, color: TINTA2 }}>Olá{dados.paciente ? `, ${dados.paciente}` : ''}! Você tem</p>
            <p style={{ margin: '6px 0 0', fontSize: 44, fontWeight: 800, lineHeight: 1 }}>{num(dados.saldo || 0)}</p>
            <p style={{ margin: '4px 0 0', fontSize: 14, fontWeight: 700, color: TINTA3 }}>pontos</p>
            {dados.proximo ? (<>
              <div role="progressbar" aria-valuemin={0} aria-valuemax={dados.proximo.pontos} aria-valuenow={dados.saldo || 0} aria-label={`Progresso até ${dados.proximo.nome}`}
                style={{ height: 10, borderRadius: 999, background: '#EFEDE6', margin: '16px 0 8px', overflow: 'hidden' }}>
                <div style={{ width: `${Math.min(100, Math.round(((dados.saldo || 0) / dados.proximo.pontos) * 100))}%`, height: '100%', background: cor, borderRadius: 999 }} />
              </div>
              <p style={{ margin: 0, fontSize: 14, color: TINTA2 }}>Faltam <strong style={{ color: TINTA }}>{num(dados.proximo.faltam)} pontos</strong> para {dados.proximo.nome}.</p>
            </>) : (dados.catalogo || []).length > 0 && (
              <p style={{ margin: '14px 0 0', fontSize: 14, color: TINTA2 }}>Seu saldo já dá para qualquer item da lista abaixo.</p>
            )}
            {(dados.vencendo || []).map(v => (
              <p key={v.vence} style={{ margin: '10px 0 0', fontSize: 13, fontWeight: 700, color: '#8A5A00' }}>{num(v.pontos)} pontos vencem em {dataCurta(v.vence)}.</p>
            ))}
          </div>

          {(dados.catalogo || []).length > 0 && (
            <div style={cartao}>
              <h2 style={titulo}>Para trocar pelos seus pontos</h2>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {dados.catalogo!.map(i => (
                  <li key={i.nome + i.pontos} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderTop: `1px solid ${LINHA}` }}>
                    <span style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>{i.nome}</span>
                    <span style={{ fontSize: 13, color: TINTA3 }}>{num(i.pontos)} pts</span>
                    <span style={{ fontSize: 11.5, fontWeight: 800, padding: '3px 9px', borderRadius: 999, background: i.disponivel ? '#E3F4EC' : '#F1EFE8', color: i.disponivel ? '#14664F' : TINTA3 }}>
                      {i.disponivel ? 'Disponível' : `faltam ${num(i.pontos - (dados.saldo || 0))}`}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {dados.proximaConsulta && (
            <div style={cartao}>
              <h2 style={titulo}>Sua próxima consulta</h2>
              <p style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
                {new Date(dados.proximaConsulta.dataInicio).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}, às {new Date(dados.proximaConsulta.dataInicio).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
              </p>
              {dados.proximaConsulta.servico && <p style={{ margin: '2px 0 0', fontSize: 13.5, color: TINTA2 }}>{dados.proximaConsulta.servico}</p>}
            </div>
          )}

          {(dados.jornada || []).length > 0 && (
            <div style={cartao}>
              <h2 style={titulo}>Sua jornada com a gente</h2>
              <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {dados.jornada!.map((m, i) => (
                  <li key={i} style={{ display: 'flex', gap: 12, padding: '10px 0', borderTop: i ? `1px solid ${LINHA}` : 'none' }}>
                    <span aria-hidden style={{ width: 10, height: 10, borderRadius: '50%', background: m.tipo === 'resgate' ? '#14664F' : cor, marginTop: 5, flexShrink: 0 }} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'block', fontSize: 12, fontWeight: 700, color: TINTA3 }}>{dataCurta(m.dia)}</span>
                      <span style={{ display: 'block', fontSize: 14, color: TINTA }}>
                        {m.tipo === 'resgate' ? `Resgate: ${m.item}` : (m.procedimentos || []).join(', ') || 'Atendimento'}
                      </span>
                    </span>
                    {!!m.pontos && <span style={{ fontSize: 13, fontWeight: 800, color: m.tipo === 'resgate' ? '#A32C22' : '#14664F', flexShrink: 0 }}>{m.tipo === 'resgate' ? '−' : '+'}{num(m.pontos)}</span>}
                  </li>
                ))}
              </ol>
            </div>
          )}

          {dados.whatsapp && (
            <a href={`https://wa.me/${dados.whatsapp}?text=${encodeURIComponent('Olá! Quero saber mais sobre os meus pontos.')}`} target="_blank" rel="noopener noreferrer"
              style={{ display: 'block', textAlign: 'center', marginTop: 16, padding: '14px 16px', borderRadius: 14, background: '#25D366', color: '#0B2E17', fontWeight: 800, fontSize: 15, textDecoration: 'none' }}>
              Falar com a clínica
            </a>
          )}

          {dados.regra && (
            <p style={{ margin: '14px 0 0', fontSize: 12, color: TINTA3, textAlign: 'center', lineHeight: 1.5 }}>
              Cada R$ {num(dados.regra.reaisPorPonto)} investidos nos seus atendimentos viram 1 ponto. Os pontos valem por {dados.regra.validadeMeses} meses.
            </p>
          )}
        </>)}
      </div>
    </div>
  )
}
