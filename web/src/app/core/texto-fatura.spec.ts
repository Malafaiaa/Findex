import { describe, expect, it } from 'vitest';
import { DADOS_EXEMPLO as D } from './dados-exemplo';
import { revisar } from './ofx';
import { lerTextoDeFatura } from './texto-fatura';

const HOJE = '2026-12-29';
const ler = (t: string) => lerTextoDeFatura(t, HOJE);
const resumo = (t: string) => ler(t).itens.map((i) => [i.nome, i.valor, i.compra, i.parcela, i.parcelas]);

describe('ler o texto da fatura', () => {
  it('uma compra por linha', () => {
    expect(resumo('28/12 Padaria do Zé R$ 12,50\n27/12/2026 LOJA X 2/6 1.104,26\n05/01/2026 - Curso - 30,00')).toEqual([
      ['Padaria do Zé', 12.5, '2026-12-28', 1, 1], ['LOJA X', 1104.26, '2026-12-27', 2, 6], ['Curso', 30, '2026-01-05', 1, 1],
    ]);
  });
  it('PDF com mês por extenso, cartão mascarado e resumo no meio', () => {
    const f = ler(`Olá, Fulano. Esta é a sua fatura
Data de vencimento: 19 JAN 2027
Total a pagar R$ 62,50
Limite total do cartão R$ 2.950,00
Pagamento mínimo R$ 10,00
TRANSAÇÕES DE 12 DEZ A 12 JAN
17 DEZ Pagamento em 17 DEZ −R$ 761,63
20 DEZ •••• 1234 Uber *Trip R$ 22,50
21 DEZ •••• 1234 Mp *Almeiddasushi - Parcela 1/3 R$ 40,00
Página 3 de 5`);
    expect(f).toMatchObject({ mesLido: '2027-01', total: 62.5, oficial: true, fecha: true, creditos: [] });
    expect(f.itens.map((i) => [i.nome, i.valor, i.parcela, i.parcelas])).toEqual([['Uber Trip', 22.5, 1, 1], ['Almeiddasushi', 40, 1, 3]]);
  });
  it('lista do app: título com a data, depois nome e valor', () => {
    expect(resumo('Hoje\nPadaria\nR$ 8,00\nUber\nCartão virtual\nR$ 10,96\n27 de dezembro\nFarmácia\nR$ 30,00\nParcela 2 de 4')).toEqual([
      ['Padaria', 8, '2026-12-29', 1, 1], ['Uber', 10.96, '2026-12-29', 1, 1], ['Farmácia', 30, '2026-12-27', 2, 4],
    ]);
  });
  it('lista do app: nome, valor e só depois a data', () => {
    expect(resumo('Padaria\nR$ 8,00\n28/12/2026\nUber\nR$ 10,96\n26/12/2026')).toEqual([
      ['Padaria', 8, '2026-12-28', 1, 1], ['Uber', 10.96, '2026-12-26', 1, 1],
    ]);
  });
  it('duas colunas na mesma linha do PDF', () => {
    expect(resumo('02/12 Loja A 10,00 03/12 Loja B 20,00').map((x) => x.slice(0, 3))).toEqual([['Loja A', 10, '2026-12-02'], ['Loja B', 20, '2026-12-03']]);
  });
  it('separa estorno, também quando toda compra vem com menos', () => {
    expect(ler('20/12 Loja 50,00\n21/12 Estorno Loja -20,00')).toMatchObject({ total: 30, itens: [{ valor: 50 }], creditos: [{ valor: 20, data: '2026-12-21' }] });
    expect(ler('20/12 Loja -50,00\n21/12 Bar -10,00\n21/12 Loja 20,00')).toMatchObject({ total: 40, itens: [{ valor: 50 }, { valor: 10 }], creditos: [{ valor: 20 }] });
  });
  it('avisa quando a soma não bate com o total do texto', () => {
    expect(ler('Total da fatura\nR$ 100,00\n20/12 Loja 50,00')).toMatchObject({ total: 100, oficial: true, fecha: false });
    expect(ler('20/12 Loja 50,00')).toMatchObject({ oficial: false, fecha: true });
  });
  it('mantém duas iguais e gera o mesmo id para o mesmo texto', () => {
    const t = '20/12 Ônibus 5,00\n20/12 Ônibus 5,00';
    expect(new Set(ler(t).itens.map((i) => i.id)).size).toBe(2);
    expect(ler(t).itens).toEqual(ler(t).itens);
  });
  it('explica quando não acha nada', () => {
    expect(() => ler('bom dia')).toThrow('Não achei nenhuma compra');
    expect(() => ler('Total da fatura R$ 10,00')).toThrow('Não achei nenhuma compra');
  });
  it('colar de novo não duplica', () => {
    const f = { ...ler('20/12 Loja X 2/6 104,26\n21/12 Padaria 8,00\n22/12 Estorno Bar -5,00'), mes: '2027-01' };
    const e = { ...D, compras: [], assinaturas: [] };
    const { novas } = revisar(f, e, D.cartoes[0]);
    expect(novas).toHaveLength(3);
    expect(novas[0]).toMatchObject({ parcelas: 6, primeiraFatura: '2026-12' });
    expect(revisar(f, { ...e, compras: novas }, D.cartoes[0])).toMatchObject({ novas: [], correcoes: [], sobram: [], certas: 3 });
  });
});
