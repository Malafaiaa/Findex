import type { Banco, Conexao } from './banco/banco.ts';
import { ErroHttp } from './erros.ts';
import type { Ajustes, Assinatura, Cartao, Categoria, Compra, Estado, Conta, EstadoSalvo, Orcamento, Planilha, Recebimento, Renda, TotalBanco, Viagem } from './esquemas.ts';

const centavos = (n: number) => Math.round(n * 100) / 100;

/** O Postgres devolve numeric como texto, por isso os Number(). */
export async function lerEstado(c: Conexao, uid: string): Promise<EstadoSalvo> {
  // Uma de cada vez: dentro de uma transação só existe uma conexão.
  const [a] = await c.query(
    `select saldo, to_char(data_saldo, 'YYYY-MM-DD') as data_saldo, salario, vale, dia_vale, meta
       from ajustes where usuario_id = $1`, [uid]);
  const cartoes = await c.query('select * from cartoes where usuario_id = $1 order by ordem', [uid]);
  const compras = await c.query(
    `select *, to_char(data_compra, 'YYYY-MM-DD') as dia from compras where usuario_id = $1 order by ordem desc`, [uid]);
  const assinaturas = await c.query('select * from assinaturas where usuario_id = $1 order by ordem desc', [uid]);
  const pagas = await c.query('select * from faturas_pagas where usuario_id = $1 order by id', [uid]);
  const categorias = await c.query('select id, nome, icone, cor from categorias where usuario_id = $1 order by ordem', [uid]);
  const totais = await c.query(
    `select cartao_id, mes, valor, to_char(informado_em, 'YYYY-MM-DD') as dia
       from totais_banco where usuario_id = $1 order by mes, cartao_id`, [uid]);
  const rendas = await c.query(
    `select id, nome, valor, to_char(data, 'YYYY-MM-DD') as dia, mensal, ate from rendas where usuario_id = $1 order by ordem desc`, [uid]);
  const viagens = await c.query(
    `select id, nome, to_char(inicio, 'YYYY-MM-DD') as ida, to_char(fim, 'YYYY-MM-DD') as volta, orcamento, vale, gastos, fora
       from viagens where usuario_id = $1 order by inicio, id`, [uid]);
  const orcamentos = await c.query('select categoria, valor from orcamentos where usuario_id = $1 order by categoria', [uid]);
  const recebimentos = await c.query(
    `select id, pessoa, valor, to_char(data, 'YYYY-MM-DD') as dia from recebimentos where usuario_id = $1 order by data desc, id`, [uid]);
  const contas = await c.query(
    'select id, nome, mes, dia, valor, origem, paga, descontada from contas where usuario_id = $1 order by mes, ordem', [uid]);
  return {
    ajustes: a ? {
      saldo: Number(a['saldo']), dataSaldo: a['data_saldo'], salario: Number(a['salario']),
      vale: Number(a['vale']), diaVale: a['dia_vale'], meta: Number(a['meta']),
    } : null,
    cartoes: cartoes.map((x) => ({
      id: x['id'], nome: x['nome'], limite: Number(x['limite']), diaFechamento: x['dia_fechamento'],
      diaVencimento: x['dia_vencimento'], cor: x['cor'],
    })),
    compras: compras.map((x) => ({
      id: x['id'], descricao: x['descricao'], cartaoId: x['cartao_id'], valorParcela: Number(x['valor_parcela']),
      parcelas: x['parcelas'], dataCompra: x['dia'], primeiraFatura: x['primeira_fatura'], categoria: x['categoria'],
      prevista: x['prevista'], ativa: x['ativa'],
      valorPrimeira: x['valor_primeira'] === null ? null : Number(x['valor_primeira']), estorno: x['estorno'], pessoa: x['pessoa'],
    })),
    assinaturas: assinaturas.map((x) => ({
      id: x['id'], nome: x['nome'], cartaoId: x['cartao_id'], valor: Number(x['valor']), diaCobranca: x['dia_cobranca'],
      inicio: x['inicio'], fim: x['fim'], pulos: x['pulos'],
    })),
    faturasPagas: pagas.map((x) => ({
      cartaoId: x['cartao_id'], mes: x['mes'], valor: Number(x['valor']), descontada: x['descontada'],
    })),
    categorias: categorias as Categoria[],
    totaisBanco: totais.map((x) => ({ cartaoId: x['cartao_id'], mes: x['mes'], valor: Number(x['valor']), dia: x['dia'] })),
    rendas: rendas.map((x) => ({
      id: x['id'], nome: x['nome'], valor: Number(x['valor']), data: x['dia'], mensal: x['mensal'], ate: x['ate'],
    })),
    viagens: viagens.map((x) => ({
      id: x['id'], nome: x['nome'], inicio: x['ida'], fim: x['volta'], orcamento: Number(x['orcamento']), vale: Number(x['vale']),
      gastos: x['gastos'], fora: x['fora'],
    })),
    orcamentos: orcamentos.map((x) => ({ categoria: x['categoria'], valor: Number(x['valor']) })),
    contas: contas.map((x) => ({
      id: x['id'], nome: x['nome'], mes: x['mes'], dia: x['dia'], valor: Number(x['valor']), origem: x['origem'],
      paga: x['paga'], descontada: x['descontada'],
    })),
    recebimentos: recebimentos.map((x) => ({ id: x['id'], pessoa: x['pessoa'], valor: Number(x['valor']), data: x['dia'] })),
  };
}

export async function salvarCompra(c: Conexao, uid: string, x: Compra): Promise<void> {
  await c.query(
    `insert into compras (usuario_id, id, descricao, cartao_id, valor_parcela, parcelas, primeira_fatura, categoria, prevista, ativa, data_compra,
       valor_primeira, estorno, pessoa)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
     on conflict (usuario_id, id) do update set
       descricao = excluded.descricao, cartao_id = excluded.cartao_id, valor_parcela = excluded.valor_parcela,
       parcelas = excluded.parcelas, primeira_fatura = excluded.primeira_fatura, categoria = excluded.categoria,
       prevista = excluded.prevista, ativa = excluded.ativa, data_compra = excluded.data_compra,
       valor_primeira = excluded.valor_primeira, estorno = excluded.estorno, pessoa = excluded.pessoa`,
    [uid, x.id, x.descricao, x.cartaoId, x.valorParcela, x.parcelas, x.primeiraFatura, x.categoria, x.prevista, x.ativa, x.dataCompra,
      x.valorPrimeira, x.estorno, x.pessoa]);
}

export async function salvarTotalBanco(c: Conexao, uid: string, x: TotalBanco): Promise<void> {
  await c.query(
    `insert into totais_banco (usuario_id, cartao_id, mes, valor, informado_em) values ($1, $2, $3, $4, $5)
     on conflict (usuario_id, cartao_id, mes) do update set valor = excluded.valor, informado_em = excluded.informado_em`,
    [uid, x.cartaoId, x.mes, x.valor, x.dia]);
}

/** Mudar o nome muda também nas compras que usam a categoria. */
export async function salvarCategoria(c: Conexao, uid: string, x: Categoria): Promise<void> {
  const [antes] = await c.query('select nome from categorias where usuario_id = $1 and id = $2', [uid, x.id]);
  await c.query(
    `insert into categorias (usuario_id, id, nome, icone, cor) values ($1, $2, $3, $4, $5)
     on conflict (usuario_id, id) do update set nome = excluded.nome, icone = excluded.icone, cor = excluded.cor`,
    [uid, x.id, x.nome, x.icone, x.cor]);
  if (antes && antes['nome'] !== x.nome) await trocarCategoria(c, uid, antes['nome'], x.nome);
}

/** As compras da categoria apagada vão para "Outros". */
export async function removerCategoria(c: Conexao, uid: string, id: string): Promise<void> {
  const [x] = await c.query('delete from categorias where usuario_id = $1 and id = $2 returning nome', [uid, id]);
  if (!x) return;
  await c.query('delete from orcamentos where usuario_id = $1 and categoria = $2', [uid, x['nome']]);
  await trocarCategoria(c, uid, x['nome'], 'Outros');
}

async function trocarCategoria(c: Conexao, uid: string, de: string, para: string): Promise<void> {
  await c.query('update compras set categoria = $3 where usuario_id = $1 and categoria = $2', [uid, de, para]);
  await c.query('update orcamentos set categoria = $3 where usuario_id = $1 and categoria = $2', [uid, de, para]);
}

/** Saldo novo: o que foi pago antes já saiu dele. */
async function esquecerDescontos(c: Conexao, uid: string): Promise<void> {
  await c.query('update faturas_pagas set descontada = false where usuario_id = $1', [uid]);
  await c.query('update contas set descontada = false where usuario_id = $1', [uid]);
}

export async function salvarConta(c: Conexao, uid: string, x: Conta): Promise<void> {
  await c.query(
    `insert into contas (usuario_id, id, nome, mes, dia, valor, origem, paga, descontada) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     on conflict (usuario_id, id) do update set nome = excluded.nome, mes = excluded.mes, dia = excluded.dia, valor = excluded.valor,
       origem = excluded.origem, paga = excluded.paga, descontada = excluded.descontada`,
    [uid, x.id, x.nome, x.mes, x.dia, x.valor, x.origem, x.paga, x.paga && x.descontada]);
}

/** Salva o que a pessoa digitou. Pagamento e saldo só mudam por marcarConta; se o valor de uma conta paga mudar, o saldo acompanha. */
export async function editarConta(b: Banco, uid: string, x: Conta): Promise<void> {
  await b.transacao(async (c) => {
    const antes = (await travar(c, uid)).contas.find((y) => y.id === x.id);
    await salvarConta(c, uid, { ...x, paga: antes?.paga ?? false, descontada: antes?.descontada ?? false });
    if (antes?.descontada) await mudarSaldo(c, uid, antes.valor - x.valor);
  });
}

/** Marca ou desmarca como paga, tirando ou devolvendo o valor do saldo. */
export async function marcarConta(b: Banco, uid: string, id: string, paga: boolean): Promise<void> {
  await b.transacao(async (c) => {
    const x = (await travar(c, uid)).contas.find((y) => y.id === id);
    if (!x) throw new ErroHttp(404, 'Conta não encontrada.');
    if (x.paga === paga) return;
    await salvarConta(c, uid, { ...x, paga, descontada: paga });
    if (paga || x.descontada) await mudarSaldo(c, uid, paga ? -x.valor : x.valor);
  });
}

const mudarSaldo = (c: Conexao, uid: string, quanto: number) =>
  c.query('update ajustes set saldo = saldo + $2 where usuario_id = $1', [uid, centavos(quanto)]);

/** Grava tudo o que veio da planilha, ou nada. */
export async function importarPlanilha(b: Banco, uid: string, p: Planilha): Promise<void> {
  await b.transacao(async (c) => {
    await travar(c, uid);
    for (const tabela of ['contas', 'rendas', 'compras']) {
      await c.query(`delete from ${tabela} where usuario_id = $1 and id = any($2::text[])`, [uid, p.tirar]);
    }
    if (p.saldo) {
      await c.query('update ajustes set saldo = $2, data_saldo = $3 where usuario_id = $1', [uid, p.saldo.valor, p.saldo.dia]);
      await esquecerDescontos(c, uid);
    }
    for (const x of p.contas) await salvarConta(c, uid, x);
    for (const x of p.rendas.toReversed()) await salvarRenda(c, uid, x);
    for (const x of p.compras.toReversed()) await salvarCompra(c, uid, x);
  });
}

export async function salvarOrcamento(c: Conexao, uid: string, x: Orcamento): Promise<void> {
  if (!x.valor) {
    await c.query('delete from orcamentos where usuario_id = $1 and categoria = $2', [uid, x.categoria]);
    return;
  }
  await c.query(
    `insert into orcamentos (usuario_id, categoria, valor) values ($1, $2, $3)
     on conflict (usuario_id, categoria) do update set valor = excluded.valor`, [uid, x.categoria, x.valor]);
}

export async function salvarRecebimento(c: Conexao, uid: string, x: Recebimento): Promise<void> {
  await c.query(
    `insert into recebimentos (usuario_id, id, pessoa, valor, data) values ($1, $2, $3, $4, $5)
     on conflict (usuario_id, id) do update set pessoa = excluded.pessoa, valor = excluded.valor, data = excluded.data`,
    [uid, x.id, x.pessoa, x.valor, x.data]);
}

export async function salvarAssinatura(c: Conexao, uid: string, x: Assinatura): Promise<void> {
  await c.query(
    `insert into assinaturas (usuario_id, id, nome, cartao_id, valor, dia_cobranca, inicio, fim, pulos)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
     on conflict (usuario_id, id) do update set
       nome = excluded.nome, cartao_id = excluded.cartao_id, valor = excluded.valor, dia_cobranca = excluded.dia_cobranca,
       inicio = excluded.inicio, fim = excluded.fim, pulos = excluded.pulos`,
    [uid, x.id, x.nome, x.cartaoId, x.valor, x.diaCobranca, x.inicio, x.fim, JSON.stringify(x.pulos)]);
}

export async function salvarRenda(c: Conexao, uid: string, x: Renda): Promise<void> {
  await c.query(
    `insert into rendas (usuario_id, id, nome, valor, data, mensal, ate) values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (usuario_id, id) do update set
       nome = excluded.nome, valor = excluded.valor, data = excluded.data, mensal = excluded.mensal, ate = excluded.ate`,
    [uid, x.id, x.nome, x.valor, x.data, x.mensal, x.ate]);
}

export async function salvarViagem(c: Conexao, uid: string, x: Viagem): Promise<void> {
  await c.query(
    `insert into viagens (usuario_id, id, nome, inicio, fim, orcamento, vale, gastos, fora)
     values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb)
     on conflict (usuario_id, id) do update set
       nome = excluded.nome, inicio = excluded.inicio, fim = excluded.fim, orcamento = excluded.orcamento,
       vale = excluded.vale, gastos = excluded.gastos, fora = excluded.fora`,
    [uid, x.id, x.nome, x.inicio, x.fim, x.orcamento, x.vale, JSON.stringify(x.gastos), JSON.stringify(x.fora)]);
}

async function gravarAjustes(c: Conexao, uid: string, a: Ajustes): Promise<void> {
  await c.query(
    `insert into ajustes (usuario_id, saldo, data_saldo, salario, vale, dia_vale, meta) values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (usuario_id) do update set
       saldo = excluded.saldo, data_saldo = excluded.data_saldo, salario = excluded.salario,
       vale = excluded.vale, dia_vale = excluded.dia_vale, meta = excluded.meta`,
    [uid, a.saldo, a.dataSaldo, a.salario, a.vale, a.diaVale, a.meta]);
}

async function gravarCartao(c: Conexao, uid: string, x: Cartao, ordem: number): Promise<void> {
  await c.query(
    `insert into cartoes (usuario_id, id, ordem, nome, limite, dia_fechamento, dia_vencimento, cor)
     values ($1, $2, $3, $4, $5, $6, $7, $8)
     on conflict (usuario_id, id) do update set
       ordem = excluded.ordem, nome = excluded.nome, limite = excluded.limite, dia_fechamento = excluded.dia_fechamento,
       dia_vencimento = excluded.dia_vencimento, cor = excluded.cor`,
    [uid, x.id, ordem, x.nome, x.limite, x.diaFechamento, x.diaVencimento, x.cor]);
}

export async function salvarAjustes(b: Banco, uid: string, ajustes: Ajustes, cartoes: Cartao[]): Promise<void> {
  await b.transacao(async (c) => {
    const atual = await travar(c, uid);
    const ficam = new Set(cartoes.map((x) => x.id));
    for (const x of atual.cartoes.filter((x) => !ficam.has(x.id))) {
      const emUso = [...atual.compras, ...atual.assinaturas].some((i) => i.cartaoId === x.id);
      if (emUso) throw new ErroHttp(409, `O cartão ${x.nome} tem compras ou assinaturas. Mude ou exclua antes.`);
      await c.query('delete from cartoes where usuario_id = $1 and id = $2', [uid, x.id]);
    }
    for (const [i, x] of cartoes.entries()) await gravarCartao(c, uid, x, i);
    if (atual.ajustes && (atual.ajustes.saldo !== ajustes.saldo || atual.ajustes.dataSaldo !== ajustes.dataSaldo)) {
      // Quem digita um saldo novo já descontou o que pagou.
      await esquecerDescontos(c, uid);
    }
    await gravarAjustes(c, uid, ajustes);
  });
}

/** Troca todos os dados da pessoa pelos do backup. */
export async function substituirTudo(b: Banco, uid: string, e: Estado): Promise<void> {
  await b.transacao(async (c) => {
    await c.query('select id from usuarios where id = $1 for update', [uid]);
    // Apagar os cartões leva junto compras, assinaturas, pagamentos e totais do banco (on delete cascade).
    await c.query('delete from cartoes where usuario_id = $1', [uid]);
    await c.query('delete from categorias where usuario_id = $1', [uid]);
    await c.query('delete from rendas where usuario_id = $1', [uid]);
    await c.query('delete from viagens where usuario_id = $1', [uid]);
    await c.query('delete from orcamentos where usuario_id = $1', [uid]);
    await c.query('delete from recebimentos where usuario_id = $1', [uid]);
    await c.query('delete from contas where usuario_id = $1', [uid]);
    for (const x of e.rendas.toReversed()) await salvarRenda(c, uid, x);
    for (const x of e.categorias) await salvarCategoria(c, uid, x);
    for (const [i, x] of e.cartoes.entries()) await gravarCartao(c, uid, x, i);
    // De trás para frente, porque a lista mostra o mais novo primeiro.
    for (const x of e.compras.toReversed()) await salvarCompra(c, uid, x);
    for (const x of e.assinaturas.toReversed()) await salvarAssinatura(c, uid, x);
    for (const x of e.faturasPagas) await gravarPagamento(c, uid, x.cartaoId, x.mes, x.valor, x.descontada);
    for (const x of e.totaisBanco) await salvarTotalBanco(c, uid, x);
    for (const x of e.viagens) await salvarViagem(c, uid, x);
    for (const x of e.orcamentos) await salvarOrcamento(c, uid, x);
    for (const x of e.recebimentos) await salvarRecebimento(c, uid, x);
    for (const x of e.contas) await salvarConta(c, uid, x);
    await gravarAjustes(c, uid, e.ajustes);
  });
}

/** Tira do saldo o que falta da fatura. O valor é calculado aqui, não vem do navegador. */
export async function pagarFatura(b: Banco, uid: string, cartaoId: string, mes: string): Promise<void> {
  await b.transacao(async (c) => {
    const e = await travar(c, uid);
    const cartao = e.cartoes.find((x) => x.id === cartaoId);
    if (!cartao || !e.ajustes) throw new ErroHttp(404, 'Cartão não encontrado.');
    const valor = aPagar(e, cartaoId, mes);
    if (valor <= 0) throw new ErroHttp(409, 'Essa fatura não tem nada a pagar.');
    const [ano = 0, m = 0] = mes.split('-').map(Number);
    const ultimo = new Date(ano, m, 0).getDate();
    const vencimento = `${mes}-${String(Math.min(cartao.diaVencimento, ultimo)).padStart(2, '0')}`;
    const descontada = vencimento > e.ajustes.dataSaldo;
    await gravarPagamento(c, uid, cartaoId, mes, valor, descontada);
    if (descontada) await c.query('update ajustes set saldo = saldo - $2 where usuario_id = $1', [uid, valor]);
  });
}

export async function desmarcarPagamento(b: Banco, uid: string, cartaoId: string, mes: string): Promise<void> {
  await b.transacao(async (c) => {
    await travar(c, uid);
    const apagadas = await c.query(
      'delete from faturas_pagas where usuario_id = $1 and cartao_id = $2 and mes = $3 returning valor, descontada',
      [uid, cartaoId, mes]);
    const devolver = apagadas.filter((x) => x['descontada']).reduce((s, x) => s + Number(x['valor']), 0);
    if (devolver) await c.query('update ajustes set saldo = saldo + $2 where usuario_id = $1', [uid, centavos(devolver)]);
  });
}

function aPagar(e: EstadoSalvo, cartaoId: string, mes: string): number {
  const indice = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5));
  const compras = e.compras
    .filter((x) => x.cartaoId === cartaoId && !x.prevista)
    .filter((x) => {
      const n = indice(mes) - indice(x.primeiraFatura);
      return n >= 0 && n < x.parcelas;
    })
    .reduce((s, x) => s + (x.estorno ? -1 : 1) * (mes === x.primeiraFatura ? x.valorPrimeira ?? x.valorParcela : x.valorParcela), 0);
  const assinaturas = e.assinaturas
    .filter((x) => x.cartaoId === cartaoId && (!x.inicio || mes >= x.inicio) && (!x.fim || mes <= x.fim) && !x.pulos.includes(mes))
    .reduce((s, x) => s + x.valor, 0);
  const pago = e.faturasPagas.filter((x) => x.cartaoId === cartaoId && x.mes === mes).reduce((s, x) => s + x.valor, 0);
  return centavos(compras + assinaturas - pago);
}

async function gravarPagamento(c: Conexao, uid: string, cartaoId: string, mes: string, valor: number, descontada: boolean) {
  await c.query(
    'insert into faturas_pagas (usuario_id, cartao_id, mes, valor, descontada) values ($1, $2, $3, $4, $5)',
    [uid, cartaoId, mes, valor, descontada]);
}

/** Faz dois pedidos da mesma pessoa esperarem um pelo outro (ex.: clique duplo em "pagar"). */
async function travar(c: Conexao, uid: string): Promise<EstadoSalvo> {
  await c.query('select id from usuarios where id = $1 for update', [uid]);
  return lerEstado(c, uid);
}
