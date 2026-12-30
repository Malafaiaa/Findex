import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { criarApp } from '../src/app.ts';
import { calendarioDeVencimentos } from '../src/lembretes.ts';
import { abrirBanco, enderecoDoBanco, type Banco } from '../src/banco/banco.ts';

let banco: Banco;
let app: Awaited<ReturnType<typeof criarApp>>;
let ana = '';
let bia = '';

const estado = {
  cartoes: [
    { id: 'roxo', nome: 'Roxo', limite: 1000, diaFechamento: 12, diaVencimento: 19, cor: '#a855f7' },
    { id: 'azul', nome: 'Azul', limite: 500, diaFechamento: 31, diaVencimento: 5, cor: '#22b8f0' },
  ],
  compras: [
    { id: 'c1', descricao: 'Tênis', cartaoId: 'roxo', valorParcela: 100.1, parcelas: 3, dataCompra: null, primeiraFatura: '2027-01', categoria: 'Roupas', prevista: false, ativa: true, valorPrimeira: 100.12, estorno: false, pessoa: 'Mãe' },
    { id: 'c2', descricao: 'Viagem', cartaoId: 'roxo', valorParcela: 500, parcelas: 1, dataCompra: '2026-12-20', primeiraFatura: '2027-01', categoria: 'Lazer', prevista: true, ativa: true, valorPrimeira: null, estorno: false, pessoa: null },
  ],
  assinaturas: [{ id: 'a1', nome: 'Música', cartaoId: 'roxo', valor: 20.2, diaCobranca: null, inicio: '2026-10', fim: '2027-01', pulos: ['2026-11'] }],
  ajustes: { saldo: 1000, dataSaldo: '2026-12-31', salario: 2000, vale: 0, diaVale: 15, meta: 300 },
  faturasPagas: [],
  categorias: [{ id: 'k1', nome: 'Pets', icone: 'paw-print', cor: '#22c55e' }],
  totaisBanco: [{ cartaoId: 'roxo', mes: '2027-01', valor: 120.3, dia: '2026-12-28' }],
  rendas: [
    { id: 'r1', nome: 'Freela', valor: 350.5, data: '2027-01-10', mensal: false, ate: null },
    { id: 'r2', nome: 'Aluguel', valor: 500, data: '2027-01-31', mensal: true, ate: '2027-06' },
  ],
  viagens: [{
    id: 'v1', nome: 'Praia', inicio: '2027-01-08', fim: '2027-01-13', orcamento: 600, vale: 200, fora: ['c1'],
    gastos: [{ id: 'g1', descricao: 'Almoço', valor: 45.9, data: '2027-01-08', vale: true }],
  }],
  orcamentos: [{ categoria: 'Pets', valor: 150 }],
  recebimentos: [{ id: 'p1', pessoa: 'Mãe', valor: 50, data: '2026-12-30' }],
  contas: [{ id: 'l1', nome: 'Luz', mes: '2027-01', dia: 10, valor: 120.5, origem: 'salario', paga: false, descontada: false }],
};

const pedir = (cookie: string, method: 'GET' | 'PUT' | 'POST' | 'DELETE', url: string, payload?: object) =>
  app.inject({ method, url: `/api${url}`, payload, headers: cookie ? { cookie } : {} });

async function cadastrar(nome: string): Promise<string> {
  const r = await pedir('', 'POST', '/conta/cadastro', { nome, email: `${nome}@Exemplo.com`, senha: 'senha-de-teste' });
  assert.equal(r.statusCode, 201, r.body);
  return String(r.headers['set-cookie']).split(';')[0]!;
}

before(async () => {
  // Sem TEST_DATABASE_URL, usa um banco na memória. Se definir, aponte para um banco vazio.
  banco = await abrirBanco({ url: process.env['TEST_DATABASE_URL'] });
  app = await criarApp({ banco });
  ana = await cadastrar('ana');
  bia = await cadastrar('bia');
});
after(async () => {
  await app.close();
  await banco.fechar();
});

describe('lembretes', () => {
  const linhas = (diaVencimento: number, hoje: string, nome = 'Azul') =>
    calendarioDeVencimentos([{ ...estado.cartoes[0]!, nome, diaVencimento }], hoje).split('\r\n');
  it('começa no próximo vencimento', () => {
    assert.ok(linhas(5, '2026-12-05').includes('DTSTART;VALUE=DATE:20261205'));
    assert.ok(linhas(5, '2026-12-06').includes('DTSTART;VALUE=DATE:20270105'));
    assert.ok(linhas(5, '2026-12-06').includes('RRULE:FREQ=MONTHLY;BYMONTHDAY=5'));
  });
  it('dia 31 vale como último dia nos meses curtos', () => {
    assert.ok(linhas(31, '2027-02-10').includes('DTSTART;VALUE=DATE:20270228'));
    assert.ok(linhas(31, '2027-02-10').includes('RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1'));
  });
  it('protege o nome e respeita o tamanho da linha', () => {
    const l = linhas(5, '2026-12-05', 'Cartão, da; Mãe çççççççççççççççççççç');
    assert.ok(l.some((x) => x.includes('Cartão\\, da\\; Mãe')));
    assert.ok(l.every((x) => Buffer.byteLength(x) <= 75));
  });
});

describe('banco', () => {
  it('aceita o endereço puro ou o comando psql do Neon, e não mostra a senha no erro', () => {
    const url = 'postgresql://u:segredo@ep-x.neon.tech/db?sslmode=require';
    assert.equal(enderecoDoBanco(` ${url} `), url);
    assert.equal(enderecoDoBanco(`psql '${url}'`), url);
    assert.equal(enderecoDoBanco(''), undefined);
    assert.throws(() => enderecoDoBanco('u:segredo@ep-x'), (e: Error) => !e.message.includes('segredo'));
  });
});

describe('data da compra', () => {
  it('guarda, altera e aceita compra sem data', async () => {
    const cookie = await cadastrar('datas');
    // Backup antigo: a compra nem tem o campo.
    const { dataCompra: _, ...semData } = estado.compras[0]!;
    assert.equal((await pedir(cookie, 'PUT', '/dados', { ...estado, compras: [semData] })).statusCode, 200);
    const ler = async () => (await pedir(cookie, 'GET', '/dados')).json().compras.find((c: { id: string }) => c.id === 'c1').dataCompra;
    assert.equal(await ler(), null);
    const c1 = { ...estado.compras[0], dataCompra: '2026-12-10' };
    await pedir(cookie, 'PUT', '/dados', { ...estado, compras: [c1] });
    assert.equal(await ler(), '2026-12-10');
    assert.equal((await pedir(cookie, 'PUT', '/dados', { ...estado, compras: [{ ...c1, dataCompra: '10/12/2026' }] })).statusCode, 400);
    await pedir(cookie, 'POST', '/conta/excluir', { senha: 'senha-de-teste' });
  });
});

describe('conta', () => {
  it('não guarda a senha nem o token em texto puro', async () => {
    const [u] = await banco.query("select senha from usuarios where email = 'ana@exemplo.com'");
    assert.ok(!u!['senha'].includes('senha-de-teste'));
    const sessoes = await banco.query('select token_hash from sessoes');
    assert.ok(sessoes.every((s) => !ana.includes(s['token_hash'])));
  });
  it('protege o cookie contra leitura por script', async () => {
    const r = await pedir('', 'POST', '/conta/entrar', { email: 'ANA@exemplo.com', senha: 'senha-de-teste' });
    assert.equal(r.statusCode, 200);
    assert.match(String(r.headers['set-cookie']), /HttpOnly; SameSite=Lax/);
  });
  it('dá a mesma resposta para e-mail inexistente e senha errada', async () => {
    const a = await pedir('', 'POST', '/conta/entrar', { email: 'ana@exemplo.com', senha: 'errada' });
    const b = await pedir('', 'POST', '/conta/entrar', { email: 'ninguem@exemplo.com', senha: 'errada' });
    assert.equal(a.statusCode, 401);
    assert.equal(b.statusCode, 401);
    assert.equal(a.body, b.body);
  });
  it('recusa e-mail repetido e senha curta', async () => {
    const dados = { nome: 'x', email: 'ana@exemplo.com', senha: 'senha-de-teste' };
    assert.equal((await pedir('', 'POST', '/conta/cadastro', dados)).statusCode, 409);
    assert.equal((await pedir('', 'POST', '/conta/cadastro', { ...dados, email: 'y@y.com', senha: '123' })).statusCode, 400);
  });
  it('fecha o cadastro quando configurado', async () => {
    const fechado = await criarApp({ banco, permitirCadastro: false });
    const r = await fechado.inject({ method: 'POST', url: '/api/conta/cadastro', payload: {} });
    assert.equal(r.statusCode, 403);
    await fechado.close();
  });
  it('sair invalida a sessão no servidor', async () => {
    const r = await pedir('', 'POST', '/conta/entrar', { email: 'ana@exemplo.com', senha: 'senha-de-teste' });
    const cookie = String(r.headers['set-cookie']).split(';')[0]!;
    await pedir(cookie, 'POST', '/conta/sair');
    assert.equal((await pedir(cookie, 'GET', '/dados')).statusCode, 401);
  });
});

describe('finanças', () => {
  it('exige login em todas as rotas', async () => {
    for (const [m, u] of [['GET', '/dados'], ['PUT', '/dados'], ['PUT', '/ajustes'], ['DELETE', '/compras/c1'], ['PUT', '/rendas/r1'], ['PUT', '/contas/l1'], ['POST', '/planilha'], ['PUT', '/viagens/v1'], ['PUT', '/faturas/roxo/2027-01/pagamento']] as const) {
      assert.equal((await pedir('', m, u, m === 'PUT' ? {} : undefined)).statusCode, 401, u);
    }
  });
  it('guarda e devolve os dados iguais, na mesma ordem', async () => {
    const r = await pedir(ana, 'PUT', '/dados', estado);
    assert.equal(r.statusCode, 200, r.body);
    assert.deepEqual(r.json(), estado);
  });
  it('não mistura os dados de duas pessoas', async () => {
    assert.deepEqual((await pedir(bia, 'GET', '/dados')).json().compras, []);
    await pedir(bia, 'DELETE', '/compras/c1');
    assert.equal((await pedir(ana, 'GET', '/dados')).json().compras.length, 2);
    // Bia não tem o cartão "roxo": não pode lançar no da Ana.
    assert.equal((await pedir(bia, 'PUT', '/compras/c9', estado.compras[0])).statusCode, 400);
  });
  it('importa em lote: tudo ou nada, e só na conta certa', async () => {
    const nova = { ...estado.compras[0], id: 'imp-1' };
    const enviar = (cookie: string, corpo: object) => pedir(cookie, 'POST', '/compras/importar', corpo);
    assert.equal((await enviar(ana, { compras: [nova, { ...nova, id: 'imp-2', cartaoId: 'nada' }], tirar: ['c1'] })).statusCode, 400);
    assert.deepEqual((await pedir(ana, 'GET', '/dados')).json(), estado);
    await enviar(bia, { compras: [], tirar: ['c1'] });
    const r = await enviar(ana, { compras: [nova], tirar: ['c2'] });
    assert.deepEqual(r.json().compras.map((c: { id: string }) => c.id), ['imp-1', 'c1']);
    await pedir(ana, 'PUT', '/dados', estado);
  });
  it('categorias: renomear leva as compras, apagar manda para Outros', async () => {
    const pets = estado.categorias[0]!;
    const deC1 = (r: Awaited<ReturnType<typeof pedir>>) => r.json().compras.find((c: { id: string }) => c.id === 'c1').categoria;
    await pedir(ana, 'PUT', '/compras/c1', { ...estado.compras[0], categoria: 'Pets' });
    await pedir(bia, 'DELETE', '/categorias/k1');
    assert.equal(deC1(await pedir(ana, 'PUT', '/categorias/k1', { ...pets, nome: 'Cachorro' })), 'Cachorro');
    assert.equal((await pedir(ana, 'PUT', '/categorias/k2', { ...pets, nome: 'cachorro' })).statusCode, 409);
    assert.equal(deC1(await pedir(ana, 'DELETE', '/categorias/k1')), 'Outros');
    assert.deepEqual((await pedir(ana, 'PUT', '/dados', estado)).json(), estado);
  });
  it('paga só o que foi comprado, uma vez, e devolve ao desmarcar', async () => {
    const url = '/faturas/roxo/2027-01/pagamento';
    const respostas = await Promise.all([pedir(ana, 'PUT', url), pedir(ana, 'PUT', url)]);
    assert.deepEqual(respostas.map((r) => r.statusCode).sort(), [200, 409]);
    const pago = (await pedir(ana, 'GET', '/dados')).json();
    assert.equal(pago.ajustes.saldo, 879.68); // 1000 - 100,12 (1ª parcela) - 20,20, sem a viagem prevista
    assert.deepEqual((await pedir(ana, 'DELETE', url)).json(), estado);
  });
  it('não devolve o valor se o saldo foi corrigido à mão', async () => {
    const url = '/faturas/roxo/2027-01/pagamento';
    await pedir(ana, 'PUT', url);
    await pedir(ana, 'PUT', '/ajustes', { cartoes: estado.cartoes, ajustes: { ...estado.ajustes, saldo: 850 } });
    assert.equal((await pedir(ana, 'DELETE', url)).json().ajustes.saldo, 850);
  });
  it('guarda o total do banco por fatura, só na conta certa', async () => {
    await pedir(ana, 'PUT', '/dados', estado);
    const url = '/faturas/roxo/2027-02/total-banco';
    const enviar = (cookie: string, corpo: object) => pedir(cookie, 'PUT', url, corpo);
    assert.equal((await enviar(ana, { valor: 10, dia: '2027-01-20' })).statusCode, 200);
    const r = await enviar(ana, { valor: 752.4, dia: '2027-01-21' });
    assert.deepEqual(r.json().totaisBanco, [...estado.totaisBanco, { cartaoId: 'roxo', mes: '2027-02', valor: 752.4, dia: '2027-01-21' }]);
    assert.equal((await enviar(bia, { valor: 1, dia: '2027-01-21' })).statusCode, 400);
    assert.equal((await enviar(ana, { valor: -1, dia: '2027-01-21' })).statusCode, 400);
    await pedir(bia, 'DELETE', url);
    assert.equal((await pedir(ana, 'GET', '/dados')).json().totaisBanco.length, 2);
    assert.deepEqual((await pedir(ana, 'DELETE', url)).json(), estado);
  });
  it('rendas: cria, altera, apaga e recusa valor errado, só na conta certa', async () => {
    const r1 = estado.rendas[0]!;
    const nova = { ...r1, id: 'r3', nome: 'Venda' };
    assert.deepEqual((await pedir(ana, 'PUT', '/rendas/r3', nova)).json().rendas, [nova, ...estado.rendas]);
    assert.equal((await pedir(ana, 'PUT', '/rendas/r3', { ...nova, valor: 99.9 })).json().rendas[0].valor, 99.9);
    for (const x of [{ valor: 0 }, { data: '10/01/2027' }, { mensal: true, ate: '2026-12' }, { nome: ' ' }]) {
      assert.equal((await pedir(ana, 'PUT', '/rendas/r3', { ...nova, ...x })).statusCode, 400, JSON.stringify(x));
    }
    assert.deepEqual((await pedir(bia, 'DELETE', '/rendas/r3')).json().rendas, []);
    assert.equal((await pedir(ana, 'GET', '/dados')).json().rendas.length, 3);
    assert.deepEqual((await pedir(ana, 'DELETE', '/rendas/r3')).json(), estado);
  });
  it('viagens: salva, recusa datas trocadas e não mistura contas', async () => {
    const v = { ...estado.viagens[0]!, id: 'v2', inicio: '2027-02-01', fim: '2027-02-03' };
    assert.deepEqual((await pedir(ana, 'PUT', '/viagens/v2', v)).json().viagens, [...estado.viagens, v]);
    assert.equal((await pedir(ana, 'PUT', '/viagens/v2', { ...v, fim: '2027-01-31' })).statusCode, 400);
    assert.equal((await pedir(ana, 'PUT', '/viagens/v2', { ...v, gastos: [{ ...v.gastos[0], valor: 0 }] })).statusCode, 400);
    assert.deepEqual((await pedir(bia, 'DELETE', '/viagens/v2')).json().viagens, []);
    assert.deepEqual((await pedir(ana, 'DELETE', '/viagens/v2')).json(), estado);
  });
  it('orçamento segue a categoria: renomeia, apaga e zera', async () => {
    const pets = estado.categorias[0]!;
    assert.deepEqual((await pedir(ana, 'PUT', '/categorias/k1', { ...pets, nome: 'Bichos' })).json().orcamentos, [{ categoria: 'Bichos', valor: 150 }]);
    assert.deepEqual((await pedir(ana, 'DELETE', '/categorias/k1')).json().orcamentos, []);
    await pedir(ana, 'PUT', '/orcamentos', { categoria: 'Lazer', valor: 10 });
    assert.deepEqual((await pedir(ana, 'PUT', '/orcamentos', { categoria: 'Lazer', valor: 99.9 })).json().orcamentos, [{ categoria: 'Lazer', valor: 99.9 }]);
    assert.deepEqual((await pedir(bia, 'GET', '/dados')).json().orcamentos, []);
    assert.deepEqual((await pedir(ana, 'PUT', '/orcamentos', { categoria: 'Lazer', valor: 0 })).json().orcamentos, []);
    assert.deepEqual((await pedir(ana, 'PUT', '/dados', estado)).json(), estado);
  });
  it('recebimentos: só na conta certa', async () => {
    const novo = { id: 'p2', pessoa: 'Zé', valor: 12.5, data: '2026-12-31' };
    assert.deepEqual((await pedir(ana, 'PUT', '/recebimentos/p2', novo)).json().recebimentos, [novo, ...estado.recebimentos]);
    assert.equal((await pedir(ana, 'PUT', '/recebimentos/p2', { ...novo, valor: -1 })).statusCode, 400);
    await pedir(bia, 'DELETE', '/recebimentos/p2');
    assert.equal((await pedir(ana, 'GET', '/dados')).json().recebimentos.length, 2);
    assert.deepEqual((await pedir(ana, 'DELETE', '/recebimentos/p2')).json(), estado);
  });
  it('fatura: estorno desconta e assinatura vale só no período', async () => {
    const pagar = async (compras: object[], mes: string) => {
      await pedir(ana, 'PUT', '/dados', { ...estado, compras });
      return (await pedir(ana, 'PUT', `/faturas/roxo/${mes}/pagamento`)).json().faturasPagas[0]?.valor;
    };
    const c1 = estado.compras[0]!;
    assert.equal(await pagar([c1, { ...c1, id: 'e', parcelas: 1, valorParcela: 30, valorPrimeira: null, estorno: true }], '2027-01'), 90.32);
    assert.equal(await pagar([c1], '2027-02'), 100.1); // a assinatura acabou em janeiro
    assert.equal((await pedir(ana, 'PUT', '/assinaturas/a1', { ...estado.assinaturas[0], fim: '2026-09' })).statusCode, 400);
    assert.deepEqual((await pedir(ana, 'PUT', '/dados', estado)).json(), estado);
  });
  it('contas: pagar tira do saldo uma vez só, desmarcar devolve', async () => {
    const saldo = async (m: 'PUT' | 'DELETE', url: string, corpo?: object) => (await pedir(ana, m, url, corpo)).json().ajustes.saldo;
    const luz = estado.contas[0]!;
    assert.equal(await saldo('PUT', '/contas/l1/pagamento'), 879.5);
    assert.equal(await saldo('PUT', '/contas/l1/pagamento'), 879.5);
    assert.equal(await saldo('PUT', '/contas/l1', { ...luz, valor: 100 }), 900);
    assert.equal(await saldo('DELETE', '/contas/l1/pagamento'), 1000);
    assert.equal((await pedir(bia, 'PUT', '/contas/l1/pagamento')).statusCode, 404);
    assert.equal(await saldo('PUT', '/contas/l1', { ...luz, paga: true, descontada: true }), 1000);
    assert.deepEqual((await pedir(ana, 'GET', '/dados')).json(), estado);
    await pedir(ana, 'PUT', '/contas/l1/pagamento');
    // Saldo novo já está sem a conta: desmarcar não devolve de novo.
    await pedir(ana, 'PUT', '/ajustes', { ajustes: { ...estado.ajustes, saldo: 700 }, cartoes: estado.cartoes });
    assert.equal(await saldo('DELETE', '/contas/l1/pagamento'), 700);
    assert.deepEqual((await pedir(ana, 'PUT', '/dados', estado)).json(), estado);
  });
  it('planilha: grava tudo junto, desfaz e não deixa pela metade', async () => {
    const conta = { ...estado.contas[0]!, id: 'pl-1', nome: 'Aluguel', paga: true };
    const r = (await pedir(ana, 'POST', '/planilha', {
      contas: [conta], rendas: [{ ...estado.rendas[0]!, id: 'pl-2' }], saldo: { valor: 50, dia: '2026-12-30' },
    })).json();
    assert.deepEqual([r.contas.length, r.rendas.length, r.ajustes.saldo, r.ajustes.dataSaldo], [2, estado.rendas.length + 1, 50, '2026-12-30']);
    const ruim = { ...estado.compras[0]!, id: 'pl-3', cartaoId: 'nao-existe' };
    assert.equal((await pedir(ana, 'POST', '/planilha', { contas: [{ ...conta, id: 'pl-4' }], compras: [ruim] })).statusCode, 400);
    assert.equal((await pedir(ana, 'GET', '/dados')).json().contas.length, 2);
    const volta = { tirar: ['pl-1', 'pl-2'], saldo: { valor: estado.ajustes.saldo, dia: estado.ajustes.dataSaldo } };
    assert.deepEqual((await pedir(ana, 'POST', '/planilha', volta)).json(), estado);
  });
  it('calendário de vencimentos: precisa de login e não leva valores', async () => {
    assert.equal((await pedir('', 'GET', '/lembretes.ics')).statusCode, 401);
    const r = await pedir(ana, 'GET', '/lembretes.ics');
    assert.match(String(r.headers['content-type']), /text\/calendar/);
    assert.equal(r.body.match(/BEGIN:VEVENT/g)?.length, 2);
    assert.ok(!/1000|500|R\$/.test(r.body));
  });
  it('carrega backup antigo, sem os totais do banco nem as rendas', async () => {
    const { totaisBanco: _, rendas: _r, viagens: _v, orcamentos: _o, recebimentos: _p, contas: _c, ...antigo } = estado;
    const salvo = (await pedir(ana, 'PUT', '/dados', antigo)).json();
    assert.deepEqual([salvo.totaisBanco, salvo.rendas, salvo.viagens, salvo.orcamentos, salvo.recebimentos, salvo.contas], [[], [], [], [], [], []]);
    assert.deepEqual((await pedir(ana, 'PUT', '/dados', estado)).json(), estado);
  });
  it('só remove cartão sem uso', async () => {
    const [roxo, azul] = estado.cartoes;
    assert.equal((await pedir(ana, 'PUT', '/ajustes', { ajustes: estado.ajustes, cartoes: [azul] })).statusCode, 409);
    const r = await pedir(ana, 'PUT', '/ajustes', { ajustes: estado.ajustes, cartoes: [roxo] });
    assert.deepEqual(r.json().cartoes, [roxo]);
  });
  it('backup com erro não apaga o que já existia', async () => {
    const ruim = { ...estado, compras: [{ ...estado.compras[0], cartaoId: 'nao-existe' }] };
    assert.equal((await pedir(ana, 'PUT', '/dados', ruim)).statusCode, 400);
    assert.equal((await pedir(ana, 'GET', '/dados')).json().compras.length, 2);
  });
  it('recusa valores inválidos', async () => {
    const c = estado.compras[0];
    for (const x of [{ ...c, valorParcela: -1 }, { ...c, parcelas: 0 }, { ...c, primeiraFatura: '2027-13' }, { ...c, descricao: ' ' }]) {
      assert.equal((await pedir(ana, 'PUT', '/compras/c1', x)).statusCode, 400);
    }
  });
});

describe('excluir conta', () => {
  it('pede a senha e apaga tudo', async () => {
    assert.equal((await pedir(ana, 'POST', '/conta/excluir', { senha: 'errada' })).statusCode, 403);
    assert.equal((await pedir(ana, 'POST', '/conta/excluir', { senha: 'senha-de-teste' })).statusCode, 204);
    assert.equal((await pedir(ana, 'GET', '/dados')).statusCode, 401);
    assert.equal((await banco.query('select * from compras')).length, 0);
  });
});
