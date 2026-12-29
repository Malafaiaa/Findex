import { Dia, Mes } from './modelos';

const NOMES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];
const dois = (n: number) => String(n).padStart(2, '0');

export function paraDia(d: Date): Dia {
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
}

export function paraData(dia: Dia): Date {
  const [a, m, d] = dia.split('-').map(Number);
  return new Date(a, m - 1, d);
}

export const mesDe = (dia: Dia): Mes => dia.slice(0, 7);

export function somarMeses(mes: Mes, n: number): Mes {
  const [a, m] = mes.split('-').map(Number);
  const d = new Date(a, m - 1 + n, 1);
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}`;
}

/** Quantos meses vão de `de` até `ate`. */
export function mesesEntre(de: Mes, ate: Mes): number {
  const [a1, m1] = de.split('-').map(Number);
  const [a2, m2] = ate.split('-').map(Number);
  return (a2 - a1) * 12 + (m2 - m1);
}

export function ultimoDia(mes: Mes): number {
  const [a, m] = mes.split('-').map(Number);
  return new Date(a, m, 0).getDate();
}

/** Monta o dia dentro do mês, sem passar do último (31 em fevereiro vira 28). */
export function diaNoMes(mes: Mes, dia: number): Dia {
  return `${mes}-${dois(Math.min(dia, ultimoDia(mes)))}`;
}

/** Pagamento que cai no fim de semana é adiantado para a sexta. */
export function adiantarFimDeSemana(dia: Dia): Dia {
  const d = paraData(dia);
  const semana = d.getDay();
  if (semana === 6) d.setDate(d.getDate() - 1);
  if (semana === 0) d.setDate(d.getDate() - 2);
  return paraDia(d);
}

export function nomeMes(mes: Mes): string {
  const [a, m] = mes.split('-').map(Number);
  return `${NOMES[m - 1]} de ${a}`;
}

export function diaPorExtenso(dia: Dia): string {
  const d = paraData(dia);
  return `${d.getDate()} de ${NOMES[d.getMonth()]}`;
}

/** Lista de meses de `de` até `ate`, com os dois. */
export const listaDeMeses = (de: Mes, ate: Mes): Mes[] =>
  Array.from({ length: Math.max(0, mesesEntre(de, ate) + 1) }, (_, i) => somarMeses(de, i));

/** Dias de `de` até `ate`. Negativo se `ate` já passou. */
export const diasAte = (de: Dia, ate: Dia) => Math.round((paraData(ate).getTime() - paraData(de).getTime()) / 86_400_000);
