import { describe, expect, it } from 'vitest';
import { aPagar, cobrancaNoMes, gastosPorCategoria, itensFatura, limiteUsado, projetar, totalCompra, usoDosOrcamentos, valorFatura, vencimentosPerto } from './calculos';
import { conferirFatura } from './conferir';
import { DADOS_EXEMPLO as D } from './dados-exemplo';
import { Assinatura, Compra, Estado } from './modelos';
import { FaturaOfx, revisar } from './ofx';
import { devedores } from './pessoas';

const roxo = D.cartoes[0];
const compra = (c: Partial<Compra> = {}): Compra => ({
  id: 'x', descricao: 'Loja', cartaoId: 'roxo', valorParcela: 100, parcelas: 1, dataCompra: '2026-12-20', primeiraFatura: '2027-01',
  categoria: 'Roupas', prevista: false, ativa: true, ...c,
});
const assinatura = (a: Partial<Assinatura> = {}): Assinatura => ({ id: 'a', nome: 'Filmes', cartaoId: 'roxo', valor: 40, diaCobranca: null, ...a });
const com = (compras: Compra[], assinaturas: Assinatura[] = [], resto: Partial<Estado> = {}): Estado => ({ ...D, compras, assinaturas, ...resto });

describe('1ª parcela diferente', () => {
  const c = compra({ parcelas: 3, valorPrimeira: 100.4 });
  it('vale só na primeira fatura e no total', () => {
    expect(['2026-12', '2027-01', '2027-02', '2027-03', '2027-04'].map((m) => valorFatura(com([c]), 'roxo', m))).toEqual([0, 100.4, 100, 100, 0]);
    expect(totalCompra(c)).toBe(300.4);
  });
  it('conta no limite até ser paga', () => {
    expect(limiteUsado(com([c]), roxo, '2027-01-10')).toBe(300.4);
    expect(limiteUsado(com([c]), roxo, '2027-01-20')).toBe(200);
  });
});

describe('estorno', () => {
  const e = com([compra(), compra({ id: 'e', descricao: 'Devolução', valorParcela: 30, estorno: true })]);
  it('desconta da fatura, da categoria e do limite', () => {
    expect([valorFatura(e, 'roxo', '2027-01'), aPagar(e, 'roxo', '2027-01'), limiteUsado(e, roxo, '2027-01-02')]).toEqual([70, 70, 70]);
    expect(gastosPorCategoria(e, '2027-01')).toEqual([{ nome: 'Roupas', valor: 70 }]);
    expect(itensFatura(e, 'roxo', '2027-01').at(-1)).toMatchObject({ nome: 'Devolução', valor: -30, detalhe: 'Estorno, volta para a fatura' });
  });
  it('maior que as compras: nada a pagar, e o saldo não aumenta', () => {
    const so = com([compra({ estorno: true })]);
    expect(aPagar(so, 'roxo', '2027-01')).toBe(0);
    expect(projetar(so).some((x) => x.descricao.startsWith('Fatura'))).toBe(false);
  });
});

describe('assinatura com período', () => {
  const na = (a: Partial<Assinatura>, mes: string) => valorFatura(com([], [assinatura(a)]), 'roxo', mes);
  it('respeita início, fim e mês sem cobrança', () => {
    const a = { inicio: '2027-01', fim: '2027-03', pulos: ['2027-02'] };
    expect(['2026-12', '2027-01', '2027-02', '2027-03', '2027-04'].map((m) => na(a, m))).toEqual([0, 40, 0, 40, 0]);
    expect(na({}, '2030-01')).toBe(40);
  });
  it('acha o dia da cobrança que cai na fatura', () => {
    expect(cobrancaNoMes(assinatura({ diaCobranca: 10 }), roxo, '2027-01')).toBe('2027-01-10'); // fecha 12, vence 19
    expect(cobrancaNoMes(assinatura({ diaCobranca: 20 }), roxo, '2027-01')).toBe('2026-12-20');
    expect(cobrancaNoMes(assinatura({ diaCobranca: 10 }), D.cartoes[1], '2027-01')).toBe('2026-12-10'); // fecha 31, vence 5
  });
  it('ao conferir com o banco, não conta a que ainda não foi cobrada', () => {
    const e = com([compra()], [assinatura({ diaCobranca: 10 })]);
    expect(conferirFatura(e, 'roxo', '2027-01', 100, '2027-01-05')).toMatchObject({ situacao: 'bate', aCobrar: ['Filmes'] });
    expect(conferirFatura(e, 'roxo', '2027-01', 140, '2027-01-11')).toMatchObject({ situacao: 'bate', aCobrar: [] });
  });
});

describe('revisar com estorno e 1ª parcela', () => {
  const fatura = (f: Partial<FaturaOfx>): FaturaOfx => ({ fim: '2027-01-12', mes: '2027-01', total: 0, oficial: true, fecha: true, itens: [], creditos: [], ...f });
  it('lança o estorno que falta e reconhece o que já está', () => {
    const f = fatura({ creditos: [{ nome: 'Estorno Loja', valor: 30, id: 'k', data: '2026-12-22' }] });
    const [novo] = revisar(f, com([]), roxo).novas;
    expect(novo).toMatchObject({ estorno: true, valorParcela: 30, primeiraFatura: '2027-01', dataCompra: '2026-12-22' });
    expect(revisar(f, com([novo]), roxo)).toMatchObject({ novas: [], sobram: [], certas: 1 });
  });
  it('compra não casa com estorno do mesmo valor', () => {
    const f = fatura({ itens: [{ id: 'i', nome: 'Loja', data: '2026-12-20', valor: 100, parcela: 1, parcelas: 1 }] });
    const r = revisar(f, com([compra({ estorno: true })]), roxo);
    expect([r.novas.length, r.sobram.map((s) => s.valor)]).toEqual([1, [-100]]);
  });
  it('corrige só a 1ª parcela, sem mexer nas outras', () => {
    const f = fatura({ itens: [{ id: 'i', nome: 'Loja', data: '2026-12-20', valor: 100.4, parcela: 1, parcelas: 3 }] });
    const c = compra({ parcelas: 3 });
    const r = revisar(f, com([c]), roxo);
    expect(r.correcoes[0]).toMatchObject({ motivo: expect.stringContaining('A 1ª parcela é'), compra: { valorPrimeira: 100.4, valorParcela: 100 } });
    expect(revisar(f, com([r.correcoes[0].compra!]), roxo)).toMatchObject({ certas: 1, correcoes: [], novas: [] });
  });
});

describe('orçamento', () => {
  it('compara com a fatura do mês, da mais apertada para a mais folgada', () => {
    const e = com([compra()], [assinatura()], { orcamentos: [{ categoria: 'Assinaturas', valor: 100 }, { categoria: 'Roupas', valor: 80 }, { categoria: 'Casa', valor: 50 }] });
    expect(usoDosOrcamentos(e, '2027-01').map((o) => [o.categoria, o.gasto, o.percentual])).toEqual([['Roupas', 100, 125], ['Assinaturas', 40, 40], ['Casa', 0, 0]]);
  });
});

describe('vencimentos perto', () => {
  const e = com([compra()], [], { ajustes: { ...D.ajustes, dataSaldo: '2027-01-15' } });
  const dias = (hoje: string, x = e) => vencimentosPerto(x, hoje).map((v) => v.dias);
  it('avisa de 5 dias antes até 10 depois', () => {
    expect(['2027-01-13', '2027-01-14', '2027-01-19', '2027-01-29', '2027-01-30'].map((h) => dias(h))).toEqual([[], [5], [0], [-10], []]);
  });
  it('não cobra a paga nem a que venceu antes do dia do saldo', () => {
    expect(dias('2027-01-18', { ...e, faturasPagas: [{ cartaoId: 'roxo', mes: '2027-01', valor: 100, descontada: true }] })).toEqual([]);
    expect(dias('2027-01-20', { ...e, ajustes: { ...e.ajustes, dataSaldo: '2027-01-20' } })).toEqual([]);
  });
});

describe('quem me deve', () => {
  const e = com([
    compra({ id: '1', pessoa: 'Mãe', parcelas: 3 }), compra({ id: '2', pessoa: 'mae ', valorParcela: 50 }),
    compra({ id: '3', pessoa: 'Zé', prevista: true }), compra({ id: '4' }),
  ], [], { recebimentos: [{ id: 'r', pessoa: 'MÃE', valor: 120, data: '2027-01-02' }] });
  it('junta a mesma pessoa e separa o que já dá para cobrar', () => {
    expect(devedores(e, '2027-01-03')).toMatchObject([{ nome: 'Mãe', total: 350, recebido: 120, falta: 230, agora: 30 }]);
    expect(devedores(e, '2027-01-20')).toMatchObject([{ agora: 130 }]);
  });
  it('o que ela pagou entra na previsão depois do dia do saldo', () => {
    expect(projetar(e).find((x) => x.descricao === 'MÃE pagou')).toMatchObject({ data: '2027-01-02', valor: 120 });
    expect(projetar({ ...e, ajustes: { ...e.ajustes, dataSaldo: '2027-01-02' } }).some((x) => x.descricao === 'MÃE pagou')).toBe(false);
  });
});
