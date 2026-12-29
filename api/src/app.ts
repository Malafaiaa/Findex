import { existsSync } from 'node:fs';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import estaticos from '@fastify/static';
import Fastify, { type FastifyError } from 'fastify';
import { ZodError } from 'zod';
import type { Banco } from './banco/banco.ts';
import { ErroHttp } from './erros.ts';
import type { NeonAuth } from './neon-auth.ts';
import { rotasContaNeon } from './rotas/conta-neon.ts';
import { criarSessoes, rotasConta } from './rotas/conta.ts';
import type { OpenFinance } from './pluggy.ts';
import { rotasFinancas } from './rotas/financas.ts';
import { rotasOpenFinance } from './rotas/open-finance.ts';

interface Opcoes {
  banco: Banco;
  producao?: boolean;
  permitirCadastro?: boolean;
  /** Better Auth do Neon. Sem ele, o login é o próprio do app. */
  auth?: NeonAuth;
  /** Leitura dos bancos, só para a conta do dono. */
  openFinance?: OpenFinance;
  /** Pasta do Angular compilado. Em produção, a API entrega o site também. */
  site?: string;
  log?: boolean;
}

export async function criarApp({ banco, producao = false, permitirCadastro = true, auth, openFinance, site, log = false }: Opcoes) {
  // Em produção há um proxy (Render, Railway...) na frente. Confia só nele, o primeiro salto.
  const confiarNoProxy = (_endereco: string, salto: number) => salto === 0;
  const app = Fastify({ logger: log, trustProxy: producao ? confiarNoProxy : false, bodyLimit: 2 * 1024 * 1024 });

  app.setErrorHandler((erro: FastifyError | ErroHttp | ZodError, req, res) => {
    if (erro instanceof ErroHttp) return res.status(erro.status).send({ mensagem: erro.message });
    if (erro instanceof ZodError) {
      const [p] = erro.issues;
      return res.status(400).send({ mensagem: `Dado inválido em "${p?.path.join('.') || 'pedido'}": ${p?.message}` });
    }
    // 23503: compra ou assinatura apontando para um cartão que não existe.
    if (erro.code === '23503') return res.status(400).send({ mensagem: 'Esse cartão não existe mais.' });
    if (erro.code === '23505') return res.status(409).send({ mensagem: 'Já existe um item com esse nome.' });
    if (erro.statusCode === 429) return res.status(429).send({ mensagem: 'Muitas tentativas. Espere um minuto.' });
    if (erro.statusCode && erro.statusCode < 500) return res.status(erro.statusCode).send({ mensagem: 'Pedido inválido.' });
    req.log.error(erro);
    return res.status(500).send({ mensagem: 'Erro no servidor. Tente de novo.' });
  });

  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"], // o Angular cria <style> para cada componente
        imgSrc: ["'self'", 'data:'],
        upgradeInsecureRequests: producao ? [] : null,
      },
    },
  });
  await app.register(cookie);
  await app.register(rateLimit, { max: 300, timeWindow: '1 minute' });

  const sessoes = criarSessoes(banco, producao);
  if (auth) await app.register(rotasContaNeon, { prefix: '/api/conta', banco, sessoes, auth, permitirCadastro });
  else await app.register(rotasConta, { prefix: '/api/conta', banco, sessoes, permitirCadastro });
  await app.register(rotasFinancas, { prefix: '/api', banco, sessoes });
  await app.register(rotasOpenFinance, { prefix: '/api/open-finance', sessoes, openFinance });
  app.get('/api/saude', async () => ({ ok: true }));
  app.addHook('onSend', async (req, res) => {
    if (req.url.startsWith('/api')) res.header('cache-control', 'no-store');
  });

  if (site && existsSync(site)) await app.register(estaticos, { root: site });
  return app;
}
