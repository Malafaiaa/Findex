import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, input } from '@angular/core';
import { FinancasStore } from '../core/financas.store';

@Component({
  selector: 'app-rosca-categorias',
  imports: [CurrencyPipe],
  template: `
    <div class="rosca" [style.background]="fundo()" role="img" [attr.aria-label]="'Total de ' + (total() | currency)">
      <div><strong>{{ total() | currency }}</strong><small>no mês</small></div>
    </div>
    <ul>
      @for (f of fatias(); track f.nome) {
        <li><i [style.background]="f.cor"></i><span>{{ f.nome }}</span><small>{{ f.percentual }}%</small><b>{{ f.valor | currency }}</b></li>
      }
    </ul>
  `,
  styles: `
    :host { display: grid; grid-template-columns: 172px minmax(0, 1fr); gap: 24px; align-items: center; padding: 14px 20px 22px; }
    .rosca { width: 172px; aspect-ratio: 1; border-radius: 50%; display: grid; place-items: center; }
    .rosca > div { width: 74%; aspect-ratio: 1; border-radius: 50%; background: var(--painel); display: grid; place-content: center; text-align: center; }
    small { color: var(--texto-2); }
    ul { list-style: none; padding: 0; display: grid; gap: 7px; }
    li { display: grid; grid-template-columns: 10px minmax(0, 1fr) auto 92px; align-items: center; gap: 9px; font-size: .92rem; }
    i { width: 10px; height: 10px; border-radius: 3px; }
    b { font-weight: 550; text-align: right; }
    @media (max-width: 480px) { :host { grid-template-columns: minmax(0, 1fr); padding: 14px; } .rosca { margin: auto; } }
  `,
})
export class RoscaCategorias {
  private readonly store = inject(FinancasStore);
  readonly dados = input.required<{ nome: string; valor: number }[]>();
  protected readonly total = computed(() => this.dados().reduce((s, d) => s + d.valor, 0));
  protected readonly fatias = computed(() =>
    this.dados().map((d) => ({
      ...d,
      cor: this.store.visual(d.nome).cor,
      percentual: this.total() ? Math.round((d.valor / this.total()) * 100) : 0,
    })),
  );
  protected readonly fundo = computed(() => {
    if (!this.total()) return 'var(--linha)';
    let ate = 0;
    const partes = this.fatias().map((f) => {
      const de = ate;
      ate += (f.valor / this.total()) * 100;
      return `${f.cor} ${de}% ${ate}%`;
    });
    return `conic-gradient(${partes.join(',')})`;
  });
}
