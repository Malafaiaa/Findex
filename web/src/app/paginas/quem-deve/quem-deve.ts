import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { centavos, totalCompra } from '../../core/calculos';
import { FinancasStore } from '../../core/financas.store';
import { Devedor, devedores } from '../../core/pessoas';
import { Recebimento } from '../../core/modelos';
import { FormCompra } from '../../compartilhado/form-compra';
import { MesPipe } from '../../compartilhado/mes.pipe';

/** Compras feitas para outras pessoas e o que elas já devolveram. */
@Component({
  selector: 'app-quem-deve',
  imports: [CurrencyPipe, DatePipe, ReactiveFormsModule, RouterLink, LucideDynamicIcon, FormCompra, MesPipe],
  templateUrl: './quem-deve.html',
  styleUrl: './quem-deve.css',
})
export class QuemDeve {
  protected readonly store = inject(FinancasStore);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly pessoas = computed(() => devedores(this.store.dados(), this.store.hoje()));
  protected readonly falta = computed(() => centavos(this.pessoas().reduce((s, p) => s + Math.max(0, p.falta), 0)));
  protected readonly agora = computed(() => centavos(this.pessoas().reduce((s, p) => s + p.agora, 0)));
  /** Nome de quem está pagando agora. */
  protected readonly recebendo = signal('');
  /** Pagamento sendo corrigido. null = é um novo. */
  protected readonly editando = signal<Recebimento | null>(null);
  protected readonly total = totalCompra;

  protected readonly form = this.fb.group({
    pessoa: ['', [Validators.required, Validators.maxLength(60), Validators.pattern(/\S/)]],
    valor: [null as number | null, [Validators.required, Validators.min(0.01)]],
    data: [this.store.hoje(), Validators.required],
  });

  protected abrir(p: Devedor): void {
    this.editando.set(null);
    this.form.reset({ pessoa: p.nome, valor: p.agora || (p.falta > 0 ? p.falta : null), data: this.store.hoje() });
    this.recebendo.set(p.nome);
  }

  protected editar(p: Devedor, r: Recebimento): void {
    this.editando.set(r);
    this.form.reset(r);
    this.recebendo.set(p.nome);
  }

  protected excluir(r: Recebimento): void {
    if (this.editando()?.id === r.id) this.recebendo.set('');
    void this.store.removerRecebimento(r);
  }

  protected receber(): void {
    if (this.form.invalid) return this.form.markAllAsTouched();
    const { pessoa, valor, data } = this.form.getRawValue();
    this.recebendo.set('');
    void this.store.salvarRecebimento({ id: this.editando()?.id ?? crypto.randomUUID(), pessoa: pessoa.trim(), valor: valor!, data });
  }
}
