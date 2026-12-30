import { describe, expect, it } from 'vitest';
import { aPagar, faturaDaCompra, gastosPorCategoria, itensFatura, limiteUsado, menorSaldo, projetar, rendaTotal, simular, valorFatura } from './calculos';
import { DADOS_EXEMPLO as D } from './dados-exemplo';
import { adiantarFimDeSemana, diaNoMes } from './datas';
import { Compra, Conta, Estado, Renda } from './modelos';

const cartao = (id: string) => D.cartoes.find((c) => c.id === id)!;
const picpay = { ...cartao('azul'), diaFechamento: 29 };

describe('datas', () => {
  it('adianta pagamento de fim de semana para a sexta', () => {
    expect(adiantarFimDeSemana('2027-01-31')).toBe('2027-01-29'); // domingo
    expect(adiantarFimDeSemana('2027-05-15')).toBe('2027-05-14'); // sábado
    expect(adiantarFimDeSemana('2027-01-15')).toBe('2027-01-15'); // sexta
  });
  it('não passa do último dia do mês', () => {
    expect(diaNoMes('2027-02', 31)).toBe('2027-02-28');
  });
});

describe('fatura em que a compra cai', () => {
  it.each([
    ['fecha 12, vence 19', cartao('roxo'), '2027-01-12', '2027-01'],
    ['fecha 12, vence 19', cartao('roxo'), '2027-01-13', '2027-02'],
    ['fecha 29, vence 5', picpay, '2026-12-29', '2027-01'],
    ['fecha 29, vence 5', picpay, '2026-12-30', '2027-02'],
    ['fecha 31, vence 5', cartao('azul'), '2027-02-28', '2027-03'],
  ])('%s: compra em %3$s', (_nome, c, data, mes) => {
    expect(faturaDaCompra(c, data)).toBe(mes);
  });
});

describe('faturas e saldo', () => {
  it('soma parcelas e assinaturas', () => {
    expect(valorFatura(D, 'roxo', '2027-01')).toBe(429.9); // 300 + 39,90 + 90
    expect(valorFatura(D, 'azul', '2027-01')).toBe(570.75); // 120,50 + 450,25
    expect(valorFatura(D, 'azul', '2027-02')).toBe(720.5); // 120,50 + 600 previstos
  });
  it('conta no limite só o que já foi comprado', () => {
    expect(limiteUsado(D, cartao('roxo'), '2026-12-27')).toBe(2829.9); // 9 x 300 + 129,90
    expect(limiteUsado(D, cartao('azul'), '2026-12-27')).toBe(811.75); // 3 x 120,50 + 450,25
  });
  it('projeta o saldo na ordem certa', () => {
    const janeiro = projetar(D).filter((e) => e.data <= '2027-01-31');
    expect(janeiro.map((e) => [e.data, e.saldo])).toEqual([
      ['2027-01-05', 1929.25], ['2027-01-15', 3129.25], ['2027-01-19', 2699.35], ['2027-01-29', 4499.35],
    ]);
    expect(menorSaldo(projetar(D))).toMatchObject({ data: '2027-01-05', saldo: 1929.25 });
  });
  it('numera a parcela do mês', () => {
    expect(itensFatura(D, 'roxo', '2027-02').find((i) => i.nome === 'Notebook')?.detalhe).toBe('Parcela 3 de 10');
  });
  it('as categorias somam o total das faturas', () => {
    const soma = gastosPorCategoria(D, '2027-01').reduce((s, c) => s + c.valor, 0);
    expect(+soma.toFixed(2)).toBe(1000.65);
  });
});

describe('rendas', () => {
  const renda = (r: Partial<Renda>): Renda => ({ id: 'r', nome: 'Freela', valor: 100, data: '2027-01-10', mensal: false, ate: null, ...r });
  const dias = (r: Renda, e: Estado = D) => projetar({ ...e, rendas: [r] }).filter((x) => x.descricao === 'Freela').map((x) => x.data);
  it('avulsa entra uma vez e soma no saldo', () => {
    expect(dias(renda({}))).toEqual(['2027-01-10']);
    expect(projetar({ ...D, rendas: [renda({})] }).at(-1)!.saldo).toBe(projetar(D).at(-1)!.saldo + 100);
  });
  it('mensal respeita o último mês e o fim de fevereiro', () => {
    expect(dias(renda({ data: '2027-01-31', mensal: true, ate: '2027-03' }))).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
    expect(dias(renda({ mensal: true })).length).toBe(12);
  });
  it('mensal que começou antes do saldo só conta daqui para frente', () => {
    expect(dias(renda({ data: '2026-05-10', mensal: true, ate: '2027-01' }))).toEqual(['2027-01-10']);
  });
  it('o que caiu até o dia do saldo já está nele', () => {
    expect(dias(renda({ data: '2026-12-31' }))).toEqual([]);
  });
  it('soma a renda do mês', () => {
    const e = { ...D, rendas: [renda({}), renda({ id: 'm', mensal: true, valor: 50 })] };
    expect(rendaTotal(e, '2027-01')).toBe(3150);
    expect(rendaTotal(e, '2027-02')).toBe(3050);
  });
});

describe('pagamento de fatura', () => {
  const pago: Estado = {
    ...D,
    ajustes: { ...D.ajustes, saldo: 2500 - 570.75 },
    faturasPagas: [{ cartaoId: 'azul', mes: '2027-01', valor: 570.75, descontada: true }],
  };
  it('libera o limite e não muda o saldo final', () => {
    expect(aPagar(pago, 'azul', '2027-01')).toBe(0);
    expect(limiteUsado(pago, cartao('azul'), '2027-01-02')).toBe(241);
    expect(projetar(pago).at(-1)!.saldo).toBe(projetar(D).at(-1)!.saldo);
  });
  it('cobra só o que entrou depois do pagamento', () => {
    const nova: Compra = { ...D.compras[3], id: 'n', valorParcela: 30 };
    expect(aPagar({ ...pago, compras: [...pago.compras, nova] }, 'azul', '2027-01')).toBe(30);
  });
});

describe('simulador', () => {
  const compra = (valorParcela: number, parcelas: number): Compra => ({
    id: 'x', descricao: 'Teste', cartaoId: 'azul', valorParcela, parcelas,
    primeiraFatura: '2027-01', categoria: 'Outros', prevista: true, ativa: true,
  });
  it('avisa quando a compra fura a meta', () => {
    expect(simular(D, compra(500, 1), 500, '2026-12-27')).toMatchObject({ juros: 0, folga: -70.75, cabeNoLimite: true });
  });
  it('mostra os juros do parcelamento', () => {
    expect(simular(D, compra(110, 5), 500, '2026-12-27').juros).toBe(50);
  });
});

describe('contas fora do cartão', () => {
  const conta = (c: Partial<Conta>): Conta => ({ id: 'c', nome: 'Luz', mes: '2027-01', dia: 10, valor: 100, origem: null, paga: false, descontada: false, ...c });
  const datas = (...contas: Conta[]) => projetar({ ...D, contas }).filter((x) => x.conta).map((x) => [x.data, x.valor]);
  it('em aberto entram na previsão; pagas não', () => {
    expect(datas(conta({}), conta({ id: 'p', paga: true }))).toEqual([['2027-01-10', -100]]);
  });
  it('vencida e não paga ainda sai do saldo, no dia seguinte a ele', () => {
    expect(D.ajustes.dataSaldo).toBe('2026-12-31');
    expect(datas(conta({ mes: '2026-12' }))).toEqual([['2027-01-01', -100]]);
  });
  it('sem o dia, vale o começo do mês', () => {
    expect(datas(conta({ mes: '2027-02', dia: null }))).toEqual([['2027-02-01', -100]]);
  });
});
