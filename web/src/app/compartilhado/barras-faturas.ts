import { CurrencyPipe } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { nomeMes } from '../core/datas';
import { Cartao, Mes } from '../core/modelos';

export interface MesFaturas { mes: Mes; valores: { cartao: Cartao; valor: number }[] }

@Component({
  selector: 'app-barras-faturas',
  imports: [CurrencyPipe],
  template: `
    <ul class="legenda">
      @for (v of meses()[0]?.valores ?? []; track v.cartao.id) { <li><i [style.background]="v.cartao.cor"></i>{{ v.cartao.nome }}</li> }
    </ul>
    <ol>
      @for (m of colunas(); track m.mes) {
        <li>
          <span class="total">{{ m.total | currency: 'BRL' : '' : '1.0-0' }}</span>
          <div class="pilha" [style.height.%]="m.altura" [title]="m.descricao">
            @for (v of m.valores; track v.cartao.id) { <i [style.flex-grow]="v.valor" [style.background]="v.cartao.cor"></i> }
          </div>
          <span class="nome">{{ m.nome }}</span>
          <span class="so-leitor">{{ m.descricao }}</span>
        </li>
      }
    </ol>
  `,
  styles: `
    :host { display: block; padding: 8px 20px 20px; }
    .legenda { display: flex; flex-wrap: wrap; gap: 6px 16px; list-style: none; padding: 0; color: var(--texto-2); font-size: .88rem; }
    .legenda i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 7px; }
    ol { list-style: none; margin: 14px 0 0; padding: 0; height: 210px; display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: clamp(8px, 2.5vw, 22px); }
    ol > li { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; justify-items: center; gap: 6px; min-width: 0; }
    .pilha { align-self: end; width: 100%; max-width: 54px; display: flex; flex-direction: column-reverse; gap: 2px; border-radius: 8px; overflow: hidden; }
    .pilha i { flex: 0 1 0; }
    .total { font-size: .84rem; font-weight: 600; }
    .nome { color: var(--texto-2); font-size: .88rem; }
    @media (max-width: 480px) { :host { padding: 8px 14px 16px; } }
  `,
})
export class BarrasFaturas {
  readonly meses = input.required<MesFaturas[]>();
  protected readonly colunas = computed(() => {
    const comTotal = this.meses().map((m) => ({ ...m, total: m.valores.reduce((s, v) => s + v.valor, 0) }));
    const maior = Math.max(1, ...comTotal.map((m) => m.total));
    return comTotal.map((m) => ({
      ...m,
      altura: (m.total / maior) * 100,
      nome: nomeMes(m.mes).slice(0, 3),
      descricao: m.valores.map((v) => `${v.cartao.nome}: R$ ${v.valor.toFixed(2).replace('.', ',')}`).join(', '),
    }));
  });
}
