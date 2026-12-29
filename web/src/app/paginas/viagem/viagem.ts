import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideDynamicIcon } from '@lucide/angular';
import { totalCompra } from '../../core/calculos';
import { FinancasStore } from '../../core/financas.store';
import { GastoViagem, Viagem } from '../../core/modelos';
import { comprasNosDias, contarDias, resumirViagem, viagemPrincipal } from '../../core/viagem';
import { FormCompra } from '../../compartilhado/form-compra';

interface Linha { id: string; nome: string; detalhe: string; data: string; valor: number; icone: string; cor: string; dentro: boolean; gasto: GastoViagem | null }

/** Orçamento de uma viagem: quanto já foi e quanto cabe por dia. */
@Component({
  selector: 'app-viagem',
  imports: [CurrencyPipe, DatePipe, ReactiveFormsModule, LucideDynamicIcon, FormCompra],
  templateUrl: './viagem.html',
  styleUrl: './viagem.css',
})
export class ViagemPagina {
  protected readonly store = inject(FinancasStore);
  private readonly fb = inject(NonNullableFormBuilder);

  private readonly escolhidaId = signal('');
  protected readonly viagem = computed(() =>
    this.store.viagens().find((v) => v.id === this.escolhidaId()) ?? viagemPrincipal(this.store.viagens(), this.store.hoje()));
  protected readonly resumo = computed(() => {
    const v = this.viagem();
    return v && resumirViagem(v, this.store.compras(), this.store.hoje());
  });
  /** null = fechado, 'nova' ou o id da que está sendo editada. */
  protected readonly editando = signal<string | null>(null);
  protected readonly confirmando = linkedSignal({ source: () => this.viagem()?.id, computation: () => false });

  protected readonly form = this.fb.group({
    nome: ['', [Validators.required, Validators.maxLength(60)]],
    // Já com hoje: vazio, o iPhone mostra a data de hoje como se estivesse preenchido.
    inicio: [this.store.hoje(), Validators.required],
    fim: [this.store.hoje(), Validators.required],
    orcamento: [null as number | null, [Validators.required, Validators.min(0)]],
    vale: [null as number | null, Validators.min(0)],
  }, { validators: (g) => (g.value.inicio && g.value.fim && g.value.fim < g.value.inicio ? { ordem: true } : null) });

  protected readonly gasto = this.fb.group({
    descricao: ['', [Validators.required, Validators.maxLength(80)]],
    valor: [null as number | null, [Validators.required, Validators.min(0.01)]],
    data: [this.store.hoje(), Validators.required],
    vale: [true],
  });

  protected readonly linhas = computed<Linha[]>(() => {
    const v = this.viagem();
    if (!v) return [];
    const cartao = comprasNosDias(v, this.store.compras()).map((c): Linha => ({
      id: c.id, nome: c.descricao, data: c.dataCompra!, valor: totalCompra(c), dentro: !v.fora.includes(c.id), gasto: null,
      detalhe: this.store.nomeCartao(c.cartaoId) + (c.parcelas > 1 ? `, ${c.parcelas}x` : ''), ...this.store.visual(c.categoria),
    }));
    const outros = v.gastos.map((g): Linha => ({
      id: g.id, nome: g.descricao, data: g.data, valor: g.valor, dentro: true, gasto: g,
      detalhe: g.vale ? 'Vale-refeição' : 'Pix ou dinheiro', icone: g.vale ? 'utensils' : 'banknote', cor: g.vale ? '#f59e0b' : '#34d399',
    }));
    return [...cartao, ...outros].sort((a, b) => b.data.localeCompare(a.data));
  });

  protected duracao = (v: Viagem) => contarDias(v.inicio, v.fim);

  protected escolher(id: string): void {
    this.escolhidaId.set(id);
    this.editando.set(null);
  }

  protected abrir(v: Viagem | null): void {
    this.form.reset(v ? { ...v, vale: v.vale || null } : {});
    this.confirmando.set(false);
    this.editando.set(v?.id ?? 'nova');
  }

  protected salvar(): void {
    if (this.form.invalid) return this.form.markAllAsTouched();
    const { nome, orcamento, vale, inicio, fim } = this.form.getRawValue();
    const atual = this.store.viagens().find((v) => v.id === this.editando());
    const viagem: Viagem = {
      gastos: [], fora: [], ...atual, id: atual?.id ?? crypto.randomUUID(), nome: nome.trim(), inicio, fim, orcamento: orcamento!, vale: vale ?? 0,
    };
    this.escolher(viagem.id);
    void this.store.salvarViagem(viagem);
  }

  protected lancar(v: Viagem): void {
    if (this.gasto.invalid) return this.gasto.markAllAsTouched();
    const { descricao, valor, data, vale } = this.gasto.getRawValue();
    this.gasto.reset({ data, vale });
    void this.store.salvarViagem({ ...v, gastos: [...v.gastos, { id: crypto.randomUUID(), descricao: descricao.trim(), valor: valor!, data, vale }] });
  }

  protected tirarGasto(v: Viagem, id: string): void {
    void this.store.salvarViagem({ ...v, gastos: v.gastos.filter((g) => g.id !== id) });
  }

  protected alternar(v: Viagem, id: string): void {
    void this.store.salvarViagem({ ...v, fora: v.fora.includes(id) ? v.fora.filter((x) => x !== id) : [...v.fora, id] });
  }

  protected excluir(v: Viagem): void {
    this.confirmando.set(false);
    void this.store.removerViagem(v);
  }
}
