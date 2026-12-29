import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { rendaTotal } from '../../core/calculos';
import { listaDeMeses, mesDe, nomeMes, somarMeses } from '../../core/datas';
import { FinancasStore } from '../../core/financas.store';
import { Renda } from '../../core/modelos';
import { MesPipe } from '../../compartilhado/mes.pipe';

@Component({
  selector: 'app-rendas',
  imports: [CurrencyPipe, DatePipe, ReactiveFormsModule, RouterLink, LucideDynamicIcon, MesPipe],
  templateUrl: './rendas.html',
})
export class Rendas {
  protected readonly store = inject(FinancasStore);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly editando = signal<Renda | null>(null);
  protected readonly mes = computed(() => mesDe(this.store.hoje()));
  protected readonly total = computed(() => rendaTotal(this.store.dados(), this.mes()));

  protected readonly form = this.fb.group({
    nome: ['', [Validators.required, Validators.maxLength(60)]],
    valor: [null as number | null, [Validators.required, Validators.min(0.01)]],
    data: [this.store.hoje(), Validators.required],
    mensal: [false],
    ate: [''],
  }, {
    validators: (g) => {
      const { mensal, ate, data } = g.value;
      return mensal && ate && data && ate < mesDe(data) ? { fim: true } : null;
    },
  });

  protected readonly meses = computed(() => {
    const r = this.editando();
    const de = r ? mesDe(r.data) : somarMeses(this.mes(), -12);
    const ate = somarMeses(this.mes(), 60);
    return listaDeMeses(de < this.mes() ? de : this.mes(), r?.ate && r.ate > ate ? r.ate : ate);
  });

  protected async salvar(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const renda: Renda = {
      id: this.editando()?.id ?? crypto.randomUUID(), nome: v.nome.trim(), valor: v.valor!, data: v.data,
      mensal: v.mensal, ate: (v.mensal && v.ate) || null,
    };
    this.limpar();
    await this.store.salvarRenda(renda);
  }

  protected editar(r: Renda): void {
    this.editando.set(r);
    this.form.reset({ ...r, ate: r.ate ?? '' });
    document.getElementById('nome')?.focus();
  }

  protected limpar(): void {
    this.editando.set(null);
    this.form.reset({ data: this.store.hoje() });
  }

  protected excluir(r: Renda): void {
    if (this.editando()?.id === r.id) this.limpar();
    void this.store.removerRenda(r);
  }

  /** O saldo guardado já inclui tudo até a data dele. */
  protected noSaldo(data: string): boolean {
    return !!data && data <= this.store.ajustes().dataSaldo;
  }

  protected quando(r: Renda): string {
    const fim = r.ate ? `, até ${nomeMes(r.ate)}` : '';
    return `Todo dia ${Number(r.data.slice(8))}${fim}`;
  }
}
