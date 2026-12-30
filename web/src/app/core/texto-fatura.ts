import { centavos } from './calculos';
import { normal } from './conferir';
import { diasAte } from './datas';
import { Dia, Mes } from './modelos';
import { FaturaOfx, ItemOfx, nomeLimpo } from './ofx';

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const NOME_MES = '(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-zç]*\\.?';
const DATA = new RegExp(`^(?:(?:seg|ter|qua|qui|sex|s[aá]b|dom)[a-zç-]*[.,]?\\s+)?(?:(\\d{1,2})[/.-](\\d{1,2})(?:[/.-](\\d{4}|\\d{2}))?(?![\\d,])|(\\d{1,2})\\s*(?:de\\s+)?${NOME_MES}(?:\\s*(?:de\\s+)?(\\d{4}))?(?![a-zç]))`, 'i');
const VALOR = /([-−–]\s*)?(?:R\$\s*)?([-−–]\s*)?(\d{1,3}(?:\.\d{3})+|\d+),(\d{2})(?![\d%])/g;
const PARCELA = /[\s\-–(,]*(?:(?:parcela|parc\.?)\s*(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})|\b(\d{1,2})\s*\/\s*(\d{1,2}))\)?\s*$/i;
/** Linhas de resumo da fatura, e não compras. */
const RESUMO = /^(sub-?total|total|saldo|pagamento|limite|fatura|valor|vencimento|vence|m[ií]nimo|resumo|compras (nacionais|internacionais|parceladas|do m[eê]s)|convers[aã]o|cota[cç][aã]o|d[oó]lar|usd|pr[oó]xima|melhor dia|dispon[ií]vel|parcelamento|juros (do|de) (rotativo|parcelamento)|cet\b)/i;
const TOTAL = /^(total (da |desta |a )?(fatura|pagar)|valor (total )?da fatura|fatura (atual|aberta|fechada)|total desta fatura|valor a pagar)/i;
/** Textos soltos dos apps, que não são nome de loja. */
const ENFEITE = /^(hoje|ontem|cr[eé]dito|d[eé]bito|compra|compras|compra (no|em) cr[eé]dito|compra aprovada|à vista|a vista|cart[aã]o (f[ií]sico|virtual)|virtual|f[ií]sico|parcelado|ver mais|detalhes|data|descri[cç][aã]o|r\$|lan[cç]amentos|transa[cç][oõ]es|p[aá]gina \d+.*|\d+)$/i;

function lerData(linha: string, hoje: Dia): { dia: Dia; resto: string } | null {
  const palavra = /^(hoje|ontem)\b[\s,:-]*/i.exec(linha);
  if (palavra) {
    const d = new Date(`${hoje}T12:00:00`);
    if (/ontem/i.test(palavra[1])) d.setDate(d.getDate() - 1);
    return { dia: d.toLocaleDateString('sv-SE'), resto: linha.slice(palavra[0].length) };
  }
  const m = DATA.exec(linha);
  if (!m) return null;
  const dia = Number(m[1] ?? m[4]);
  const mes = m[2] ? Number(m[2]) : MESES.indexOf(m[5].toLowerCase()) + 1;
  const valida = (ano: number) => dia >= 1 && mes >= 1 && mes <= 12 && dia <= new Date(ano, mes, 0).getDate();
  const montar = (ano: number): Dia => `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
  const escrito = m[3] ?? m[6];
  let ano = escrito ? Number(escrito.length === 2 ? `20${escrito}` : escrito) : Number(hoje.slice(0, 4)) + 1;
  // Sem o ano: a data mais recente que não esteja muito no futuro.
  if (!escrito) while (!valida(ano) || diasAte(hoje, montar(ano)) > 31) if (--ano < Number(hoje.slice(0, 4)) - 4) return null;
  return valida(ano) ? { dia: montar(ano), resto: linha.slice(m[0].length).replace(/^[\s,:|-]+/, '') } : null;
}

/** Id que depende só da cobrança: colar o mesmo texto de novo não duplica. */
export function idDe(texto: string): string {
  let [a, b] = [0x811c9dc5, 0x1000193];
  for (const c of texto) {
    a = Math.imul(a ^ c.codePointAt(0)!, 0x01000193) >>> 0;
    b = Math.imul(b + c.codePointAt(0)!, 0x5bd1e995) >>> 0;
  }
  return `txt-${a.toString(36)}${b.toString(36)}`;
}

/** Em "Curso - 30,00" o traço só separa. Em "Curso -30,00" ele é o sinal. */
const ehMenos = (traco: string, temNome: boolean) => !!traco && !(temNome && /\s$/.test(traco));

interface Achado { nome: string; valor: number; data: Dia | null; parcela: number; parcelas: number; negativo: boolean }

const lerParcela = (m: RegExpExecArray | null) => {
  const [n, de] = m ? [Number(m[1] ?? m[3]), Number(m[2] ?? m[4])] : [0, 0];
  return de >= 2 && de <= 48 && n >= 1 && n <= de ? { parcela: n, parcelas: de } : null;
};

/**
 * Lê uma fatura copiada do app do banco, do PDF ou de uma mensagem.
 * Cada compra precisa de nome e valor com centavos. A data pode vir antes, depois ou num título acima.
 */
export function lerTextoDeFatura(texto: string, hoje: Dia): FaturaOfx & { mesLido: Mes | null } {
  const linhas = texto
    .replace(/\u00a0/g, ' ')
    // Tabelas de PDF podem trazer duas compras na mesma linha.
    .replace(new RegExp(`(\\d,\\d{2})\\s+(?=\\d{1,2}(?:/\\d{1,2}\\b|\\s+${NOME_MES}\\s))`, 'gi'), '$1\n')
    .split(/[\r\n\t]+/).map((l) => l.replace(/[•●*]{2,}\s*\d{0,4}/g, ' ').replace(/^[\s•●·|>-]+(?=\D)/, '').replace(/\s+/g, ' ').trim()).filter(Boolean);

  const achados: Achado[] = [];
  let total: number | null = null;
  let mesLido: Mes | null = null;
  let data: Dia | null = null;
  let nome = '';
  let esperaTotal = false;
  /** Nos apps que mostram nome, valor e só depois a data, ela vale para a compra de cima. */
  let dataDepois: boolean | null = null;

  for (const original of linhas) {
    const vencimento = /venc\w*\D{0,20}(.+)$/i.exec(original);
    if (vencimento && /^(data de |dia do |com )?venc/i.test(original)) mesLido ??= lerData(vencimento[1], hoje)?.dia.slice(0, 7) ?? null;

    const lida = lerData(original, hoje);
    let linha = lida ? lida.resto : original;
    const valores = [...linha.matchAll(VALOR)];
    const ultimo = achados.at(-1);
    if (lida) {
      if (!linha && !valores.length && dataDepois === null) dataDepois = !!ultimo && !ultimo.data && !nome;
      if (dataDepois && !linha && ultimo && !nome) {
        ultimo.data = lida.dia;
        continue;
      }
      data = lida.dia;
    }
    if (!linha) continue;

    if (!valores.length) {
      const soParcela = /^(?:em\s+)?(\d{1,2})\s*x$/i.test(linha) ? null : lerParcela(PARCELA.exec(linha));
      if (soParcela && !linha.replace(PARCELA, '').trim()) {
        if (nome) nome += ` ${linha}`;
        else if (ultimo) Object.assign(ultimo, soParcela);
        continue;
      }
      esperaTotal = TOTAL.test(linha);
      if (RESUMO.test(linha)) nome = linha;
      else if (!ENFEITE.test(linha) && /\p{L}/u.test(linha)) nome = linha;
      continue;
    }

    const v = valores.at(-1)!;
    const valor = Number(`${v[3].replace(/\./g, '')}.${v[4]}`);
    const naLinha = linha.slice(0, valores[0].index).replace(/(?:R\$|[-−–|:])\s*$/, '').trim();
    const depois = linha.slice(v.index + v[0].length).trim();
    const vezes = /(\d{1,2})\s*x\s*(?:de\s*)?$/i.exec(naLinha);
    let rotulo = (vezes ? naLinha.slice(0, vezes.index).trim() : naLinha) || nome;
    if (TOTAL.test(rotulo) || (esperaTotal && !naLinha)) {
      total ??= valor;
      nome = '';
      esperaTotal = false;
      continue;
    }
    esperaTotal = false;
    // "3x de R$ 20,00" logo abaixo da compra é detalhe dela.
    if (vezes && !rotulo && ultimo) {
      Object.assign(ultimo, { parcelas: Number(vezes[1]), parcela: 1, valor });
      continue;
    }
    nome = '';
    if (!rotulo || !/\p{L}{2}/u.test(rotulo) || RESUMO.test(rotulo) || /=/.test(linha) || !valor) continue;
    const p = lerParcela(PARCELA.exec(rotulo)) ?? lerParcela(PARCELA.exec(depois));
    if (lerParcela(PARCELA.exec(rotulo))) rotulo = rotulo.replace(PARCELA, '').trim() || rotulo;
    achados.push({
      nome: nomeLimpo(rotulo), valor, data: dataDepois ? null : data,
      parcela: p?.parcela ?? 1, parcelas: p?.parcelas ?? (vezes ? Number(vezes[1]) : 1), negativo: ehMenos(v[1] ?? v[2] ?? '', !!naLinha),
    });
  }

  if (!achados.length) throw new Error('Não achei nenhuma compra. Cada uma precisa ter o nome e o valor com centavos, como "Padaria 12,50".');
  if (achados.length > 500) throw new Error('O texto tem compras demais. Cole uma fatura por vez.');

  // Alguns apps mostram toda compra com sinal de menos.
  const invertido = achados.filter((a) => a.negativo).length > achados.length / 2;
  const credito = (a: Achado) => (a.negativo !== invertido) || /^(estorno|cr[eé]dito|desconto|reembolso|cashback)/i.test(a.nome);
  const vistos = new Map<string, number>();
  const idUnico = (a: Achado) => {
    const chave = [normal(a.nome), a.data, a.valor, a.parcela, a.parcelas].join('|');
    const vez = (vistos.get(chave) ?? 0) + 1;
    vistos.set(chave, vez);
    return idDe(`${chave}|${vez}`);
  };
  const itens = achados.filter((a) => !credito(a)).map((a): ItemOfx => ({
    id: idUnico(a), nome: a.nome, data: a.data ?? hoje, valor: a.valor, parcela: a.parcela, parcelas: a.parcelas, compra: a.data,
  }));
  const creditos = achados.filter(credito).map((a) => ({ nome: a.nome, valor: a.valor, id: idUnico(a), data: a.data ?? undefined }));
  const soma = centavos(itens.reduce((s, i) => s + i.valor, 0) - creditos.reduce((s, c) => s + c.valor, 0));
  return { fim: hoje, total: total ?? soma, oficial: total !== null, itens, creditos, fecha: total === null || soma === total, mesLido };
}
