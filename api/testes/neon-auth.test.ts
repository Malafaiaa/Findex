import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { criarApp } from '../src/app.ts';
import { abrirBanco, type Banco } from '../src/banco/banco.ts';
import { ErroHttp } from '../src/erros.ts';
import type { NeonAuth } from '../src/neon-auth.ts';

/** Imitação do serviço do Neon: uma pessoa por e-mail e o código sempre 123456. */
function falso() {
  const pessoas = new Map<string, { id: string; nome: string; senha: string; confirmado: boolean }>();
  const conferir = (codigo: string) => { if (codigo !== '123456') throw new ErroHttp(400, 'Código incorreto.'); };
  const auth: NeonAuth = {
    async cadastrar(nome, email, senha) { pessoas.set(email, { id: `n-${email}`, nome, senha, confirmado: false }); },
    async entrar(email, senha) {
      const p = pessoas.get(email);
      if (!p || p.senha !== senha) throw new ErroHttp(401, 'E-mail ou senha incorretos.');
      return p.confirmado ? { id: p.id, nome: p.nome, email } : null;
    },
    async enviarCodigo() {},
    async confirmarEmail(email, codigo) { conferir(codigo); pessoas.get(email)!.confirmado = true; },
    async pedirNovaSenha() {},
    async trocarSenha(email, codigo, senha) { conferir(codigo); pessoas.get(email)!.senha = senha; },
  };
  return auth;
}

describe('login pelo Neon', () => {
  let banco: Banco;
  let app: Awaited<ReturnType<typeof criarApp>>;
  const auth = falso();
  const pedir = (rota: string, payload: object, cookie = '') =>
    app.inject({ method: 'POST', url: `/api/conta/${rota}`, payload, headers: cookie ? { cookie } : {} });
  const eu = async (cookie: string) => (await app.inject({ method: 'GET', url: '/api/conta/eu', headers: { cookie } })).statusCode;
  const cookieDe = (r: Awaited<ReturnType<typeof pedir>>) => String(r.headers['set-cookie']).split(';')[0]!;
  const conta = { nome: 'Gui', email: 'gui@exemplo.com', senha: 'senha-de-teste' };
  let cookie = '';

  before(async () => {
    banco = await abrirBanco({});
    app = await criarApp({ banco, auth });
  });
  after(async () => { await app.close(); await banco.fechar(); });

  it('não abre sessão antes do código', async () => {
    for (const rota of ['cadastro', 'entrar']) {
      const r = await pedir(rota, conta);
      assert.equal(r.statusCode, 202);
      assert.equal(r.headers['set-cookie'], undefined);
    }
    assert.equal((await pedir('verificar', { ...conta, codigo: '000000' })).statusCode, 400);
    assert.equal((await banco.query('select * from usuarios')).length, 0);
  });
  it('entra com o código certo e não guarda a senha', async () => {
    const r = await pedir('verificar', { ...conta, codigo: '123456' });
    assert.equal(r.statusCode, 200);
    cookie = cookieDe(r);
    assert.equal(await eu(cookie), 200);
    assert.equal((await banco.query('select senha from usuarios'))[0]!['senha'], null);
  });
  it('trocar a senha fecha as sessões abertas', async () => {
    assert.equal((await pedir('nova-senha', { email: conta.email, codigo: '123456', senha: 'outra-senha' })).statusCode, 204);
    assert.equal(await eu(cookie), 401);
    cookie = cookieDe(await pedir('entrar', { ...conta, senha: 'outra-senha' }));
  });
  it('com o cadastro fechado, quem se cadastrou direto no Neon não entra', async () => {
    const fechado = await criarApp({ banco, auth, permitirCadastro: false });
    await auth.cadastrar('Intruso', 'x@exemplo.com', 'senha-de-teste');
    await auth.confirmarEmail('x@exemplo.com', '123456');
    const entrar = (payload: object) => fechado.inject({ method: 'POST', url: '/api/conta/entrar', payload });
    assert.equal((await entrar({ email: 'x@exemplo.com', senha: 'senha-de-teste' })).statusCode, 403);
    assert.equal((await entrar({ email: conta.email, senha: 'outra-senha' })).statusCode, 200);
    await fechado.close();
  });
  it('excluir pede a senha e apaga os dados e o login', async () => {
    await banco.query('create schema neon_auth');
    await banco.query('create table neon_auth."user" (id text)');
    await banco.query(`insert into neon_auth."user" values ('n-${conta.email}'), ('outra')`);
    assert.equal((await pedir('excluir', { senha: 'errada' }, cookie)).statusCode, 403);
    assert.deepEqual((await pedir('excluir', { senha: 'outra-senha' }, cookie)).json(), { loginApagado: true });
    assert.equal((await banco.query('select * from usuarios')).length, 0);
    assert.deepEqual(await banco.query('select id from neon_auth."user"'), [{ id: 'outra' }]);
  });
});
