import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, afterRenderEffect, computed, inject, input, signal, untracked, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { proximaFatura, totalCompra } from '../../core/calculos';
import { mesesEntre } from '../../core/datas';
import { FinancasStore } from '../../core/financas.store';
import { Compra } from '../../core/modelos';
import { FormCompra } from '../../compartilhado/form-compra';
import { ImportarCompras } from '../../compartilhado/importar-compras';
import { MesPipe } from '../../compartilhado/mes.pipe';

type Filtro = 'todas' | 'previstas' | (string & {});
const semAcento = (t: string) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

@Component({
  selector: 'app-compras',
  imports: [CurrencyPipe, DatePipe, LucideDynamicIcon, FormCompra, ImportarCompras, MesPipe],
  templateUrl: './compras.html',
  styleUrl: './compras.css',
})
export class Compras {
  protected readonly store = inject(FinancasStore);
  /** /compras?nova=1 já abre a janela: é o botão "+" do topo e o atalho do ícone no celular. */
  readonly nova = input<string>();
  private readonly formulario = viewChild.required(FormCompra);
  private readonly router = inject(Router);
  protected readonly busca = signal('');
  protected readonly filtro = signal<Filtro>('todas');

  protected readonly filtros = computed(() => [
    { id: 'todas', nome: 'Todas' },
    { id: 'previstas', nome: 'Previstas' },
    ...this.store.cartoes().map((c) => ({ id: c.id, nome: c.nome })),
  ].map((f) => ({ ...f, total: this.store.compras().filter((c) => this.passa(c, f.id)).length })));

  protected readonly lista = computed(() => {
    const texto = semAcento(this.busca().trim());
    return this.store.compras()
      .filter((c) => this.passa(c, this.filtro()) && semAcento(`${c.descricao} ${c.categoria} ${c.pessoa ?? ''}`).includes(texto))
      .map((c) => {
        const cartao = this.store.cartoes().find((x) => x.id === c.cartaoId);
        const passadas = cartao ? mesesEntre(c.primeiraFatura, proximaFatura(cartao, this.store.hoje())) : 0;
        const pagas = Math.min(c.parcelas, Math.max(0, passadas));
        return { ...c, total: Math.abs(totalCompra(c)), cor: cartao?.cor ?? '#71717a', pagas, percentual: (pagas / c.parcelas) * 100, original: c };
      });
  });

  constructor() {
    afterRenderEffect(() => {
      if (!this.nova()) return;
      untracked(() => this.formulario().abrir());
      // Limpa o endereço, para o mesmo botão funcionar de novo.
      void this.router.navigate([], { queryParams: {}, replaceUrl: true });
    });
  }

  private passa(c: Compra, f: Filtro): boolean {
    return f === 'todas' || (f === 'previstas' ? c.prevista : c.cartaoId === f);
  }

  protected jaComprei(c: Compra): void {
    this.store.salvarCompra({ ...c, prevista: false, ativa: true });
  }
}
