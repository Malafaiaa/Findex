import { mkdir, readFile, readdir } from 'node:fs/promises';

export type Linha = Record<string, any>;

export interface Conexao {
  /** Valores sempre vão em `params` ($1, $2...), nunca colados no texto do SQL. */
  query(sql: string, params?: unknown[]): Promise<Linha[]>;
}

export interface Banco extends Conexao {
  /** Executa tudo ou nada: se `fn` falhar, nenhuma alteração fica. */
  transacao<T>(fn: (c: Conexao) => Promise<T>): Promise<T>;
  fechar(): Promise<void>;
}

/** Postgres de verdade (Neon). */
async function postgres(url: string): Promise<Banco> {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: url, max: 5 });
  // O Neon derruba conexões paradas. Sem este aviso, o processo cairia junto.
  pool.on('error', (e) => console.error('Conexão com o banco perdida:', e.message));
  return {
    query: async (sql, params) => (await pool.query(sql, params)).rows,
    async transacao(fn) {
      const cliente = await pool.connect();
      try {
        await cliente.query('begin');
        const r = await fn({ query: async (sql, params) => (await cliente.query(sql, params)).rows });
        await cliente.query('commit');
        return r;
      } catch (e) {
        await cliente.query('rollback').catch(() => {});
        throw e;
      } finally {
        cliente.release();
      }
    },
    fechar: () => pool.end(),
  };
}

/** Postgres embutido, para desenvolver sem internet. Sem pasta, vive só na memória (testes). */
async function local(pasta?: string): Promise<Banco> {
  const { PGlite } = await import('@electric-sql/pglite');
  if (pasta) await mkdir(pasta, { recursive: true });
  const db = await PGlite.create(pasta);
  return {
    query: async (sql, params) => (await db.query<Linha>(sql, params as any[])).rows,
    transacao: (fn) =>
      db.transaction((tx) => fn({ query: async (sql, params) => (await tx.query<Linha>(sql, params as any[])).rows })),
    fechar: () => db.close(),
  };
}

export async function abrirBanco(opcoes: { url?: string; pasta?: string }): Promise<Banco> {
  const banco = opcoes.url ? await postgres(opcoes.url) : await local(opcoes.pasta);
  await migrar(banco);
  return banco;
}

/**
 * Lê DATABASE_URL. Aceita também o comando inteiro que o Neon mostra (psql 'postgresql://...').
 * O endereço tem a senha do banco, por isso nunca aparece nas mensagens.
 */
export function enderecoDoBanco(valor = process.env['DATABASE_URL']): string | undefined {
  const texto = valor?.trim();
  if (!texto) return undefined;
  const url = /postgres(?:ql)?:\/\/[^\s'"]+/.exec(texto)?.[0];
  if (!url || !URL.canParse(url)) throw new Error('DATABASE_URL não parece um endereço do Postgres. Ele começa com postgresql://');
  return url;
}

/** Aplica, em ordem, os arquivos .sql que ainda não rodaram neste banco. */
async function migrar(banco: Banco): Promise<void> {
  const pasta = new URL('./migracoes/', import.meta.url);
  await banco.query('create table if not exists migracoes (nome text primary key, feita_em timestamptz default now())');
  const feitas = new Set((await banco.query('select nome from migracoes')).map((l) => l['nome']));
  for (const nome of (await readdir(pasta)).filter((n) => n.endsWith('.sql')).sort()) {
    if (feitas.has(nome)) continue;
    const sql = await readFile(new URL(nome, pasta), 'utf8');
    await banco.transacao(async (c) => {
      for (const comando of separar(sql)) await c.query(comando);
      await c.query('insert into migracoes (nome) values ($1)', [nome]);
    });
    console.log(`Migração aplicada: ${nome}`);
  }
}

/** Nas migrações, use ";" só no fim de cada comando. */
function separar(sql: string): string[] {
  return sql.replace(/^\s*--.*$/gm, '').split(';').map((c) => c.trim()).filter(Boolean);
}
