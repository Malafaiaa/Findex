import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { centavos, totalCompra } from '../../core/calculos';
import { FinancasStore } from '../../core/financas.store';
import { Devedor, devedores } from '../../core/pessoas';
import { MesPipe } from '../../compartilhado/mes.pipe';

/** Compras feitas para outras pessoas e o que elas já devolveram. */
@Component({
  selector: 'app-quem-deve',
  imports: [CurrencyPipe, DatePipe, ReactiveFormsModule, RouterLink, LucideDynamicIcon, MesPipe],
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
  protected readonly total = totalCompra;

  protected readonly form = this.fb.group({
    valor: [null as number | null, [Validators.required, Validators.min(0.01)]],
    data: [this.store.hoje(), Validators.required],
  });

  protected abrir(p: Devedor): void {
    this.form.reset({ valor: p.agora || (p.falta > 0 ? p.falta : null), data: this.store.hoje() });
    this.recebendo.set(p.nome);
  }

  protected receber(p: Devedor): void {
    if (this.form.invalid) return this.form.markAllAsTouched();
    const { valor, data } = this.form.getRawValue();
    this.recebendo.set('');
    void this.store.salvarRecebimento({ id: crypto.randomUUID(), pessoa: p.nome, valor: valor!, data });
  }
}
