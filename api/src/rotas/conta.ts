import { createHash, randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Banco } from '../banco/banco.ts';
import { ErroHttp } from '../erros.ts';
import { cadastro, credenciais } from '../esquemas.ts';
import { conferirSenha, protegerSenha } from '../senha.ts';

export interface Usuario { id: string; nome: string; email: string }

const COOKIE = 'findex_sessao';
const DIAS = 30;
const hash = (token: string) => createHash('sha256').update(token).digest('hex');

export function criarSessoes(banco: Banco, producao: boolean) {
  const opcoes = { path: '/', httpOnly: true, sameSite: 'lax', secure: producao } as const;
  return {
    async abrir(res: FastifyReply, usuarioId: string): Promise<void> {
      const token = randomBytes(32).toString('base64url');
      await banco.query('delete from sessoes where expira_em < now()');
      await banco.query(
        'insert into sessoes (token_hash, usuario_id, expira_em) values ($1, $2, now() + make_interval(days => $3))',
        [hash(token), usuarioId, DIAS]);
      res.setCookie(COOKIE, token, { ...opcoes, maxAge: DIAS * 86_400 });
    },
    async fechar(req: FastifyRequest, res: FastifyReply): Promise<void> {
      const token = req.cookies[COOKIE];
      if (token) await banco.query('delete from sessoes where token_hash = $1', [hash(token)]);
      res.clearCookie(COOKIE, opcoes);
    },
    async exigir(req: FastifyRequest): Promise<Usuario> {
      const token = req.cookies[COOKIE];
      const [u] = token
        ? await banco.query(
            `select u.id, u.nome, u.email from sessoes s join usuarios u on u.id = s.usuario_id
              where s.token_hash = $1 and s.expira_em > now()`, [hash(token)])
        : [];
      if (!u) throw new ErroHttp(401, 'Entre na sua conta para continuar.');
      return u as Usuario;
    },
  };
}
export type Sessoes = ReturnType<typeof criarSessoes>;

export async function rotasConta(
  app: FastifyInstance,
  { banco, sessoes, permitirCadastro }: { banco: Banco; sessoes: Sessoes; permitirCadastro: boolean },
) {
  const limite = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } };
  // Usada quando o e-mail não existe, para a resposta demorar o mesmo tempo.
  const senhaFalsa = await protegerSenha(randomBytes(16).toString('hex'));

  app.get('/opcoes', async () => ({ porEmail: false }));

  app.post('/cadastro', limite, async (req, res) => {
    if (!permitirCadastro) throw new ErroHttp(403, 'O cadastro de novas contas está fechado.');
    const { nome, email, senha } = cadastro.parse(req.body);
    const [u] = await banco.query(
      `insert into usuarios (nome, email, senha) values ($1, $2, $3)
       on conflict (email) do nothing returning id, nome, email`,
      [nome, email, await protegerSenha(senha)]);
    if (!u) throw new ErroHttp(409, 'Já existe uma conta com esse e-mail.');
    await sessoes.abrir(res, u['id']);
    return res.status(201).send(u);
  });

  app.post('/entrar', limite, async (req, res) => {
    const { email, senha } = credenciais.parse(req.body);
    const [u] = await banco.query('select id, nome, email, senha from usuarios where email = $1', [email]);
    const certa = await conferirSenha(senha, u?.['senha'] ?? senhaFalsa);
    if (!u || !certa) throw new ErroHttp(401, 'E-mail ou senha incorretos.');
    await sessoes.abrir(res, u['id']);
    return { id: u['id'], nome: u['nome'], email: u['email'] };
  });

  app.post('/sair', async (req, res) => {
    await sessoes.fechar(req, res);
    return res.status(204).send();
  });

  app.get('/eu', (req) => sessoes.exigir(req));

  app.post('/excluir', limite, async (req, res) => {
    const eu = await sessoes.exigir(req);
    const { senha } = credenciais.pick({ senha: true }).parse(req.body);
    const [u] = await banco.query('select senha from usuarios where id = $1', [eu.id]);
    if (!u || !(await conferirSenha(senha, u['senha'] ?? ''))) throw new ErroHttp(403, 'Senha incorreta.');
    await banco.query('delete from usuarios where id = $1', [eu.id]);
    await sessoes.fechar(req, res);
    return res.status(204).send();
  });
}
