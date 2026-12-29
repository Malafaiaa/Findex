import { ErroHttp } from './erros.ts';

/** O que o site recebe de cada cartão. Nome, CPF e saldo da conta não saem daqui. */
export interface CartaoDoBanco {
  id: string;
  nome: string;
  final: string;
  /** Última vez que a Pluggy leu o banco. */
  atualizado: string | null;
  faturas: { id: string; vencimento: string; total: number }[];
  cobrancas: CobrancaDoBanco[];
}

export interface CobrancaDoBanco {
  id: string;
  nome: string;
  data: string;
  dataCompra: string | null;
  valor: number;
  tipo: 'compra' | 'credito' | 'pagamento';
  parcela: number | null;
  parcelas: number | null;
  faturaId: string | null;
  /** Mês previsto pelo banco, AAAA-MM. */
  previsao: string | null;
  /** true = ainda não entrou em fatura fechada. */
  aberta: boolean;
}

export interface LeituraDosBancos {
  cartoes: CartaoDoBanco[];
  /** Conexões que falharam ou estão desatualizadas, em frases para mostrar na tela. */
  avisos: string[];
}

export interface Pluggy { ler(): Promise<LeituraDosBancos> }

const API = 'https://api.pluggy.ai';
const DIAS = 370;
const PAGINAS = 20;
/** A chave da Pluggy vale 2 horas. */
const VALIDADE = 110 * 60_000;

const texto = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const inteiro = (v: unknown) => (Number.isInteger(v) && (v as number) > 0 ? (v as number) : null);

/** Meia-noite exata em UTC é só um dia, sem hora. O resto é convertido para o horário de Brasília. */
export function diaLocal(v: unknown): string | null {
  const t = texto(v);
  if (!t) return null;
  if (/^\d{4}-\d{2}-\d{2}($|T00:00:00(\.0+)?Z?$)/.test(t)) return t.slice(0, 10);
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
}

function cobranca(t: any): CobrancaDoBanco | null {
  const cartao = t?.creditCardMetadata ?? {};
  const data = diaLocal(t?.date);
  const valor = Math.abs(Number(t?.amountInAccountCurrency ?? t?.amount));
  if (!texto(t?.id) || !data || !(valor > 0)) return null;
  const nome = texto(t.descriptionRaw) ?? texto(t.description) ?? texto(t.merchant?.name) ?? 'Compra sem nome';
  const operacao = String(t.operationType ?? '');
  // No Open Finance, "PAGAMENTO" é compra feita com o cartão. Pagar a fatura é "PAGAMENTO_FATURA".
  const pagamento = operacao === 'PAGAMENTO_FATURA' || (t.type === 'CREDIT' && /^pagamento|pagamento (recebido|de fatura)/i.test(nome));
  return {
    id: t.id, nome: nome.slice(0, 200), data, valor: Math.round(valor * 100) / 100,
    tipo: pagamento ? 'pagamento' : t.type === 'CREDIT' ? 'credito' : 'compra',
    dataCompra: diaLocal(cartao.purchaseDate),
    parcela: inteiro(cartao.installmentNumber), parcelas: inteiro(cartao.totalInstallments),
    faturaId: texto(cartao.billId),
    previsao: /^\d{4}-(0[1-9]|1[0-2])/.exec(String(cartao.billForecastDate ?? ''))?.[0] ?? null,
    aberta: t.status === 'PENDING',
  };
}

/** Lê os cartões na Pluggy. Só consulta: nada é pago, alterado nem apagado. */
export function criarPluggy(
  { clientId, clientSecret, itens }: { clientId: string; clientSecret: string; itens: string[] },
  buscar: typeof fetch = fetch,
): Pluggy {
  let chave: { valor: string; ate: number } | null = null;

  async function chamar(rota: string, init: RequestInit = {}): Promise<{ status: number; dados: any }> {
    try {
      const r = await buscar(API + rota, { ...init, signal: AbortSignal.timeout(30_000) });
      return { status: r.status, dados: await r.json().catch(() => null) };
    } catch {
      throw new ErroHttp(502, 'A Pluggy não respondeu. Tente de novo.');
    }
  }

  async function entrar(): Promise<string> {
    if (chave && chave.ate > Date.now()) return chave.valor;
    const { status, dados } = await chamar('/auth', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ clientId, clientSecret }),
    });
    if (status === 429) throw new ErroHttp(429, 'Muitas consultas aos bancos. Espere um minuto.');
    if (status >= 500) throw new ErroHttp(502, 'A Pluggy está fora do ar. Tente mais tarde.');
    if (!texto(dados?.apiKey)) throw new ErroHttp(502, 'A Pluggy recusou o acesso. Confira PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET em api/.env.');
    chave = { valor: dados.apiKey, ate: Date.now() + VALIDADE };
    return chave.valor;
  }

  async function ver(rota: string, tentar = true): Promise<any> {
    const { status, dados } = await chamar(rota, { headers: { 'x-api-key': await entrar() } });
    if ((status === 401 || status === 403) && tentar) {
      chave = null;
      return ver(rota, false);
    }
    if (status === 429) throw new ErroHttp(429, 'Muitas consultas aos bancos. Espere um minuto.');
    if (status !== 200) {
      // O motivo vai para o terminal. O corpo da resposta não, porque pode ter dados da conta.
      console.error(`Pluggy recusou ${rota.split('?')[0]}: ${status} ${String(dados?.code ?? dados?.codeDescription ?? '')}`);
      throw new ErroHttp(502, `A Pluggy recusou a consulta (${status}).`);
    }
    return dados;
  }

  async function transacoes(conta: string): Promise<any[]> {
    const desde = new Date(Date.now() - DIAS * 86_400_000).toISOString().slice(0, 10);
    const todas: any[] = [];
    let depois: string | null = null;
    for (let i = 0; i < PAGINAS; i++) {
      const busca: URLSearchParams = new URLSearchParams({ accountId: conta, dateFrom: desde, ...(depois ? { after: depois } : {}) });
      const r = await ver(`/v2/transactions?${busca}`);
      todas.push(...(Array.isArray(r?.results) ? r.results : []));
      const seguinte: string | null = texto(r?.next);
      if (!seguinte) return todas;
      // `next` é a busca da próxima página. Só aproveitamos o cursor, nunca o endereço.
      const cursor: string | null = new URLSearchParams(seguinte.replace(/^[^?]*\?/, '')).get('after');
      if (!cursor || cursor === depois) throw new ErroHttp(502, 'A Pluggy mudou o formato das páginas. Nada foi importado.');
      depois = cursor;
    }
    throw new ErroHttp(502, 'Vieram transações demais do banco. Nada foi importado.');
  }

  async function lerItem(id: string): Promise<LeituraDosBancos> {
    const item = await ver(`/items/${id}`);
    const contas: any[] = (await ver(`/accounts?itemId=${id}`))?.results ?? [];
    const banco = texto(contas[0]?.marketingName) ?? texto(contas[0]?.name) ?? texto(item?.connector?.name) ?? 'banco';
    const avisos: string[] = [];
    if (/ERROR|EXPIRED/.test(`${item?.status} ${item?.error?.code ?? ''}`)) {
      avisos.push(`A conexão "${banco}" precisa ser autorizada de novo no Pluggy Passport. Os dados podem estar velhos.`);
    }
    const doCartao = contas.filter((c) => c?.type === 'CREDIT' && texto(c.id));
    if (!doCartao.length && !avisos.length) avisos.push(`A conexão "${banco}" não trouxe nenhum cartão de crédito.`);
    const cartoes: CartaoDoBanco[] = [];
    for (const c of doCartao) {
      const faturas: any[] = (await ver(`/bills?accountId=${c.id}`))?.results ?? [];
      cartoes.push({
        id: c.id, nome: texto(c.marketingName) ?? texto(c.name) ?? 'Cartão', final: String(c.number ?? '').replace(/\D/g, '').slice(-4),
        atualizado: texto(item?.lastUpdatedAt),
        faturas: faturas.flatMap((f) => {
          const vencimento = diaLocal(f?.dueDate);
          return texto(f?.id) && vencimento && Number.isFinite(f.totalAmount) ? [{ id: f.id, vencimento, total: f.totalAmount }] : [];
        }),
        cobrancas: (await transacoes(c.id)).flatMap((t) => cobranca(t) ?? []),
      });
    }
    return { cartoes, avisos };
  }

  return {
    async ler() {
      await entrar(); // Chave errada para tudo aqui, com uma mensagem só.
      const partes = await Promise.all(itens.map((id, n) =>
        lerItem(id).catch((e: unknown): LeituraDosBancos => ({
          cartoes: [], avisos: [`Conexão ${n + 1}: ${e instanceof ErroHttp ? e.message : 'não consegui ler o banco.'}`],
        }))));
      return { cartoes: partes.flatMap((p) => p.cartoes), avisos: partes.flatMap((p) => p.avisos) };
    },
  };
}

export interface OpenFinance { dono: string; pluggy: Pluggy }

/** Lê a configuração. Tudo vazio = desligado. Pela metade = erro, para não parecer que está ligado. */
export function configurarOpenFinance(env: Record<string, string | undefined>, loginVerificado: boolean): OpenFinance | undefined {
  const nomes = ['OPEN_FINANCE_EMAIL', 'PLUGGY_CLIENT_ID', 'PLUGGY_CLIENT_SECRET', 'PLUGGY_ITEM_IDS'] as const;
  const v = nomes.map((n) => env[n]?.trim() ?? '');
  if (v.every((x) => !x)) return undefined;
  const faltam = nomes.filter((_, i) => !v[i]);
  if (faltam.length) throw new Error(`Para ligar o Open Finance, preencha também em api/.env: ${faltam.join(', ')}`);
  // Sem confirmar o e-mail, outra pessoa poderia se cadastrar com o seu e ver seus cartões.
  if (!loginVerificado) throw new Error('O Open Finance só funciona com o login do Neon. Preencha NEON_AUTH_BASE_URL em api/.env.');
  const [dono, clientId, clientSecret, lista] = v as [string, string, string, string];
  const itens = [...new Set(lista.split(/[\s,;]+/).filter(Boolean))];
  if (!itens.every((i) => /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(i)) || itens.length > 5) {
    throw new Error('PLUGGY_ITEM_IDS precisa ter de 1 a 5 Item IDs do Pluggy Passport, separados por vírgula.');
  }
  return { dono: dono.toLowerCase(), pluggy: criarPluggy({ clientId, clientSecret, itens }) };
}
