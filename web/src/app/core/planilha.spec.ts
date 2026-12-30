import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { lerDia, lerMes, lerPlanilha, numero, saldoAtual } from './planilha';
import { Aba, Celula, lerCsv, lerXlsx, pareceXlsx } from './xlsx';

const HOJE = '2026-12-30';
/** Aba no formato "um mês por aba": contas do salário, do vale, saldos e o que vai entrar. */
const mes = (nome: string, resto: { contas?: Celula[][]; total?: number } = {}): Aba => ({
  nome, linhas: [
    [],
    ['DESPESAS SALÁRIO', null, null, null, 'DESPESAS VALE', null, null, null, 'SALDOS', null, null, 'PROVISÃO RECEBIMENTO'],
    [],
    ['DESPESAS', 'VALOR', 'PAGO', null, 'DESPESAS', 'VALOR', 'PAGO', null, 'Ana', 1000.5, null, 'Ana Salário', 3000],
    ['Aluguel ', 1200, false, null, 'Condomínio', 350, true, null, 'Beto', 200, null, 'Beto Vale'],
    ...(resto.contas ?? [['Luz', null, false], ['Internet', 99.9, true]]),
    [null, null, false],
    ['TOTAL', resto.total ?? 1299.9, 'PARCIAL', null, 'TOTAL', 350, null, null, 'TOTAL', 1200.5, null, 'TOTAL', 3000],
    ['PAGO', null, 99.9],
    ['FALTA', null, 1200],
  ],
});

describe('planilha com um mês por aba', () => {
  it('separa salário, vale, saldo e o que entra', () => {
    const l = lerPlanilha([mes('Janeiro27')], HOJE);
    expect(l.contas).toEqual([
      { nome: 'Aluguel', valor: 1200, mes: '2027-01', origem: 'salario', paga: false, dia: null },
      { nome: 'Internet', valor: 99.9, mes: '2027-01', origem: 'salario', paga: true, dia: null },
      { nome: 'Condomínio', valor: 350, mes: '2027-01', origem: 'vale', paga: true, dia: null },
    ]);
    expect(l.saldos).toEqual([{ mes: '2027-01', valor: 1200.5, nomes: ['Ana', 'Beto'] }]);
    expect(l.rendas).toEqual([{ nome: 'Ana Salário', valor: 3000, mes: '2027-01', data: null, mensal: false }]);
    expect([l.semValor, l.avisos, l.fora]).toEqual([1, [], []]);
  });
  it('avisa quando o total não soma as linhas', () => {
    expect(lerPlanilha([mes('Janeiro27', { total: 1200 })], HOJE).avisos[0]).toMatch(/Janeiro27, DESPESAS SALÁRIO: o total da planilha é R\$\s1\.200,00, mas as linhas somam R\$\s1\.299,90/);
  });
  it('corrige o ano quando a sequência das abas mostra o certo', () => {
    const l = lerPlanilha([mes('Novembro26'), mes('Dezembro26'), mes('Janeiro26')], HOJE);
    expect([...new Set(l.contas.map((c) => c.mes))]).toEqual(['2026-11', '2026-12', '2027-01']);
    expect(l.avisos).toEqual([expect.stringContaining('Janeiro26 (2027)')]);
  });
  it('usa o saldo de agora, não o de um mês distante', () => {
    const l = lerPlanilha([mes('Dezembro26'), mes('Janeiro27'), mes('Junho27')], HOJE);
    expect(saldoAtual(l, HOJE)?.mes).toBe('2027-01');
  });
  it('lista com data numa aba com nome de pessoa vira compra dela', () => {
    const l = lerPlanilha([{ nome: 'Carla', linhas: [['JANEIRO'], [], ['DATA', 'VALOR', 'MOTIVO'], ['2026-12-09', 32.99, 'Lanche'], [], ['Total', 32.99]] }], HOJE);
    expect(l.compras).toEqual([{ nome: 'Lanche', valor: 32.99, parcelas: 1, data: '2026-12-09', cartao: '', categoria: '', pessoa: 'Carla', aba: 'Carla' }]);
  });
  it('"Saldo" seguido de valor não é bloco de saldos; aba estranha é avisada', () => {
    const l = lerPlanilha([{ nome: 'Obra', linhas: [['Entrada', 100], ['SALDO', 500], ['Multa', 30]] }], HOJE);
    expect([l.saldos, l.fora]).toEqual([[], ['Obra']]);
  });
});

describe('tabela com uma linha por lançamento', () => {
  it('CSV de compras, com aspas e parcelas', () => {
    const l = lerPlanilha(lerCsv('Compra;Valor da parcela;Parcelas;Cartão;Data;Categoria;Quem vai pagar\n"Tênis; azul";"1.100,50";3;Azul;05/01/2027;Roupas;Mãe\nPão;8;;Azul;06/01/27;;'), HOJE);
    expect(l.compras).toEqual([
      expect.objectContaining({ nome: 'Tênis; azul', valor: 1100.5, parcelas: 3, cartao: 'Azul', data: '2027-01-05', pessoa: 'Mãe' }),
      expect.objectContaining({ nome: 'Pão', valor: 8, parcelas: 1, data: '2027-01-06', pessoa: '' }),
    ]);
  });
  it('contas e rendas do modelo', () => {
    const l = lerPlanilha([
      { nome: 'Contas', linhas: [['Mês', 'Conta', 'Valor', 'Vencimento', 'Pago'], ['01/2027', 'Luz', 180.5, 15, 'Não'], ['02/2027', 'Luz', 170, 15, 'Sim']] },
      { nome: 'Rendas', linhas: [['Renda', 'Valor', 'Data', 'Todo mês'], ['Auxílio', 150, '2027-01-20', 'Sim']] },
    ], HOJE);
    expect(l.contas.map((c) => [c.mes, c.dia, c.paga])).toEqual([['2027-01', 15, false], ['2027-02', 15, true]]);
    expect(l.rendas).toEqual([{ nome: 'Auxílio', valor: 150, mes: '2027-01', data: '2027-01-20', mensal: true }]);
  });
});

describe('valores, datas e meses', () => {
  it('lê número escrito de vários jeitos', () => {
    expect(['R$ 1.234,56', '1,234.56', '1.500', '12.5', '-R$ 3,00', 'dez', ''].map(numero)).toEqual([1234.56, 1234.56, 1500, 12.5, -3, null, null]);
  });
  it('recusa data que não existe', () => {
    expect(['31/12/26', '2027-02-30', '31/02/2027', '5/1/2027'].map(lerDia)).toEqual(['2026-12-31', null, null, '2027-01-05']);
  });
  it('lê o mês no nome da aba', () => {
    expect(['Março27', 'fev/2027', '03/2027', 'Maio', 'Carla', '13/2027'].map(lerMes)).toEqual([{ mes: 3, ano: 2027 }, { mes: 2, ano: 2027 }, { mes: 3, ano: 2027 }, { mes: 5, ano: null }, null, null]);
  });
});

describe('arquivo xlsx', () => {
  const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const arquivo = () => zipSync(Object.fromEntries(Object.entries({
    'xl/workbook.xml': `<workbook ${NS}><sheets><sheet name="Oculta" sheetId="2" state="hidden" r:id="rId2"/><sheet name="Jan &amp; Cia" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>',
    'xl/sharedStrings.xml': `<sst ${NS}><si><r><t>Alu</t></r><r><t>guel</t></r><rPh><t>x</t></rPh></si></sst>`,
    'xl/styles.xml': `<styleSheet ${NS}><numFmts><numFmt numFmtId="170" formatCode="dd/mm"/><numFmt numFmtId="171" formatCode="&quot;dia&quot; 0.00"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="170"/><xf numFmtId="171"/></cellXfs></styleSheet>`,
    'xl/worksheets/sheet1.xml': `<worksheet ${NS}><sheetData><row r="2"><c r="B2" t="s"><v>0</v></c><c r="D2"><f>1+1</f><v>2.5</v></c><c r="AA2" t="b"><v>1</v></c></row><row r="3"><c r="A3" s="1"><v>46387</v></c><c r="B3" s="2"><v>46387.5</v></c><c r="C3" s="3"><v>7</v></c><c r="D3" t="e"><v>#REF!</v></c><c r="E3" t="inlineStr"><is><t>oi</t></is></c></row></sheetData></worksheet>`,
    'xl/worksheets/sheet2.xml': `<worksheet ${NS}><sheetData/></worksheet>`,
  }).map(([n, t]) => [n, strToU8(t)]))).slice().buffer as ArrayBuffer;
  it('lê texto, fórmula, marcação e data; pula aba escondida e erro', () => {
    expect(pareceXlsx(arquivo())).toBe(true);
    const [aba, ...resto] = lerXlsx(arquivo());
    expect([aba.nome, resto.length, aba.linhas[0]]).toEqual(['Jan & Cia', 0, []]);
    expect([aba.linhas[1][1], aba.linhas[1][3], aba.linhas[1][26]]).toEqual(['Aluguel', 2.5, true]);
    expect(aba.linhas[2]).toEqual(['2026-12-31', '2026-12-31', 7, null, 'oi']);
  });
  it('explica quando o arquivo está quebrado', () => {
    expect(() => lerXlsx(new Uint8Array([0x50, 0x4b, 3, 4, 0]).buffer)).toThrow('Não consegui abrir a planilha');
  });
});
