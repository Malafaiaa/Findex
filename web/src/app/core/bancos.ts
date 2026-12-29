import { centavos, faturaDaCompra, proximaFatura } from './calculos';
import { diasEntre, normal } from './conferir';
import { diaNoMes, mesDe, mesesEntre, somarMeses } from './datas';
import { Cartao, Dia, Estado, Mes } from './modelos';
import { FaturaOfx, ItemOfx, cartaoDoOfx, nomeLimpo } from './ofx';

/** Um cartão lido pelo Open Finance. Vem de /api/open-finance/cartoes. */
export interface CartaoDoBanco {
  id: string;
  nome: string;
  final: string;
  atualizado: string | null;
  faturas: { id: string; vencimento: Dia; total: number }[];
  cobrancas: CobrancaDoBanco[];
}

export interface CobrancaDoBanco {
  id: string;
  nome: string;
  data: Dia;
  dataCompra: Dia | null;
  valor: number;
  tipo: 'compra' | 'credito' | 'pagamento';
  parcela: number | null;
  parcelas: number | null;
  faturaId: string | null;
  /** Mês previsto pelo banco. Cada um usa o do fechamento ou o do vencimento. */
  previsao: Mes | null;
  /** true = ainda não entrou em fatura fechada. */
  aberta: boolean;
}

const maisComum = (valores: number[]): number | null => {
  const vezes = new Map<number, number>();
  for (const v of valores) vezes.set(v, (vezes.get(v) ?? 0) + 1);
  return [...vezes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
};

/**
 * Quantos meses somar à previsão para chegar ao mês do vencimento.
 * Aprende com as compras de faturas fechadas. Sem nenhuma, usa os dias cadastrados no cartão.
 */
function ajusteDaPrevisao(b: CartaoDoBanco, cartao: Cartao): number {
  const comPrevisao = b.cobrancas.filter((c) => c.previsao && c.tipo === 'compra');
  const fechadas = comPrevisao.flatMap((c) => {
    const f = b.faturas.find((x) => x.id === c.faturaId);
    return f ? [mesesEntre(c.previsao!, mesDe(f.vencimento))] : [];
  });
  const calculadas = () => comPrevisao.filter((c) => (c.parcelas ?? 1) === 1)
    .map((c) => mesesEntre(c.previsao!, faturaDaCompra(cartao, c.dataCompra ?? c.data)));
  return maisComum(fechadas) ?? maisComum(calculadas()) ?? 0;
}

/** Em faturas abertas, o PicPay manda as parcelas futuras com a data da compra e sem o número. */
const semNumeroEAntiga = (c: { aberta: boolean; parcela: number | null; previsao: Mes | null; data: Dia }, ultimaFechada: Dia) =>
  c.aberta && !c.parcela && !c.previsao && c.data < ultimaFechada;

/** "LOJA X BR 2/6" ou "Loja X Parc02/06". */
const PARCELA = /[\s-]*(?:parcela|parc)?[\s.]*(\d{1,2})\/(\d{1,2})$/i;

function nome(texto: string): string {
  const limpo = nomeLimpo(texto.replace(/\s+BRA?$/, ''));
  // Tudo em maiúsculas cansa de ler na lista.
  return limpo === limpo.toUpperCase() ? limpo.toLowerCase().replace(/(^|\s)\p{L}/gu, (l) => l.toUpperCase()) : limpo;
}

/** Monta a fatura de um mês no mesmo formato do OFX, para usar a mesma revisão. */
export function faturaDoBanco(b: CartaoDoBanco, cartao: Cartao, mes: Mes): FaturaOfx {
  const ajuste = ajusteDaPrevisao(b, cartao);
  const ultimaFatura = b.faturas.map((f) => mesDe(f.vencimento)).sort().at(-1);
  /** Dia da última cobrança que já entrou em fatura fechada. */
  const ultimaFechada = b.cobrancas.filter((c) => !c.aberta && c.tipo === 'compra').map((c) => c.data).sort().at(-1) ?? '';
  const lidas = b.cobrancas.filter((c) => c.tipo !== 'pagamento').map((c) => {
    const p = PARCELA.exec(c.nome);
    const [n, de] = p ? [Number(p[1]), Number(p[2])] : [0, 0];
    const noNome = de >= 2 && n >= 1 && n <= de;
    const parcelas = c.parcelas ?? (noNome ? de : 1);
    const parcela = c.parcela ?? (noNome ? n : null);
    return { ...c, parcelas, parcela, nome: nome(noNome ? c.nome.replace(PARCELA, '') : c.nome) };
  }).filter((c) => !semNumeroEAntiga(c, ultimaFechada));
  const mesDaCobranca = (c: (typeof lidas)[number]): Mes => {
    const fatura = b.faturas.find((f) => f.id === c.faturaId);
    if (fatura) return mesDe(fatura.vencimento);
    // Cada banco data a parcela de um jeito: uns com o dia da compra, outros com o dia em que ela cai.
    const dataDaCompra = c.dataCompra ? diasEntre(c.data, c.dataCompra) <= 3 : c.aberta && c.data < ultimaFechada;
    const calculado = c.previsao ? somarMeses(c.previsao, ajuste)
      : somarMeses(faturaDaCompra(cartao, c.data), c.parcela && dataDaCompra ? c.parcela - 1 : 0);
    // O fechamento muda alguns dias por mês. Cobrança aberta nunca é de uma fatura que já fechou.
    return c.aberta && ultimaFatura && calculado <= ultimaFatura ? somarMeses(ultimaFatura, 1) : calculado;
  };
  const doMes = lidas.filter((c) => mesDaCobranca(c) === mes);

  // O IOF chega separado: perto de 3,5% na compra internacional e bem menos na parcelada com juros.
  const ehIof = (c: { nome: string }) => /^iof\b/i.test(c.nome);
  const compras = doMes.filter((c) => c.tipo === 'compra');
  const iofDe = new Map<string, number>();
  const juntos = new Set<string>();
  for (const i of compras.filter(ehIof)) {
    const parcelado = /parcelad/i.test(i.nome);
    const dona = compras.find((c) => !ehIof(c) && !iofDe.has(c.id) && diasEntre(c.data, i.data) <= (parcelado ? 0 : 1) &&
      (parcelado ? c.parcelas > 1 && i.valor / c.valor < 0.07 : i.valor / c.valor > 0.025 && i.valor / c.valor < 0.07));
    if (!dona) continue;
    iofDe.set(dona.id, i.valor);
    juntos.add(i.id);
  }

  const itens = compras.filter((c) => !juntos.has(c.id)).map((c): ItemOfx => {
    const parcelas = Math.min(48, c.parcelas);
    const contada = c.parcela ?? mesesEntre(faturaDaCompra(cartao, c.dataCompra ?? c.data), mes) + 1;
    return {
      id: `pgy-${c.id.replace(/[^\w-]/g, '')}`.slice(0, 64),
      nome: c.nome, data: c.data, compra: c.dataCompra,
      valor: centavos(c.valor + (iofDe.get(c.id) ?? 0)),
      parcelas, parcela: parcelas > 1 ? Math.min(parcelas, Math.max(1, contada)) : 1,
    };
  });
  const creditos = doMes.filter((c) => c.tipo === 'credito').map((c) => ({ nome: c.nome, valor: c.valor, id: c.id, data: c.data }));
  const soma = centavos(itens.reduce((s, i) => s + i.valor, 0) - creditos.reduce((s, c) => s + c.valor, 0));
  const fechada = b.faturas.find((f) => mesDe(f.vencimento) === mes);
  return {
    fim: diaNoMes(mes, cartao.diaVencimento), mes, itens, creditos,
    total: fechada?.total ?? soma, oficial: !!fechada, fecha: !fechada || soma === centavos(fechada.total),
  };
}

/** O cartão do app com o nome do banco. Se nenhum servir, o que tem mais compras em comum. */
export function cartaoDoApp(b: CartaoDoBanco, e: Estado, hoje: Dia): Cartao {
  const iguais = e.cartoes.filter((c) => normal(c.nome).length > 2 && normal(b.nome).replace(/\s/g, '').includes(normal(c.nome).replace(/\s/g, '')));
  return iguais.length === 1 ? iguais[0] : cartaoDoOfx((c) => faturaDoBanco(b, c, proximaFatura(c, hoje)), e);
}
