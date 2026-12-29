import { normal } from './conferir';
import { Compra } from './modelos';
import { parecidos } from './nomes';

/** Usadas quando ainda não há compra parecida. A primeira que combinar vale, por isso "mercado livre" vem antes. */
const PALAVRAS: [categoria: string, regra: RegExp][] = [
  ['Compras', /mercado ?livre|shopee|amazon|aliexpress|magalu/],
  ['Alimentação', /ifood|rappi|99food|lanch|burg|pizza|sushi|restaurante|padaria|cafe|acai|sorvet|salgad|churrasc|mcdonald|\bbk\b/],
  ['Transporte', /\buber|\b99\b|taxi|onibus|metro\b|cptm|cometa|\bposto\b|ipiranga|estacionamento|pedagio|recarga trans/],
  ['Mercado', /mercado|carrefour|assai|atacad|hortifruti|pao de acucar/],
  ['Saúde', /drog|farma|\braia\b|pague menos|hospital|clinica|dentista|laborat/],
  ['Hospedagem', /airbnb|hotel|hoteis|booking|pousada/],
  ['Viagem', /maxmilhas|123 ?milhas|viagens|latam|\bgol\b|azul linhas|decolar/],
  ['Lazer', /cinema|ingresso|steam|nuuvem|playstation|xbox|show\b|parque/],
  ['Roupas', /renner|youcom|riachuelo|\bcea\b|zara|centauro|netshoes|roupa|tenis\b/],
  ['Eletrônicos', /kabum|pichau|terabyte|celular|fone\b/],
  ['Beleza', /barb(er|ear)|cabel|salao|manicure|cosmetic/],
  ['Estudos', /udemy|alura|curso|faculdade|livraria|escola/],
  ['Casa', /leroy|telhanorte|tok ?stok|\bmovel|moveis|aluguel|condominio/],
];

/**
 * Categoria provável de uma compra: a que a pessoa mais usou em compras parecidas ou, sem nenhuma, a da palavra conhecida.
 * Só devolve categoria que existe em `disponiveis`. null = sem palpite.
 */
export function sugerirCategoria(descricao: string, compras: Compra[], disponiveis: readonly string[]): string | null {
  const texto = normal(descricao);
  if (texto.length < 2) return null;
  const votos = new Map<string, number>();
  for (const c of compras) {
    if (c.categoria !== 'Outros' && disponiveis.includes(c.categoria) && parecidos(c.descricao, descricao)) {
      votos.set(c.categoria, (votos.get(c.categoria) ?? 0) + 1);
    }
  }
  const [maisUsada] = [...votos].sort((a, b) => b[1] - a[1]);
  if (maisUsada) return maisUsada[0];
  return PALAVRAS.find(([categoria, regra]) => regra.test(texto) && disponiveis.includes(categoria))?.[0] ?? null;
}
