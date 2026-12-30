import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Banco } from '../banco/banco.ts';
import { ajustesECartoes, assinatura, categoria, compra, conta, estado, lote, mes, orcamento, planilha, recebimento, renda, totalDoBanco, viagem } from '../esquemas.ts';
import { calendarioDeVencimentos } from '../lembretes.ts';
import * as repo from '../financas.repo.ts';
import type { Sessoes } from './conta.ts';

const fatura = z.object({ cartaoId: z.string().max(64), mes });
const comId = z.object({ id: z.string().max(64) });

/** Toda alteração devolve os dados atualizados: o navegador mostra o que está no banco. */
export async function rotasFinancas(app: FastifyInstance, { banco, sessoes }: { banco: Banco; sessoes: Sessoes }) {
  app.decorateRequest('uid', '');
  app.addHook('preHandler', async (req) => {
    req.uid = (await sessoes.exigir(req)).id;
  });

  app.get('/dados', (req) => repo.lerEstado(banco, req.uid));
  app.put('/dados', async (req) => {
    await repo.substituirTudo(banco, req.uid, estado.parse(req.body));
    return repo.lerEstado(banco, req.uid);
  });

  app.post('/compras/importar', async (req) => {
    const { compras, tirar } = lote.parse(req.body);
    await banco.transacao(async (c) => {
      await c.query('delete from compras where usuario_id = $1 and id = any($2::text[])', [req.uid, tirar]);
      // De trás para frente, para a lista ficar na ordem do arquivo.
      for (const x of compras.toReversed()) await repo.salvarCompra(c, req.uid, x);
    });
    return repo.lerEstado(banco, req.uid);
  });
  app.put('/compras/:id', async (req) => {
    const { id } = comId.parse(req.params);
    await repo.salvarCompra(banco, req.uid, compra.parse({ ...(req.body as object), id }));
    return repo.lerEstado(banco, req.uid);
  });
  app.delete('/compras/:id', async (req) => {
    await banco.query('delete from compras where usuario_id = $1 and id = $2', [req.uid, comId.parse(req.params).id]);
    return repo.lerEstado(banco, req.uid);
  });

  app.put('/assinaturas/:id', async (req) => {
    const { id } = comId.parse(req.params);
    await repo.salvarAssinatura(banco, req.uid, assinatura.parse({ ...(req.body as object), id }));
    return repo.lerEstado(banco, req.uid);
  });
  app.delete('/assinaturas/:id', async (req) => {
    await banco.query('delete from assinaturas where usuario_id = $1 and id = $2', [req.uid, comId.parse(req.params).id]);
    return repo.lerEstado(banco, req.uid);
  });

  app.put('/rendas/:id', async (req) => {
    const { id } = comId.parse(req.params);
    await repo.salvarRenda(banco, req.uid, renda.parse({ ...(req.body as object), id }));
    return repo.lerEstado(banco, req.uid);
  });
  app.delete('/rendas/:id', async (req) => {
    await banco.query('delete from rendas where usuario_id = $1 and id = $2', [req.uid, comId.parse(req.params).id]);
    return repo.lerEstado(banco, req.uid);
  });

  app.put('/viagens/:id', async (req) => {
    const { id } = comId.parse(req.params);
    await repo.salvarViagem(banco, req.uid, viagem.parse({ ...(req.body as object), id }));
    return repo.lerEstado(banco, req.uid);
  });
  app.delete('/viagens/:id', async (req) => {
    await banco.query('delete from viagens where usuario_id = $1 and id = $2', [req.uid, comId.parse(req.params).id]);
    return repo.lerEstado(banco, req.uid);
  });

  app.put('/orcamentos', async (req) => {
    await repo.salvarOrcamento(banco, req.uid, orcamento.parse(req.body));
    return repo.lerEstado(banco, req.uid);
  });

  app.post('/planilha', async (req) => {
    await repo.importarPlanilha(banco, req.uid, planilha.parse(req.body));
    return repo.lerEstado(banco, req.uid);
  });
  app.put('/contas/:id', async (req) => {
    const { id } = comId.parse(req.params);
    await repo.editarConta(banco, req.uid, conta.parse({ ...(req.body as object), id }));
    return repo.lerEstado(banco, req.uid);
  });
  app.delete('/contas/:id', async (req) => {
    await banco.query('delete from contas where usuario_id = $1 and id = $2', [req.uid, comId.parse(req.params).id]);
    return repo.lerEstado(banco, req.uid);
  });
  app.put('/contas/:id/pagamento', async (req) => {
    await repo.marcarConta(banco, req.uid, comId.parse(req.params).id, true);
    return repo.lerEstado(banco, req.uid);
  });
  app.delete('/contas/:id/pagamento', async (req) => {
    await repo.marcarConta(banco, req.uid, comId.parse(req.params).id, false);
    return repo.lerEstado(banco, req.uid);
  });

  app.put('/recebimentos/:id', async (req) => {
    const { id } = comId.parse(req.params);
    await repo.salvarRecebimento(banco, req.uid, recebimento.parse({ ...(req.body as object), id }));
    return repo.lerEstado(banco, req.uid);
  });
  app.delete('/recebimentos/:id', async (req) => {
    await banco.query('delete from recebimentos where usuario_id = $1 and id = $2', [req.uid, comId.parse(req.params).id]);
    return repo.lerEstado(banco, req.uid);
  });

  /** Vencimentos para o calendário do celular. */
  app.get('/lembretes.ics', async (req, res) => {
    const { cartoes } = await repo.lerEstado(banco, req.uid);
    const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
    return res.header('content-type', 'text/calendar; charset=utf-8')
      .header('content-disposition', 'inline; filename="findex-vencimentos.ics"').send(calendarioDeVencimentos(cartoes, hoje));
  });

  app.put('/categorias/:id', async (req) => {
    const x = categoria.parse({ ...(req.body as object), id: comId.parse(req.params).id });
    await banco.transacao((c) => repo.salvarCategoria(c, req.uid, x));
    return repo.lerEstado(banco, req.uid);
  });
  app.delete('/categorias/:id', async (req) => {
    const { id } = comId.parse(req.params);
    await banco.transacao((c) => repo.removerCategoria(c, req.uid, id));
    return repo.lerEstado(banco, req.uid);
  });

  app.put('/ajustes', async (req) => {
    const { ajustes, cartoes } = ajustesECartoes.parse(req.body);
    await repo.salvarAjustes(banco, req.uid, ajustes, cartoes);
    return repo.lerEstado(banco, req.uid);
  });

  app.put('/faturas/:cartaoId/:mes/pagamento', async (req) => {
    const f = fatura.parse(req.params);
    await repo.pagarFatura(banco, req.uid, f.cartaoId, f.mes);
    return repo.lerEstado(banco, req.uid);
  });
  app.delete('/faturas/:cartaoId/:mes/pagamento', async (req) => {
    const f = fatura.parse(req.params);
    await repo.desmarcarPagamento(banco, req.uid, f.cartaoId, f.mes);
    return repo.lerEstado(banco, req.uid);
  });

  app.put('/faturas/:cartaoId/:mes/total-banco', async (req) => {
    const f = fatura.parse(req.params);
    await repo.salvarTotalBanco(banco, req.uid, { ...f, ...totalDoBanco.parse(req.body) });
    return repo.lerEstado(banco, req.uid);
  });
  app.delete('/faturas/:cartaoId/:mes/total-banco', async (req) => {
    const f = fatura.parse(req.params);
    await banco.query('delete from totais_banco where usuario_id = $1 and cartao_id = $2 and mes = $3', [req.uid, f.cartaoId, f.mes]);
    return repo.lerEstado(banco, req.uid);
  });
}

declare module 'fastify' {
  interface FastifyRequest { uid: string }
}
