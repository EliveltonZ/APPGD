// Tipos compartilhados do motor da Agenda de Produção.
// Espelham exatamente a resposta do backend (montarResposta em agendaService.js).

/** Setor do posto: Montagem, Customização ou Fábrica. */
export type Setor = 'M' | 'C' | 'F';

/** Tipo do posto de trabalho. */
export type TipoPosto = 'fixo' | 'bancada' | 'avulsas';

/** Início/fim apontados numa etapa ("AAAA-MM-DD HH:MM:SS") e o id de quem apontou. */
export interface Apontamento {
  inicio: string | null;
  fim: string | null;
  resp: number | null;
}

export interface PedidoAgenda {
  /** O.C. — o backend converte o BIGINT para número. */
  oc: number;
  cliente: string;
  contrato: number | null;
  numproj: string | null;
  ambiente: string | null;
  vendedor: string | null;
  lote: number | null;
  /** Prazo de entrega "AAAA-MM-DD". */
  prazo: string | null;
  pendencia: boolean | null;
  /** Data "AAAA-MM-DD" em que o pedido foi marcado como pronto (null = ainda não). */
  pronto?: string | null;
  /** O que é a pendência (observações da produção, só com a pendência marcada). */
  pendenciaTxt?: string | null;
  previos: {
    corte: Apontamento;
    duplagem: Apontamento;
    coladeira: Apontamento;
    usinagem: Apontamento;
  };
  montagem: Apontamento;
  paineis: Apontamento;
  acabamento: Apontamento;
}

/** Estimativa por ambiente, em quartos de dia. */
export interface Estimativa {
  oc: number;
  montagem: number | null;
  paineis: number | null;
  acabamento: number | null;
}

export interface Posto {
  id: number;
  nome: string;
  setor: Setor;
  tipo: TipoPosto;
  ordem: number;
  ativo: boolean;
}

export interface PostoUsuario {
  usuario: number;
  posto: number;
  desde: string | null;
  ate: string | null;
}

export interface UsuarioAgenda {
  id: number;
  nome: string;
}

export interface DadosAgenda {
  /** Hora atual do servidor "AAAA-MM-DD HH:MM:SS". */
  agora: string;
  pedidos: PedidoAgenda[];
  estimativas: Estimativa[];
  postos: Posto[];
  postoUsuario: PostoUsuario[];
  usuarios: UsuarioAgenda[];
  /** Usuários desativados que aparecem como responsáveis (só o nome, para A conferir). */
  usuariosInativos?: UsuarioAgenda[];
  config: { margemDias: number };
}
