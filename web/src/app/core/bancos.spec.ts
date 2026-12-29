import { describe, expect, it } from 'vitest';
import { CartaoDoBanco, CobrancaDoBanco, cartaoDoApp, faturaDoBanco } from './bancos';
import { DADOS_EXEMPLO as D } from './dados-exemplo';
import { Cartao, Estado } from './modelos';
import { revisar } from './ofx';

const neon: Cartao = { id: 'neon', nome: 'Neon', limite: 3000, diaFechamento: 31, diaVencimento: 5, cor: '#22b8f0' };
let n = 0;
const cobrar = (nome: string, valor: number, data: string, x: Partial<CobrancaDoBanco> = {}): CobrancaDoBanco => ({
  id: `t${++n}`, nome, valor, data, dataCompra: null, tipo: 'compra', parcela: null, parcelas: null, faturaId: null, previsao: null, aberta: false, ...x,
});
const banco = (cobrancas: CobrancaDoBanco[], faturas: CartaoDoBanco['faturas'] = []): CartaoDoBanco =>
  ({ id: 'b', nome: 'Neon Visa', final: '1033', atualizado: null, faturas, cobrancas });
const nomes = (b: CartaoDoBanco, mes = '2027-01') => faturaDoBanco(b, neon, mes).itens.map((i) => i.nome);

describe('fatura pelo Open Finance', () => {
  it('sem previsão, usa a data e os dias do cartão', () => {
    const b = banco([cobrar('Padaria', 5, '2026-12-01'), cobrar('Mercado', 6, '2027-01-01'), cobrar('Livro', 7, '2026-11-30')]);
    expect([nomes(b), nomes(b, '2027-02')]).toEqual([['Padaria'], ['Mercado']]);
  });
  it('aprende se a previsão é do fechamento ou do vencimento', () => {
    const antiga = (previsao: string) => cobrar('Antiga', 1, '2026-11-10', { faturaId: 'f', previsao });
    const f = [{ id: 'f', vencimento: '2026-12-05', total: 1 }];
    const nova = (previsao: string) => cobrar('Nova', 2, '2026-12-10', { previsao });
    expect(nomes(banco([antiga('2026-11'), nova('2026-12')], f))).toEqual(['Nova']); // mês do fechamento
    expect(nomes(banco([antiga('2026-12'), nova('2027-01')], f))).toEqual(['Nova']); // mês do vencimento
    expect(nomes(banco([nova('2026-12')]))).toEqual(['Nova']); // sem fatura fechada, calcula
  });
  it('fatura fechada traz o total oficial e confere a soma', () => {
    const f = [{ id: 'f', vencimento: '2027-01-05', total: 30 }];
    expect(faturaDoBanco(banco([cobrar('A', 30, '2026-12-10', { faturaId: 'f' })], f), neon, '2027-01')).toMatchObject({ oficial: true, total: 30, fecha: true });
    expect(faturaDoBanco(banco([cobrar('A', 20, '2026-12-10', { faturaId: 'f' })], f), neon, '2027-01')).toMatchObject({ oficial: true, total: 30, fecha: false });
    expect(faturaDoBanco(banco([cobrar('A', 20, '2026-12-10')]), neon, '2027-01')).toMatchObject({ oficial: false, total: 20, fecha: true });
  });
  it('acha a parcela pelo campo, pelo nome ou pela data da compra', () => {
    const b = banco([
      cobrar('Loja A', 10, '2026-12-10', { parcela: 2, parcelas: 6, dataCompra: '2026-11-04' }),
      cobrar('YOUCOM ESPLANADA BR 1/5', 123.92, '2026-12-20'),
      cobrar('Loja C', 20.11, '2026-12-14', { parcelas: 5, dataCompra: '2026-09-14' }),
    ]);
    expect(faturaDoBanco(b, neon, '2027-01').itens.map((i) => [i.nome, i.parcela, i.parcelas]))
      .toEqual([['Loja A', 2, 6], ['Youcom Esplanada', 1, 5], ['Loja C', 4, 5]]);
  });
  // Formatos vistos em dezembro de 2026.
  const dezembro = [{ id: 'f', vencimento: '2026-12-05', total: 1 }];
  const fechada = cobrar('Fechada', 1, '2026-11-23', { faturaId: 'f' });
  it('cobrança aberta vai para a próxima fatura, mesmo com data de antes do fechamento', () => {
    const picpay = { ...neon, diaFechamento: 29 };
    const b = banco([fechada, cobrar('CITTA', 10.4, '2026-11-26', { aberta: true })], dezembro);
    expect(faturaDoBanco(b, picpay, '2027-01').itens.map((i) => i.nome)).toEqual(['Citta']);
    expect(faturaDoBanco(b, picpay, '2026-12').itens.map((i) => i.nome)).toEqual(['Fechada']);
  });
  it('ignora as parcelas futuras do PicPay, que vêm sem número e com a data antiga', () => {
    const futura = () => cobrar('AIRBNB * HMJZR', 29.66, '2026-11-01', { aberta: true });
    const b = banco([fechada, futura(), futura(), cobrar('AIRBNB * HMJZRPARC02/06', 29.66, '2026-12-02', { aberta: true })], dezembro);
    expect(faturaDoBanco(b, neon, '2027-01').itens.map((i) => [i.parcela, i.parcelas])).toEqual([[2, 6]]);
  });
  it('parcela com a data da compra (Neon) ou com a do mês (Nubank)', () => {
    const b = banco([fechada, cobrar('TIKTOK SHOP *TIK 4/5', 20.11, '2026-09-14', { aberta: true })], dezembro);
    expect(faturaDoBanco(b, neon, '2027-01').itens).toMatchObject([{ parcela: 4, parcelas: 5 }]);
    const nubank = { ...neon, diaFechamento: 12, diaVencimento: 19 };
    const airbnb = (n: number, data: string) => cobrar(`Airbnb ${n}/6`, 239.16, data, { aberta: true, dataCompra: '2026-12-12' });
    const c = banco([fechada, airbnb(1, '2026-12-12'), airbnb(2, '2027-01-14')], dezembro);
    expect(['2027-01', '2027-02'].map((m) => faturaDoBanco(c, nubank, m).itens.map((i) => i.parcela))).toEqual([[1], [2]]);
  });
  it('junta o IOF da compra parcelada com juros', () => {
    const b = banco([cobrar('FIN AMAZON BR PARC03/06', 105.91, '2026-12-27'), cobrar('IOF DIARIO PARCELADO', 0.55, '2026-12-27'), cobrar('Citta', 10.4, '2026-12-27')]);
    expect(faturaDoBanco(b, neon, '2027-01').itens.map((i) => i.valor)).toEqual([106.46, 10.4]);
  });
  it('junta o IOF, ignora o pagamento e separa o estorno', () => {
    const f = faturaDoBanco(banco([
      cobrar('Anthropic', 114.4, '2026-12-18'), cobrar('IOF de compra internacional', 4, '2026-12-19'),
      cobrar('Pagamento', 90, '2026-12-05', { tipo: 'pagamento' }), cobrar('Estorno Uber', 10.94, '2026-12-07', { tipo: 'credito' }),
    ]), neon, '2027-01');
    expect(f.itens.map((i) => i.valor)).toEqual([118.4]);
    expect(f).toMatchObject({ creditos: [{ valor: 10.94 }], total: 107.46 });
  });
  it('na revisão, a parcela do meio entra com a data da compra', () => {
    const e: Estado = { ...D, cartoes: [neon], compras: [], assinaturas: [] };
    const f = faturaDoBanco(banco([cobrar('Loja A', 10, '2026-12-10', { parcela: 2, parcelas: 6, dataCompra: '2026-11-04' })]), neon, '2027-01');
    const { novas } = revisar(f, e, neon);
    expect(novas).toMatchObject([{ dataCompra: '2026-11-04', primeiraFatura: '2026-12', parcelas: 6 }]);
    expect(revisar(f, { ...e, compras: novas }, neon)).toMatchObject({ novas: [], certas: 1 });
  });
  it('acha o cartão pelo nome do banco', () => {
    expect(cartaoDoApp(banco([]), { ...D, cartoes: [...D.cartoes, neon] }, '2026-12-28').id).toBe('neon');
    // "gold" não ajuda: decide pelas compras em comum.
    const b = { ...banco([cobrar('Tênis', 120.5, '2026-12-10', { parcela: 1, parcelas: 3 })]), nome: 'gold' };
    expect(cartaoDoApp(b, D, '2026-12-28').id).toBe('azul');
  });
});
