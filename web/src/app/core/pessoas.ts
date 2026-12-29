import { centavos, parcelaNoMes, proximaFatura, totalCompra } from './calculos';
import { normal } from './conferir';
import { mesesEntre, somarMeses } from './datas';
import { Compra, Dia, Estado, Recebimento } from './modelos';

export interface Devedor {
  nome: string;
  compras: Compra[];
  recebimentos: Recebimento[];
  total: number;
  recebido: number;
  /** Tudo o que falta, com as parcelas futuras. Negativo = pagou a mais. */
  falta: number;
  /** Parcelas que já caíram ou caem na próxima fatura, menos o que foi pago. */
  agora: number;
}

/** Junta por nome, sem ligar para acento e maiúscula. Quem mais deve agora vem primeiro. */
export function devedores(e: Estado, hoje: Dia): Devedor[] {
  const grupos = new Map<string, { nome: string; compras: Compra[]; recebimentos: Recebimento[] }>();
  const grupo = (nome: string) => {
    const chave = normal(nome);
    if (!grupos.has(chave)) grupos.set(chave, { nome: nome.trim(), compras: [], recebimentos: [] });
    return grupos.get(chave)!;
  };
  for (const c of e.compras) if (c.pessoa?.trim() && !c.prevista) grupo(c.pessoa).compras.push(c);
  for (const r of e.recebimentos) grupo(r.pessoa).recebimentos.push(r);

  const ateAgora = (c: Compra): number => {
    const cartao = e.cartoes.find((x) => x.id === c.cartaoId);
    const meses = cartao ? mesesEntre(c.primeiraFatura, proximaFatura(cartao, hoje)) + 1 : c.parcelas;
    return Array.from({ length: Math.max(0, Math.min(meses, c.parcelas)) }, (_, i) => parcelaNoMes(c, somarMeses(c.primeiraFatura, i)))
      .reduce((s, v) => s + v, 0);
  };
  return [...grupos.values()].map((g) => {
    const total = centavos(g.compras.reduce((s, c) => s + totalCompra(c), 0));
    const recebido = centavos(g.recebimentos.reduce((s, r) => s + r.valor, 0));
    const agora = Math.max(0, centavos(g.compras.reduce((s, c) => s + ateAgora(c), 0) - recebido));
    return { ...g, total, recebido, falta: centavos(total - recebido), agora };
  }).sort((a, b) => b.agora - a.agora || b.falta - a.falta || a.nome.localeCompare(b.nome));
}
