// Troca a senha de uma conta direto no banco. Pare o app antes de rodar:
//   cd api
//   node --env-file-if-exists=.env src/trocar-senha.ts
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { abrirBanco, enderecoDoBanco } from './banco/banco.ts';
import { protegerSenha } from './senha.ts';

let esconder = false;
const tela = new Writable({
  write(texto, _codificacao, pronto) {
    if (!esconder) process.stdout.write(texto);
    pronto();
  },
});
const terminal = createInterface({ input: process.stdin, output: tela, terminal: true });

async function perguntarSenha(texto: string): Promise<string> {
  process.stdout.write(texto);
  esconder = true;
  const senha = await terminal.question('');
  esconder = false;
  process.stdout.write('\n');
  return senha;
}

if (process.env['NEON_AUTH_BASE_URL']?.trim()) {
  console.log('Seu login é pelo Neon. Abra o app e use "Esqueci a senha".');
  process.exit(0);
}

const banco = await abrirBanco({
  url: enderecoDoBanco(),
  pasta: fileURLToPath(new URL('../.dados', import.meta.url)),
});

try {
  const contas = await banco.query('select id, email from usuarios order by criado_em');
  if (contas.length === 0) {
    console.log('Este banco não tem nenhuma conta. Abra o app e use "Criar conta".');
  } else {
    console.log(`Contas: ${contas.map((c) => c['email']).join(', ')}`);
    const email = (await terminal.question('E-mail da conta: ')).trim().toLowerCase();
    const conta = contas.find((c) => c['email'] === email);
    if (!conta) {
      console.log('Não existe conta com esse e-mail. Nada mudou.');
    } else {
      const senha = await perguntarSenha('Nova senha (não aparece enquanto você digita): ');
      const outra = await perguntarSenha('Digite de novo: ');
      if (senha.length < 8) console.log('A senha precisa ter pelo menos 8 caracteres. Nada mudou.');
      else if (senha !== outra) console.log('As senhas não são iguais. Nada mudou.');
      else {
        const protegida = await protegerSenha(senha);
        await banco.transacao(async (c) => {
          await c.query('update usuarios set senha = $2 where id = $1', [conta['id'], protegida]);
          await c.query('delete from sessoes where usuario_id = $1', [conta['id']]);
        });
        console.log('Senha trocada. Rode "npm start" e entre com a nova.');
      }
    }
  }
} finally {
  terminal.close();
  await banco.fechar();
}
