import { centavos, itensFatura } from './calculos';
import { paraData } from './datas';
import { Compra, Dia, Estado, Mes } from './modelos';

/** Sem acento, sem maiúscula e sem espaço nas pontas. */
export const normal = (t: unknown) => String(t ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase();

/** Parcelas iguais somam alguns centavos de diferença com o banco. Até aqui é arredondamento. */
export const ARREDONDAMENTO = 0.05;
export const quaseIgual = (a: number, b: number) => Math.abs(centavos(a - b)) <= ARREDONDAMENTO;

export const diasEntre = (a: Dia, b: Dia) => Math.abs(Math.round((paraData(a).getTime() - paraData(b).getTime()) / 86_400_000));

export interface Conferencia {
  /** Lançado aqui menos o total do banco. Negativo = falta lançar. */
  diferenca: number;
  situacao: 'bate' | 'arredondamento' | 'falta' | 'sobra';
  /** Itens daqui com exatamente o valor que sobra: um deles deve ser o motivo. */
  suspeitos: string[];
}

/** Compara o que está lançado com o total do app do banco. Compras previstas não contam. */
export function conferirFatura(e: Estado, cartaoId: string, mes: Mes, totalBanco: number): Conferencia {
  const itens = itensFatura(e, cartaoId, mes).filter((i) => !i.prevista);
  const diferenca = centavos(itens.reduce((s, i) => s + i.valor, 0) - totalBanco);
  if (diferenca === 0) return { diferenca, situacao: 'bate', suspeitos: [] };
  if (quaseIgual(diferenca, 0)) return { diferenca, situacao: 'arredondamento', suspeitos: [] };
  return {
    diferenca,
    situacao: diferenca < 0 ? 'falta' : 'sobra',
    suspeitos: diferenca > 0 ? itens.filter((i) => quaseIgual(i.valor, diferenca)).map((i) => i.nome) : [],
  };
}

/** Compras já salvas com o mesmo nome, valor, parcelas e data, em qualquer cartão. */
export function repetidas(compras: Compra[], nova: Omit<Compra, 'id' | 'ativa'>, menosId?: string): Compra[] {
  if (!nova.dataCompra || !nova.valorParcela || !normal(nova.descricao)) return [];
  return compras.filter((c) =>
    c.id !== menosId && c.dataCompra === nova.dataCompra && c.parcelas === nova.parcelas &&
    c.valorParcela === nova.valorParcela && normal(c.descricao) === normal(nova.descricao));
}
