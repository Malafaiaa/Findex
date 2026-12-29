import { faturaDaCompra, valorFatura } from './calculos';
import { Cartao, CATEGORIAS, Compra, Estado, Mes } from './modelos';

export interface Importacao {
  novas: Compra[];
  /** Compras do app que o arquivo manda tirar, como "Neon: outras compras de janeiro". */
  saem: Compra[];
  /** Quantas do arquivo já estavam no app. */
  repetidas: number;
  /** Como ficam as faturas dos cartões do arquivo. */
  faturas: { cartao: string; mes: Mes; valor: number }[];
}

const normal = (t: unknown) => String(t ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase();
const DIA = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Id que depende só da compra: o mesmo arquivo carregado duas vezes não duplica nada. */
function idDe(texto: string): string {
  let [a, b] = [0x811c9dc5, 0x1000193];
  for (const c of texto) {
    a = Math.imul(a ^ c.codePointAt(0)!, 0x01000193) >>> 0;
    b = Math.imul(b + c.codePointAt(0)!, 0x5bd1e995) >>> 0;
  }
  return `imp-${a.toString(36)}${b.toString(36)}`;
}

/** Lê o arquivo de compras. Se algo estiver errado, lança um erro com a frase para mostrar na tela. */
export function lerImportacao(texto: string, e: Estado): Importacao {
  let arquivo: any;
  try {
    arquivo = JSON.parse(texto);
  } catch {
    throw new Error('O arquivo não é um JSON válido.');
  }
  if (arquivo?.ajustes) throw new Error('Esse arquivo é um backup completo. Carregue em Ajustes, Backup.');
  const itens: any[] = Array.isArray(arquivo) ? arquivo : arquivo?.compras;
  if (!Array.isArray(itens) || !itens.length) throw new Error('O arquivo não tem nenhuma compra.');
  if (itens.length > 500) throw new Error('O arquivo tem compras demais. Divida em partes de até 500.');

  const vistas = new Map<string, number>();
  const usados = new Map<string, Cartao>();
  const compras = itens.map((i, n): Compra => {
    const falha = (motivo: string) => new Error(`Compra ${n + 1} (${i?.descricao || 'sem nome'}): ${motivo}`);
    const descricao = String(i?.descricao ?? '').trim();
    const cartao = e.cartoes.find((c) => normal(c.nome) === normal(i?.cartao));
    const parcelas = i?.parcelas ?? 1;
    if (!descricao || descricao.length > 80) throw falha('o nome precisa ter de 1 a 80 letras.');
    if (!cartao) throw falha(`não existe um cartão chamado "${i?.cartao ?? ''}".`);
    if (typeof i.valorParcela !== 'number' || !(i.valorParcela >= 0.01)) throw falha('valorParcela precisa ser um número, como 123.92.');
    if (!Number.isInteger(parcelas) || parcelas < 1 || parcelas > 48) throw falha('parcelas vai de 1 a 48.');
    if (i.data != null && !DIA.test(i.data)) throw falha('a data precisa ser como 2026-12-20.');
    if (i.primeiraFatura != null && !MES.test(i.primeiraFatura)) throw falha('primeiraFatura precisa ser como 2027-01.');
    if (!i.data && !i.primeiraFatura) throw falha('falta a data ou a primeiraFatura.');
    usados.set(cartao.id, cartao);

    // Duas compras iguais no mesmo dia (dois ônibus, por exemplo) contam como duas.
    const chave = [cartao.id, normal(descricao), i.data ?? i.primeiraFatura, i.valorParcela, parcelas].join('|');
    const vez = (vistas.get(chave) ?? 0) + 1;
    vistas.set(chave, vez);
    return {
      id: idDe(`${chave}|${vez}`), descricao, cartaoId: cartao.id, valorParcela: i.valorParcela, parcelas,
      dataCompra: i.data ?? null,
      primeiraFatura: i.primeiraFatura ?? faturaDaCompra(cartao, i.data),
      categoria: [...CATEGORIAS, ...e.categorias.map((c) => c.nome)].find((c) => normal(c) === normal(i.categoria)) ?? 'Outros',
      prevista: false, ativa: true,
    };
  });

  const ids = new Set(e.compras.map((c) => c.id));
  const novas = compras.filter((c) => !ids.has(c.id));
  const tirar = new Set((Array.isArray(arquivo.substitui) ? arquivo.substitui : []).map(normal));
  const saem = e.compras.filter((c) => usados.has(c.cartaoId) && tirar.has(normal(c.descricao)));

  const depois: Estado = { ...e, compras: [...novas, ...e.compras.filter((c) => !saem.includes(c))] };
  const meses = [...new Set([...novas, ...saem].map((c) => c.primeiraFatura))].sort();
  const faturas = [...usados.values()].flatMap((c) =>
    meses.map((mes) => ({ cartao: c.nome, mes, valor: valorFatura(depois, c.id, mes) })));
  return { novas, saem, repetidas: compras.length - novas.length, faturas };
}
