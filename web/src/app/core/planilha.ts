import { centavos } from './calculos';
import { mesDe, mesesEntre, nomeMes, somarMeses } from './datas';
import { Dia, Mes } from './modelos';
import { Aba, Celula } from './xlsx';

type Origem = 'salario' | 'vale' | null;
export interface ContaLida { nome: string; valor: number; mes: Mes; dia: number | null; paga: boolean; origem: Origem }
export interface RendaLida { nome: string; valor: number; mes: Mes | null; data: Dia | null; mensal: boolean }
export interface CompraLida { nome: string; valor: number; parcelas: number; data: Dia | null; cartao: string; categoria: string; pessoa: string; aba: string }
export interface Leitura {
  contas: ContaLida[];
  rendas: RendaLida[];
  compras: CompraLida[];
  /** Saldos por mês da aba. mes null = a aba não é de um mês. */
  saldos: { mes: Mes | null; valor: number; nomes: string[] }[];
  /** Contas com nome e sem valor. */
  semValor: number;
  /** O que a pessoa deve olhar: total que não soma, ano trocado. */
  avisos: string[];
  /** Abas em que nada foi reconhecido. */
  fora: string[];
}

const COLUNAS: [string, RegExp][] = [
  ['parcelas', /^(n(º|o|umero)? ?(de )?)?parcelas?$|^vezes$/],
  ['valor', /^(valor|preco|quantia|custo|r\$)( .*)?$/],
  ['paga', /^(pago|paga|pagou|quitado|status|situacao)\??$/],
  ['todoMes', /^(todo mes|mensal|repete|recorrente)\??$/],
  ['mes', /^(mes|competencia|fatura|1ª fatura)$/],
  ['data', /^(data|quando)( .*)?$/],
  ['dia', /^(dia|vencimento|vence|dia do vencimento)$/],
  ['cartao', /^cartao( .*)?$/],
  ['categoria', /^(categoria|tipo)$/],
  ['pessoa', /^(quem vai (te )?pagar|quem deve|pessoa|devedor)$/],
  ['nome', /^(despesas?|descricao|nome|contas?|motivo|compras?|itens|item|loja|estabelecimento|lancamento|gastos?|rendas?|receitas?|entradas?)$/],
];
const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const FIM = /^(sub)?total\b|^(pago|falta|a pagar|resta|soma)$/;
const RENDA = /receb|receita|renda|entrada|ganho/;

const texto = (c: Celula | undefined) => (typeof c === 'string' ? c.replace(/\s+/g, ' ').trim() : '');
/** normal() tira também os símbolos; aqui eles ajudam a reconhecer o título. */
const titulo = (c: Celula | undefined) => texto(c).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[:*]+$/, '').trim();

export function numero(c: Celula | undefined): number | null {
  if (typeof c === 'number') return Number.isFinite(c) ? centavos(c) : null;
  let t = texto(c).replace(/^-?\s*R\$\s*/i, (m) => (m.startsWith('-') ? '-' : ''));
  if (!/^-?\d[\d.,\s]*$/.test(t)) return null;
  t = t.replace(/\s/g, '');
  const virgula = t.lastIndexOf(',');
  const ponto = t.lastIndexOf('.');
  if (virgula > ponto) t = t.replace(/\./g, '').replace(',', '.');
  else if (virgula >= 0) t = t.replace(/,/g, '');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  const n = Number(t);
  return Number.isFinite(n) ? centavos(n) : null;
}

export function lerDia(c: Celula | undefined): Dia | null {
  const t = texto(c);
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  const br = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(t);
  const [a, m, d] = iso ? [iso[1], iso[2], iso[3]] : br ? [br[3].padStart(4, '20'), br[2].padStart(2, '0'), br[1].padStart(2, '0')] : ['', '', ''];
  const data = new Date(`${a}-${m}-${d}T12:00:00Z`);
  return a && !Number.isNaN(data.getTime()) && data.toISOString().startsWith(`${a}-${m}-${d}`) ? `${a}-${m}-${d}` : null;
}

/** "Janeiro27", "jan/2027", "01/2027", 2027-01-05. O ano pode faltar. */
export function lerMes(c: Celula | undefined): { mes: number; ano: number | null } | null {
  const dia = lerDia(c);
  if (dia) return { mes: Number(dia.slice(5, 7)), ano: Number(dia.slice(0, 4)) };
  const t = titulo(c);
  const num = /^(\d{1,2})[/-](\d{4})$/.exec(t);
  if (num && Number(num[1]) >= 1 && Number(num[1]) <= 12) return { mes: Number(num[1]), ano: Number(num[2]) };
  const m = /^([a-z]{3,9})\.?[\s/_-]*(?:de\s+)?(\d{4}|\d{2})?$/.exec(t);
  if (!m) return null;
  const i = MESES.findIndex((n) => n === m[1] || (m[1].length === 3 && n.startsWith(m[1])));
  return i < 0 ? null : { mes: i + 1, ano: m[2] ? Number(m[2].padStart(4, '20')) : null };
}
const montar = (ano: number, mes: number): Mes => `${ano}-${String(mes).padStart(2, '0')}`;

/** Descobre o mês de cada aba. Se a sequência quebra só no ano (Abril27, Maio26), o ano é que está errado. */
function mesesDasAbas(abas: Aba[], hoje: Dia, avisos: string[]): (Mes | null)[] {
  let anterior: Mes | null = null;
  const trocados: string[] = [];
  const meses = abas.map((a) => {
    const lido = lerMes(a.nome);
    if (!lido) return null;
    const seguinte: Mes | null = anterior && somarMeses(anterior, 1);
    let mes: Mes;
    if (seguinte && Number(seguinte.slice(5)) === lido.mes) mes = seguinte;
    else if (lido.ano) mes = montar(lido.ano, lido.mes);
    else {
      // Sem ano: o mais perto de hoje.
      const ano = Number(hoje.slice(0, 4));
      mes = [ano - 1, ano, ano + 1].map((x) => montar(x, lido.mes))
        .sort((x, y) => Math.abs(mesesEntre(mesDe(hoje), x)) - Math.abs(mesesEntre(mesDe(hoje), y)))[0];
    }
    if (lido.ano && lido.ano !== Number(mes.slice(0, 4))) trocados.push(`${a.nome} (${mes.slice(0, 4)})`);
    anterior = mes;
    return mes;
  });
  if (trocados.length) avisos.push(`O ano no nome da aba não segue a sequência. Li assim: ${trocados.join(', ')}.`);
  return meses;
}

const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Transforma a planilha em lançamentos. Não inventa valor: o que falta fica contado em semValor. */
export function lerPlanilha(abas: Aba[], hoje: Dia): Leitura {
  const r: Leitura = { contas: [], rendas: [], compras: [], saldos: [], semValor: 0, avisos: [], fora: [] };
  const meses = mesesDasAbas(abas, hoje, r.avisos);

  abas.forEach((aba, n) => {
    const { linhas } = aba;
    const mesAba = meses[n];
    const antes = r.contas.length + r.rendas.length + r.compras.length + r.saldos.length + r.semValor;
    const usadas = new Set<string>();

    for (let l = 0; l < linhas.length; l++) {
      for (let c = 0; c < linhas[l].length; c++) {
        if (usadas.has(`${l},${c}`) || !texto(linhas[l][c])) continue;
        // Um bloco é uma sequência de títulos lado a lado.
        const campos = new Map<string, number>();
        let fim = c;
        for (; fim < linhas[l].length && texto(linhas[l][fim]); fim++) {
          const campo = COLUNAS.find(([, re]) => re.test(titulo(linhas[l][fim])))?.[0];
          if (campo && !campos.has(campo)) campos.set(campo, fim);
        }
        if (campos.has('nome') && campos.has('valor')) {
          for (let x = c; x < fim; x++) usadas.add(`${l},${x}`);
          lerTabela(l, c, fim, campos);
          c = fim;
          continue;
        }
        const t = titulo(linhas[l][c]);
        // "SALDO | 1.500,00" é uma linha de conta, e não o título de um bloco.
        const ehTitulo = !campos.has('valor') && numero(linhas[l][c + 1]) === null;
        if (ehTitulo && (/^saldos?( (em conta|das contas|bancarios?))?$/.test(t) || (RENDA.test(t) && t.length < 40 && mesAba))) lerPares(l, c, /^saldo/.test(t));
      }
    }
    if (r.contas.length + r.rendas.length + r.compras.length + r.saldos.length + r.semValor === antes && linhas.some((x) => x.some((y) => typeof y === 'number'))) r.fora.push(aba.nome.trim());

    /** O título fica até duas linhas acima, em cima de alguma coluna do bloco. */
    function acima(l: number, c: number, fim: number): string {
      for (let y = l - 1; y >= Math.max(0, l - 3); y--) for (let x = c; x < fim; x++) if (texto(linhas[y]?.[x])) return texto(linhas[y][x]);
      return '';
    }

    function lerTabela(l: number, c: number, fim: number, campos: Map<string, number>): void {
      const rotulo = acima(l, c, fim);
      const tituloBloco = titulo(rotulo);
      const origem: Origem = /\bvale\b/.test(tituloBloco) ? 'vale' : /salario/.test(tituloBloco) ? 'salario' : null;
      const ehRenda = campos.has('todoMes') || RENDA.test(tituloBloco) || RENDA.test(titulo(aba.nome)) || RENDA.test(titulo(linhas[l][campos.get('nome')!]));
      const ehCompra = campos.has('cartao') || campos.has('parcelas') || (campos.has('data') && !campos.has('paga') && !mesAba && !ehRenda);
      let soma = 0;
      let quantas = 0;
      let vazias = 0;
      for (let y = l + 1; y < linhas.length && vazias < 15; y++) {
        const cel = (campo: string) => (campos.has(campo) ? linhas[y]?.[campos.get(campo)!] : undefined);
        const inicio = [cel('nome'), linhas[y]?.[c]].find((x) => FIM.test(titulo(x)));
        const valor = numero(cel('valor'));
        if (inicio !== undefined) {
          if (/total/.test(titulo(inicio)) && valor !== null && quantas && Math.abs(valor - soma) >= 0.01) {
            r.avisos.push(`${aba.nome}${rotulo ? `, ${rotulo}` : ''}: o total da planilha é ${reais(valor)}, mas as linhas somam ${reais(centavos(soma))}.`);
          }
          break;
        }
        const nome = texto(cel('nome')).slice(0, 60);
        if (!nome) {
          vazias++;
          continue;
        }
        vazias = 0;
        if (!valor || valor < 0) {
          if (valor) r.avisos.push(`${aba.nome}, ${nome}: valor negativo, ficou de fora.`);
          else r.semValor++;
          continue;
        }
        soma = centavos(soma + valor);
        quantas++;
        const data = lerDia(cel('data')) ?? lerDia(cel('dia'));
        const lido = lerMes(cel('mes'));
        const mes = lido ? montar(lido.ano ?? Number((mesAba ?? hoje).slice(0, 4)), lido.mes) : mesAba ?? (data && mesDe(data));
        if (ehRenda) {
          r.rendas.push({ nome, valor, mes, data, mensal: sim(cel('todoMes')) });
        } else if (ehCompra) {
          const parcelas = numero(cel('parcelas')) ?? 1;
          r.compras.push({
            nome, valor, data, aba: aba.nome, cartao: texto(cel('cartao')), categoria: texto(cel('categoria')),
            parcelas: Number.isInteger(parcelas) && parcelas >= 1 && parcelas <= 120 ? parcelas : 1,
            pessoa: texto(cel('pessoa')) || (campos.has('cartao') || mesAba ? '' : aba.nome.slice(0, 60)),
          });
        } else {
          const dia = data ? Number(data.slice(8)) : numero(cel('dia'));
          r.contas.push({ nome, valor, mes: mes ?? mesDe(hoje), origem, paga: sim(cel('paga')), dia: dia && Number.isInteger(dia) && dia >= 1 && dia <= 31 ? dia : null });
        }
      }
      if (quantas && ehCompra && !campos.has('cartao')) usadasNaoRepetir(l, c, fim);
    }
    function usadasNaoRepetir(l: number, c: number, fim: number): void {
      for (let y = l; y < linhas.length; y++) for (let x = c; x < fim; x++) usadas.add(`${y},${x}`);
    }

    /** Bloco sem títulos de coluna: nome de um lado, valor do outro, até o TOTAL. */
    function lerPares(l: number, c: number, ehSaldo: boolean): void {
      const pares: { nome: string; valor: number }[] = [];
      let vazias = 0;
      for (let y = l + 1; y < linhas.length && vazias < 4; y++) {
        const nome = texto(linhas[y]?.[c]).slice(0, 60);
        if (FIM.test(titulo(nome))) break;
        if (!nome) {
          vazias++;
          continue;
        }
        vazias = 0;
        const valor = numero(linhas[y][c + 1]);
        if (valor && valor > 0) pares.push({ nome, valor });
      }
      if (!pares.length) return;
      if (ehSaldo) r.saldos.push({ mes: mesAba, valor: centavos(pares.reduce((s, p) => s + p.valor, 0)), nomes: pares.map((p) => p.nome) });
      else r.rendas.push(...pares.map((p): RendaLida => ({ ...p, mes: mesAba, data: null, mensal: false })));
    }
  });
  return r;
}

const sim = (c: Celula | undefined) => c === true || /^(sim|s|x|ok|pago|paga|quitado|true|verdadeiro|todo mes|1|✓|✔)$/.test(titulo(c)) || c === 1;

/** Saldo do mês mais perto de hoje, sem contar previsão de mais de um mês à frente. */
export function saldoAtual(l: Leitura, hoje: Dia): Leitura['saldos'][number] | null {
  const perto = l.saldos.filter((s) => !s.mes || mesesEntre(mesDe(hoje), s.mes) <= 1);
  return perto.sort((a, b) => (b.mes ?? '').localeCompare(a.mes ?? ''))[0] ?? null;
}
