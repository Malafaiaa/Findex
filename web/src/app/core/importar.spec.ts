import { describe, expect, it } from 'vitest';
import { DADOS_EXEMPLO as D } from './dados-exemplo';
import { lerImportacao } from './importar';

const arquivo = (compras: object[], extra = {}) => JSON.stringify({ ...extra, compras });
const onibus = { descricao: 'Ônibus', cartao: 'banco azul', data: '2027-01-10', valorParcela: 5.5, categoria: 'transporte' };

describe('importar compras', () => {
  it('acha o cartão pelo nome e calcula a fatura', () => {
    const [c] = lerImportacao(arquivo([onibus]), D).novas;
    expect(c).toMatchObject({ cartaoId: 'azul', primeiraFatura: '2027-02', parcelas: 1, categoria: 'Transporte', dataCompra: '2027-01-10' });
  });
  it('mantém duas compras iguais, mas não duplica ao carregar de novo', () => {
    const texto = arquivo([onibus, onibus]);
    const { novas } = lerImportacao(texto, D);
    expect(new Set(novas.map((c) => c.id)).size).toBe(2);
    const outra = lerImportacao(texto, { ...D, compras: [...novas, ...D.compras] });
    expect([outra.novas.length, outra.repetidas]).toEqual([0, 2]);
  });
  it('troca o valor resumido e mostra a fatura final', () => {
    const r = lerImportacao(arquivo([{ ...onibus, primeiraFatura: '2027-01' }], { substitui: ['Mercado do mês'] }), D);
    expect(r.saem.map((c) => c.descricao)).toEqual(['Mercado do mês']);
    expect(r.faturas).toEqual([{ cartao: 'Banco Azul', mes: '2027-01', valor: 126 }]); // 5,50 + 120,50 do tênis
  });
  it('explica o que está errado', () => {
    expect(() => lerImportacao('{', D)).toThrow('JSON');
    expect(() => lerImportacao(JSON.stringify(D), D)).toThrow('backup');
    expect(() => lerImportacao(arquivo([{ ...onibus, cartao: 'Xis' }]), D)).toThrow('Compra 1 (Ônibus)');
    expect(() => lerImportacao(arquivo([{ ...onibus, valorParcela: '5,50' }]), D)).toThrow('valorParcela');
    expect(() => lerImportacao(arquivo([{ ...onibus, data: '10/01/2027' }]), D)).toThrow('data');
  });
});
