import { describe, expect, it } from 'vitest';
import { sugerirCategoria } from './categoria-automatica';
import { CATEGORIAS, Compra } from './modelos';

const compra = (descricao: string, categoria: string): Compra => ({
  id: descricao, descricao, categoria, cartaoId: 'x', valorParcela: 1, parcelas: 1, primeiraFatura: '2027-01', prevista: false, ativa: true,
});
const sugerir = (nome: string, compras: Compra[] = [], extra: string[] = []) => sugerirCategoria(nome, compras, [...CATEGORIAS, ...extra]);

describe('categoria automática', () => {
  it('usa palavras conhecidas quando não há histórico', () => {
    expect(['Uber', '99', 'Droga Raia', 'IFOOD', 'Supermercado Freitas', 'Airbnb'].map((n) => sugerir(n)))
      .toEqual(['Transporte', 'Transporte', 'Saúde', 'Alimentação', 'Mercado', 'Hospedagem']);
  });
  it('o que a pessoa já escolheu vale mais, e a mais usada ganha', () => {
    const antes = [compra('Droga Raia', 'Casa'), compra('Raia3083', 'Presente'), compra('Droga Raia 2', 'Presente')];
    expect(sugerir('raia', antes)).toBe('Presente');
  });
  it('só sugere categoria que existe', () => {
    expect(sugerir('Barbearia do Zé')).toBeNull();
    expect(sugerir('Barbearia do Zé', [], ['Beleza'])).toBe('Beleza');
    // "Mercado Livre" não é supermercado.
    expect(sugerir('Mercado Livre', [], ['Compras'])).toBe('Compras');
    expect(sugerir('Diihbarber', [compra('Diihbarber', 'Apagada')])).toBeNull();
  });
  it('sem palpite para nome curto ou desconhecido', () => {
    expect([sugerir(''), sugerir('x'), sugerir('Citta')]).toEqual([null, null, null]);
  });
});
