'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useT } from './Idioma'
import { toast, confirmar } from '@/lib/toast'
import {
  lerCsv, pareceBinario, temCabecalho, detectarMapa, linhasPorCampo, distintos, casarProfissional, statusDe,
  CAMPOS_PACIENTE, CAMPOS_AGENDA, STATUS_IMPORT, type CampoImport, type StatusImport,
} from '@/lib/importacao'

// IMPORTAR DO SISTEMA ANTERIOR — Configurações › Importar dados (pedido do dono
// em 22/11/2026; regras em lib/importacao, rotas em /api/importar). Duas etapas
// na ordem certa — pacientes, depois agenda — e cada uma em três passos:
// escolher o arquivo, conferir as colunas, conferir o que vai entrar (o
// servidor conta sem gravar) e só então importar. Toda importação pode ser
// desfeita na lista do fim da tela.

type Pessoa = { email: string; nome: string; role?: string; areaSaude?: string; recebeAgenda?: boolean }
type Lote = { id: string; tipo: 'pacientes' | 'agenda'; em: string; porNome?: string; arquivo?: string; contatos: number; agendamentos: number; completados: number; desfeitoEm?: string }

const cartao: React.CSSProperties = { background: 'var(--v2-surface)', border: '1px solid var(--v2-rule)', borderRadius: 14, padding: 18 }
const campo: React.CSSProperties = { padding: '7px 9px', border: '1px solid var(--v2-rule)', borderRadius: 8, fontSize: 12.5, fontFamily: 'inherit', background: 'var(--v2-surface)', color: 'var(--v2-ink)', minWidth: 0 }
const botao: React.CSSProperties = { padding: '8px 14px', borderRadius: 9, border: '1px solid var(--v2-rule)', background: 'var(--v2-surface)', color: 'var(--v2-ink)', fontWeight: 700, fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit' }
const principal: React.CSSProperties = { ...botao, background: 'var(--v2-ink)', color: 'var(--v2-surface)', border: 'none' }
const rotulo: React.CSSProperties = { margin: '14px 0 6px', fontSize: 11, fontWeight: 800, color: 'var(--v2-ink3)', textTransform: 'uppercase', letterSpacing: '0.04em' }
const ROTULO_STATUS: Record<StatusImport, string> = { agendado: 'ag.st-agendado', confirmado: 'ag.st-confirmado', atendido: 'ag.st-atendido', faltou: 'ag.st-faltou', cancelado: 'ag.st-cancelado' }

function Etapa({ numero, tipo, campos, equipe, onImportado }: { numero: number; tipo: 'pacientes' | 'agenda'; campos: CampoImport[]; equipe: Pessoa[]; onImportado: () => void }) {
  const tr = useT()
  const [arquivo, setArquivo] = useState<{ nome: string; linhas: string[][] } | null>(null)
  const [cab, setCab] = useState(true)
  const [mapa, setMapa] = useState<Record<string, number>>({})
  const [tipoContato, setTipoContato] = useState<'paciente' | 'lead'>('paciente')
  const [criarPacientes, setCriarPacientes] = useState(true)
  const [mapaProf, setMapaProf] = useState<Record<string, string>>({})
  const [mapaStatus, setMapaStatus] = useState<Record<string, string>>({})
  const [resumo, setResumo] = useState<any>(null)
  const [feito, setFeito] = useState<any>(null)
  const [ocupado, setOcupado] = useState(false)

  async function abrir(f: File) {
    const texto = await f.text()
    if (pareceBinario(texto)) { toast(tr('imp.salve-csv'), 'erro'); return }
    const linhas = lerCsv(texto)
    if (!linhas.length) { toast(tr('imp.arquivo-vazio'), 'erro'); return }
    const comCab = temCabecalho(linhas[0], campos)
    setArquivo({ nome: f.name, linhas }); setCab(comCab); setMapa(detectarMapa(comCab ? linhas[0] : null, campos))
    setMapaProf({}); setMapaStatus({}); setResumo(null); setFeito(null)
  }

  const registros = useMemo(() => (arquivo ? linhasPorCampo(arquivo.linhas, mapa, cab) : []), [arquivo, mapa, cab])
  const profs = useMemo(() => (tipo === 'agenda' ? distintos(registros, 'profissional') : []), [tipo, registros])
  const situacoes = useMemo(() => (tipo === 'agenda' ? distintos(registros, 'status') : []), [tipo, registros])
  // Profissional do arquivo casado com a equipe pelo nome ou e-mail; o que não casar, a pessoa escolhe.
  useEffect(() => {
    if (!profs.length) return
    setMapaProf(m => {
      const n = { ...m }
      for (const p of profs) if (!(p.valor in n)) n[p.valor] = casarProfissional(p.valor, equipe)?.email || ''
      return n
    })
  }, [profs, equipe])
  // Mudou o que vai entrar: a conferência anterior não vale mais.
  useEffect(() => { setResumo(null) }, [registros, tipoContato, criarPacientes, mapaProf, mapaStatus])

  const faltaObrigatorio = campos.some(c => c.obrigatorio && !(mapa[c.k] >= 0))
  const colunas = arquivo ? Math.max(...arquivo.linhas.slice(0, 50).map(l => l.length)) : 0
  const nomeColuna = (i: number) => {
    const cabecalho = cab && arquivo ? arquivo.linhas[0][i] : ''
    const exemplo = arquivo ? (arquivo.linhas[cab ? 1 : 0] || [])[i] : ''
    return `${tr('imp.coluna', { n: i + 1 })}${cabecalho ? ` · ${cabecalho}` : ''}${!cabecalho && exemplo ? ` · ${String(exemplo).slice(0, 24)}` : ''}`
  }
  const profissionais = [...equipe].sort((a, b) => Number(!!b.areaSaude || !!b.recebeAgenda) - Number(!!a.areaSaude || !!a.recebeAgenda) || a.nome.localeCompare(b.nome, 'pt'))

  async function enviar(simular: boolean) {
    if (!arquivo || faltaObrigatorio) return
    setOcupado(true)
    const corpo = tipo === 'pacientes'
      ? { linhas: registros, tipo: tipoContato, simular, arquivo: arquivo.nome }
      : {
        linhas: registros, criarPacientes, simular, arquivo: arquivo.nome,
        profissionais: Object.fromEntries(Object.entries(mapaProf).filter(([, e]) => e)),
        status: Object.fromEntries(Object.entries(mapaStatus).filter(([, s]) => s)),
      }
    const r = await fetch(`/api/importar/${tipo}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })
      .then(x => x.json().catch(() => null)).catch(() => null)
    setOcupado(false)
    if (!r?.ok) { toast(r?.error || tr('imp.falha'), 'erro'); return }
    if (simular) { setResumo(r); return }
    setFeito(r); setResumo(null); setArquivo(null); onImportado()
    toast(tr('imp.concluida'), 'sucesso')
  }

  // Singular e plural: "1 linha fica de fora" × "3 linhas ficam de fora".
  const qtd = (n: number, chave: string) => tr(n === 1 ? `${chave}-1` : chave, { n })
  const linhasResumo = (r: any): string[] => tipo === 'pacientes'
    ? [
      qtd(r.novos, 'imp.r-novos'),
      ...(r.completados ? [qtd(r.completados, 'imp.r-completados')] : []),
      ...(r.iguais ? [qtd(r.iguais, 'imp.r-iguais')] : []),
      ...(r.invalidas ? [qtd(r.invalidas, 'imp.r-invalidas')] : []),
    ]
    : [
      tr('imp.r-consultas', { n: r.novas, futuras: r.futuras, passadas: r.passadas }),
      ...(r.repetidas ? [qtd(r.repetidas, 'imp.r-repetidas')] : []),
      ...(r.pacientesNovos ? [qtd(r.pacientesNovos, 'imp.r-pacientes-novas')] : []),
      ...(r.semProfissional ? [qtd(r.semProfissional, 'imp.r-sem-profissional')] : []),
      ...(r.semHora ? [qtd(r.semHora, 'imp.r-sem-hora')] : []),
      ...(r.invalidas ? [qtd(r.invalidas, 'imp.r-invalidas')] : []),
    ]

  return (
    <div style={cartao}>
      <p style={{ margin: 0, fontSize: 15, fontWeight: 800, color: 'var(--v2-ink)' }}>{numero}. {tr(tipo === 'pacientes' ? 'imp.pacientes' : 'imp.agenda')}</p>
      <p style={{ margin: '4px 0 12px', fontSize: 12.5, color: 'var(--v2-ink2)', lineHeight: 1.5 }}>{tr(tipo === 'pacientes' ? 'imp.pacientes-ajuda' : 'imp.agenda-ajuda')}</p>
      <label style={{ ...botao, display: 'inline-block' }}>
        {tr(arquivo ? 'imp.trocar-arquivo' : 'imp.escolher-arquivo')}
        <input type="file" accept=".csv,.txt,text/csv" style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; if (f) abrir(f); e.target.value = '' }} />
      </label>

      {feito && !arquivo && (
        <div role="status" style={{ marginTop: 12, background: 'var(--v2-ok-bg, #E3F4EC)', borderRadius: 10, padding: '10px 12px' }}>
          <p style={{ margin: 0, fontSize: 13, fontWeight: 800, color: 'var(--v2-ok, #14664F)' }}>{tr('imp.concluida')}</p>
          {linhasResumo(feito).map(t => <p key={t} style={{ margin: '3px 0 0', fontSize: 12.5, color: 'var(--v2-ink)' }}>{t}</p>)}
        </div>
      )}

      {arquivo && (<>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 10 }}>
          <span style={{ fontSize: 12.5, color: 'var(--v2-ink2)' }}>{tr('imp.arquivo-linhas', { nome: arquivo.nome, n: arquivo.linhas.length - (cab ? 1 : 0) })}</span>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--v2-ink2)', cursor: 'pointer' }}>
            <input type="checkbox" checked={cab} onChange={e => { setCab(e.target.checked); setMapa(detectarMapa(e.target.checked ? arquivo.linhas[0] : null, campos)) }} />
            {tr('imp.tem-cabecalho')}
          </label>
        </div>

        <p style={rotulo}>{tr('imp.colunas')}</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 8 }}>
          {campos.map(c => (
            <label key={c.k} style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700, color: c.obrigatorio && !(mapa[c.k] >= 0) ? 'var(--v2-hot)' : 'var(--v2-ink3)' }}>
              {tr(`imp.campo.${c.k}`)}{c.obrigatorio ? ' *' : ''}
              <select value={mapa[c.k] ?? -1} onChange={e => setMapa(m => ({ ...m, [c.k]: Number(e.target.value) }))} style={campo}>
                <option value={-1}>{tr('imp.nao-importar')}</option>
                {Array.from({ length: colunas }, (_, i) => <option key={i} value={i}>{nomeColuna(i)}</option>)}
              </select>
            </label>
          ))}
        </div>

        {registros.length > 0 && (<>
          <p style={rotulo}>{tr('imp.previa')}</p>
          <div style={{ overflowX: 'auto', border: '1px solid var(--v2-rule)', borderRadius: 10 }}>
            <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: 520 }}>
              <thead><tr>{campos.filter(c => mapa[c.k] >= 0).map(c => <th key={c.k} style={{ textAlign: 'left', fontSize: 10.5, fontWeight: 700, color: 'var(--v2-ink3)', padding: '6px 8px', whiteSpace: 'nowrap' }}>{tr(`imp.campo.${c.k}`)}</th>)}</tr></thead>
              <tbody>
                {registros.slice(0, 4).map((r, i) => (
                  <tr key={i}>{campos.filter(c => mapa[c.k] >= 0).map(c => <td key={c.k} style={{ fontSize: 12, color: 'var(--v2-ink)', padding: '6px 8px', borderTop: '1px solid var(--v2-rule)', whiteSpace: 'nowrap', maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis' }}>{r[c.k] || ''}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </>)}

        {tipo === 'pacientes' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', marginTop: 12, fontSize: 12.5, color: 'var(--v2-ink2)' }}>
            <span style={{ fontWeight: 700 }}>{tr('imp.entram-como')}</span>
            {(['paciente', 'lead'] as const).map(t => (
              <label key={t} style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                <input type="radio" name="imp-tipo" checked={tipoContato === t} onChange={() => setTipoContato(t)} />{tr(t === 'paciente' ? 'imp.paciente' : 'imp.lead')}
              </label>
            ))}
          </div>
        )}

        {tipo === 'agenda' && (<>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 12, fontSize: 12.5, color: 'var(--v2-ink2)', cursor: 'pointer' }}>
            <input type="checkbox" checked={criarPacientes} onChange={e => setCriarPacientes(e.target.checked)} />{tr('imp.criar-pacientes')}
          </label>
          {profs.length > 0 && (<>
            <p style={rotulo}>{tr('imp.quem-atende')}</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {profs.map(p => (
                <div key={p.valor} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ flex: '1 1 160px', fontSize: 12.5, color: 'var(--v2-ink)' }}>{p.valor} <span style={{ color: 'var(--v2-ink3)' }}>({p.n})</span></span>
                  <select value={mapaProf[p.valor] ?? ''} onChange={e => setMapaProf(m => ({ ...m, [p.valor]: e.target.value }))} style={{ ...campo, flex: '1 1 200px' }}>
                    <option value="">{tr('imp.so-o-nome')}</option>
                    {profissionais.map(u => <option key={u.email} value={u.email}>{u.nome}</option>)}
                  </select>
                </div>
              ))}
            </div>
          </>)}
          {situacoes.length > 0 && (<>
            <p style={rotulo}>{tr('imp.situacoes')}</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {situacoes.map(s => (
                <div key={s.valor} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ flex: '1 1 160px', fontSize: 12.5, color: 'var(--v2-ink)' }}>{s.valor} <span style={{ color: 'var(--v2-ink3)' }}>({s.n})</span></span>
                  <select value={mapaStatus[s.valor] ?? ''} onChange={e => setMapaStatus(m => ({ ...m, [s.valor]: e.target.value }))} style={{ ...campo, flex: '1 1 200px' }}>
                    <option value="">{tr('imp.palpite', { status: tr(ROTULO_STATUS[statusDe(s.valor, true)]) })}</option>
                    {STATUS_IMPORT.map(st => <option key={st} value={st}>{tr(ROTULO_STATUS[st])}</option>)}
                  </select>
                </div>
              ))}
            </div>
          </>)}
        </>)}

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
          <button onClick={() => enviar(true)} disabled={ocupado || faltaObrigatorio || !registros.length} style={{ ...(resumo ? botao : principal), opacity: faltaObrigatorio || !registros.length ? 0.5 : 1 }}>{tr('imp.conferir')}</button>
          {resumo && <button onClick={() => enviar(false)} disabled={ocupado} style={{ ...principal, background: 'var(--marca, var(--v2-amber-on))', color: 'var(--marca-texto, var(--v2-ink))' }}>{ocupado ? tr('imp.importando') : tr('imp.importar')}</button>}
          {faltaObrigatorio && <span style={{ fontSize: 12, color: 'var(--v2-hot)' }}>{tr('imp.falta-obrigatorio')}</span>}
        </div>

        {resumo && (
          <div aria-live="polite" style={{ marginTop: 12, background: 'var(--v2-surface1)', borderRadius: 10, padding: '10px 12px' }}>
            <p style={{ margin: 0, fontSize: 12, fontWeight: 800, color: 'var(--v2-ink3)' }}>{tr('imp.vai-entrar')}</p>
            {linhasResumo(resumo).map(t => <p key={t} style={{ margin: '3px 0 0', fontSize: 13, color: 'var(--v2-ink)' }}>{t}</p>)}
            {(resumo.exemplosInvalidas || []).length > 0 && (
              <p style={{ margin: '6px 0 0', fontSize: 11.5, color: 'var(--v2-ink3)' }}>
                {resumo.exemplosInvalidas.map((x: any) => tr('imp.linha-motivo', { n: x.linha + (cab ? 1 : 0), motivo: x.motivo })).join(' · ')}
              </p>
            )}
          </div>
        )}
      </>)}
    </div>
  )
}

export default function ImportarDados() {
  const tr = useT()
  const [lotes, setLotes] = useState<Lote[]>([])
  const [equipe, setEquipe] = useState<Pessoa[]>([])

  const carregarLotes = useCallback(() => {
    fetch('/api/importar').then(r => (r.ok ? r.json() : null)).then(d => { if (Array.isArray(d?.lotes)) setLotes(d.lotes) }).catch(() => {})
  }, [])
  useEffect(() => {
    carregarLotes()
    fetch('/api/equipe').then(r => r.json()).then(d => { if (Array.isArray(d)) setEquipe(d.filter((u: any) => u?.email && u.role !== 'cliente').map((u: any) => ({ email: u.email, nome: u.nome || u.email, role: u.role, areaSaude: u.areaSaude, recebeAgenda: u.recebeAgenda }))) }).catch(() => {})
  }, [carregarLotes])

  async function desfazer(l: Lote) {
    if (!(await confirmar(tr('imp.confirmar-desfazer', { pacientes: l.contatos, consultas: l.agendamentos }), { titulo: tr('imp.desfazer'), okLabel: tr('imp.desfazer'), perigo: true }))) return
    const r = await fetch(`/api/importar?id=${encodeURIComponent(l.id)}`, { method: 'DELETE' }).then(x => x.json().catch(() => null)).catch(() => null)
    if (!r?.ok) { toast(r?.error || tr('imp.falha'), 'erro'); return }
    toast(tr('imp.desfeita'), 'sucesso'); carregarLotes()
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <p style={{ margin: 0, fontSize: 12.5, color: 'var(--v2-ink2)', lineHeight: 1.55 }}>{tr('imp.intro')}</p>
      <Etapa numero={1} tipo="pacientes" campos={CAMPOS_PACIENTE} equipe={equipe} onImportado={carregarLotes} />
      <Etapa numero={2} tipo="agenda" campos={CAMPOS_AGENDA} equipe={equipe} onImportado={carregarLotes} />
      {lotes.length > 0 && (
        <div style={cartao}>
          <p style={{ margin: '0 0 8px', fontSize: 14, fontWeight: 800, color: 'var(--v2-ink)' }}>{tr('imp.feitas')}</p>
          {lotes.map(l => (
            <div key={l.id} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '8px 0', borderTop: '1px solid var(--v2-surface1)' }}>
              <span style={{ flex: 1, minWidth: 200 }}>
                <span style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: l.desfeitoEm ? 'var(--v2-ink3)' : 'var(--v2-ink)', textDecoration: l.desfeitoEm ? 'line-through' : 'none' }}>
                  {new Date(l.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} · {tr(l.tipo === 'pacientes' ? 'imp.pacientes' : 'imp.agenda')}{l.arquivo ? ` · ${l.arquivo}` : ''}
                </span>
                <span style={{ fontSize: 11.5, color: 'var(--v2-ink3)' }}>
                  {tr('imp.lote-contas', { pacientes: l.contatos, consultas: l.agendamentos, completados: l.completados })}{l.porNome ? ` · ${l.porNome}` : ''}
                </span>
              </span>
              {l.desfeitoEm
                ? <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--v2-ink3)' }}>{tr('imp.foi-desfeita')}</span>
                : <button onClick={() => desfazer(l)} style={{ ...botao, color: 'var(--v2-hot)' }}>{tr('imp.desfazer')}</button>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
