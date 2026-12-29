/** Contas com cores. Todas as cores são '#rrggbb'. */
type Rgb = [number, number, number];

export const rgb = (cor: string): Rgb =>
  [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16)) as Rgb;

/** Mistura `a` com `b`. parte = 0 devolve `a`, parte = 1 devolve `b`. */
export function misturar(a: string, b: string, parte: number): string {
  const [x, y] = [rgb(a), rgb(b)];
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * parte).toString(16).padStart(2, '0')).join('');
}

function brilho(cor: string): number {
  const [r, g, b] = rgb(cor).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** De 1 (iguais) a 21 (preto no branco). Texto confortável pede 4,5 ou mais. */
export function contraste(a: string, b: string): number {
  const [claro, escuro] = [brilho(a), brilho(b)].sort((x, y) => y - x);
  return (claro + 0.05) / (escuro + 0.05);
}

/** Branco ou quase preto: o que der para ler melhor sobre `fundo`. */
export const textoSobre = (fundo: string) =>
  contraste('#ffffff', fundo) >= 4.5 || contraste('#ffffff', fundo) > contraste('#17131f', fundo) ? '#ffffff' : '#17131f';

/** Escurece ou clareia `cor` só o necessário para aparecer bem sobre `fundo`. */
export function garantir(cor: string, fundo: string, minimo: number): string {
  const alvo = contraste('#ffffff', fundo) > contraste('#000000', fundo) ? '#ffffff' : '#000000';
  let nova = cor;
  for (let p = 0.05; contraste(nova, fundo) < minimo && p <= 1; p += 0.05) nova = misturar(cor, alvo, p);
  return nova;
}
