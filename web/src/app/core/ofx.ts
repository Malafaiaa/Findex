import { assinaturaNoMes, centavos, itensFatura, proximaFatura } from './calculos';
import { sugerirCategoria } from './categoria-automatica';
import { diasEntre, normal, quaseIgual } from './conferir';
import { mesesEntre, somarMeses } from './datas';
import { Assinatura, CATEGORIAS, Cartao, Compra, Dia, Estado, Mes } from './modelos';
import { parecidos } from './nomes';

/** Uma cobrança da fatura, já com o IOF somado e sem os pagamentos. */
export interface ItemOfx {
  id: string;
  nome: string;
  /** Dia em que o banco lançou. Da 2ª parcela em diante é o início da fatura, não o dia da compra. */
  data: Dia;
  valor: number;
  parcela: number;
  parcelas: number;
  /** Dia da compra, quando o banco informa. O OFX só tem na 1ª parcela. */
  compra?: Dia | null;
}

export interface FaturaOfx {
  fim: Dia;
  /** Mês da fatura, quando já se sabe. Sem ele, é calculado por `fim`. */
  mes?: Mes;
  total: number;
  /** false = a fatura está aberta e o total é só a soma dos itens recebidos. */
  oficial: boolean;
  itens: ItemOfx[];
  /** Estornos e descontos. */
  creditos: { nome: string; valor: number; id?: string; data?: Dia }[];
  /** false = os itens não somam o total do arquivo. */
  fecha: boolean;
}

export interface Correcao {
  id: string;
  nome: string;
  motivo: string;
  compra?: Compra;
  assinatura?: Assinatura;
}

export interface Revisao {
  cartao: Cartao;
  mes: Mes;
  novas: Compra[];
  correcoes: Correcao[];
  /** Quantas cobranças já estavam certas no app. */
  certas: number;
  /** Estão na fatura do app, mas não no arquivo. */
  sobram: { id: string; nome: string; valor: number; repetida: boolean }[];
}

const DIAS_DE_FOLGA = 4;

/** Os bancos salvam em UTF-8 ou em Windows-1252, e nem sempre o cabeçalho diz a verdade. */
export function textoDoArquivo(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

export const pareceOfx = (texto: string) => /<OFX>/i.test(texto);

/** Funciona com e sem a etiqueta de fechamento: o OFX antigo não fecha os campos. */
function campo(bloco: string, nome: string): string {
  const valor = new RegExp(`<${nome}>([^<\\r\\n]*)`, 'i').exec(bloco)?.[1] ?? '';
  return valor.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
}

function dia(texto: string): Dia | null {
  const m = /^(\d{4})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])/.exec(texto);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

const numero = (texto: string) => (/^[-+]?\d+([.,]\d+)?$/.test(texto) ? Number(texto.replace(',', '.')) : NaN);

/** Lê a fatura. Se algo estiver errado, lança um erro com a frase para mostrar na tela. */
export function lerOfx(texto: string): FaturaOfx {
  if (!pareceOfx(texto)) throw new Error('O arquivo não é um OFX.');
  if (!/<CREDITCARDMSGSRSV1>/i.test(texto)) {
    throw new Error('Esse OFX é do extrato da conta. Exporte o da fatura do cartão.');
  }
  const fim = dia(campo(texto, 'DTEND'));
  const total = numero(campo(texto, 'BALAMT'));
  if (!fim || Number.isNaN(total)) throw new Error('O arquivo não tem a data ou o total da fatura.');

  const linhas = texto.split(/<STMTTRN>/i).slice(1).map((parte) => {
    const bloco = parte.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0];
    const data = dia(campo(bloco, 'DTPOSTED'));
    const valor = numero(campo(bloco, 'TRNAMT'));
    const memo = campo(bloco, 'MEMO') || campo(bloco, 'NAME');
    if (!data || Number.isNaN(valor)) throw new Error(`Não entendi a cobrança "${memo || 'sem nome'}" do arquivo.`);
    return { id: campo(bloco, 'FITID'), memo, data, valor };
  });

  const pagamento = (memo: string) => /^pagamento/i.test(memo);
  const creditos = linhas.filter((l) => l.valor > 0 && !pagamento(l.memo)).map((l) => ({ nome: nomeLimpo(l.memo), valor: l.valor, id: l.id, data: l.data }));
  const debitos = linhas.filter((l) => l.valor < 0);
  if (!debitos.length) throw new Error('O arquivo não tem nenhuma compra.');

  // O IOF vem numa linha separada, com o mesmo código da compra.
  const ehIof = (memo: string) => /^iof\b/i.test(memo);
  const usados = new Map<string, number>();
  const itens: ItemOfx[] = [];
  for (const l of debitos) {
    if (ehIof(l.memo) && l.id && debitos.some((o) => o.id === l.id && !ehIof(o.memo))) continue;
    const iof = ehIof(l.memo) || !l.id ? 0 : debitos.filter((o) => o.id === l.id && ehIof(o.memo)).reduce((s, o) => s - o.valor, 0);
    const p = /^(.*?)[\s-]*Parcela (\d+)\/(\d+)$/i.exec(l.memo);
    const parcelas = p ? Number(p[3]) : 1;
    const parcela = p ? Number(p[2]) : 1;
    const valida = parcela >= 1 && parcela <= parcelas && parcelas <= 48;
    const base = `ofx-${(l.id || `${l.data}-${l.memo}-${l.valor}`).replace(/[^\w-]/g, '')}`.slice(0, 58);
    const vez = (usados.get(base) ?? 0) + 1;
    usados.set(base, vez);
    itens.push({
      id: vez > 1 ? `${base}-${vez}` : base,
      nome: nomeLimpo(valida && p ? p[1] : l.memo),
      data: l.data,
      valor: centavos(-l.valor + iof),
      parcela: valida ? parcela : 1,
      parcelas: valida ? parcelas : 1,
    });
  }

  const soma = centavos(linhas.filter((l) => !pagamento(l.memo)).reduce((s, l) => s - l.valor, 0));
  return { fim, total: Math.abs(total), oficial: true, itens, creditos, fecha: soma === Math.abs(total) };
}

const INTERMEDIARIOS = ['mp', 'ebn', 'dl', 'ifd', 'pag', 'ipg', 'ec', 'pg'];

/** "Mp *Almeiddasushi" vira "Almeiddasushi" e "Airbnb * Hmd3weqfbs" vira "Airbnb". */
export function nomeLimpo(memo: string): string {
  const partes = memo.split('*').map((p) => p.replace(/\s+/g, ' ').replace(/[\s-]+$/, '').trim()).filter(Boolean);
  const sem = partes.filter((p, i) =>
    !(i === 0 && partes.length > 1 && INTERMEDIARIOS.includes(p.toLowerCase())) &&
    !(i > 0 && /^(?=.*\d)(?=.*[a-z])[a-z\d]{8,}$/i.test(p)) &&
    partes.findIndex((o) => o.toLowerCase() === p.toLowerCase()) === i);
  const nome = sem.join(' ').replace(/(^|\s)(\S+)(?:\s+\2)+(?=\s|$)/gi, '$1$2');
  return (nome || memo.trim() || 'Compra sem nome').slice(0, 80);
}

/** Mês em que vence a fatura do arquivo. */
export const mesDoOfx = (f: FaturaOfx, cartao: Cartao): Mes => f.mes ?? proximaFatura(cartao, f.fim);

/** Compara o arquivo com o que está lançado no cartão. Não altera nada. */
export function revisar(f: FaturaOfx, e: Estado, cartao: Cartao): Revisao {
  const mes = mesDoOfx(f, cartao);
  const naFatura = new Set(itensFatura(e, cartao.id, mes).filter((i) => !i.prevista).map((i) => i.id));
  const doCartao = e.compras.filter((c) => c.cartaoId === cartao.id && !c.prevista && !c.estorno);
  const compras = new Set(doCartao.filter((c) => naFatura.has(c.id)));
  const fora = new Set(doCartao.filter((c) => !naFatura.has(c.id)));
  const assinaturas = new Set(e.assinaturas.filter((a) => a.cartaoId === cartao.id && assinaturaNoMes(a, mes)));
  const estornos = new Set(e.compras.filter((c) => c.estorno && naFatura.has(c.id)));
  const itens = new Set(f.itens);
  const correcoes: Correcao[] = [];
  const casadas: { nome: string; valor: number }[] = [];
  let certas = 0;

  const primeira = (i: ItemOfx) => somarMeses(mes, 1 - i.parcela);
  const numero = (c: Compra) => mesesEntre(c.primeiraFatura, mes) + 1;
  /** Valor da parcela desta fatura: a 1ª pode ser diferente. */
  const doMes = (c: Compra) => (numero(c) === 1 ? c.valorPrimeira : null) ?? c.valorParcela;
  const mesmaParcela = (i: ItemOfx, c: Compra) => c.parcelas === i.parcelas && numero(c) === i.parcela;
  const perto = (i: ItemOfx, c: Compra) => i.parcelas > 1 || (!!c.dataCompra && diasEntre(c.dataCompra, i.compra ?? i.data) <= DIAS_DE_FOLGA);
  const casar = (regra: (i: ItemOfx, c: Compra) => boolean, lista: Set<Compra>, feito: (i: ItemOfx, c: Compra) => void) => {
    for (const i of [...itens]) {
      const c = [...lista].find((x) => regra(i, x));
      if (!c) continue;
      itens.delete(i);
      lista.delete(c);
      feito(i, c);
    }
  };
  const certa = (_: ItemOfx, c: Compra) => { certas++; casadas.push({ nome: c.descricao, valor: doMes(c) }); };
  const corrigir = (motivo: (i: ItemOfx, c: Compra) => string, mudar: (i: ItemOfx) => Partial<Compra>) =>
    (i: ItemOfx, c: Compra) => {
      casadas.push({ nome: c.descricao, valor: doMes(c) });
      correcoes.push({ id: c.id, nome: c.descricao, motivo: motivo(i, c), compra: { ...c, ...mudar(i) } });
    };

  // Do mais certo para o mais duvidoso. Cada cobrança e cada compra só casam uma vez.
  const valor = (i: ItemOfx, v: number) => quaseIgual(i.valor, v);
  casar((i, c) => valor(i, doMes(c)) && mesmaParcela(i, c) && parecidos(i.nome, c.descricao) && perto(i, c), compras, certa);
  for (const i of [...itens]) {
    const a = i.parcelas === 1 && [...assinaturas].find((x) => valor(i, x.valor) && parecidos(i.nome, x.nome));
    if (!a) continue;
    itens.delete(i);
    assinaturas.delete(a);
    certas++;
    casadas.push({ nome: a.nome, valor: a.valor });
  }
  casar((i, c) => valor(i, doMes(c)) && mesmaParcela(i, c) && parecidos(i.nome, c.descricao), compras, certa);
  casar((i, c) => valor(i, doMes(c)) && mesmaParcela(i, c) && perto(i, c), compras, certa);

  const fatura = corrigir(
    (i) => (i.parcelas > 1 ? `É a parcela ${i.parcela} de ${i.parcelas} nesta fatura` : 'Está lançada em outra fatura'),
    (i) => ({ primeiraFatura: primeira(i), parcelas: i.parcelas }));
  const mesmaCompra = (i: ItemOfx, c: Compra) =>
    c.parcelas === i.parcelas && valor(i, doMes(c)) && parecidos(i.nome, c.descricao) && perto(i, c);
  casar(mesmaCompra, compras, fatura);
  casar(mesmaCompra, fora, fatura);
  // Parcelada que foi lançada como à vista: o valor da parcela é o mesmo, só falta o número de vezes.
  casar((i, c) => i.parcelas > 1 && c.parcelas === 1 && valor(i, doMes(c)) && parecidos(i.nome, c.descricao) &&
    !!c.dataCompra && diasEntre(c.dataCompra, i.compra ?? i.data) <= DIAS_DE_FOLGA, compras,
  corrigir((i) => `É em ${i.parcelas}x, parcela ${i.parcela} de ${i.parcelas} nesta fatura`, (i) => ({ primeiraFatura: primeira(i), parcelas: i.parcelas })));

  const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const pouco = (i: ItemOfx, v: number) => Math.abs(i.valor - v) <= v * 0.1;
  casar((i, c) => mesmaParcela(i, c) && parecidos(i.nome, c.descricao) && perto(i, c) && pouco(i, doMes(c)), compras,
    corrigir((i, c) => `${i.parcelas > 1 && i.parcela === 1 ? 'A 1ª parcela' : 'O valor'} é ${reais(i.valor)}, não ${reais(doMes(c))}`,
      (i) => (i.parcelas > 1 && i.parcela === 1 ? { valorPrimeira: i.valor } : { valorParcela: i.valor })));
  for (const i of [...itens]) {
    const a = i.parcelas === 1 && [...assinaturas].find((x) => parecidos(i.nome, x.nome) && pouco(i, x.valor));
    if (!a) continue;
    itens.delete(i);
    assinaturas.delete(a);
    casadas.push({ nome: a.nome, valor: a.valor });
    correcoes.push({
      id: a.id, nome: a.nome, assinatura: { ...a, valor: i.valor },
      motivo: `O valor é ${reais(i.valor)}, não ${reais(a.valor)}. Muda em todos os meses`,
    });
  }

  const creditos = f.creditos.filter((c) => {
    const igual = [...estornos].find((x) => quaseIgual(doMes(x), c.valor));
    if (!igual) return true;
    estornos.delete(igual);
    certas++;
    return false;
  });

  const ids = new Set(e.compras.map((c) => c.id));
  const novas = [...itens].map((i): Compra => ({
    // O mesmo código pode já estar no app, em outro cartão ou editado à mão.
    id: ids.has(i.id) ? crypto.randomUUID() : i.id,
    descricao: i.nome, cartaoId: cartao.id, valorParcela: i.valor, parcelas: i.parcelas,
    dataCompra: i.compra ?? (i.parcela === 1 ? i.data : null),
    primeiraFatura: primeira(i),
    categoria: sugerirCategoria(i.nome, e.compras, [...CATEGORIAS, ...e.categorias.map((c) => c.nome)]) ?? 'Outros',
    prevista: false, ativa: true,
  }));
  novas.push(...creditos.map((c, n): Compra => {
    const id = `cr-${(c.id || `${mes}-${n}-${c.valor}`).replace(/[^\w-]/g, '')}`.slice(0, 64);
    return {
      id: ids.has(id) ? crypto.randomUUID() : id, descricao: c.nome.slice(0, 80), cartaoId: cartao.id, valorParcela: c.valor, parcelas: 1,
      dataCompra: c.data ?? null, primeiraFatura: mes, prevista: false, ativa: true, estorno: true,
      categoria: sugerirCategoria(c.nome, e.compras, [...CATEGORIAS, ...e.categorias.map((x) => x.nome)]) ?? 'Outros',
    };
  }));

  const sobram = [
    ...[...compras].map((c) => ({ id: c.id, nome: c.descricao, valor: doMes(c) })),
    ...[...estornos].map((c) => ({ id: c.id, nome: c.descricao, valor: -doMes(c) })),
    ...[...assinaturas].map((a) => ({ id: a.id, nome: a.nome, valor: a.valor })),
  ].map((x) => ({ ...x, repetida: casadas.some((c) => c.valor === x.valor && normal(c.nome) === normal(x.nome)) }));
  return { cartao, mes, novas, correcoes, certas, sobram };
}

/** O cartão com mais cobranças reconhecidas. Em caso de empate, o primeiro. */
export function cartaoDoOfx(f: FaturaOfx | ((c: Cartao) => FaturaOfx), e: Estado): Cartao {
  const pontos = (c: Cartao) => {
    const r = revisar(typeof f === 'function' ? f(c) : f, e, c);
    return r.certas + r.correcoes.length;
  };
  return e.cartoes.map((c) => ({ c, p: pontos(c) })).reduce((m, x) => (x.p > m.p ? x : m)).c;
}
