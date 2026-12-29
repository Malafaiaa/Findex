import { describe, expect, it } from 'vitest';
import { conferirFatura, repetidas } from './conferir';
import { DADOS_EXEMPLO as D } from './dados-exemplo';
import { Compra, Estado } from './modelos';
import { parecidos } from './nomes';
import { cartaoDoOfx, lerOfx, nomeLimpo, revisar, textoDoArquivo } from './ofx';

const linha = (data: string, valor: string, memo: string, id = memo) =>
  `<STMTTRN><TRNTYPE>X</TRNTYPE><DTPOSTED>${data}000000[-3:BRT]</DTPOSTED><TRNAMT>${valor}</TRNAMT><FITID>${id}</FITID><MEMO>${memo}</MEMO></STMTTRN>`;
const ofx = (total: string, ...linhas: string[]) =>
  `OFXHEADER:100\n<OFX><CREDITCARDMSGSRSV1><BANKTRANLIST><DTEND>20270112000000[-3:BRT]</DTEND>${linhas.join('\n')}</BANKTRANLIST><LEDGERBAL><BALAMT>${total}</BALAMT></LEDGERBAL></CREDITCARDMSGSRSV1></OFX>`;

const roxo = D.cartoes[0];
const base: Compra = {
  id: 'x', descricao: 'Padaria', cartaoId: 'roxo', valorParcela: 20, parcelas: 1, dataCompra: '2026-12-20',
  primeiraFatura: '2027-01', categoria: 'Alimentação', prevista: false, ativa: true,
};
const com = (...compras: Partial<Compra>[]): Estado => ({ ...D, compras: compras.map((c, i) => ({ ...base, id: `x${i}`, ...c })), assinaturas: [] });

describe('ler o OFX', () => {
  it('soma o IOF, lê a parcela e ignora o pagamento', () => {
    const f = lerOfx(ofx('-168.40',
      linha('20261219', '-4.00', 'IOF de compra internacional', 'a1'), linha('20261219', '-114.40', 'Anthropic* Claude Sub', 'a1'),
      linha('20261217', '761.63', 'Pagamento recebido'), linha('20261212', '-50.00', 'Loja X - Parcela 2/3')));
    expect(f).toMatchObject({ fim: '2027-01-12', total: 168.4, fecha: true, creditos: [] });
    expect(f.itens.map((i) => [i.nome, i.valor, i.parcela, i.parcelas])).toEqual([['Anthropic Claude Sub', 118.4, 1, 1], ['Loja X', 50, 2, 3]]);
  });
  it('aceita campos sem fechamento e avisa quando a soma não fecha', () => {
    const texto = ofx('-30.00', linha('20261219', '-20.00', 'Padaria')).replace(/<\/(DTPOSTED|TRNAMT|FITID|MEMO|DTEND|BALAMT)>/g, '\n');
    expect(lerOfx(texto)).toMatchObject({ fecha: false, itens: [{ nome: 'Padaria', valor: 20 }] });
  });
  it('separa estornos', () => {
    const f = lerOfx(ofx('-15.00', linha('20261219', '-20.00', 'Padaria'), linha('20261220', '5.00', 'Estorno')));
    expect(f).toMatchObject({ fecha: true, creditos: [{ nome: 'Estorno', valor: 5 }] });
  });
  it('mantém duas cobranças iguais com o mesmo código', () => {
    const f = lerOfx(ofx('-10.00', linha('20261219', '-5.00', 'Ônibus', 'i'), linha('20261219', '-5.00', 'Ônibus', 'i')));
    expect(new Set(f.itens.map((i) => i.id)).size).toBe(2);
  });
  it('explica o que está errado', () => {
    expect(() => lerOfx('nada')).toThrow('não é um OFX');
    expect(() => lerOfx('<OFX><BANKMSGSRSV1></OFX>')).toThrow('extrato da conta');
    expect(() => lerOfx(ofx('-1.00', linha('20261219', 'abc', 'Padaria')))).toThrow('Padaria');
    expect(() => lerOfx(ofx('0.00'))).toThrow('nenhuma compra');
  });
  it('lê acento em UTF-8 e em Windows-1252', () => {
    expect(textoDoArquivo(new TextEncoder().encode('Pão').buffer as ArrayBuffer)).toBe('Pão');
    expect(textoDoArquivo(new Uint8Array([0x50, 0xe3, 0x6f]).buffer)).toBe('Pão');
  });
  it('limpa e compara nomes', () => {
    expect(['Mp *Almeiddasushi', 'Airbnb * Hmd3weqfbs', 'Nuuvem *Nuuvem', 'Google Google*One 05m'].map(nomeLimpo))
      .toEqual(['Almeiddasushi', 'Airbnb', 'Nuuvem', 'Google One 05m']);
    expect(parecidos('Raia3083', 'Droga Raia')).toBe(true);
    expect(parecidos('Mercadolivre Rarastee', 'Mercado Livre (Lojadejav)')).toBe(false);
  });
});

describe('revisar a fatura', () => {
  const rever = (e: Estado, ...linhas: string[]) => revisar(lerOfx(ofx('-1.00', ...linhas)), e, roxo);

  it('acha o que falta e copia a categoria de uma compra parecida', () => {
    const r = rever(com({ primeiraFatura: '2026-11', dataCompra: '2026-11-01' }), linha('20261220', '-33.00', 'Padaria'));
    expect(r.novas).toMatchObject([{ descricao: 'Padaria', valorParcela: 33, primeiraFatura: '2027-01', dataCompra: '2026-12-20', categoria: 'Alimentação' }]);
  });
  it('parcela do meio volta para a 1ª fatura e fica sem data', () => {
    expect(rever(com(), linha('20261212', '-10.00', 'Loja X - Parcela 3/5')).novas)
      .toMatchObject([{ parcelas: 5, primeiraFatura: '2026-11', dataCompra: null }]);
  });
  it('aceita centavos de diferença', () => {
    expect(rever(com({ valorParcela: 20.03 }), linha('20261220', '-20.00', 'Padaria'))).toMatchObject({ certas: 1, novas: [], correcoes: [] });
  });
  it('corrige compra lançada na fatura errada', () => {
    const r = rever(com({ primeiraFatura: '2026-12' }), linha('20261221', '-20.00', 'Padaria'));
    expect(r.novas).toEqual([]);
    expect(r.correcoes[0].compra).toMatchObject({ id: 'x0', primeiraFatura: '2027-01' });
  });
  it('corrige o número da parcela', () => {
    const r = rever(com({ parcelas: 6, primeiraFatura: '2026-12' }), linha('20261214', '-20.00', 'Padaria - Parcela 1/6'));
    expect(r.correcoes).toMatchObject([{ motivo: 'É a parcela 1 de 6 nesta fatura', compra: { primeiraFatura: '2027-01' } }]);
  });
  it('corrige parcelada que foi lançada à vista', () => {
    const r = rever(com({}), linha('20261221', '-20.00', 'Padaria - Parcela 1/3'));
    expect(r).toMatchObject({ novas: [], sobram: [], correcoes: [{ compra: { id: 'x0', parcelas: 3, primeiraFatura: '2027-01' } }] });
  });
  it('não confunde a compra do mês passado com a deste', () => {
    const r = rever(com({ primeiraFatura: '2026-12', dataCompra: '2026-11-20' }), linha('20261220', '-20.00', 'Padaria'));
    expect([r.novas.length, r.correcoes.length]).toEqual([1, 0]);
  });
  it('reconhece assinatura e mostra o preço novo', () => {
    const e = { ...com(), assinaturas: [{ id: 'a', nome: 'Seguro do celular', cartaoId: 'roxo', valor: 56, diaCobranca: 12 }] };
    expect(rever(e, linha('20261212', '-56.00', 'Nu Seguro Celular'))).toMatchObject({ certas: 1, novas: [] });
    expect(rever(e, linha('20261212', '-55.14', 'Nu Seguro Celular')).correcoes).toMatchObject([{ assinatura: { valor: 55.14 } }]);
  });
  it('aponta a repetida que sobrou', () => {
    const r = rever(com({}, {}, { descricao: 'Livro', valorParcela: 9 }), linha('20261220', '-20.00', 'Padaria'));
    expect(r.sobram.map((s) => [s.nome, s.repetida])).toEqual([['Padaria', true], ['Livro', false]]);
  });
  it('carregar o mesmo arquivo de novo não traz nada', () => {
    const linhas = [linha('20261220', '-20.00', 'Padaria'), linha('20261212', '-10.00', 'Loja X - Parcela 3/5')];
    const novas = rever(com(), ...linhas).novas;
    expect(rever({ ...com(), compras: novas }, ...linhas)).toMatchObject({ novas: [], correcoes: [], certas: 2, sobram: [] });
  });
  it('escolhe o cartão com mais compras reconhecidas', () => {
    const f = lerOfx(ofx('-20.00', linha('20261220', '-20.00', 'Padaria')));
    expect(cartaoDoOfx(f, com({ cartaoId: 'azul' })).id).toBe('azul');
  });
});

describe('conferir com o banco', () => {
  const e = com({ valorParcela: 70, descricao: 'Academia' }, {}, { prevista: true, valorParcela: 500 });
  it.each([[90, 'bate', 0], [90.04, 'arredondamento', -0.04], [148.53, 'falta', -58.53], [20, 'sobra', 70]])(
    'total %d: %s', (total, situacao, diferenca) => {
      expect(conferirFatura(e, 'roxo', '2027-01', total)).toMatchObject({ situacao, diferenca });
    });
  it('diz qual item tem o valor que sobra', () => {
    expect(conferirFatura(e, 'roxo', '2027-01', 20).suspeitos).toEqual(['Academia']);
  });
});

describe('compra repetida', () => {
  it('avisa em qualquer cartão, menos da própria compra', () => {
    const lista = com({}, { cartaoId: 'azul' }).compras;
    expect(repetidas(lista, { ...base, descricao: ' padaria ' }).length).toBe(2);
    expect(repetidas(lista, base, 'x0').map((c) => c.id)).toEqual(['x1']);
    expect(repetidas(lista, { ...base, dataCompra: '2026-12-21' })).toEqual([]);
    expect(repetidas(lista, { ...base, dataCompra: null })).toEqual([]);
  });
});
