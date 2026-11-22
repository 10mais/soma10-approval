// IMPORTAR DO SISTEMA ANTERIOR — pedido do dono em 22/11/2026 ("Como importar
// dados de outro sistema?" → "Sim, construir"). Duas etapas, na ordem:
//   1. Pacientes (CSV): nome, telefone, e-mail, CPF, nascimento, último
//      procedimento, observações, etiquetas, cidade, profissão e alergias.
//   2. Agenda (CSV): consultas futuras (para a agenda migrar inteira) e o
//      histórico de atendimentos (data, profissional, procedimento, valor).
// Regras:
// - Nada duplica: paciente que já existe (mesmo CPF ou telefone) só ganha o
//   que estava em branco; consulta que já existe (mesma paciente, mesmo
//   minuto) fica de fora. Dá para repetir a importação sem medo.
// - Toda importação vira um LOTE que pode ser desfeito (apaga o que ele criou).
// - Consulta importada leva a marca `importacao` e fica fora das contas de
//   "agendou" do painel e das metas (não foi a comercial que marcou agora).
// - A data/hora do arquivo é a de Brasília.
//
// Puro (sem Redis, sem React): a tela usa para a prévia, as rotas usam para
// gravar (o servidor normaliza de novo; não confia na tela), o teste cobre.

import { normNome, chaveTelefone } from './painelClinica'

// ── Leitura do arquivo ───────────────────────────────────────────────────────
/** Excel/PDF lido como texto vira lixo: avisa para salvar como CSV. */
export function pareceBinario(texto: string): boolean {
  const amostra = texto.slice(0, 4000)
  return /^PK\x03\x04/.test(texto) || /%PDF-/.test(texto.slice(0, 8)) || /[\x00-\x08\x0E-\x1F]/.test(amostra) || (amostra.match(/�/g) || []).length > 3
}

/** CSV de verdade: aspas, separador dentro de aspas, quebra de linha dentro de aspas; separador ; , ou tab. */
export function lerCsv(texto: string): string[][] {
  const t = String(texto || '').replace(/^﻿/, '')
  const primeira = t.split(/\r?\n/, 1)[0] || ''
  const conta = (c: string) => primeira.split(c).length - 1
  const sep = [';', ',', '\t'].sort((a, b) => conta(b) - conta(a))[0]
  const linhas: string[][] = []
  let campo = '', linha: string[] = [], aspas = false
  const fecharLinha = () => { linha.push(campo.trim()); campo = ''; if (linha.some(c => c !== '')) linhas.push(linha); linha = [] }
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]
    if (aspas) {
      if (ch === '"') { if (t[i + 1] === '"') { campo += '"'; i++ } else aspas = false }
      else campo += ch
    } else if (ch === '"' && campo.trim() === '') { aspas = true; campo = '' }
    else if (ch === sep) { linha.push(campo.trim()); campo = '' }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; fecharLinha() }
    else campo += ch
  }
  if (campo !== '' || linha.length) fecharLinha()
  return linhas
}

// ── Colunas ──────────────────────────────────────────────────────────────────
export type CampoImport = { k: string; padrao: RegExp; obrigatorio?: boolean }

export const CAMPOS_PACIENTE: CampoImport[] = [
  { k: 'nome', padrao: /^(nome|paciente|cliente)|nome (completo|do paciente|da paciente)/i, obrigatorio: true },
  { k: 'telefone', padrao: /tel|whats|fone|celular/i },
  { k: 'email', padrao: /e-?mail/i },
  { k: 'cpf', padrao: /cpf/i },
  { k: 'nascimento', padrao: /nasc|aniver/i },
  { k: 'ultimoProcedimento', padrao: /proced/i },
  { k: 'observacoes', padrao: /obs|anota|coment/i },
  { k: 'etiquetas', padrao: /etiq|tag|grupo|categoria/i },
  { k: 'cidade', padrao: /cidade|munic/i },
  { k: 'profissao', padrao: /profiss|ocupa/i },
  { k: 'alergias', padrao: /alerg/i },
]

export const CAMPOS_AGENDA: CampoImport[] = [
  { k: 'data', padrao: /^data|^dia|in[ií]cio|agendad/i, obrigatorio: true },
  { k: 'hora', padrao: /hora|hor[aá]rio/i },
  { k: 'paciente', padrao: /paciente|cliente|^nome/i, obrigatorio: true },
  { k: 'telefone', padrao: /tel|whats|fone|celular/i },
  { k: 'cpf', padrao: /cpf/i },
  { k: 'profissional', padrao: /profiss|doutor|dra?\b|m[eé]dic|respons|atendente|especialista/i },
  { k: 'procedimento', padrao: /proced|servi[cç]o|tratamento/i },
  { k: 'valor', padrao: /valor|pre[cç]o|total|pago|r\$/i },
  { k: 'status', padrao: /status|situa[cç]/i },
  { k: 'duracao', padrao: /dura[cç]|minut/i },
  { k: 'observacoes', padrao: /obs|anota|coment/i },
]

/** A 1ª linha é cabeçalho quando pelo menos duas células batem com nomes de campo. */
export function temCabecalho(primeira: string[], campos: CampoImport[]): boolean {
  return (primeira || []).filter(c => campos.some(f => f.padrao.test(c))).length >= 2
}

/** Coluna de cada campo pelo cabeçalho (cada coluna vale para um campo só); sem cabeçalho, fica para a pessoa escolher. */
export function detectarMapa(cabecalho: string[] | null, campos: CampoImport[]): Record<string, number> {
  const mapa: Record<string, number> = {}
  const usadas = new Set<number>()
  for (const f of campos) {
    let idx = -1
    if (cabecalho) idx = cabecalho.findIndex((h, i) => !usadas.has(i) && f.padrao.test(h))
    mapa[f.k] = idx
    if (idx >= 0) usadas.add(idx)
  }
  // "Data e hora" na mesma coluna: a hora sai da própria data.
  if (cabecalho && mapa.hora === -1 && mapa.data >= 0 && /hora/i.test(cabecalho[mapa.data] || '')) mapa.hora = mapa.data
  return mapa
}

/** Linhas do arquivo viram objetos { campo: texto } pelo mapa escolhido. */
export function linhasPorCampo(linhas: string[][], mapa: Record<string, number>, comCabecalho: boolean): Record<string, string>[] {
  return (comCabecalho ? linhas.slice(1) : linhas).map(l => {
    const o: Record<string, string> = {}
    for (const [k, i] of Object.entries(mapa)) if (i >= 0 && l[i] != null && String(l[i]).trim() !== '') o[k] = String(l[i]).trim()
    return o
  })
}

// ── Valores ──────────────────────────────────────────────────────────────────
const pad = (n: number) => String(n).padStart(2, '0')
const dataValida = (a: number, m: number, d: number) => {
  if (a < 1900 || a > 2100 || m < 1 || m > 12 || d < 1) return false
  return d <= new Date(Date.UTC(a, m, 0)).getUTCDate()
}

/** Data (e hora, se vier junto) em vários formatos: 25/03/2026, 25/03/26, 2026-03-25, "25/03/2026 14:30", série do Excel. */
export function dataDe(v?: string): { ymd: string; hora?: string } | null {
  const s = String(v || '').trim()
  if (!s) return null
  if (/^\d{5}([.,]\d+)?$/.test(s)) {
    const n = Number(s.replace(',', '.'))
    if (n > 20000 && n < 80000) {
      const d = new Date(Math.round((n - 25569) * 86400000))
      const frac = n % 1
      const min = Math.round(frac * 1440)
      return { ymd: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, ...(frac > 0 ? { hora: `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}` } : {}) }
    }
  }
  let m = s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2}|\d{4})(?:[\sT,]+(.+))?$/)
  if (m) {
    let a = Number(m[3])
    if (m[3].length === 2) a += a <= (new Date().getFullYear() % 100) + 1 ? 2000 : 1900
    const mes = Number(m[2]), dia = Number(m[1])
    if (!dataValida(a, mes, dia)) return null
    const hora = m[4] ? horaDe(m[4]) : null
    return { ymd: `${a}-${pad(mes)}-${pad(dia)}`, ...(hora ? { hora } : {}) }
  }
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[\sT]+(.+))?$/)
  if (m) {
    const a = Number(m[1]), mes = Number(m[2]), dia = Number(m[3])
    if (!dataValida(a, mes, dia)) return null
    const hora = m[4] ? horaDe(m[4]) : null
    return { ymd: `${a}-${pad(mes)}-${pad(dia)}`, ...(hora ? { hora } : {}) }
  }
  return null
}

/** Hora "14:30", "9h", "09h15", "14:30:00" ou fração do Excel (0,5 = 12:00). */
export function horaDe(v?: string): string | null {
  const s = String(v || '').trim()
  if (/^0?[.,]\d+$/.test(s)) { const min = Math.round(Number(s.replace(',', '.')) * 1440); return `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}` }
  const m = s.match(/(\d{1,2})\s*(?::|h|H)\s*(\d{2})?/)
  if (!m) return null
  const h = Number(m[1]), mi = Number(m[2] || 0)
  return h <= 23 && mi <= 59 ? `${pad(h)}:${pad(mi)}` : null
}

/** Valor em reais: "R$ 1.234,56", "1234,56", "1.500" (mil e quinhentos), "1500.5". */
export function valorDe(v?: string): number | undefined {
  let s = String(v || '').replace(/r\$|\s/gi, '').replace(/[^\d.,-]/g, '')
  if (!s || !/\d/.test(s)) return undefined
  const ultVirg = s.lastIndexOf(','), ultPonto = s.lastIndexOf('.')
  if (ultVirg >= 0 && ultPonto >= 0) s = ultVirg > ultPonto ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')
  else if (ultVirg >= 0) s = s.replace(/\./g, '').replace(',', '.')
  else if (ultPonto >= 0 && /^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '')
  const n = Number(s)
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : undefined
}

export const cpfDe = (v?: string): string => { const d = String(v || '').replace(/\D/g, ''); return d.length === 11 ? d : '' }

export type StatusImport = 'agendado' | 'confirmado' | 'atendido' | 'faltou' | 'cancelado'
export const STATUS_IMPORT: StatusImport[] = ['agendado', 'confirmado', 'atendido', 'faltou', 'cancelado']

/** A situação do sistema antigo na nossa. Sem situação: passada = atendida, futura = agendada. */
export function statusDe(v: string | undefined, passada: boolean): StatusImport {
  const s = normNome(v)
  if (!s) return passada ? 'atendido' : 'agendado'
  if (/cancel|desmarc|desist/.test(s)) return 'cancelado'
  if (/falt|nao compareceu|no.?show|ausen|nao veio/.test(s)) return 'faltou'
  if (/realiz|atendid|conclu|compareceu|finaliz|feito|executad/.test(s)) return 'atendido'
  if (/confirm/.test(s)) return 'confirmado'
  if (/agend|marcad|pendente|aguard|reservad/.test(s)) return 'agendado'
  return passada ? 'atendido' : 'agendado'
}

// ── Pacientes ────────────────────────────────────────────────────────────────
export type ContatoBase = {
  id: string; nome: string; telefone?: string; email?: string; cpfCnpj?: string; nascimento?: string; tipo?: string
  ultimoProcedimento?: string; observacoes?: string; etiquetas?: string[]; fichaClinica?: Record<string, string>
}
export type PacienteImport = Omit<ContatoBase, 'id'>

export function pacienteDaLinha(l: Record<string, string>, tipo: 'paciente' | 'lead'): { ok: true; p: PacienteImport } | { ok: false; motivo: string } {
  const nome = String(l.nome || '').replace(/\s+/g, ' ').trim().slice(0, 120)
  if (!nome) return { ok: false, motivo: 'sem nome' }
  const nasc = l.nascimento ? dataDe(l.nascimento) : null
  const ficha: Record<string, string> = {}
  for (const k of ['cidade', 'profissao', 'alergias']) if (l[k]) ficha[k] = String(l[k]).trim().slice(0, 300)
  const etiquetas = l.etiquetas ? l.etiquetas.split(/[;,|]/).map(e => e.trim()).filter(Boolean).slice(0, 20) : []
  return {
    ok: true,
    p: {
      nome, tipo,
      ...(l.telefone ? { telefone: l.telefone.trim().slice(0, 40) } : {}),
      ...(l.email && /@/.test(l.email) ? { email: l.email.trim().toLowerCase().slice(0, 200) } : {}),
      ...(cpfDe(l.cpf) ? { cpfCnpj: cpfDe(l.cpf) } : {}),
      ...(nasc ? { nascimento: nasc.ymd } : {}),
      ...(l.ultimoProcedimento ? { ultimoProcedimento: l.ultimoProcedimento.trim().slice(0, 200) } : {}),
      ...(l.observacoes ? { observacoes: l.observacoes.trim().slice(0, 2000) } : {}),
      ...(etiquetas.length ? { etiquetas } : {}),
      ...(Object.keys(ficha).length ? { fichaClinica: ficha } : {}),
    },
  }
}

/** Quem já existe só ganha o que estava em branco; lead que vira paciente sobe de tipo. Nada é sobrescrito. */
export function completarContato<T extends ContatoBase>(existente: T, novo: PacienteImport): { contato: T; mudou: boolean } {
  const c: any = { ...existente }
  let mudou = false
  for (const k of ['telefone', 'email', 'cpfCnpj', 'nascimento', 'ultimoProcedimento', 'observacoes'] as const) {
    if (!String(c[k] || '').trim() && (novo as any)[k]) { c[k] = (novo as any)[k]; mudou = true }
  }
  if (novo.etiquetas?.length) {
    const atuais: string[] = Array.isArray(c.etiquetas) ? c.etiquetas : []
    const juntas = Array.from(new Set([...atuais, ...novo.etiquetas])).slice(0, 20)
    if (juntas.length !== atuais.length) { c.etiquetas = juntas; mudou = true }
  }
  if (novo.fichaClinica) {
    const ficha = { ...(c.fichaClinica || {}) }
    for (const [k, v] of Object.entries(novo.fichaClinica)) if (!String(ficha[k] || '').trim() && v) { ficha[k] = v; mudou = true }
    c.fichaClinica = ficha
  }
  if (novo.tipo === 'paciente' && (!c.tipo || c.tipo === 'lead')) { c.tipo = 'paciente'; mudou = true }
  return { contato: c as T, mudou }
}

/** Índice para achar a paciente: CPF, telefone (DDD + 8 últimos dígitos) e nome — nome só quando ninguém mais tem o mesmo. */
export class IndiceContatos {
  private cpf = new Map<string, string>()
  private tel = new Map<string, string>()
  private nome = new Map<string, string | null>()
  constructor(contatos: { id: string; nome?: string; telefone?: string; cpfCnpj?: string }[] = []) { for (const c of contatos) this.registrar(c) }
  registrar(c: { id: string; nome?: string; telefone?: string; cpfCnpj?: string }) {
    const cpf = cpfDe(c.cpfCnpj)
    if (cpf && !this.cpf.has(cpf)) this.cpf.set(cpf, c.id)
    const t = chaveTelefone(c.telefone)
    if (t && !this.tel.has(t)) this.tel.set(t, c.id)
    const n = normNome(c.nome)
    if (n) this.nome.set(n, this.nome.has(n) && this.nome.get(n) !== c.id ? null : c.id)
  }
  /** `porNome` liga a busca pelo nome (sem CPF e telefone, é o que sobra). */
  achar(p: { cpf?: string; telefone?: string; nome?: string }, porNome: boolean): string | null {
    const cpf = cpfDe(p.cpf)
    if (cpf && this.cpf.has(cpf)) return this.cpf.get(cpf)!
    const t = chaveTelefone(p.telefone)
    if (t && this.tel.has(t)) return this.tel.get(t)!
    if (porNome) { const n = normNome(p.nome); if (n && this.nome.get(n)) return this.nome.get(n)! }
    return null
  }
}

// ── Agenda ───────────────────────────────────────────────────────────────────
export type ConsultaImport = {
  pacienteNome: string; pacienteTelefone?: string; cpf?: string
  profissionalEmail: string; profissionalNome: string
  servico?: string; procedimentosRealizados?: string[]; valorInvestido?: number
  dataInicio: string; duracaoMin: number; status: StatusImport; observacoes?: string
  semHora?: boolean
}

/**
 * Uma linha da agenda antiga vira consulta. `profissionais` e `status` são as
 * escolhas da tela (valor do arquivo → e-mail da equipe / situação nossa).
 */
export function consultaDaLinha(l: Record<string, string>, p: {
  profissionais: Record<string, { email: string; nome: string }>; status: Record<string, StatusImport>; agoraMs: number
}): { ok: true; c: ConsultaImport } | { ok: false; motivo: string } {
  const d = dataDe(l.data)
  if (!d) return { ok: false, motivo: 'data inválida' }
  const nome = String(l.paciente || '').replace(/\s+/g, ' ').trim().slice(0, 120) || String(l.telefone || '').trim() || cpfDe(l.cpf)
  if (!nome) return { ok: false, motivo: 'sem paciente' }
  const hora = (l.hora ? horaDe(l.hora) : null) || d.hora || null
  const dataInicio = new Date(`${d.ymd}T${hora || '08:00'}:00-03:00`).toISOString()
  const passada = new Date(dataInicio).getTime() < p.agoraMs
  const rotuloStatus = String(l.status || '').trim()
  const status = (rotuloStatus && p.status[rotuloStatus]) || statusDe(rotuloStatus, passada)
  const profArquivo = String(l.profissional || '').trim()
  const prof = profArquivo ? p.profissionais[profArquivo] : undefined
  const proc = String(l.procedimento || '').trim().slice(0, 200)
  const valor = valorDe(l.valor)
  const duracao = Math.round(Number(String(l.duracao || '').replace(/\D/g, '')))
  return {
    ok: true,
    c: {
      pacienteNome: nome,
      ...(l.telefone ? { pacienteTelefone: l.telefone.trim().slice(0, 40) } : {}),
      ...(cpfDe(l.cpf) ? { cpf: cpfDe(l.cpf) } : {}),
      profissionalEmail: prof?.email || '',
      profissionalNome: prof?.nome || profArquivo,
      ...(proc ? { servico: proc } : {}),
      ...(status === 'atendido' && proc ? { procedimentosRealizados: proc.split(/\s*[,;+/]\s*/).map(x => x.trim()).filter(Boolean).slice(0, 10) } : {}),
      ...(status === 'atendido' && valor ? { valorInvestido: valor } : {}),
      dataInicio,
      duracaoMin: duracao >= 5 && duracao <= 600 ? duracao : 60,
      status,
      ...(l.observacoes ? { observacoes: l.observacoes.trim().slice(0, 2000) } : {}),
      ...(hora ? {} : { semHora: true }),
    },
  }
}

/** Mesma paciente no mesmo minuto = a mesma consulta (rodar de novo não duplica). */
export const chaveConsulta = (quem: string, dataInicio: string) => `${quem}|${new Date(dataInicio).toISOString().slice(0, 16)}`

/** O profissional do arquivo na equipe: pelo e-mail ou pelo nome (sem "Dra.", sem acento). */
export function casarProfissional(valor: string, equipe: { email: string; nome?: string }[]): { email: string; nome: string } | null {
  const v = String(valor || '').trim().toLowerCase()
  if (!v) return null
  const porEmail = equipe.find(u => u.email.toLowerCase() === v)
  if (porEmail) return { email: porEmail.email, nome: porEmail.nome || porEmail.email }
  const limpa = (s?: string) => normNome(s).replace(/^(dra?|dr)\.?\s+/, '')
  const alvo = limpa(valor)
  const iguais = equipe.filter(u => limpa(u.nome) === alvo)
  if (iguais.length === 1) return { email: iguais[0].email, nome: iguais[0].nome || iguais[0].email }
  const parecidos = equipe.filter(u => { const n = limpa(u.nome); return !!n && !!alvo && (n.startsWith(alvo + ' ') || alvo.startsWith(n + ' ')) })
  return parecidos.length === 1 ? { email: parecidos[0].email, nome: parecidos[0].nome || parecidos[0].email } : null
}

/** Valores distintos de uma coluna, do mais frequente para o menos (para a tela casar profissional e situação). */
export function distintos(linhas: Record<string, string>[], campo: string): { valor: string; n: number }[] {
  const m = new Map<string, number>()
  for (const l of linhas) { const v = String(l[campo] || '').trim(); if (v) m.set(v, (m.get(v) || 0) + 1) }
  return Array.from(m.entries()).map(([valor, n]) => ({ valor, n })).sort((a, b) => b.n - a.n || a.valor.localeCompare(b.valor, 'pt'))
}

