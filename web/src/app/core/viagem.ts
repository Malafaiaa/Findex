import { centavos } from './calculos';
import { paraData } from './datas';
import { Compra, Dia, Viagem } from './modelos';

const DIA = 86_400_000;
/** Quantos dias vão de `de` até `ate`, contando os dois. */
export const contarDias = (de: Dia, ate: Dia) => Math.round((paraData(ate).getTime() - paraData(de).getTime()) / DIA) + 1;

/** Compra parcelada conta inteira: o dinheiro já foi gasto na viagem. */
export const totalDaCompra = (c: Compra) => centavos(c.valorParcela * c.parcelas);

/** Compras do cartão feitas nos dias da viagem, inclusive as que a pessoa tirou da conta. */
export function comprasNosDias(v: Viagem, compras: Compra[]): Compra[] {
  return compras
    .filter((c) => !c.prevista && !!c.dataCompra && c.dataCompra >= v.inicio && c.dataCompra <= v.fim)
    .sort((a, b) => b.dataCompra!.localeCompare(a.dataCompra!));
}

export interface ResumoViagem {
  fase: 'antes' | 'durante' | 'depois';
  /** Antes: dias até começar. Durante: dias que faltam, com hoje. Depois: 0. */
  dias: number;
  gasto: number;
  /** Orçamento menos gasto. Negativo = passou. */
  resta: number;
  /** Quanto cabe por dia, sem contar o que foi gasto hoje. */
  porDia: number;
  gastoHoje: number;
  /** O que ainda cabe hoje. Negativo = passou do ritmo. */
  restaHoje: number;
  /** Quanto fica por dia de amanhã em diante. null = hoje é o último dia. */
  depoisDeHoje: number | null;
  valeGasto: number;
  valeResta: number;
  percentual: number;
}

export function resumirViagem(v: Viagem, compras: Compra[], hoje: Dia): ResumoViagem {
  const somar = (l: { valor: number }[]) => centavos(l.reduce((s, x) => s + x.valor, 0));
  const noCartao = comprasNosDias(v, compras).filter((c) => !v.fora.includes(c.id))
    .map((c) => ({ data: c.dataCompra!, valor: totalDaCompra(c) }));
  const doOrcamento = [...noCartao, ...v.gastos.filter((g) => !g.vale)];
  const gasto = somar(doOrcamento);
  const valeGasto = somar(v.gastos.filter((g) => g.vale));
  const resta = centavos(v.orcamento - gasto);
  const fase = hoje < v.inicio ? 'antes' : hoje > v.fim ? 'depois' : 'durante';
  const gastoHoje = fase === 'durante' ? somar(doOrcamento.filter((x) => x.data === hoje)) : 0;
  const dividir = fase === 'antes' ? contarDias(v.inicio, v.fim) : fase === 'durante' ? contarDias(hoje, v.fim) : 0;
  // Arredonda para baixo, para a soma dos dias não passar do orçamento.
  const porDiaDe = (valor: number, dias: number) => (dias > 0 ? Math.max(0, Math.floor(centavos(valor * 100) / dias) / 100) : 0);
  const porDia = porDiaDe(centavos(resta + gastoHoje), dividir);
  return {
    fase, gasto, resta, porDia, gastoHoje,
    dias: fase === 'antes' ? contarDias(hoje, v.inicio) - 1 : dividir,
    restaHoje: centavos(porDia - gastoHoje),
    depoisDeHoje: fase === 'durante' && dividir > 1 ? porDiaDe(resta, dividir - 1) : null,
    valeGasto, valeResta: centavos(v.vale - valeGasto),
    percentual: v.orcamento ? Math.min(100, Math.round((gasto / v.orcamento) * 100)) : gasto ? 100 : 0,
  };
}

/** A viagem de agora, a próxima ou, se não houver, a última. */
export function viagemPrincipal(viagens: Viagem[], hoje: Dia): Viagem | null {
  const ordem = [...viagens].sort((a, b) => a.inicio.localeCompare(b.inicio));
  return ordem.find((v) => v.fim >= hoje) ?? ordem.at(-1) ?? null;
}
