import { describe, it, expect } from 'vitest'
import {
  pareceBinario, lerCsv, temCabecalho, detectarMapa, linhasPorCampo, dataDe, horaDe, valorDe, cpfDe, statusDe,
  pacienteDaLinha, completarContato, IndiceContatos, consultaDaLinha, chaveConsulta, casarProfissional, distintos,
  CAMPOS_PACIENTE, CAMPOS_AGENDA,
} from '@/lib/importacao'

describe('leitura do arquivo', () => {
  it('CSV com ponto e vírgula, aspas, separador e quebra de linha dentro de aspas', () => {
    const csv = '﻿Nome;Telefone;Obs\n"Silva; Maria";5555999990001;"linha 1\nlinha 2"\nJoão;5555999990002;"ele disse ""oi"""\n\n'
    expect(lerCsv(csv)).toEqual([['Nome', 'Telefone', 'Obs'], ['Silva; Maria', '5555999990001', 'linha 1\nlinha 2'], ['João', '5555999990002', 'ele disse "oi"']])
  })
  it('detecta vírgula e tab como separador', () => {
    expect(lerCsv('a,b,c\n1,2,3')).toEqual([['a', 'b', 'c'], ['1', '2', '3']])
    expect(lerCsv('a\tb\n1\t2')).toEqual([['a', 'b'], ['1', '2']])
  })
  it('Excel ou PDF lido como texto é recusado', () => {
    expect(pareceBinario('PK\x03\x04qualquer')).toBe(true)
    expect(pareceBinario('Nome;Telefone\nMaria;5555')).toBe(false)
  })
})

describe('colunas', () => {
  it('reconhece o cabeçalho e cada coluna vale para um campo só', () => {
    const cab = ['Nome do paciente', 'Celular', 'E-mail', 'CPF', 'Data de nascimento', 'Último procedimento', 'Observações']
    expect(temCabecalho(cab, CAMPOS_PACIENTE)).toBe(true)
    expect(detectarMapa(cab, CAMPOS_PACIENTE)).toMatchObject({ nome: 0, telefone: 1, email: 2, cpf: 3, nascimento: 4, ultimoProcedimento: 5, observacoes: 6, etiquetas: -1 })
  })
  it('agenda com "Data e hora" na mesma coluna usa a coluna para as duas coisas', () => {
    const cab = ['Data e hora', 'Paciente', 'Profissional', 'Procedimento', 'Valor', 'Situação']
    expect(detectarMapa(cab, CAMPOS_AGENDA)).toMatchObject({ data: 0, hora: 0, paciente: 1, profissional: 2, procedimento: 3, valor: 4, status: 5 })
  })
  it('sem cabeçalho, nenhuma coluna é adivinhada', () => {
    expect(temCabecalho(['Maria', '5555999990001'], CAMPOS_PACIENTE)).toBe(false)
    expect(Object.values(detectarMapa(null, CAMPOS_PACIENTE)).every(v => v === -1)).toBe(true)
  })
  it('linhas viram objetos pelo mapa (célula vazia não entra)', () => {
    expect(linhasPorCampo([['Nome', 'Tel'], ['Ana', ''], ['Bia', '55']], { nome: 0, telefone: 1 }, true)).toEqual([{ nome: 'Ana' }, { nome: 'Bia', telefone: '55' }])
  })
})

describe('valores', () => {
  it('datas em vários formatos, com ou sem hora; data impossível volta vazia', () => {
    expect(dataDe('25/03/2026')).toEqual({ ymd: '2026-03-25' })
    expect(dataDe('5/3/26 14h30')).toEqual({ ymd: '2026-03-05', hora: '14:30' })
    expect(dataDe('15/05/85')).toEqual({ ymd: '1985-05-15' })
    expect(dataDe('2026-03-25T09:00:00')).toEqual({ ymd: '2026-03-25', hora: '09:00' })
    expect(dataDe('46106.5')).toEqual({ ymd: '2026-03-25', hora: '12:00' }) // série do Excel
    expect(dataDe('31/02/2026')).toBeNull()
    expect(dataDe('amanhã')).toBeNull()
  })
  it('horas', () => {
    expect(['9h', '09:15', '14h30', '14:30:00', '0,375', '25:00'].map(horaDe)).toEqual(['09:00', '09:15', '14:30', '14:30', '09:00', null])
  })
  it('valores em reais', () => {
    expect(['R$ 1.234,56', '1234,56', '1.500', '1500.5', '250', 'R$ 0,00', ''].map(valorDe)).toEqual([1234.56, 1234.56, 1500, 1500.5, 250, undefined, undefined])
  })
  it('CPF só com 11 dígitos', () => {
    expect(cpfDe('123.456.789-01')).toBe('12345678901')
    expect(cpfDe('1234')).toBe('')
  })
  it('situação do sistema antigo; sem situação, passada vira atendida e futura vira agendada', () => {
    expect(['Cancelado', 'Desmarcou', 'Não compareceu', 'Faltou', 'Realizado', 'Compareceu', 'Confirmado', 'Agendado'].map(s => statusDe(s, true)))
      .toEqual(['cancelado', 'cancelado', 'faltou', 'faltou', 'atendido', 'atendido', 'confirmado', 'agendado'])
    expect(statusDe('', true)).toBe('atendido')
    expect(statusDe('', false)).toBe('agendado')
  })
})

describe('pacientes', () => {
  it('linha vira paciente; sem nome fica de fora', () => {
    const r = pacienteDaLinha({ nome: ' Maria  Souza ', telefone: '(55) 99999-0001', cpf: '123.456.789-01', nascimento: '15/05/1985', etiquetas: 'VIP; botox', cidade: 'Ijuí', email: 'MARIA@X.COM' }, 'paciente')
    expect(r).toEqual({ ok: true, p: { nome: 'Maria Souza', tipo: 'paciente', telefone: '(55) 99999-0001', email: 'maria@x.com', cpfCnpj: '12345678901', nascimento: '1985-05-15', etiquetas: ['VIP', 'botox'], fichaClinica: { cidade: 'Ijuí' } } })
    expect(pacienteDaLinha({ telefone: '55' }, 'lead')).toEqual({ ok: false, motivo: 'sem nome' })
  })
  it('quem já existe só ganha o que estava em branco; lead vira paciente; nada é sobrescrito', () => {
    const existente = { id: 'c1', nome: 'Maria', telefone: '5555999990001', email: 'antigo@x.com', tipo: 'lead', etiquetas: ['site'] }
    const { contato, mudou } = completarContato(existente, { nome: 'Maria Souza', tipo: 'paciente', email: 'novo@x.com', nascimento: '1985-05-15', etiquetas: ['VIP'], fichaClinica: { cidade: 'Ijuí' } })
    expect(mudou).toBe(true)
    expect(contato).toMatchObject({ nome: 'Maria', email: 'antigo@x.com', nascimento: '1985-05-15', tipo: 'paciente', etiquetas: ['site', 'VIP'], fichaClinica: { cidade: 'Ijuí' } })
    expect(completarContato(contato, { nome: 'Maria', tipo: 'paciente', email: 'outro@x.com' }).mudou).toBe(false)
  })
  it('acha pelo CPF, pelo telefone (com ou sem o 9) e pelo nome só quando ele é único', () => {
    const ind = new IndiceContatos([
      { id: 'a', nome: 'Ana Lima', telefone: '+55 55 99999-0001', cpfCnpj: '12345678901' },
      { id: 'b', nome: 'Bia Costa', telefone: '5599990002' },
      { id: 'c1', nome: 'Carla Dias' }, { id: 'c2', nome: 'Carla Dias' },
    ])
    expect(ind.achar({ cpf: '123.456.789-01' }, false)).toBe('a')
    expect(ind.achar({ telefone: '55999990002' }, false)).toBe('b')
    expect(ind.achar({ nome: 'ana lima' }, false)).toBeNull()
    expect(ind.achar({ nome: 'Ána Lima' }, true)).toBe('a')
    expect(ind.achar({ nome: 'Carla Dias' }, true)).toBeNull() // duas com o mesmo nome
  })
})

describe('agenda', () => {
  const AGORA = new Date('2026-11-22T12:00:00-03:00').getTime()
  const base = { profissionais: { 'Dra. Helena': { email: 'helena@x', nome: 'Dra. Helena Prado' } }, status: {}, agoraMs: AGORA }
  it('consulta passada com valor e procedimentos', () => {
    const r = consultaDaLinha({ data: '10/11/2026', hora: '14:30', paciente: 'Maria', profissional: 'Dra. Helena', procedimento: 'Limpeza de pele + Peeling', valor: 'R$ 450,00', status: 'Realizado' }, base)
    expect(r).toEqual({ ok: true, c: {
      pacienteNome: 'Maria', profissionalEmail: 'helena@x', profissionalNome: 'Dra. Helena Prado', servico: 'Limpeza de pele + Peeling',
      procedimentosRealizados: ['Limpeza de pele', 'Peeling'], valorInvestido: 450, dataInicio: '2026-11-10T17:30:00.000Z', duracaoMin: 60, status: 'atendido',
    } })
  })
  it('consulta futura sem situação fica agendada e sem valor; sem hora entra às 08:00 e avisa', () => {
    const r = consultaDaLinha({ data: '02/12/2026', paciente: 'Bia', profissional: 'Dr. Desconhecido', valor: '300' }, base) as any
    expect(r.c).toMatchObject({ status: 'agendado', profissionalEmail: '', profissionalNome: 'Dr. Desconhecido', dataInicio: '2026-12-02T11:00:00.000Z', semHora: true })
    expect(r.c.valorInvestido).toBeUndefined()
  })
  it('a escolha da tela para a situação vale mais que o palpite', () => {
    const r = consultaDaLinha({ data: '10/11/2026', hora: '10:00', paciente: 'Ana', status: 'Pago' }, { ...base, status: { Pago: 'confirmado' } }) as any
    expect(r.c.status).toBe('confirmado')
  })
  it('linha sem data ou sem paciente fica de fora com o motivo', () => {
    expect(consultaDaLinha({ data: 'ontem', paciente: 'Ana' }, base)).toEqual({ ok: false, motivo: 'data inválida' })
    expect(consultaDaLinha({ data: '10/11/2026' }, base)).toEqual({ ok: false, motivo: 'sem paciente' })
  })
  it('mesma paciente no mesmo minuto é a mesma consulta', () => {
    expect(chaveConsulta('c1', '2026-11-10T17:30:00.000Z')).toBe(chaveConsulta('c1', '2026-11-10T14:30:59-03:00'))
  })
  it('profissional do arquivo casa com a equipe pelo e-mail ou pelo nome sem título', () => {
    const equipe = [{ email: 'helena@x', nome: 'Dra. Helena Prado' }, { email: 'carol@x', nome: 'Carolina Mota' }]
    expect(casarProfissional('HELENA@x', equipe)).toEqual({ email: 'helena@x', nome: 'Dra. Helena Prado' })
    expect(casarProfissional('Helena Prado', equipe)?.email).toBe('helena@x')
    expect(casarProfissional('Dra. Carolina', equipe)?.email).toBe('carol@x')
    expect(casarProfissional('Marina', equipe)).toBeNull()
  })
  it('valores distintos de uma coluna, do mais frequente', () => {
    expect(distintos([{ s: 'Realizado' }, { s: 'Faltou' }, { s: 'Realizado' }, {}], 's')).toEqual([{ valor: 'Realizado', n: 2 }, { valor: 'Faltou', n: 1 }])
  })
})
