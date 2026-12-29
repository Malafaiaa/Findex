import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideDynamicIcon } from '@lucide/angular';
import { assinaturaNoMes, centavos } from '../../core/calculos';
import { listaDeMeses, mesDe, nomeMes, somarMeses } from '../../core/datas';
import { MesPipe } from '../../compartilhado/mes.pipe';
import { FinancasStore } from '../../core/financas.store';
import { Assinatura } from '../../core/modelos';

@Component({
  selector: 'app-assinaturas',
  imports: [CurrencyPipe, ReactiveFormsModule, LucideDynamicIcon, MesPipe],
  templateUrl: './assinaturas.html',
})
export class Assinaturas {
  protected readonly store = inject(FinancasStore);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly editando = signal<Assinatura | null>(null);
  protected readonly total = computed(() =>
    centavos(this.store.assinaturas().filter((a) => assinaturaNoMes({ ...a, pulos: [] }, mesDe(this.store.hoje()))).reduce((s, a) => s + a.valor, 0)),
  );

  protected readonly form = this.fb.group({
    nome: ['', [Validators.required, Validators.maxLength(60)]],
    cartaoId: [this.store.cartoes()[0].id, Validators.required],
    valor: [null as number | null, [Validators.required, Validators.min(0.01)]],
    diaCobranca: [null as number | null, [Validators.min(1), Validators.max(31)]],
    inicio: [''],
    fim: [''],
  }, { validators: (g) => (g.value.inicio && g.value.fim && g.value.fim < g.value.inicio ? { periodo: true } : null) });

  protected salvar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    this.store.salvarAssinatura({
      ...v, nome: v.nome.trim(), valor: v.valor!, inicio: v.inicio || null, fim: v.fim || null, pulos: this.editando()?.pulos ?? [], id: this.editando()?.id ?? crypto.randomUUID(),
    });
    this.limpar();
  }

  protected editar(a: Assinatura): void {
    this.editando.set(a);
    this.form.reset({ ...a, inicio: a.inicio ?? '', fim: a.fim ?? '' });
    document.getElementById('nome')?.focus();
  }

  /** Dois anos para cada lado, mais os meses da que está sendo editada. */
  protected readonly meses = computed(() => {
    const hoje = mesDe(this.store.hoje());
    const a = this.editando();
    const todos = [somarMeses(hoje, -24), somarMeses(hoje, 24), a?.inicio, a?.fim].filter((m): m is string => !!m).sort();
    return listaDeMeses(todos[0], todos.at(-1)!);
  });

  protected periodo(a: Assinatura): string {
    const hoje = mesDe(this.store.hoje());
    if (a.fim) return a.fim < hoje ? `, acabou em ${nomeMes(a.fim)}` : `, até ${nomeMes(a.fim)}`;
    return a.inicio && a.inicio > hoje ? `, começa em ${nomeMes(a.inicio)}` : '';
  }

  protected limpar(): void {
    this.editando.set(null);
    this.form.reset();
  }

  protected excluir(a: Assinatura): void {
    if (this.editando()?.id === a.id) this.limpar();
    this.store.removerAssinatura(a);
  }

  protected cor(id: string): string {
    return this.store.cartoes().find((c) => c.id === id)?.cor ?? '#71717a';
  }
}
