import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { map, startWith } from 'rxjs';
import { centavos, faturaDaCompra, simular } from '../../core/calculos';
import { FinancasStore } from '../../core/financas.store';
import { Compra } from '../../core/modelos';
import { DiaExtensoPipe, MesPipe } from '../../compartilhado/mes.pipe';

@Component({
  selector: 'app-simulador',
  imports: [CurrencyPipe, ReactiveFormsModule, MesPipe, DiaExtensoPipe],
  templateUrl: './simulador.html',
  styleUrl: './simulador.css',
})
export class Simulador {
  protected readonly store = inject(FinancasStore);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly guardada = signal('');

  protected readonly form = this.fb.group({
    descricao: [''],
    preco: [null as number | null, [Validators.required, Validators.min(0.01)]],
    parcelas: [1, [Validators.required, Validators.min(1), Validators.max(48), Validators.pattern(/^\d+$/)]],
    valorParcela: [null as number | null, Validators.min(0.01)],
    data: [this.store.hoje(), Validators.required],
  });

  private readonly valores = toSignal(
    this.form.valueChanges.pipe(startWith(null), map(() => (this.form.valid ? this.form.getRawValue() : null))),
    { initialValue: null },
  );

  /** A mesma compra em cada cartão, do melhor para o pior. */
  protected readonly opcoes = computed(() => {
    const v = this.valores();
    if (!v?.preco) return [];
    const preco = v.preco;
    return this.store.cartoes()
      .map((cartao) => {
        const compra: Compra = {
          id: 'simulacao',
          descricao: v.descricao.trim() || 'Compra simulada',
          cartaoId: cartao.id,
          valorParcela: v.valorParcela ?? centavos(preco / v.parcelas),
          parcelas: v.parcelas,
          dataCompra: v.data,
          primeiraFatura: faturaDaCompra(cartao, v.data),
          categoria: 'Outros',
          prevista: true,
          ativa: true,
        };
        return { cartao, compra, ...simular(this.store.dados(), compra, preco, this.store.hoje()) };
      })
      .map((o) => ({ ...o, juros: v.valorParcela ? o.juros : 0, pode: o.cabeNoLimite && o.folga >= 0 }))
      .sort((a, b) => Number(b.pode) - Number(a.pode) || b.folga - a.folga || b.compra.primeiraFatura.localeCompare(a.compra.primeiraFatura));
  });

  protected readonly resposta = computed(() => {
    const [melhor] = this.opcoes();
    if (!melhor) return null;
    if (melhor.pode) return { pode: true, texto: `Pode. O melhor cartão é o ${melhor.cartao.nome}` };
    if (this.opcoes().every((o) => !o.cabeNoLimite)) return { pode: false, texto: 'Não cabe no limite de nenhum cartão' };
    const cabem = this.opcoes().filter((o) => o.cabeNoLimite);
    return cabem.some((o) => (o.menor?.saldo ?? 0) >= 0)
      ? { pode: false, texto: 'Dá para pagar, mas a conta fica abaixo da meta' }
      : { pode: false, texto: 'Não dá. A conta ficaria negativa' };
  });

  protected guardar(compra: Compra): void {
    this.store.salvarCompra({ ...compra, id: crypto.randomUUID() });
    this.form.reset({ data: this.store.hoje() });
    this.guardada.set(`"${compra.descricao}" entrou nas compras previstas.`);
  }
}
