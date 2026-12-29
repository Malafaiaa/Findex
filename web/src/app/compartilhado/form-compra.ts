import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideDynamicIcon } from '@lucide/angular';
import { merge } from 'rxjs';
import { faturaDaCompra } from '../core/calculos';
import { sugerirCategoria } from '../core/categoria-automatica';
import { repetidas } from '../core/conferir';
import { mesDe, nomeMes, somarMeses } from '../core/datas';
import { devedores } from '../core/pessoas';
import { FinancasStore } from '../core/financas.store';
import { Compra } from '../core/modelos';
import { FormCategoria } from './form-categoria';

/** Janela para adicionar ou editar uma compra. Abra com `abrir()`. */
@Component({
  selector: 'app-form-compra',
  imports: [ReactiveFormsModule, LucideDynamicIcon, FormCategoria],
  templateUrl: './form-compra.html',
  styles: `.link { display: inline-flex; align-items: center; gap: 5px; min-height: 36px; padding: 0; border: 0; background: none; color: var(--link); font-weight: 550; } .link svg { width: 16px; height: 16px; } details { border: 1px solid var(--linha); border-radius: 12px; } summary { padding: 11px 14px; color: var(--link); font-weight: 550; cursor: pointer; } .extras { display: grid; gap: 16px; padding: 4px 14px 16px; } .repetida { padding: 11px 14px; border-radius: 12px; color: var(--texto); background: color-mix(in srgb, var(--meta) 13%, transparent); }`,
})
export class FormCompra {
  protected readonly store = inject(FinancasStore);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly janela = viewChild.required<ElementRef<HTMLDialogElement>>('janela');
  protected readonly editando = signal<Compra | null>(null);
  protected readonly maisOpcoes = signal(false);
  protected readonly pessoas = computed(() => devedores(this.store.dados(), this.store.hoje()).map((d) => d.nome));

  protected readonly form = this.fb.group({
    descricao: ['', [Validators.required, Validators.maxLength(80)]],
    cartaoId: [this.store.cartoes()[0].id, Validators.required],
    data: [this.store.hoje()],
    valorParcela: [null as number | null, [Validators.required, Validators.min(0.01)]],
    parcelas: [1, [Validators.required, Validators.min(1), Validators.max(48), Validators.pattern(/^\d+$/)]],
    primeiraFatura: ['', Validators.required],
    categoria: ['Outros' as string],
    prevista: [false],
    valorPrimeira: [null as number | null, Validators.min(0.01)],
    pessoa: ['', Validators.maxLength(60)],
    estorno: [false],
  });

  /** Mês escolhido: entra na lista mesmo se for antigo. */
  private readonly fatura = toSignal(this.form.controls.primeiraFatura.valueChanges, { initialValue: '' });
  protected readonly meses = computed(() => {
    const base = mesDe(this.store.hoje());
    const lista = Array.from({ length: 27 }, (_, i) => somarMeses(base, i - 12));
    const atual = this.fatura();
    const todos = atual && !lista.includes(atual) ? [atual, ...lista] : lista;
    return todos.map((valor) => ({ valor, nome: nomeMes(valor) }));
  });

  private readonly valores = toSignal(this.form.valueChanges, { initialValue: null });
  /** Já existe uma igual? Só avisa: duas corridas no mesmo dia podem ser de verdade. */
  protected readonly iguais = computed(() => {
    this.valores();
    const { data, valorParcela, valorPrimeira: _v, pessoa: _p, ...resto } = this.form.getRawValue();
    return repetidas(this.store.compras(), { ...resto, valorParcela: valorParcela ?? 0, dataCompra: data || null }, this.editando()?.id);
  });

  /** true = a pessoa escolheu a categoria, então não mexemos mais. */
  protected escolheuCategoria = false;

  constructor() {
    const { cartaoId, data, descricao } = this.form.controls;
    descricao.valueChanges.pipe(takeUntilDestroyed()).subscribe((nome) => {
      if (this.escolheuCategoria) return;
      this.form.controls.categoria.setValue(sugerirCategoria(nome, this.store.compras(), this.store.categorias()) ?? 'Outros');
    });
    merge(cartaoId.valueChanges, data.valueChanges)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.sugerirFatura());
  }

  abrir(compra: Compra | null = null): void {
    this.editando.set(compra);
    this.maisOpcoes.set(!!(compra?.pessoa || compra?.valorPrimeira || compra?.estorno));
    this.escolheuCategoria = !!compra;
    if (compra) {
      // emitEvent: false mantém a fatura que já estava salva.
      this.form.reset({ ...compra, data: compra.dataCompra ?? '', pessoa: compra.pessoa ?? '', estorno: !!compra.estorno }, { emitEvent: false });
      this.form.controls.primeiraFatura.updateValueAndValidity();
    } else {
      this.form.reset({ cartaoId: this.form.controls.cartaoId.value, data: this.store.hoje() });
      this.sugerirFatura();
    }
    this.janela().nativeElement.showModal();
  }

  protected fechar(): void {
    this.janela().nativeElement.close();
  }

  protected salvar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { data, valorParcela, descricao, valorPrimeira, pessoa, ...resto } = this.form.getRawValue();
    const atual = this.editando();
    this.store.salvarCompra({
      ...resto,
      descricao: descricao.trim(),
      valorParcela: valorParcela!,
      dataCompra: data || null,
      valorPrimeira: resto.parcelas > 1 && valorPrimeira !== valorParcela ? valorPrimeira : null,
      pessoa: pessoa.trim() || null,
      id: atual?.id ?? crypto.randomUUID(),
      ativa: atual?.ativa ?? true,
    });
    this.fechar();
  }

  private sugerirFatura(): void {
    const { cartaoId, data } = this.form.getRawValue();
    const cartao = this.store.cartoes().find((c) => c.id === cartaoId);
    // Enquanto o ano é digitado, a data passa por valores como 0002-10-05.
    if (cartao && data >= '2000') this.form.controls.primeiraFatura.setValue(faturaDaCompra(cartao, data));
  }
}
