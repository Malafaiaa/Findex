import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, firstValueFrom } from 'rxjs';
import { ApiService, EnvioPlanilha, EstadoSalvo, mensagemDeErro } from './api.service';
import { aPagar, centavos, limiteUsado, menorSaldo, projetar, proximaFatura, valorPago } from './calculos';
import { paraDia } from './datas';
import { Ajustes, Assinatura, CATEGORIAS, Cartao, Categoria, Compra, Conta, Estado, ICONES_CATEGORIA, Mes, Orcamento, Recebimento, Renda, TotalBanco, Viagem, VISUAL_CATEGORIA } from './modelos';

const VAZIO: Estado = {
  cartoes: [], compras: [], assinaturas: [], faturasPagas: [], categorias: [], totaisBanco: [], rendas: [], viagens: [], orcamentos: [], recebimentos: [], contas: [],
  ajustes: { saldo: 0, dataSaldo: paraDia(new Date()), salario: 0, vale: 0, diaVale: 15, meta: 0 },
};

const semAcento = (t: string) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase();

/** O que a pessoa aceitou na revisão da fatura. */
export interface MudancasDaFatura {
  novas: Compra[];
  alteradas: Compra[];
  assinaturas: Assinatura[];
  /** null = fatura aberta, sem total oficial para guardar. */
  total: TotalBanco | null;
}

interface Aviso { texto: string; desfazer?: () => void }

/**
 * Dados das telas. Cada alteração vai para a API, que devolve tudo atualizado.
 * Compras e assinaturas mudam na tela na hora e voltam atrás se a API recusar.
 */
@Injectable({ providedIn: 'root' })
export class FinancasStore {
  private readonly api = inject(ApiService);
  private readonly estado = signal<Estado>(VAZIO);
  private carregado = false;
  private lidoEm = 0;
  private pendentes = 0;
  private fila: Promise<unknown> = Promise.resolve();
  /** Muda ao sair da conta. Respostas de antes disso são ignoradas. */
  private sessao = 0;

  readonly hoje = signal(paraDia(new Date()));
  readonly aviso = signal<Aviso | null>(null);
  readonly dados = this.estado.asReadonly();
  readonly vazio = computed(() => this.estado().cartoes.length === 0);
  readonly cartoes = computed(() => this.estado().cartoes);
  readonly compras = computed(() => this.estado().compras);
  readonly assinaturas = computed(() => this.estado().assinaturas);
  readonly viagens = computed(() => this.estado().viagens);
  readonly rendas = computed(() => this.estado().rendas);
  readonly ajustes = computed(() => this.estado().ajustes);

  readonly minhasCategorias = computed(() => this.estado().categorias);
  /** Nomes para escolher: as do app, as criadas e "Outros" no fim. */
  readonly categorias = computed<string[]>(() => [
    ...CATEGORIAS.filter((c) => c !== 'Outros'), ...this.minhasCategorias().map((c) => c.nome), 'Outros',
  ]);

  readonly eventos = computed(() => projetar(this.estado()));
  readonly menor = computed(() => menorSaldo(this.eventos()));

  readonly resumoCartoes = computed(() =>
    this.cartoes().map((cartao) => {
      const mes = proximaFatura(cartao, this.hoje());
      const usado = limiteUsado(this.estado(), cartao, this.hoje());
      const fatura = aPagar(this.estado(), cartao.id, mes);
      return {
        cartao, mes, usado, fatura,
        paga: valorPago(this.estado(), cartao.id, mes) > 0 && fatura === 0,
        livre: centavos(cartao.limite - usado),
        percentual: cartao.limite ? Math.min(100, Math.round((usado / cartao.limite) * 100)) : 0,
      };
    }),
  );

  async carregar(): Promise<void> {
    this.hoje.set(paraDia(new Date()));
    if (this.carregado) return;
    this.receber(await firstValueFrom(this.api.dados()));
  }

  /** Ao voltar para o app depois de um tempo: outro aparelho pode ter mudado algo. */
  async atualizar(): Promise<void> {
    const velho = Date.now() - this.lidoEm > 30_000;
    if (!this.carregado || !velho || this.pendentes > 0) return;
    this.hoje.set(paraDia(new Date()));
    const sessao = this.sessao;
    try {
      const novo = await firstValueFrom(this.api.dados());
      // Se a pessoa mudou algo enquanto isso, a resposta já está velha.
      if (sessao === this.sessao && this.pendentes === 0) this.receber(novo);
    } catch {
      // Sem internet: fica o que já estava na tela.
    }
  }

  limpar(): void {
    this.sessao++;
    this.carregado = false;
    this.estado.set(VAZIO);
    this.aviso.set(null);
  }

  salvarCompra(compra: Compra): Promise<boolean> {
    this.aviso.set(null);
    this.estado.update((e) => ({ ...e, compras: trocar(e.compras, compra) }));
    return this.enviar(this.api.salvarCompra(compra));
  }

  async removerCompra(compra: Compra): Promise<void> {
    this.estado.update((e) => ({ ...e, compras: e.compras.filter((c) => c.id !== compra.id) }));
    const ok = await this.enviar(this.api.removerCompra(compra.id));
    if (ok) this.avisar(`"${compra.descricao}" foi excluída.`, () => this.salvarCompra(compra));
  }

  salvarCategoria(c: Categoria): Promise<boolean> {
    return this.enviar(this.api.salvarCategoria(c));
  }

  async removerCategoria(c: Categoria): Promise<void> {
    const ok = await this.enviar(this.api.removerCategoria(c.id));
    if (ok) this.avisar(`Categoria "${c.nome}" excluída.`);
  }

  /** `menos` é o nome atual da categoria que está sendo editada. */
  categoriaExiste(nome: string, menos = ''): boolean {
    const outra = semAcento(nome);
    return outra !== semAcento(menos) && [...this.categorias(), 'Assinaturas'].some((c) => semAcento(c) === outra);
  }

  /** Ícone e cor de uma categoria. */
  visual(nome: string): { icone: string; cor: string } {
    const minha = this.minhasCategorias().find((c) => c.nome === nome);
    if (!minha) return VISUAL_CATEGORIA[nome] ?? VISUAL_CATEGORIA['Outros'];
    const conhecido = ICONES_CATEGORIA.some((i) => i.id === minha.icone);
    return { icone: conhecido ? minha.icone : 'package', cor: minha.cor };
  }

  salvarAssinatura(a: Assinatura): Promise<boolean> {
    this.aviso.set(null);
    this.estado.update((e) => ({ ...e, assinaturas: trocar(e.assinaturas, a) }));
    return this.enviar(this.api.salvarAssinatura(a));
  }

  async removerAssinatura(a: Assinatura): Promise<void> {
    this.estado.update((e) => ({ ...e, assinaturas: e.assinaturas.filter((x) => x.id !== a.id) }));
    const ok = await this.enviar(this.api.removerAssinatura(a.id));
    if (ok) this.avisar(`"${a.nome}" foi excluída.`, () => this.salvarAssinatura(a));
  }

  salvarRenda(r: Renda): Promise<boolean> {
    this.aviso.set(null);
    this.estado.update((e) => ({ ...e, rendas: trocar(e.rendas, r) }));
    return this.enviar(this.api.salvarRenda(r));
  }

  async removerRenda(r: Renda): Promise<void> {
    this.estado.update((e) => ({ ...e, rendas: e.rendas.filter((x) => x.id !== r.id) }));
    const ok = await this.enviar(this.api.removerRenda(r.id));
    if (ok) this.avisar(`"${r.nome}" foi excluída.`, () => this.salvarRenda(r));
  }

  salvarViagem(v: Viagem): Promise<boolean> {
    this.aviso.set(null);
    this.estado.update((e) => ({ ...e, viagens: trocar(e.viagens, v) }));
    return this.enviar(this.api.salvarViagem(v));
  }

  async removerViagem(v: Viagem): Promise<void> {
    const ok = await this.enviar(this.api.removerViagem(v.id));
    if (ok) this.avisar(`Viagem "${v.nome}" excluída. As compras do cartão continuam.`, () => this.salvarViagem(v));
  }

  /** Valor zero apaga o orçamento. */
  salvarOrcamento(o: Orcamento): Promise<boolean> {
    return this.enviar(this.api.salvarOrcamento(o));
  }

  salvarConta(c: Conta): Promise<boolean> {
    this.aviso.set(null);
    return this.enviar(this.api.salvarConta(c));
  }

  async removerConta(c: Conta): Promise<void> {
    const ok = await this.enviar(this.api.removerConta(c.id));
    if (ok) this.avisar(`"${c.nome}" foi excluída.`, () => this.enviar(this.api.importarPlanilha({ contas: [c], rendas: [], compras: [], saldo: null, tirar: [] })));
  }

  async marcarConta(c: Conta, paga: boolean): Promise<void> {
    const [ir, voltar] = paga ? [this.api.pagarConta, this.api.desmarcarConta] : [this.api.desmarcarConta, this.api.pagarConta];
    const ok = await this.enviar(ir(c.id));
    if (ok) this.avisar(paga ? `${c.nome}: paga.` : `${c.nome}: em aberto.`, () => this.enviar(voltar(c.id)));
  }

  /** Grava o que veio da planilha (ou contas copiadas de outro mês). O aviso traz o "Desfazer". */
  async importarPlanilha(p: Omit<EnvioPlanilha, 'tirar'>, texto: string): Promise<boolean> {
    const e = this.estado();
    const ids = new Set([...p.contas, ...p.rendas, ...p.compras].map((x) => x.id));
    const antes = {
      contas: e.contas.filter((x) => ids.has(x.id)), rendas: e.rendas.filter((x) => ids.has(x.id)), compras: e.compras.filter((x) => ids.has(x.id)),
      saldo: p.saldo && { valor: e.ajustes.saldo, dia: e.ajustes.dataSaldo },
    };
    const ok = await this.enviar(this.api.importarPlanilha({ ...p, tirar: [] }));
    if (ok) this.avisar(texto, () => this.enviar(this.api.importarPlanilha({ ...antes, tirar: [...ids] })));
    return ok;
  }

  salvarRecebimento(r: Recebimento): Promise<boolean> {
    return this.enviar(this.api.salvarRecebimento(r));
  }

  async removerRecebimento(r: Recebimento): Promise<void> {
    const ok = await this.enviar(this.api.removerRecebimento(r.id));
    if (ok) this.avisar(`Pagamento de ${r.pessoa} excluído.`, () => this.salvarRecebimento(r));
  }

  salvarAjustes(ajustes: Ajustes, cartoes: Cartao[]): Promise<boolean> {
    return this.enviar(this.api.salvarAjustes(ajustes, cartoes));
  }

  async pagarFatura(cartao: Cartao, mes: Mes): Promise<void> {
    const ok = await this.enviar(this.api.pagarFatura(cartao.id, mes));
    if (ok) this.avisar(`Fatura do ${cartao.nome} paga.`, () => this.enviar(this.api.desmarcarPagamento(cartao.id, mes)));
  }

  async desmarcarPagamento(cartao: Cartao, mes: Mes): Promise<void> {
    const ok = await this.enviar(this.api.desmarcarPagamento(cartao.id, mes));
    if (ok) this.avisar(`Pagamento do ${cartao.nome} desmarcado.`, () => this.enviar(this.api.pagarFatura(cartao.id, mes)));
  }

  async importarCompras(novas: Compra[], saem: Compra[]): Promise<void> {
    const ids = (l: Compra[]) => l.map((c) => c.id);
    const ok = await this.enviar(this.api.importarCompras(novas, ids(saem)));
    if (ok) this.avisar(`Compras importadas: ${novas.length}.`, () => this.enviar(this.api.importarCompras(saem, ids(novas))));
  }

  salvarTotalBanco(t: TotalBanco): Promise<boolean> {
    return this.enviar(this.api.salvarTotalBanco(t));
  }

  removerTotalBanco(cartaoId: string, mes: Mes): Promise<boolean> {
    return this.enviar(this.api.removerTotalBanco(cartaoId, mes));
  }

  /** Aplica a revisão de uma fatura do banco. O aviso traz o "Desfazer". */
  async aplicarFatura(m: MudancasDaFatura): Promise<boolean> {
    const e = this.estado();
    const antesCompras = m.alteradas.flatMap((c) => e.compras.filter((x) => x.id === c.id));
    const antesAssinaturas = m.assinaturas.flatMap((a) => e.assinaturas.filter((x) => x.id === a.id));
    const { total } = m;
    const antesTotal = total && e.totaisBanco.find((t) => t.cartaoId === total.cartaoId && t.mes === total.mes);
    if (m.novas.length + m.alteradas.length) {
      if (!(await this.enviar(this.api.importarCompras([...m.novas, ...m.alteradas], [])))) return false;
    }
    for (const a of m.assinaturas) if (!(await this.enviar(this.api.salvarAssinatura(a)))) return false;
    if (total && !(await this.salvarTotalBanco(total))) return false;
    const mudou = m.novas.length + m.alteradas.length + m.assinaturas.length;
    this.avisar(mudou ? `Fatura importada: ${m.novas.length} novas, ${mudou - m.novas.length} corrigidas.` : 'Total do banco salvo.', () => {
      if (m.novas.length + antesCompras.length) void this.enviar(this.api.importarCompras(antesCompras, m.novas.map((c) => c.id)));
      for (const a of antesAssinaturas) void this.enviar(this.api.salvarAssinatura(a));
      if (total) void (antesTotal ? this.salvarTotalBanco(antesTotal) : this.removerTotalBanco(total.cartaoId, total.mes));
    });
    return true;
  }

  async importar(novo: Estado): Promise<boolean> {
    const antes = this.estado();
    const tinhaDados = !this.vazio();
    const ok = await this.enviar(this.api.substituirTudo(novo));
    if (ok && tinhaDados) this.avisar('Backup carregado.', () => this.enviar(this.api.substituirTudo(antes)));
    return ok;
  }

  desfazer(): void {
    const desfazer = this.aviso()?.desfazer;
    this.aviso.set(null);
    desfazer?.();
  }

  nomeCartao(id: string): string {
    return this.cartoes().find((c) => c.id === id)?.nome ?? 'Sem cartão';
  }

  private avisar(texto: string, desfazer?: () => void): void {
    this.aviso.set({ texto, desfazer });
  }

  /** Um pedido por vez, na ordem dos cliques. */
  private enviar(pedido: Observable<EstadoSalvo>): Promise<boolean> {
    const sessao = this.sessao;
    this.pendentes++;
    const resultado = this.fila.then(async () => {
      try {
        const novo = await firstValueFrom(pedido);
        this.pendentes--;
        if (sessao !== this.sessao) return false;
        // Com outro pedido na fila, a tela já está à frente desta resposta.
        if (this.pendentes === 0) this.receber(novo);
        return true;
      } catch (e) {
        this.pendentes--;
        if (sessao !== this.sessao) return false;
        this.avisar(mensagemDeErro(e));
        await this.recarregar(sessao);
        return false;
      }
    });
    this.fila = resultado;
    return resultado;
  }

  /** Volta a tela para o que está guardado no banco. */
  private async recarregar(sessao: number): Promise<void> {
    try {
      const salvo = await firstValueFrom(this.api.dados());
      if (sessao === this.sessao) this.receber(salvo);
    } catch {
      // Sem servidor: na próxima troca de tela tentamos de novo.
      this.carregado = false;
    }
  }

  private receber(e: EstadoSalvo): void {
    this.carregado = true;
    this.lidoEm = Date.now();
    this.estado.set({ ...e, ajustes: e.ajustes ?? VAZIO.ajustes });
  }
}

function trocar<T extends { id: string }>(lista: T[], item: T): T[] {
  return lista.some((x) => x.id === item.id) ? lista.map((x) => (x.id === item.id ? item : x)) : [item, ...lista];
}
