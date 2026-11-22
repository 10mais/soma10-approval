import { describe, it, expect } from 'vitest'
import { abasDoComercial, comercialVoltaAoCrm, ABAS_COMERCIAL_BASE } from '@/lib/abasComercial'

describe('telas do Comercial', () => {
  it('na clínica a Agenda entra; nos outros perfis a lista segue a de sempre', () => {
    expect(abasDoComercial('clinica')).toContain('agenda')
    for (const perfil of [null, undefined, 'turismo', 'cidadania', 'telefonia', 'gestao']) {
      expect(abasDoComercial(perfil)).toEqual(ABAS_COMERCIAL_BASE)
      expect(abasDoComercial(perfil)).not.toContain('agenda')
    }
  })

  it('aba fora da lista volta para o CRM; as da lista ficam', () => {
    expect(comercialVoltaAoCrm('tarefas', 'clinica', true)).toBe(true)
    expect(comercialVoltaAoCrm('crm', 'clinica', true)).toBe(false)
    expect(comercialVoltaAoCrm('agenda', 'clinica', true)).toBe(false)
    expect(comercialVoltaAoCrm('agenda', 'turismo', true)).toBe(true)
  })

  it('com o perfil ainda a caminho, a Agenda espera e o resto volta na hora', () => {
    expect(comercialVoltaAoCrm('agenda', null, false)).toBe(false)
    expect(comercialVoltaAoCrm('agenda', null, true)).toBe(true) // perfil chegou: agência
    expect(comercialVoltaAoCrm('tarefas', null, false)).toBe(true)
  })

  it('Seu dia (22/11): na clínica o Comercial tem a aba; fora dela, volta para o CRM; com o perfil a caminho, espera', () => {
    expect(abasDoComercial('clinica')).toContain('seu-dia')
    expect(abasDoComercial('turismo')).not.toContain('seu-dia')
    expect(comercialVoltaAoCrm('seu-dia', 'clinica', true)).toBe(false)
    expect(comercialVoltaAoCrm('seu-dia', 'turismo', true)).toBe(true)
    expect(comercialVoltaAoCrm('seu-dia', null, false)).toBe(false)
  })

  it('Funções (22/11): a comercial da clínica vê o quadro; fora da clínica, volta para o CRM', () => {
    expect(abasDoComercial('clinica')).toContain('funcoes')
    expect(abasDoComercial(null)).not.toContain('funcoes')
    expect(comercialVoltaAoCrm('funcoes', 'clinica', true)).toBe(false)
    expect(comercialVoltaAoCrm('funcoes', 'cidadania', true)).toBe(true)
  })
})
