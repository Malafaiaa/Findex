import type { FastifyInstance, FastifyRequest } from 'fastify';
import { ErroHttp } from '../erros.ts';
import type { OpenFinance } from '../pluggy.ts';
import type { Sessoes } from './conta.ts';

/** As chaves da Pluggy são de uma pessoa só. Para as outras, é como se esta parte não existisse. */
export async function rotasOpenFinance(app: FastifyInstance, { sessoes, openFinance }: { sessoes: Sessoes; openFinance?: OpenFinance }) {
  const doDono = async (req: FastifyRequest) => {
    const { email } = await sessoes.exigir(req);
    return openFinance && email.toLowerCase() === openFinance.dono ? openFinance.pluggy : null;
  };

  app.get('/', async (req) => ({ ativo: (await doDono(req)) !== null }));

  app.get('/cartoes', { config: { rateLimit: { max: 6, timeWindow: '1 minute' } } }, async (req) => {
    const pluggy = await doDono(req);
    if (!pluggy) throw new ErroHttp(404, 'Não encontrado.');
    return pluggy.ler();
  });
}
