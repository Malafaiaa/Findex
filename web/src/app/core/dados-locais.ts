import { Estado } from './modelos';

/** Onde a versão sem login guardava os dados. */
const CHAVE = 'minhas-financas:v1';

/** Lê um backup ou os dados antigos. Devolve null se não for deste app. */
export function lerBackup(texto: string | null): Estado | null {
  try {
    const e = JSON.parse(texto ?? 'null') as Estado | null;
    const ok = !!e && Array.isArray(e.cartoes) && e.cartoes.length > 0 && Array.isArray(e.compras) &&
      Array.isArray(e.assinaturas) && typeof e.ajustes?.saldo === 'number';
    return ok ? { ...e, faturasPagas: e.faturasPagas ?? [], categorias: e.categorias ?? [], totaisBanco: e.totaisBanco ?? [], rendas: e.rendas ?? [], viagens: e.viagens ?? [],
      orcamentos: e.orcamentos ?? [], recebimentos: e.recebimentos ?? [], contas: e.contas ?? [] } : null;
  } catch {
    return null;
  }
}

export function dadosDesteNavegador(): Estado | null {
  try {
    return lerBackup(localStorage.getItem(CHAVE));
  } catch {
    return null;
  }
}

/** Depois de ir para a conta, a cópia sem senha não precisa ficar aqui. */
export function apagarDadosDesteNavegador(): void {
  try {
    localStorage.removeItem(CHAVE);
  } catch {
    // Sem acesso ao armazenamento, não há o que apagar.
  }
}
