import type { FastifyInstance } from 'fastify';
import type { Banco } from '../banco/banco.ts';
import { ErroHttp } from '../erros.ts';
import { cadastro, codigoComSenha, credenciais } from '../esquemas.ts';
import type { NeonAuth, PessoaAuth } from '../neon-auth.ts';
import type { Sessoes, Usuario } from './conta.ts';

/** Login pelo Better Auth do Neon: cadastro com código por e-mail e troca de senha. */
export async function rotasContaNeon(
  app: FastifyInstance,
  { banco, sessoes, auth, permitirCadastro }: { banco: Banco; sessoes: Sessoes; auth: NeonAuth; permitirCadastro: boolean },
) {
  const limite = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } };
  const limiteEmail = { config: { rateLimit: { max: 3, timeWindow: '1 minute' } } };
  const verificar = { verificar: true };

  /** Encontra ou cria a pessoa no nosso banco. Só chega aqui com o e-mail confirmado. */
  const usuarioDe = (p: PessoaAuth): Promise<Usuario> =>
    banco.transacao(async (c) => {
      const [conhecido] = await c.query('select id, nome, email from usuarios where auth_id = $1', [p.id]);
      if (conhecido) return conhecido as Usuario;
      const [antigo] = await c.query(
        'update usuarios set auth_id = $1, senha = null where email = $2 returning id, nome, email', [p.id, p.email]);
      if (antigo) {
        // A conta era do login antigo: quem estava dentro com aquela senha sai.
        await c.query('delete from sessoes where usuario_id = $1', [antigo['id']]);
        return antigo as Usuario;
      }
      if (!permitirCadastro) throw new ErroHttp(403, 'O cadastro de novas contas está fechado.');
      const [novo] = await c.query(
        'insert into usuarios (nome, email, auth_id) values ($1, $2, $3) returning id, nome, email', [p.nome, p.email, p.id]);
      return novo as Usuario;
    });

  app.get('/opcoes', async () => ({ porEmail: true }));

  app.post('/cadastro', limite, async (req, res) => {
    if (!permitirCadastro) throw new ErroHttp(403, 'O cadastro de novas contas está fechado.');
    const { nome, email, senha } = cadastro.parse(req.body);
    await auth.cadastrar(nome, email, senha);
    return res.status(202).send(verificar);
  });

  app.post('/entrar', limite, async (req, res) => {
    const { email, senha } = credenciais.parse(req.body);
    const pessoa = await auth.entrar(email, senha);
    if (!pessoa) {
      await auth.enviarCodigo(email);
      return res.status(202).send(verificar);
    }
    const u = await usuarioDe(pessoa);
    await sessoes.abrir(res, u.id);
    return u;
  });

  app.post('/verificar', limite, async (req, res) => {
    const { email, codigo, senha } = codigoComSenha.parse(req.body);
    await auth.confirmarEmail(email, codigo);
    const pessoa = await auth.entrar(email, senha).catch((e: unknown) => {
      if (e instanceof ErroHttp && e.status === 401) {
        throw new ErroHttp(401, 'E-mail confirmado, mas a senha não é a dessa conta. Volte e entre com a senha certa.');
      }
      throw e;
    });
    if (!pessoa) throw new ErroHttp(502, 'O Neon ainda não confirmou o e-mail. Tente entrar de novo.');
    const u = await usuarioDe(pessoa);
    await sessoes.abrir(res, u.id);
    return u;
  });

  const soEmail = credenciais.pick({ email: true });
  app.post('/reenviar-codigo', limiteEmail, async (req, res) => {
    await auth.enviarCodigo(soEmail.parse(req.body).email);
    return res.status(204).send();
  });
  app.post('/esqueci-senha', limiteEmail, async (req, res) => {
    await auth.pedirNovaSenha(soEmail.parse(req.body).email);
    return res.status(204).send();
  });

  app.post('/nova-senha', limite, async (req, res) => {
    const { email, codigo, senha } = codigoComSenha.parse(req.body);
    await auth.trocarSenha(email, codigo, senha);
    // Quem trocou a senha pode ter perdido um aparelho: fecha todas as sessões.
    await banco.query('delete from sessoes where usuario_id in (select id from usuarios where email = $1)', [email]);
    return res.status(204).send();
  });

  app.post('/sair', async (req, res) => {
    await sessoes.fechar(req, res);
    return res.status(204).send();
  });

  app.get('/eu', (req) => sessoes.exigir(req));

  app.post('/excluir', limite, async (req, res) => {
    const eu = await sessoes.exigir(req);
    const { senha } = credenciais.pick({ senha: true }).parse(req.body);
    const pessoa = await auth.entrar(eu.email, senha).catch((e: unknown) => {
      if (e instanceof ErroHttp && e.status === 401) throw new ErroHttp(403, 'Senha incorreta.');
      throw e;
    });
    if (!pessoa) throw new ErroHttp(403, 'Confirme seu e-mail antes de excluir a conta.');
    await banco.query('delete from usuarios where id = $1', [eu.id]);
    await sessoes.fechar(req, res);
    // O login fica nas tabelas do Neon Auth, no mesmo banco.
    const loginApagado = await banco.query('delete from neon_auth."user" where id::text = $1 returning id', [pessoa.id])
      .then((l) => l.length > 0, () => false);
    if (!loginApagado) console.error('Os dados foram apagados, mas o login continua no Neon. Apague a pessoa na página Auth do projeto.');
    return { loginApagado };
  });
}
