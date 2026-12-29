import { adiantarFimDeSemana, diaNoMes, mesDe, mesesEntre, somarMeses, ultimoDia } from './datas';
import { Cartao, Compra, Dia, Estado, Evento, ItemFatura, Mes, Renda } from './modelos';

/** Evita sobras como 0.30000000000000004. */
export const centavos = (n: number) => Math.round(n * 100) / 100;

/** Em qual mês vence a fatura de uma compra feita em `data`. */
export function faturaDaCompra(cartao: Cartao, data: Dia): Mes {
  const mes = mesDe(data);
  const dia = Number(data.slice(8));
  const fecha = Math.min(cartao.diaFechamento, ultimoDia(mes));
  const mesFechamento = dia <= fecha ? mes : somarMeses(mes, 1);
  return cartao.diaVencimento > cartao.diaFechamento ? mesFechamento : somarMeses(mesFechamento, 1);
}

export function parcelaNoMes(c: Compra, mes: Mes): number {
  const n = mesesEntre(c.primeiraFatura, mes);
  return n >= 0 && n < c.parcelas ? c.valorParcela : 0;
}

const conta = (c: Compra) => !c.prevista || c.ativa;

/** Tudo o que compõe a fatura de um cartão no mês. */
export function itensFatura(e: Estado, cartaoId: string, mes: Mes): ItemFatura[] {
  const compras = e.compras
    .filter((c) => c.cartaoId === cartaoId && conta(c) && parcelaNoMes(c, mes) > 0)
    .map((c) => ({
      id: c.id,
      nome: c.descricao,
      detalhe: c.parcelas > 1 ? `Parcela ${mesesEntre(c.primeiraFatura, mes) + 1} de ${c.parcelas}` : 'À vista',
      categoria: c.categoria,
      valor: c.valorParcela,
      prevista: c.prevista,
    }));
  const assinaturas = e.assinaturas
    .filter((a) => a.cartaoId === cartaoId)
    .map((a) => ({
      id: a.id, nome: a.nome, detalhe: 'Assinatura', categoria: 'Assinaturas', valor: a.valor, prevista: false,
    }));
  return [...compras, ...assinaturas].sort((a, b) => b.valor - a.valor);
}

const somar = (itens: ItemFatura[]) => centavos(itens.reduce((s, i) => s + i.valor, 0));

export function valorFatura(e: Estado, cartaoId: string, mes: Mes): number {
  return somar(itensFatura(e, cartaoId, mes));
}

export function valorPago(e: Estado, cartaoId: string, mes: Mes): number {
  return centavos(
    e.faturasPagas.filter((f) => f.cartaoId === cartaoId && f.mes === mes).reduce((s, f) => s + f.valor, 0),
  );
}

/** O que já foi comprado de verdade e ainda falta pagar na fatura. */
export function aPagar(e: Estado, cartaoId: string, mes: Mes): number {
  const real = somar(itensFatura(e, cartaoId, mes).filter((i) => !i.prevista));
  return Math.max(0, centavos(real - valorPago(e, cartaoId, mes)));
}

export function gastosPorCategoria(e: Estado, mes: Mes): { nome: string; valor: number }[] {
  const mapa = new Map<string, number>();
  for (const c of e.cartoes) {
    for (const i of itensFatura(e, c.id, mes)) mapa.set(i.categoria, (mapa.get(i.categoria) ?? 0) + i.valor);
  }
  return [...mapa].map(([nome, valor]) => ({ nome, valor: centavos(valor) })).sort((a, b) => b.valor - a.valor);
}

/** Primeiro mês cuja fatura ainda não venceu em `hoje`. */
export function proximaFatura(cartao: Cartao, hoje: Dia): Mes {
  const mes = mesDe(hoje);
  return diaNoMes(mes, cartao.diaVencimento) >= hoje ? mes : somarMeses(mes, 1);
}

/** Parcelas em aberto mais um mês de assinaturas. Compras previstas não ocupam limite. */
export function limiteUsado(e: Estado, cartao: Cartao, hoje: Dia): number {
  const mes = proximaFatura(cartao, hoje);
  const parcelas = e.compras
    .filter((c) => c.cartaoId === cartao.id && !c.prevista)
    .reduce((s, c) => {
      const pagas = Math.max(0, mesesEntre(c.primeiraFatura, mes));
      return s + c.valorParcela * Math.max(0, c.parcelas - pagas);
    }, 0);
  const assinaturas = e.assinaturas
    .filter((a) => a.cartaoId === cartao.id)
    .reduce((s, a) => s + a.valor, 0);
  const pagas = e.faturasPagas
    .filter((f) => f.cartaoId === cartao.id && f.mes >= mes)
    .reduce((s, f) => s + f.valor, 0);
  return Math.max(0, centavos(parcelas + assinaturas - pagas));
}

/** Dia em que a renda cai no mês, ou null se não cai. */
export function rendaNoMes(r: Renda, mes: Mes): Dia | null {
  const primeiro = mesDe(r.data);
  if (!r.mensal) return mes === primeiro ? r.data : null;
  if (mes < primeiro || (r.ate && mes > r.ate)) return null;
  return diaNoMes(mes, Number(r.data.slice(8)));
}

/** Salário, vale e as outras rendas que caem no mês. */
export function rendaTotal(e: Estado, mes: Mes): number {
  const outras = e.rendas.filter((r) => rendaNoMes(r, mes)).reduce((s, r) => s + r.valor, 0);
  return centavos(e.ajustes.salario + e.ajustes.vale + outras);
}

/** Tudo o que entra e sai da conta depois da data do saldo, com o saldo de cada momento. */
export function projetar(e: Estado, meses = 12): Evento[] {
  const { ajustes } = e;
  const inicio = mesDe(ajustes.dataSaldo);
  const lista: Omit<Evento, 'saldo'>[] = [];

  for (let i = 0; i <= meses; i++) {
    const mes = somarMeses(inicio, i);
    lista.push(
      { data: adiantarFimDeSemana(diaNoMes(mes, ajustes.diaVale)), descricao: 'Vale', valor: ajustes.vale },
      { data: adiantarFimDeSemana(diaNoMes(mes, 31)), descricao: 'Salário', valor: ajustes.salario },
    );
    for (const r of e.rendas) {
      const data = rendaNoMes(r, mes);
      if (data) lista.push({ data, descricao: r.nome, valor: r.valor });
    }
    for (const c of e.cartoes) {
      lista.push({
        data: diaNoMes(mes, c.diaVencimento),
        descricao: `Fatura ${c.nome}`,
        valor: -Math.max(0, centavos(valorFatura(e, c.id, mes) - valorPago(e, c.id, mes))),
        cartaoId: c.id,
      });
    }
  }

  let saldo = ajustes.saldo;
  return lista
    .filter((x) => x.data > ajustes.dataSaldo && Math.abs(x.valor) > 0)
    .sort((a, b) => a.data.localeCompare(b.data) || b.valor - a.valor)
    .map((x) => {
      saldo = centavos(saldo + x.valor);
      return { ...x, saldo };
    });
}

export function menorSaldo(eventos: Evento[]): Evento | null {
  return eventos.reduce<Evento | null>((m, x) => (!m || x.saldo < m.saldo ? x : m), null);
}

export interface Simulacao {
  total: number;
  juros: number;
  menor: Evento | null;
  /** Quanto sobra (ou falta, se negativo) em relação à meta no pior dia. */
  folga: number;
  cabeNoLimite: boolean;
  limiteLivre: number;
}

/** Mostra o efeito de uma compra sem salvar nada. */
export function simular(e: Estado, compra: Compra, precoAVista: number, hoje: Dia): Simulacao {
  const eventos = projetar({ ...e, compras: [...e.compras, compra] });
  const menor = menorSaldo(eventos);
  const cartao = e.cartoes.find((c) => c.id === compra.cartaoId)!;
  const limiteLivre = centavos(cartao.limite - limiteUsado(e, cartao, hoje));
  const total = centavos(compra.valorParcela * compra.parcelas);
  return {
    total,
    juros: Math.max(0, centavos(total - precoAVista)),
    menor,
    folga: centavos((menor?.saldo ?? e.ajustes.saldo) - e.ajustes.meta),
    cabeNoLimite: total <= limiteLivre,
    limiteLivre,
  };
}
