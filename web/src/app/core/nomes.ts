import { normal } from './conferir';

const COMUNS = new Set(['paulo', 'osasco', 'mercado', 'livre', 'mercadolivre', 'shop', 'shopping', 'compra', 'compras', 'loja', 'store', 'nubank', 'neon', 'picpay']);

/** "Raia3083" parece "Droga Raia". Palavras que aparecem em muita loja não contam. */
export function parecidos(a: string, b: string): boolean {
  const junto = (t: string) => normal(t).replace(/[^a-z\d]/g, '');
  if (junto(a) && junto(a) === junto(b)) return true;
  const palavras = (t: string) => normal(t).split(/[^a-z]+/).filter((p) => p.length >= 4 && !COMUNS.has(p));
  return palavras(a).some((p) => junto(b).includes(p)) || palavras(b).some((p) => junto(a).includes(p));
}
