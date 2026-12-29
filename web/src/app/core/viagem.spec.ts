import { describe, expect, it } from 'vitest';
import { Compra, Viagem } from './modelos';
import { contarDias, resumirViagem, viagemPrincipal } from './viagem';

const V: Viagem = { id: 'v', nome: 'Praia', inicio: '2027-01-08', fim: '2027-01-13', orcamento: 600, vale: 200, gastos: [], fora: [] };
const compra = (id: string, dataCompra: string, valorParcela: number, resto: Partial<Compra> = {}): Compra => ({
  id, descricao: id, cartaoId: 'azul', valorParcela, parcelas: 1, dataCompra, primeiraFatura: '2027-02', categoria: 'Outros', prevista: false, ativa: true, ...resto,
});

describe('viagem', () => {
  it('antes: divide o orçamento pelos dias', () => {
    expect(contarDias('2027-01-08', '2027-01-13')).toBe(6);
    expect(resumirViagem(V, [], '2026-12-29')).toMatchObject({ fase: 'antes', dias: 10, porDia: 100, resta: 600 });
  });
  it('conta só o que foi comprado nesses dias, com a parcelada inteira', () => {
    const compras = [
      compra('antes', '2027-01-07', 999), compra('depois', '2027-01-14', 999), compra('prevista', '2027-01-09', 999, { prevista: true }),
      compra('tirada', '2027-01-09', 999), compra('presente', '2027-01-08', 50, { parcelas: 3 }), compra('uber', '2027-01-13', 20.5),
    ];
    expect(resumirViagem({ ...V, fora: ['tirada'] }, compras, '2027-01-14')).toMatchObject({ fase: 'depois', gasto: 170.5, resta: 429.5, dias: 0 });
  });
  it('durante: o ritmo de hoje não muda conforme gasta hoje', () => {
    const ontem = compra('a', '2027-01-08', 200);
    expect(resumirViagem(V, [ontem], '2027-01-09')).toMatchObject({ dias: 5, porDia: 80, restaHoje: 80 });
    expect(resumirViagem(V, [ontem, compra('b', '2027-01-09', 100)], '2027-01-09')).toMatchObject({ porDia: 80, gastoHoje: 100, restaHoje: -20, depoisDeHoje: 75 });
  });
  it('no último dia sobra o que sobrou, e estourado não vira valor por dia', () => {
    expect(resumirViagem(V, [compra('a', '2027-01-08', 500)], '2027-01-13')).toMatchObject({ dias: 1, restaHoje: 100, depoisDeHoje: null });
    expect(resumirViagem(V, [compra('a', '2027-01-08', 700)], '2027-01-09')).toMatchObject({ porDia: 0, resta: -100, restaHoje: 0 });
  });
  it('vale não gasta o orçamento; Pix gasta', () => {
    const gastos = [{ id: '1', descricao: 'Almoço', valor: 60, data: '2027-01-08', vale: true }, { id: '2', descricao: 'Feira', valor: 30, data: '2027-01-08', vale: false }];
    expect(resumirViagem({ ...V, gastos }, [], '2027-01-08')).toMatchObject({ gasto: 30, valeGasto: 60, valeResta: 140 });
  });
  it('escolhe a de agora ou a próxima', () => {
    const outra = { ...V, id: 'x', inicio: '2027-03-01', fim: '2027-03-02' };
    expect(viagemPrincipal([outra, V], '2027-01-13')?.id).toBe('v');
    expect(viagemPrincipal([outra, V], '2027-01-14')?.id).toBe('x');
    expect(viagemPrincipal([outra, V], '2027-04-01')?.id).toBe('x');
    expect(viagemPrincipal([], '2027-04-01')).toBeNull();
  });
});
