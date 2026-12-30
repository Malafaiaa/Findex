/** Mês no formato 'AAAA-MM'. */
export type Mes = string;
/** Dia no formato 'AAAA-MM-DD'. */
export type Dia = string;

export interface Cartao {
  id: string;
  nome: string;
  limite: number;
  /** Dia em que a fatura fecha. 31 vale como "último dia do mês". */
  diaFechamento: number;
  diaVencimento: number;
  cor: string;
}

export interface Compra {
  id: string;
  descricao: string;
  cartaoId: string;
  valorParcela: number;
  parcelas: number;
  /** Vazio nas compras salvas antes de o app guardar a data. */
  dataCompra?: Dia | null;
  /** Mês em que vence a fatura da 1ª parcela. */
  primeiraFatura: Mes;
  categoria: string;
  /** true = ainda não comprou; entra na previsão, mas não ocupa limite. */
  prevista: boolean;
  /** Só para previstas: se deve contar no saldo. */
  ativa: boolean;
  /** A 1ª parcela, quando vem diferente das outras. */
  valorPrimeira?: number | null;
  /** true = dinheiro que volta: desconta da fatura. Os valores continuam positivos. */
  estorno?: boolean;
  /** Quem vai devolver este dinheiro. */
  pessoa?: string | null;
}

/** Categoria criada pela pessoa. As que já vêm no app estão em VISUAL_CATEGORIA. */
export interface Categoria {
  id: string;
  nome: string;
  icone: string;
  cor: string;
}

export interface Assinatura {
  id: string;
  nome: string;
  cartaoId: string;
  valor: number;
  diaCobranca: number | null;
  /** Primeira e última fatura. Vazio = sempre. */
  inicio?: Mes | null;
  fim?: Mes | null;
  /** Faturas em que não foi cobrada. */
  pulos?: Mes[];
}

/** Dinheiro que entra além do salário e do vale. */
export interface Renda {
  id: string;
  nome: string;
  valor: number;
  /** Dia em que cai. Na mensal, é a primeira vez. */
  data: Dia;
  mensal: boolean;
  /** Último mês da mensal. null = sem fim. */
  ate: Mes | null;
}

export interface Ajustes {
  saldo: number;
  /** O saldo já inclui tudo o que aconteceu até este dia. */
  dataSaldo: Dia;
  salario: number;
  vale: number;
  diaVale: number;
  /** Valor que nunca deve faltar na conta. */
  meta: number;
}

export interface FaturaPaga {
  cartaoId: string;
  mes: Mes;
  valor: number;
  /** true = o valor saiu do saldo guardado aqui; desfazer o pagamento devolve. */
  descontada: boolean;
}

/** Total que o app do banco mostra para uma fatura. */
export interface TotalBanco {
  cartaoId: string;
  mes: Mes;
  valor: number;
  /** Dia em que a pessoa olhou: compras de depois não estão no valor. */
  dia: Dia;
}

/** Gasto da viagem fora do cartão. */
export interface GastoViagem {
  id: string;
  descricao: string;
  valor: number;
  data: Dia;
  /** true = vale-refeição, que tem um saldo só dele. false = Pix ou dinheiro. */
  vale: boolean;
}

export interface Viagem {
  id: string;
  nome: string;
  inicio: Dia;
  fim: Dia;
  /** Para cartão, Pix e dinheiro. */
  orcamento: number;
  /** Quanto tem no vale-refeição. 0 = não usa. */
  vale: number;
  gastos: GastoViagem[];
  /** Ids de compras desses dias que não são da viagem. */
  fora: string[];
}

/** Teto de gasto por mês de fatura. */
export interface Orcamento {
  categoria: string;
  valor: number;
}

/** Dinheiro que alguém devolveu. */
export interface Recebimento {
  id: string;
  pessoa: string;
  valor: number;
  data: Dia;
}

/** Conta fora do cartão, como aluguel e luz. Uma por mês. */
export interface Conta {
  id: string;
  nome: string;
  mes: Mes;
  /** Dia do vencimento. null = não informado. */
  dia: number | null;
  valor: number;
  origem: 'salario' | 'vale' | null;
  paga: boolean;
  /** true = já saiu do saldo guardado. Quem cuida é o servidor. */
  descontada: boolean;
}

export interface Estado {
  cartoes: Cartao[];
  compras: Compra[];
  assinaturas: Assinatura[];
  ajustes: Ajustes;
  faturasPagas: FaturaPaga[];
  categorias: Categoria[];
  totaisBanco: TotalBanco[];
  rendas: Renda[];
  viagens: Viagem[];
  orcamentos: Orcamento[];
  recebimentos: Recebimento[];
  contas: Conta[];
}

export interface ItemFatura {
  id: string;
  nome: string;
  detalhe: string;
  categoria: string;
  valor: number;
  prevista: boolean;
}

export interface Evento {
  data: Dia;
  descricao: string;
  /** Positivo entra, negativo sai. */
  valor: number;
  cartaoId?: string;
  conta?: boolean;
  saldo: number;
}

export const CATEGORIAS = [
  'Mercado', 'Alimentação', 'Transporte', 'Hospedagem', 'Casa', 'Saúde', 'Estudos',
  'Lazer', 'Roupas', 'Eletrônicos', 'Presente', 'Outros',
] as const;

/** Ícone (Lucide) e cor de cada categoria. */
export const VISUAL_CATEGORIA: Record<string, { icone: string; cor: string }> = {
  Assinaturas: { icone: 'repeat', cor: '#8b5cf6' },
  Mercado: { icone: 'shopping-cart', cor: '#10b981' },
  Alimentação: { icone: 'utensils', cor: '#f59e0b' },
  Transporte: { icone: 'car', cor: '#38bdf8' },
  Hospedagem: { icone: 'bed-double', cor: '#b08968' },
  Casa: { icone: 'house', cor: '#84cc16' },
  Saúde: { icone: 'heart-pulse', cor: '#f43f5e' },
  Estudos: { icone: 'graduation-cap', cor: '#6366f1' },
  Lazer: { icone: 'gamepad-2', cor: '#e879f9' },
  Roupas: { icone: 'shirt', cor: '#fb923c' },
  Eletrônicos: { icone: 'smartphone', cor: '#22d3ee' },
  Presente: { icone: 'gift', cor: '#f472b6' },
  Outros: { icone: 'package', cor: '#71717a' },
};

/** Opções da tela "Nova categoria". Ícone novo aqui também precisa entrar em compartilhado/icones.ts. */
export const ICONES_CATEGORIA = [
  { id: 'star', nome: 'Estrela' }, { id: 'heart', nome: 'Coração' }, { id: 'paw-print', nome: 'Pets' },
  { id: 'dumbbell', nome: 'Academia' }, { id: 'coffee', nome: 'Café' }, { id: 'pizza', nome: 'Pizza' },
  { id: 'beer', nome: 'Bar' }, { id: 'music', nome: 'Música' }, { id: 'book', nome: 'Livros' },
  { id: 'plane', nome: 'Viagem' }, { id: 'bus', nome: 'Ônibus' }, { id: 'fuel', nome: 'Combustível' },
  { id: 'wrench', nome: 'Conserto' }, { id: 'scissors', nome: 'Beleza' }, { id: 'baby', nome: 'Filhos' },
  { id: 'briefcase', nome: 'Trabalho' }, { id: 'shopping-bag', nome: 'Compras' }, { id: 'package', nome: 'Pacote' },
];
