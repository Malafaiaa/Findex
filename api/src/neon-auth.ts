import { ErroHttp } from './erros.ts';

export interface PessoaAuth { id: string; nome: string; email: string }

/** Conversa com o Better Auth do Neon. Só a API fala com ele: a senha passa por aqui e não é guardada. */
export interface NeonAuth {
  cadastrar(nome: string, email: string, senha: string): Promise<void>;
  /** Devolve null se a senha está certa, mas o e-mail ainda não foi confirmado. */
  entrar(email: string, senha: string): Promise<PessoaAuth | null>;
  enviarCodigo(email: string): Promise<void>;
  confirmarEmail(email: string, codigo: string): Promise<void>;
  pedirNovaSenha(email: string): Promise<void>;
  trocarSenha(email: string, codigo: string, senha: string): Promise<void>;
}

const MENSAGENS: Record<string, [status: number, texto: string]> = {
  INVALID_EMAIL_OR_PASSWORD: [401, 'E-mail ou senha incorretos.'],
  USER_ALREADY_EXISTS: [409, 'Já existe uma conta com esse e-mail.'],
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: [409, 'Já existe uma conta com esse e-mail.'],
  PASSWORD_TOO_SHORT: [400, 'A senha é curta demais. Use pelo menos 8 caracteres.'],
  PASSWORD_TOO_LONG: [400, 'A senha é longa demais.'],
  PASSWORD_COMPROMISED: [400, 'Essa senha já apareceu em vazamentos. Escolha outra.'],
  INVALID_OTP: [400, 'Código incorreto. Confira o e-mail mais recente.'],
  OTP_EXPIRED: [400, 'O código venceu. Peça outro.'],
  TOO_MANY_ATTEMPTS: [400, 'Muitas tentativas com esse código. Peça outro.'],
  // Reset e confirmação não contam se o e-mail existe.
  USER_NOT_FOUND: [400, 'Código incorreto. Confira o e-mail mais recente.'],
};

/** `url` é o Auth URL do Neon. `origem` é o endereço do site: o Neon só aceita os que conhece. */
export function criarNeonAuth(url: string, origem: string): NeonAuth {
  const base = url.replace(/\/+$/, '');

  async function pedir(rota: string, corpo: object): Promise<{ codigo?: string; dados?: any }> {
    let r: Response;
    try {
      r = await fetch(base + rota, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: origem },
        body: JSON.stringify(corpo),
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new ErroHttp(502, 'O serviço de login do Neon não respondeu. Tente de novo.');
    }
    const dados: any = await r.json().catch(() => null);
    if (r.ok) return { dados };
    const codigo = String(dados?.code ?? '');
    if (codigo === 'EMAIL_NOT_VERIFIED') return { codigo };
    if (r.status === 429) throw new ErroHttp(429, 'Muitas tentativas. Espere um minuto.');
    const conhecido = MENSAGENS[codigo];
    if (conhecido) throw new ErroHttp(...conhecido);

    // Daqui para baixo é configuração. O detalhe vai para o terminal, sem os dados da pessoa.
    console.error(`Neon Auth recusou ${rota}: ${r.status} ${codigo}`);
    if (codigo.includes('ORIGIN')) {
      throw new ErroHttp(502, `O Neon não aceita o endereço ${origem}. Libere em Settings > Better Auth.`);
    }
    if (r.status === 404) throw new ErroHttp(502, 'O endereço em NEON_AUTH_BASE_URL não respondeu como esperado. Copie de novo do Neon.');
    throw new ErroHttp(502, 'O serviço de login do Neon recusou o pedido. O motivo está no terminal da API.');
  }

  const enviarCodigo = async (email: string) => {
    await pedir('/email-otp/send-verification-otp', { email, type: 'email-verification' });
  };

  return {
    enviarCodigo,
    async cadastrar(nome, email, senha) {
      const { dados } = await pedir('/sign-up/email', { name: nome, email, password: senha });
      // Com "Verify at Sign-up" ligado, o Neon já manda o código e não abre sessão (token vazio).
      if (dados?.token) await enviarCodigo(email);
    },
    async entrar(email, senha) {
      const { codigo, dados } = await pedir('/sign-in/email', { email, password: senha });
      if (codigo) return null;
      const u = dados?.user;
      if (!u?.id || !u.email) throw new ErroHttp(502, 'O serviço de login do Neon respondeu algo inesperado.');
      if (u.emailVerified !== true) return null;
      return { id: String(u.id), nome: String(u.name || u.email).slice(0, 60), email: String(u.email).toLowerCase() };
    },
    async confirmarEmail(email, codigo) {
      await pedir('/email-otp/verify-email', { email, otp: codigo });
    },
    async pedirNovaSenha(email) {
      await pedir('/email-otp/request-password-reset', { email });
    },
    async trocarSenha(email, codigo, senha) {
      await pedir('/email-otp/reset-password', { email, otp: codigo, password: senha });
    },
  };
}
