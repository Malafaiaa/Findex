import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { CartaoDoBanco } from './bancos';
import { Ajustes, Assinatura, Cartao, Categoria, Compra, Conta, Estado, Mes, Orcamento, Recebimento, Renda, TotalBanco, Viagem } from './modelos';

export interface EnvioPlanilha {
  contas: Conta[]; rendas: Renda[]; compras: Compra[]; saldo: { valor: number; dia: string } | null;
  /** Ids que saem. Usado para desfazer. */
  tirar: string[];
}
export interface Usuario { id: string; nome: string; email: string }
/** A senha está certa, mas falta o código enviado por e-mail. */
export interface PedeCodigo { verificar: true }
/** Conta nova ainda não tem ajustes. */
export type EstadoSalvo = Omit<Estado, 'ajustes'> & { ajustes: Ajustes | null };

/** Uma função para cada rota da API. */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);

  eu = () => this.http.get<Usuario>('/api/conta/eu');
  entrar = (email: string, senha: string) => this.http.post<Usuario | PedeCodigo>('/api/conta/entrar', { email, senha });
  cadastrar = (nome: string, email: string, senha: string) =>
    this.http.post<Usuario | PedeCodigo>('/api/conta/cadastro', { nome, email, senha });
  /** porEmail = o login é o do Neon, com código por e-mail. */
  opcoes = () => this.http.get<{ porEmail: boolean }>('/api/conta/opcoes');
  verificar = (email: string, codigo: string, senha: string) =>
    this.http.post<Usuario>('/api/conta/verificar', { email, codigo, senha });
  reenviarCodigo = (email: string) => this.http.post<void>('/api/conta/reenviar-codigo', { email });
  esqueciSenha = (email: string) => this.http.post<void>('/api/conta/esqueci-senha', { email });
  novaSenha = (email: string, codigo: string, senha: string) =>
    this.http.post<void>('/api/conta/nova-senha', { email, codigo, senha });
  sair = () => this.http.post<void>('/api/conta/sair', {});
  excluirConta = (senha: string) => this.http.post<{ loginApagado: boolean } | null>('/api/conta/excluir', { senha });

  dados = () => this.http.get<EstadoSalvo>('/api/dados');
  substituirTudo = (e: Estado) => this.http.put<EstadoSalvo>('/api/dados', e);
  salvarCompra = (c: Compra) => this.http.put<EstadoSalvo>(`/api/compras/${c.id}`, c);
  importarCompras = (compras: Compra[], tirar: string[]) =>
    this.http.post<EstadoSalvo>('/api/compras/importar', { compras, tirar });
  removerCompra = (id: string) => this.http.delete<EstadoSalvo>(`/api/compras/${id}`);
  salvarAssinatura = (a: Assinatura) => this.http.put<EstadoSalvo>(`/api/assinaturas/${a.id}`, a);
  removerAssinatura = (id: string) => this.http.delete<EstadoSalvo>(`/api/assinaturas/${id}`);
  salvarRenda = (r: Renda) => this.http.put<EstadoSalvo>(`/api/rendas/${r.id}`, r);
  removerRenda = (id: string) => this.http.delete<EstadoSalvo>(`/api/rendas/${id}`);
  salvarViagem = (v: Viagem) => this.http.put<EstadoSalvo>(`/api/viagens/${v.id}`, v);
  removerViagem = (id: string) => this.http.delete<EstadoSalvo>(`/api/viagens/${id}`);
  salvarOrcamento = (o: Orcamento) => this.http.put<EstadoSalvo>('/api/orcamentos', o);
  salvarConta = (c: Conta) => this.http.put<EstadoSalvo>(`/api/contas/${c.id}`, c);
  removerConta = (id: string) => this.http.delete<EstadoSalvo>(`/api/contas/${id}`);
  pagarConta = (id: string) => this.http.put<EstadoSalvo>(`/api/contas/${id}/pagamento`, {});
  desmarcarConta = (id: string) => this.http.delete<EstadoSalvo>(`/api/contas/${id}/pagamento`);
  importarPlanilha = (p: EnvioPlanilha) => this.http.post<EstadoSalvo>('/api/planilha', p);
  salvarRecebimento = (r: Recebimento) => this.http.put<EstadoSalvo>(`/api/recebimentos/${r.id}`, r);
  removerRecebimento = (id: string) => this.http.delete<EstadoSalvo>(`/api/recebimentos/${id}`);
  salvarCategoria = (c: Categoria) => this.http.put<EstadoSalvo>(`/api/categorias/${c.id}`, c);
  removerCategoria = (id: string) => this.http.delete<EstadoSalvo>(`/api/categorias/${id}`);
  salvarAjustes = (ajustes: Ajustes, cartoes: Cartao[]) => this.http.put<EstadoSalvo>('/api/ajustes', { ajustes, cartoes });
  pagarFatura = (cartaoId: string, mes: Mes) => this.http.put<EstadoSalvo>(`/api/faturas/${cartaoId}/${mes}/pagamento`, {});
  salvarTotalBanco = ({ cartaoId, mes, valor, dia }: TotalBanco) =>
    this.http.put<EstadoSalvo>(`/api/faturas/${cartaoId}/${mes}/total-banco`, { valor, dia });
  removerTotalBanco = (cartaoId: string, mes: Mes) => this.http.delete<EstadoSalvo>(`/api/faturas/${cartaoId}/${mes}/total-banco`);
  /** ativo = esta conta pode ler os bancos. Só a do dono pode. */
  openFinance = () => this.http.get<{ ativo: boolean }>('/api/open-finance');
  cartoesDosBancos = () => this.http.get<{ cartoes: CartaoDoBanco[]; avisos: string[] }>('/api/open-finance/cartoes');
  desmarcarPagamento = (cartaoId: string, mes: Mes) => this.http.delete<EstadoSalvo>(`/api/faturas/${cartaoId}/${mes}/pagamento`);
}

/** Transforma qualquer falha em uma frase para mostrar na tela. */
export function mensagemDeErro(e: unknown): string {
  if (e instanceof HttpErrorResponse) {
    if (typeof e.error?.mensagem === 'string') return e.error.mensagem;
    if (e.status === 0 || e.status >= 500) return 'Sem resposta do servidor. Veja se a API está no ar e tente de novo.';
  }
  return 'Algo deu errado. Tente de novo.';
}
