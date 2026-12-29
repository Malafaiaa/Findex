import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const OPCOES = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

const derivar = (senha: string, sal: Buffer) =>
  new Promise<Buffer>((ok, erro) =>
    scrypt(senha.normalize(), sal, 32, OPCOES, (e, chave) => (e ? erro(e) : ok(chave))),
  );

/** Senha nunca é guardada: só o resultado de uma conta que não dá para desfazer. */
export async function protegerSenha(senha: string): Promise<string> {
  const sal = randomBytes(16);
  return `${sal.toString('base64')}:${(await derivar(senha, sal)).toString('base64')}`;
}

export async function conferirSenha(senha: string, guardada: string): Promise<boolean> {
  const [sal = '', chave = ''] = guardada.split(':');
  const esperada = Buffer.from(chave, 'base64');
  const recebida = await derivar(senha, Buffer.from(sal, 'base64'));
  return esperada.length === recebida.length && timingSafeEqual(esperada, recebida);
}
