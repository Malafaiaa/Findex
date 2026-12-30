import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideDynamicIcon } from '@lucide/angular';
import { centavos, diaDaConta } from '../../core/calculos';
import { normal } from '../../core/conferir';
import { mesDe, nomeMes, somarMeses } from '../../core/datas';
import { FinancasStore } from '../../core/financas.store';
import { Conta } from '../../core/modelos';
import { ImportarCompras } from '../../compartilhado/importar-compras';
import { MesPipe } from '../../compartilhado/mes.pipe';

const GRUPOS = [
  { origem: 'salario', nome: 'Com o salário' },
  { origem: 'vale', nome: 'Com o vale' },
  { origem: null, nome: 'Outras contas' },
] as const;

/** Contas fora do cartão, mês a mês, com o que já foi pago. */
@Component({
  selector: 'app-contas',
  imports: [CurrencyPipe, ReactiveFormsModule, LucideDynamicIcon, ImportarCompras, MesPipe],
  templateUrl: './contas.html',
  styleUrl: './contas.css',
})
export class Contas {
  protected readonly store = inject(FinancasStore);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly editando = signal<Conta | null>(null);

  /** Abre no mês mais antigo com conta em aberto, a partir do atual. */
  protected readonly mes = signal(this.mesInicial());
  protected readonly contas = computed(() => this.store.dados().contas.filter((c) => c.mes === this.mes()));
  protected readonly total = computed(() => soma(this.contas()));
  protected readonly falta = computed(() => soma(this.contas().filter((c) => !c.paga)));
  protected readonly grupos = computed(() => GRUPOS.map((g) => {
    const lista = this.contas().filter((c) => c.origem === g.origem)
      .sort((a, b) => Number(a.paga) - Number(b.paga) || diaDaConta(a).localeCompare(diaDaConta(b)) || a.nome.localeCompare(b.nome));
    return { ...g, lista, falta: soma(lista.filter((c) => !c.paga)), total: soma(lista) };
  }).filter((g) => g.lista.length));

  /** Contas do mês anterior que ainda não estão neste. */
  protected readonly paraCopiar = computed(() => {
    const daqui = new Set(this.contas().map((c) => `${c.origem}|${normal(c.nome)}`));
    const anterior = somarMeses(this.mes(), -1);
    return this.store.dados().contas.filter((c) => c.mes === anterior && !daqui.has(`${c.origem}|${normal(c.nome)}`));
  });
  protected readonly mesAnterior = computed(() => nomeMes(somarMeses(this.mes(), -1)));

  protected readonly form = this.fb.group({
    nome: ['', [Validators.required, Validators.maxLength(60), Validators.pattern(/\S/)]],
    valor: [null as number | null, [Validators.required, Validators.min(0.01)]],
    dia: [null as number | null, [Validators.min(1), Validators.max(31)]],
    origem: ['' as '' | 'salario' | 'vale'],
  });

  private mesInicial(): string {
    const hoje = mesDe(this.store.hoje());
    return this.store.dados().contas.filter((c) => !c.paga && c.mes >= hoje).map((c) => c.mes).sort()[0] ?? hoje;
  }

  protected mudarMes(n: number): void {
    this.mes.update((m) => somarMeses(m, n));
    this.limpar();
  }

  protected vencida = (c: Conta) => !c.paga && !!c.dia && diaDaConta(c) < this.store.hoje();

  protected salvar(): void {
    if (this.form.invalid) return this.form.markAllAsTouched();
    const { nome, valor, dia, origem } = this.form.getRawValue();
    const antes = this.editando();
    this.limpar();
    void this.store.salvarConta({
      paga: false, descontada: false, ...antes, id: antes?.id ?? crypto.randomUUID(), mes: this.mes(),
      nome: nome.trim(), valor: valor!, dia: dia || null, origem: origem || null,
    });
  }

  protected editar(c: Conta): void {
    this.editando.set(c);
    this.form.reset({ ...c, origem: c.origem ?? '' });
    document.getElementById('nome-conta')?.focus();
  }

  protected limpar(): void {
    this.editando.set(null);
    this.form.reset();
  }

  protected excluir(c: Conta): void {
    if (this.editando()?.id === c.id) this.limpar();
    void this.store.removerConta(c);
  }

  protected copiar(): void {
    const contas = this.paraCopiar().map((c): Conta => ({ ...c, id: crypto.randomUUID(), mes: this.mes(), paga: false, descontada: false }));
    void this.store.importarPlanilha({ contas, rendas: [], compras: [], saldo: null }, `Contas copiadas: ${contas.length}. Confira os valores que mudam.`);
  }
}

const soma = (l: Conta[]) => centavos(l.reduce((s, c) => s + c.valor, 0));
