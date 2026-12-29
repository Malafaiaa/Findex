import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { criarApp } from '../src/app.ts';
import { abrirBanco, type Banco } from '../src/banco/banco.ts';
import type { NeonAuth } from '../src/neon-auth.ts';
import { configurarOpenFinance, criarPluggy, diaLocal } from '../src/pluggy.ts';

const ITEM = '11111111-2222-3333-4444-555555555555';
const OUTRO = '99999999-2222-3333-4444-555555555555';

/** Imitação da Pluggy. Guarda os pedidos para conferir o que foi enviado. */
function pluggyFalsa(trocas: Record<string, { status?: number; corpo: unknown }> = {}) {
  const pedidos: string[] = [];
  const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = new URL(String(url));
    pedidos.push(`${init?.method ?? 'GET'} ${u.host}${u.pathname}`);
    const pagina = u.searchParams.get('after');
    const troca = trocas[u.pathname];
    const corpo = troca?.corpo ?? {
      '/auth': { apiKey: 'chave' },
      [`/items/${ITEM}`]: { status: 'UPDATED', lastUpdatedAt: '2026-12-28T10:00:00.000Z' },
      '/accounts': { results: [
        { id: 'conta', type: 'BANK', name: 'Conta', owner: 'Fulano de Tal', taxNumber: '123.456.789-00' },
        { id: 'cartao', type: 'CREDIT', name: 'Cartão Neon', number: '**** 1033', owner: 'Fulano de Tal' },
      ] },
      '/bills': { results: [{ id: 'f1', dueDate: '2026-12-05T03:00:00.000Z', totalAmount: 90.5 }] },
      '/v2/transactions': pagina
        ? { results: [{ id: 't3', type: 'CREDIT', operationType: 'PAGAMENTO_FATURA', description: 'Pgto', amount: -90.5, date: '2026-12-04T15:00:00.000Z' }], next: null }
        : { results: [
            { id: 't1', type: 'DEBIT', operationType: 'PAGAMENTO', description: 'Uber', amount: 10.96, date: '2026-12-08T01:30:00.000Z', status: 'PENDING', creditCardMetadata: { billForecastDate: '2027-01' } },
            { id: 't2', type: 'DEBIT', description: 'Loja 2/6', amount: 104.26, date: '2026-12-04T00:00:00.000Z', creditCardMetadata: { installmentNumber: 2, totalInstallments: 6, purchaseDate: '2026-11-04T03:00:00.000Z', billId: 'f1' } },
          ], next: 'https://malvado.exemplo/v2/transactions?after=abc%3D' },
    }[u.pathname];
    return new Response(JSON.stringify(corpo ?? {}), { status: troca?.status ?? (corpo ? 200 : 404) });
  }) as typeof fetch;
  return { buscar, pedidos };
}
const chaves = { clientId: 'id', clientSecret: 'segredo-da-pluggy', itens: [ITEM] };

describe('ler os bancos', () => {
  it('junta as páginas e entrega só os dados do cartão', async () => {
    const { buscar, pedidos } = pluggyFalsa();
    const r = await criarPluggy(chaves, buscar).ler();
    assert.equal(r.avisos.length, 0);
    assert.deepEqual(r.cartoes.map((c) => [c.nome, c.final, c.faturas]), [['Cartão Neon', '1033', [{ id: 'f1', vencimento: '2026-12-05', total: 90.5 }]]]);
    assert.deepEqual(r.cartoes[0]!.cobrancas, [
      { id: 't1', nome: 'Uber', data: '2026-12-07', dataCompra: null, valor: 10.96, tipo: 'compra', parcela: null, parcelas: null, faturaId: null, previsao: '2027-01', aberta: true },
      { id: 't2', nome: 'Loja 2/6', data: '2026-12-04', dataCompra: '2026-11-04', valor: 104.26, tipo: 'compra', parcela: 2, parcelas: 6, faturaId: 'f1', previsao: null, aberta: false },
      { id: 't3', nome: 'Pgto', data: '2026-12-04', dataCompra: null, valor: 90.5, tipo: 'pagamento', parcela: null, parcelas: null, faturaId: null, previsao: null, aberta: false },
    ]);
    assert.ok(!/Fulano|123\.456/.test(JSON.stringify(r)));
    // A chave só vai para a Pluggy, mesmo com outro endereço em "next", e só para consultar.
    assert.ok(pedidos.every((p) => p === 'POST api.pluggy.ai/auth' || p.startsWith('GET api.pluggy.ai/')), pedidos.join());
  });
  it('um banco com erro não derruba os outros', async () => {
    const r = await criarPluggy({ ...chaves, itens: [OUTRO, ITEM] }, pluggyFalsa().buscar).ler();
    assert.equal(r.cartoes.length, 1);
    assert.match(r.avisos[0]!, /^Conexão 1:/);
  });
  it('avisa quando a autorização venceu', async () => {
    const corpo = { status: 'LOGIN_ERROR', error: { code: 'USER_AUTHORIZATION_EXPIRED' } };
    const r = await criarPluggy(chaves, pluggyFalsa({ [`/items/${ITEM}`]: { corpo }, '/accounts': { corpo: { results: [] } } }).buscar).ler();
    assert.match(r.avisos.join(), /autorizada de novo/);
  });
  it('chave errada explica onde arrumar e não mostra o segredo', async () => {
    await assert.rejects(criarPluggy(chaves, pluggyFalsa({ '/auth': { status: 401, corpo: { message: 'x' } } }).buscar).ler(),
      (e: Error) => /PLUGGY_CLIENT_SECRET/.test(e.message) && !e.message.includes('segredo-da-pluggy'));
  });
  it('usa o dia de Brasília', () => {
    assert.deepEqual(['2026-12-20', '2026-12-20T00:00:00.000Z', '2026-12-21T02:59:00.000Z', 'x', null].map(diaLocal),
      ['2026-12-20', '2026-12-20', '2026-12-20', null, null]);
  });
});

describe('configuração', () => {
  const env = { OPEN_FINANCE_EMAIL: 'Dono@Exemplo.com', PLUGGY_CLIENT_ID: 'a', PLUGGY_CLIENT_SECRET: 'b', PLUGGY_ITEM_IDS: `${ITEM}, ${OUTRO}` };
  it('desligado se vazio, erro se pela metade ou sem login verificado', () => {
    assert.equal(configurarOpenFinance({ PLUGGY_CLIENT_ID: '' }, false), undefined);
    assert.equal(configurarOpenFinance(env, true)?.dono, 'dono@exemplo.com');
    assert.throws(() => configurarOpenFinance({ ...env, OPEN_FINANCE_EMAIL: ' ' }, true), /OPEN_FINANCE_EMAIL/);
    assert.throws(() => configurarOpenFinance({ ...env, PLUGGY_ITEM_IDS: 'abc' }, true), /Item IDs/);
    assert.throws(() => configurarOpenFinance(env, false), /login do Neon/);
  });
});

describe('só o dono', () => {
  let banco: Banco;
  let app: Awaited<ReturnType<typeof criarApp>>;
  let leituras = 0;
  const auth = { entrar: async (email: string) => ({ id: email, nome: 'x', email }) } as unknown as NeonAuth;
  const entrar = async (email: string) => {
    const r = await app.inject({ method: 'POST', url: '/api/conta/entrar', payload: { email, senha: 'x' } });
    return String(r.headers['set-cookie']).split(';')[0]!;
  };
  const ver = (rota: string, cookie = '') => app.inject({ method: 'GET', url: `/api/open-finance${rota}`, headers: cookie ? { cookie } : {} });

  before(async () => {
    banco = await abrirBanco({});
    app = await criarApp({ banco, auth, openFinance: { dono: 'dono@exemplo.com', pluggy: { ler: async () => (leituras++, { cartoes: [], avisos: [] }) } } });
  });
  after(async () => { await app.close(); await banco.fechar(); });

  it('o dono vê, as outras contas não', async () => {
    const [dono, outra] = [await entrar('Dono@exemplo.com'), await entrar('outra@exemplo.com')];
    assert.deepEqual((await ver('', dono)).json(), { ativo: true });
    assert.equal((await ver('/cartoes', dono)).statusCode, 200);
    assert.deepEqual((await ver('', outra)).json(), { ativo: false });
    assert.equal((await ver('/cartoes', outra)).statusCode, 404);
    assert.equal((await ver('/cartoes')).statusCode, 401);
    assert.equal(leituras, 1);
  });
  it('desligado, ninguém vê', async () => {
    const sem = await criarApp({ banco, auth });
    const cookie = await entrar('dono@exemplo.com');
    assert.deepEqual((await sem.inject({ method: 'GET', url: '/api/open-finance', headers: { cookie } })).json(), { ativo: false });
    assert.equal((await sem.inject({ method: 'GET', url: '/api/open-finance/cartoes', headers: { cookie } })).statusCode, 404);
    await sem.close();
  });
});
