import { Dia, Compra, Estado, Mes } from './modelos';

let n = 0;
function compra(
  descricao: string, cartaoId: string, valorParcela: number, parcelas: number,
  primeiraFatura: Mes, categoria: string, prevista = false,
): Compra {
  return { id: `c${++n}`, descricao, cartaoId, valorParcela, parcelas, primeiraFatura, categoria, prevista, ativa: true };
}

/** Dados inventados, para conhecer o app e para os testes. */
export const DADOS_EXEMPLO: Estado = {
  cartoes: [
    { id: 'roxo', nome: 'Banco Roxo', limite: 3000, diaFechamento: 12, diaVencimento: 19, cor: '#a855f7' },
    { id: 'azul', nome: 'Banco Azul', limite: 2000, diaFechamento: 31, diaVencimento: 5, cor: '#22b8f0' },
  ],
  compras: [
    compra('Fim de semana na praia', 'azul', 600, 1, '2027-02', 'Lazer', true),
    compra('Notebook', 'roxo', 300, 10, '2026-12', 'Eletrônicos'),
    compra('Tênis', 'azul', 120.5, 3, '2027-01', 'Roupas'),
    compra('Mercado do mês', 'azul', 450.25, 1, '2027-01', 'Mercado'),
  ],
  assinaturas: [
    { id: 'a1', nome: 'Streaming', cartaoId: 'roxo', valor: 39.9, diaCobranca: 10 },
    { id: 'a2', nome: 'Academia', cartaoId: 'roxo', valor: 90, diaCobranca: 5 },
  ],
  ajustes: { saldo: 2500, dataSaldo: '2026-12-31', salario: 1800, vale: 1200, diaVale: 15, meta: 1500 },
  faturasPagas: [],
  categorias: [],
  totaisBanco: [],
  rendas: [],
  viagens: [],
  orcamentos: [],
  recebimentos: [],
  contas: [],
};

/** Conta que começa do zero. O cartão é um exemplo para a pessoa trocar em Ajustes. */
export const estadoInicial = (hoje: Dia): Estado => ({
  compras: [], assinaturas: [], faturasPagas: [], categorias: [], totaisBanco: [], rendas: [], viagens: [], orcamentos: [], recebimentos: [], contas: [],
  cartoes: [{ id: crypto.randomUUID(), nome: 'Meu cartão', limite: 0, diaFechamento: 25, diaVencimento: 5, cor: '#a855f7' }],
  ajustes: { saldo: 0, dataSaldo: hoje, salario: 0, vale: 0, diaVale: 15, meta: 0 },
});
