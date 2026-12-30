import { strFromU8, unzipSync } from 'fflate';
import { textoDoArquivo } from './ofx';

/** Datas chegam como AAAA-MM-DD. */
export type Celula = string | number | boolean | null;
export interface Aba { nome: string; linhas: Celula[][] }

const MAX_LINHAS = 3000;
const MAX_COLUNAS = 60;
const MAX_BYTES = 60 * 1024 * 1024;

export const pareceXlsx = (bytes: ArrayBuffer) => {
  const b = new Uint8Array(bytes.slice(0, 4));
  return b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4;
};
/** Excel antigo (.xls), que tem outro formato. */
export const pareceXls = (bytes: ArrayBuffer) => {
  const b = new Uint8Array(bytes.slice(0, 4));
  return b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0;
};

const filhos = (e: Document | Element, nome: string) => [...e.getElementsByTagNameNS('*', nome)];

/** "BC12" vira 54 (a coluna, contando do zero). */
function coluna(ref: string): number {
  let n = 0;
  for (const c of ref) {
    if (c < 'A' || c > 'Z') break;
    n = n * 26 + c.charCodeAt(0) - 64;
  }
  return n - 1;
}

/** O Excel conta os dias a partir de 30/12/1899 (ou 1904, em arquivos do Mac antigo). */
function dataDoNumero(n: number, base1904: boolean): string {
  return new Date(Date.UTC(1899, 11, 30) + (Math.floor(n) + (base1904 ? 1462 : 0)) * 86_400_000).toISOString().slice(0, 10);
}

/** Lê os valores de um .xlsx. As fórmulas vêm com o último resultado calculado. Abas escondidas ficam de fora. */
export function lerXlsx(bytes: ArrayBuffer): Aba[] {
  let soma = 0;
  let zip: Record<string, Uint8Array>;
  try {
    zip = unzipSync(new Uint8Array(bytes), {
      filter: (f) => {
        if (!/^xl\/(workbook|styles|sharedStrings|worksheets\/[^/]+|_rels\/workbook)\.xml(\.rels)?$/.test(f.name)) return false;
        soma += f.originalSize;
        if (soma > MAX_BYTES) throw new Error('grande');
        return true;
      },
    });
  } catch (e) {
    throw new Error((e as Error).message === 'grande' ? 'A planilha é grande demais.' : 'Não consegui abrir a planilha. Salve de novo como .xlsx.');
  }
  const xml = (nome: string) => (zip[nome] ? new DOMParser().parseFromString(strFromU8(zip[nome]), 'application/xml') : null);
  const livro = xml('xl/workbook.xml');
  if (!livro) throw new Error('Esse arquivo não é uma planilha do Excel.');

  // O texto pode vir em pedaços com formatação. A pronúncia (rPh) não faz parte dele.
  const textos = filhos(xml('xl/sharedStrings.xml') ?? livro, 'si')
    .map((s) => filhos(s, 't').filter((t) => (t.parentNode as Element).localName !== 'rPh').map((t) => t.textContent).join(''));

  const estilos = xml('xl/styles.xml');
  const formatos = new Map(filhos(estilos ?? livro, 'numFmt').map((f) => [Number(f.getAttribute('numFmtId')), f.getAttribute('formatCode') ?? '']));
  const xfs = estilos ? filhos(filhos(estilos, 'cellXfs')[0] ?? estilos, 'xf') : [];
  const ehData = xfs.map((x) => {
    const id = Number(x.getAttribute('numFmtId'));
    const codigo = (formatos.get(id) ?? '').replace(/"[^"]*"|\[[^\]]*]|\\./g, '');
    return (id >= 14 && id <= 17) || id === 22 || /[dy]/i.test(codigo);
  });
  const base1904 = ['1', 'true'].includes(filhos(livro, 'workbookPr')[0]?.getAttribute('date1904') ?? '');
  const destinos = new Map(filhos(xml('xl/_rels/workbook.xml.rels') ?? livro, 'Relationship')
    .map((r) => [r.getAttribute('Id'), (r.getAttribute('Target') ?? '').replace(/^\/?(xl\/)?/, 'xl/')]));

  return filhos(livro, 'sheet').filter((s) => !s.getAttribute('state')?.toLowerCase().includes('hidden')).flatMap((s): Aba[] => {
    const id = [...s.attributes].find((a) => a.localName === 'id' && a.name !== 'id')?.value ?? '';
    const folha = xml(destinos.get(id) ?? '');
    if (!folha) return [];
    const linhas: Celula[][] = [];
    for (const row of filhos(folha, 'row')) {
      const n = Number(row.getAttribute('r') ?? linhas.length + 1) - 1;
      if (n >= MAX_LINHAS) break;
      const linha: Celula[] = [];
      for (const c of filhos(row, 'c')) {
        const col = c.getAttribute('r') ? coluna(c.getAttribute('r')!) : linha.length;
        if (col >= MAX_COLUNAS) continue;
        while (linha.length < col) linha.push(null);
        const tipo = c.getAttribute('t');
        const v = filhos(c, 'v')[0]?.textContent ?? '';
        const valor: Celula = tipo === 'inlineStr' ? filhos(c, 't').map((t) => t.textContent).join('')
          : v === '' || tipo === 'e' ? null
          : tipo === 's' ? textos[Number(v)] ?? null
          : tipo === 'b' ? v === '1'
          : tipo === 'str' ? v
          : tipo === 'd' ? v.slice(0, 10)
          : ehData[Number(c.getAttribute('s'))] ? dataDoNumero(Number(v), base1904) : Number(v);
        linha[col] = valor;
      }
      while (linhas.length < n) linhas.push([]);
      linhas[n] = linha;
    }
    return [{ nome: s.getAttribute('name') ?? '', linhas }];
  });
}

/** CSV com ponto e vírgula, vírgula ou tab, e aspas. */
export function lerCsv(texto: string, nome = 'CSV'): Aba[] {
  const primeira = texto.split(/\r?\n/).find((l) => l.trim()) ?? '';
  const separador = [';', '\t', ','].sort((a, b) => primeira.split(b).length - primeira.split(a).length)[0];
  const linhas: string[][] = [[]];
  let campo = '';
  let aspas = false;
  const fechar = () => { linhas.at(-1)!.push(campo.trim()); campo = ''; };
  const t = texto.replace(/^\uFEFF/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) {
      if (c !== '"') campo += c;
      else if (t[i + 1] === '"') { campo += '"'; i++; }
      else aspas = false;
    } else if (c === '"' && !campo.trim()) { aspas = true; campo = ''; }
    else if (c === separador) fechar();
    else if (c === '\n') { fechar(); linhas.push([]); }
    else if (c !== '\r') campo += c;
  }
  fechar();
  return [{ nome, linhas: linhas.slice(0, MAX_LINHAS).map((l) => l.map((x) => x || null)) }];
}

/** Abre um .xlsx ou .csv. null = o arquivo não é uma planilha. */
export async function abrirPlanilha(arquivo: File): Promise<Aba[] | null> {
  const bytes = await arquivo.arrayBuffer();
  if (pareceXls(bytes)) throw new Error('Esse é o formato antigo do Excel. Abra e salve como .xlsx.');
  if (pareceXlsx(bytes)) return lerXlsx(bytes);
  return /\.(csv|tsv)$/i.test(arquivo.name) ? lerCsv(textoDoArquivo(bytes), arquivo.name.replace(/\.\w+$/, '')) : null;
}
