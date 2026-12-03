// ── Chamadas da Agenda de Produção ao backend ────────────────────────────────
import { apiGet, apiPut, apiPost } from './api'
import type { DadosAgenda, Posto } from '../features/agenda/engine/tipos'

export interface EstimativaEnvio {
  montagem: number | null
  paineis: number | null
  acabamento: number | null
}

// Dados de um posto (sem o id, que vai na URL ou é gerado no servidor)
export type PostoEnvio = Omit<Posto, 'id'>

// Busca tudo que a Agenda precisa numa chamada só
export function fetchAgenda(): Promise<DadosAgenda> {
  return apiGet<DadosAgenda>('/agenda')
}

// Substituição completa: sempre enviar os três campos
export function salvarEstimativa(oc: number, e: EstimativaEnvio): Promise<void> {
  return apiPut<void>(`/agenda/estimativas/${oc}`, e)
}

export function criarPosto(p: PostoEnvio): Promise<Posto> {
  return apiPost<Posto>('/agenda/postos', p)
}

// Substituição completa: enviar nome, setor, tipo, ordem e ativo
export function atualizarPosto(id: number, p: PostoEnvio): Promise<Posto> {
  return apiPut<Posto>(`/agenda/postos/${id}`, p)
}

// desdeInicio (só no "Confirmar posto" de A conferir): a nova ligação da pessoa começa no
// início apontado ("AAAA-MM-DD HH:MM:SS"), para o bloco aparecer no posto
export function definirPessoasDoPosto(
  id: number,
  usuarioIds: number[],
  desdeInicio?: { usuarioId: number; inicio: string },
): Promise<void> {
  return apiPut<void>(`/agenda/postos/${id}/pessoas`, desdeInicio ? { usuarioIds, desdeInicio } : { usuarioIds })
}

export function salvarMargem(margemDias: number): Promise<void> {
  return apiPut<void>('/agenda/config', { margemDias })
}
