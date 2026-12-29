import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { FinancasStore } from '../core/financas.store';

const CHAVE = 'findex:passos-fechado';

/** Lista curta para quem acabou de criar a conta. Some quando tudo está feito. */
@Component({
  selector: 'app-primeiros-passos',
  imports: [RouterLink, LucideDynamicIcon],
  template: `
    @if (!fechado() && feitos() < passos().length) {
      <section class="painel" aria-label="Primeiros passos">
        <div class="cabeca-painel">
          <h2>Primeiros passos, {{ feitos() }} de {{ passos().length }}</h2>
          <button type="button" class="icone" aria-label="Fechar primeiros passos" (click)="fechar()"><svg lucideIcon="x" aria-hidden="true"></svg></button>
        </div>
        <ul class="lista">
          @for (p of passos(); track p.nome) {
            <li>
              <span class="selo" [style.--c]="p.feito ? 'var(--bom)' : null"><svg [lucideIcon]="p.feito ? 'check' : p.icone" aria-hidden="true"></svg></span>
              <div class="cresce"><strong>{{ p.nome }}</strong><div class="dica">{{ p.texto }}</div></div>
              @if (p.feito) { <span class="bom">Feito</span> } @else { <a [routerLink]="p.rota" [queryParams]="p.busca" [attr.aria-label]="'Fazer: ' + p.nome">Fazer</a> }
            </li>
          }
        </ul>
        <p class="dica nota">No celular, use Compartilhar e Adicionar à Tela de Início para abrir como app.</p>
      </section>
    }
  `,
  styles: `section { margin-bottom: 20px; } .nota { padding: 10px 20px 16px; }`,
})
export class PrimeirosPassos {
  private readonly store = inject(FinancasStore);
  protected readonly fechado = signal(lerFechado());
  protected readonly passos = computed(() => {
    const { ajustes: a, cartoes, compras, rendas } = this.store.dados();
    return [
      { nome: 'Informe saldo e renda', texto: 'É a base da previsão.', icone: 'wallet', rota: '/ajustes', busca: null, feito: a.salario > 0 || a.vale > 0 || rendas.length > 0 },
      { nome: 'Cadastre seus cartões', texto: 'Com limite, fechamento e vencimento.', icone: 'credit-card', rota: '/ajustes', busca: null, feito: cartoes.some((c) => c.limite > 0) },
      { nome: 'Lance a primeira compra', texto: 'Ou importe a fatura do banco em Compras.', icone: 'shopping-bag', rota: '/compras', busca: { nova: 1 }, feito: compras.length > 0 },
    ];
  });
  protected readonly feitos = computed(() => this.passos().filter((p) => p.feito).length);

  protected fechar(): void {
    this.fechado.set(true);
    try {
      localStorage.setItem(CHAVE, '1');
    } catch {
      // Sem armazenamento, volta na próxima vez.
    }
  }
}

function lerFechado(): boolean {
  try {
    return localStorage.getItem(CHAVE) === '1';
  } catch {
    return false;
  }
}
