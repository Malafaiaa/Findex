import { fileURLToPath } from 'node:url';
import { criarApp } from './app.ts';
import { criarNeonAuth } from './neon-auth.ts';
import { configurarOpenFinance, type OpenFinance } from './pluggy.ts';
import { abrirBanco, enderecoDoBanco } from './banco/banco.ts';

const caminho = (relativo: string) => fileURLToPath(new URL(relativo, import.meta.url));
const producao = process.env['NODE_ENV'] === 'production';

function parar(mensagem: string): never {
  console.error(mensagem);
  process.exit(1);
}
const motivo = (e: unknown) => (e instanceof Error && (e.message || (e as { code?: string }).code)) || 'sem detalhes';

let url: string | undefined;
try {
  url = enderecoDoBanco();
} catch (e) {
  parar(motivo(e));
}

if (producao && !url) {
  parar('Defina DATABASE_URL antes de rodar em produção.');
}

const authUrl = process.env['NEON_AUTH_BASE_URL']?.trim();
if (authUrl && !(URL.canParse(authUrl) && /^https?:$/.test(new URL(authUrl).protocol))) {
  parar('NEON_AUTH_BASE_URL precisa ser o endereço que começa com https://, copiado da página Auth do Neon.');
}
let openFinance: OpenFinance | undefined;
try {
  openFinance = configurarOpenFinance(process.env, !!authUrl);
} catch (e) {
  parar(motivo(e));
}
// O Render já informa o endereço do site em RENDER_EXTERNAL_URL.
const origem = (process.env['SITE_URL']?.trim() || process.env['RENDER_EXTERNAL_URL'] || 'http://localhost:4200').replace(/\/+$/, '');

const banco = await abrirBanco({ url, pasta: caminho('../.dados') }).catch((e: unknown) =>
  parar(`Não consegui abrir o banco: ${motivo(e)}${url ? '\nConfira o DATABASE_URL em api/.env e a internet.' : ''}`));
const app = await criarApp({
  banco,
  producao,
  auth: authUrl ? criarNeonAuth(authUrl, origem) : undefined,
  openFinance,
  permitirCadastro: process.env['PERMITIR_CADASTRO'] !== 'false',
  site: caminho('../../web/dist/findex/browser'),
  log: producao,
});

await app.listen({ port: Number(process.env['PORT'] || 3000), host: producao ? '0.0.0.0' : '127.0.0.1' });
console.log(`API no ar. Banco: ${url ? 'Postgres (DATABASE_URL)' : 'local, em api/.dados'}. Login: ${authUrl ? 'Better Auth do Neon' : 'próprio do app'}. Open Finance: ${openFinance ? 'ligado para uma conta' : 'desligado'}`);

for (const sinal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(sinal, async () => {
    await app.close();
    await banco.fechar();
    process.exit(0);
  });
}
