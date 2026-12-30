import { z } from 'zod';

const dinheiro = z.number().min(-9_999_999).max(9_999_999).transform((n) => Math.round(n * 100) / 100);
const positivo = dinheiro.refine((n) => n >= 0, 'não pode ser negativo');
const maiorQueZero = dinheiro.refine((n) => n > 0, 'precisa ser maior que zero');
const diaDoMes = z.number().int().min(1).max(31);
const id = z.string().regex(/^[\w-]{1,64}$/);
const texto = (max: number) => z.string().trim().min(1).max(max);
export const mes = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

export const cartao = z.object({
  id, nome: texto(40), limite: positivo, diaFechamento: diaDoMes, diaVencimento: diaDoMes,
  cor: z.string().regex(/^#[0-9a-f]{6}$/i),
});
export const compra = z.object({
  id, descricao: texto(80), cartaoId: id, valorParcela: maiorQueZero, parcelas: z.number().int().min(1).max(48),
  // Backups antigos não têm a data.
  dataCompra: z.iso.date().nullable().default(null),
  primeiraFatura: mes, categoria: texto(40), prevista: z.boolean(), ativa: z.boolean(),
  valorPrimeira: maiorQueZero.nullable().default(null), estorno: z.boolean().default(false), pessoa: texto(60).nullable().default(null),
});
export const categoria = z.object({
  id, nome: texto(40), icone: z.string().regex(/^[a-z0-9-]{1,40}$/), cor: z.string().regex(/^#[0-9a-f]{6}$/i),
});
export const assinatura = z.object({
  id, nome: texto(60), cartaoId: id, valor: maiorQueZero, diaCobranca: diaDoMes.nullable(),
  inicio: mes.nullable().default(null), fim: mes.nullable().default(null), pulos: z.array(mes).max(120).default([]),
}).refine((a) => !a.inicio || !a.fim || a.fim >= a.inicio, 'o fim não pode ser antes do início');
export const conta = z.object({
  id, nome: texto(60), mes, dia: diaDoMes.nullable().default(null), valor: maiorQueZero,
  origem: z.enum(['salario', 'vale']).nullable().default(null), paga: z.boolean().default(false), descontada: z.boolean().default(false),
});
/** Zero apaga o orçamento da categoria. */
export const orcamento = z.object({ categoria: texto(40), valor: positivo });
export const recebimento = z.object({ id, pessoa: texto(60), valor: maiorQueZero, data: z.iso.date() });
export const renda = z.object({
  id, nome: texto(60), valor: maiorQueZero, data: z.iso.date(), mensal: z.boolean(), ate: mes.nullable().default(null),
}).refine((r) => !r.ate || (r.mensal && r.ate >= r.data.slice(0, 7)), 'o último mês não pode ser antes do primeiro');
export const viagem = z.object({
  id, nome: texto(60), inicio: z.iso.date(), fim: z.iso.date(), orcamento: positivo, vale: positivo.default(0),
  gastos: z.array(z.object({ id, descricao: texto(80), valor: maiorQueZero, data: z.iso.date(), vale: z.boolean() })).max(500).default([]),
  fora: z.array(id).max(500).default([]),
}).refine((v) => v.fim >= v.inicio, 'a volta não pode ser antes da ida');
export const ajustes = z.object({
  saldo: dinheiro, dataSaldo: z.iso.date(), salario: positivo, vale: positivo, diaVale: diaDoMes, meta: positivo,
});
export const faturaPaga = z.object({ cartaoId: id, mes, valor: maiorQueZero, descontada: z.boolean() });

/** Total que o banco mostra para a fatura. `dia` é quando a pessoa olhou. */
export const totalDoBanco = z.object({ valor: positivo, dia: z.iso.date() });
export const totalBanco = totalDoBanco.extend({ cartaoId: id, mes });

export const estado = z.object({
  cartoes: z.array(cartao).min(1).max(20),
  compras: z.array(compra).max(3000),
  assinaturas: z.array(assinatura).max(300),
  ajustes,
  faturasPagas: z.array(faturaPaga).max(1000).default([]),
  categorias: z.array(categoria).max(100).default([]),
  totaisBanco: z.array(totalBanco).max(1000).default([]),
  rendas: z.array(renda).max(300).default([]),
  viagens: z.array(viagem).max(100).default([]),
  orcamentos: z.array(orcamento).max(200).default([]),
  recebimentos: z.array(recebimento).max(2000).default([]),
  contas: z.array(conta).max(5000).default([]),
});
/** Entram todas as compras ou nenhuma. `tirar` são ids que saem junto. */
export const lote = z.object({ compras: z.array(compra).max(500), tirar: z.array(id).max(500).default([]) });
export const ajustesECartoes = z.object({ ajustes, cartoes: z.array(cartao).min(1).max(20) });

export const credenciais = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(200)),
  senha: z.string().min(1).max(200),
});
export const cadastro = credenciais.extend({
  nome: texto(60),
  senha: z.string().min(8, 'use pelo menos 8 caracteres').max(200),
});
/** Código de 6 números que chega por e-mail, junto com a senha (atual ou nova). */
export const codigoComSenha = cadastro.omit({ nome: true }).extend({
  codigo: z.string().trim().regex(/^\d{4,10}$/, 'use só os números do e-mail'),
});

export type Cartao = z.output<typeof cartao>;
export type Compra = z.output<typeof compra>;
export type Categoria = z.output<typeof categoria>;
export type Assinatura = z.output<typeof assinatura>;
export type Renda = z.output<typeof renda>;
export type Planilha = z.output<typeof planilha>;
export type Conta = z.output<typeof conta>;
export type Orcamento = z.output<typeof orcamento>;
export type Recebimento = z.output<typeof recebimento>;
export type Viagem = z.output<typeof viagem>;
export type Ajustes = z.output<typeof ajustes>;
export type TotalBanco = z.output<typeof totalBanco>;
export type Estado = z.output<typeof estado>;
/** Conta nova ainda não tem ajustes nem cartões. */
export type EstadoSalvo = Omit<Estado, 'ajustes'> & { ajustes: Ajustes | null };

/** O que veio de uma planilha. `tirar` serve para desfazer. */
export const planilha = z.object({
  contas: z.array(conta).max(2000).default([]), rendas: z.array(renda).max(300).default([]), compras: z.array(compra).max(2000).default([]),
  saldo: z.object({ valor: dinheiro, dia: z.iso.date() }).nullable().default(null),
  tirar: z.array(id).max(5000).default([]),
});
