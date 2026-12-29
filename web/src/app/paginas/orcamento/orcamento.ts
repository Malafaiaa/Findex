import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import { centavos, gastosPorCategoria } from '../../core/calculos';
import { mesDe, somarMeses } from '../../core/datas';
import { FinancasStore } from '../../core/financas.store';
import { MesPipe } from '../../compartilhado/mes.pipe';

/** Teto de gasto por categoria, comparado com as faturas do mês. */
@Component({
  selector: 'app-orcamento',
  imports: [CurrencyPipe, LucideDynamicIcon, MesPipe],
  templateUrl: './orcamento.html',
  styleUrl: './orcamento.css',
})
export class OrcamentoPagina {
  protected readonly store = inject(FinancasStore);
  /** A fatura do mês que vem é a que ainda dá para controlar. */
  protected readonly mes = signal(somarMeses(mesDe(this.store.hoje()), 1));

  protected readonly linhas = computed(() => {
    const gastos = new Map(gastosPorCategoria(this.store.dados(), this.mes()).map((g) => [g.nome, g.valor]));
    const limites = new Map(this.store.dados().orcamentos.map((o) => [o.categoria, o.valor]));
    const nomes = new Set([...limites.keys(), ...gastos.keys(), 'Assinaturas', ...this.store.categorias()]);
    return [...nomes].map((nome) => {
      const gasto = gastos.get(nome) ?? 0;
      const limite = limites.get(nome) ?? 0;
      return { nome, gasto, limite, percentual: limite ? Math.round((gasto / limite) * 100) : 0, ...this.store.visual(nome) };
    }).sort((a, b) => Number(!!b.limite) - Number(!!a.limite) || b.gasto - a.gasto || a.nome.localeCompare(b.nome));
  });

  protected readonly resumo = computed(() => {
    const com = this.linhas().filter((l) => l.limite);
    const soma = (f: (l: (typeof com)[number]) => number) => centavos(com.reduce((s, l) => s + f(l), 0));
    return { quantas: com.length, limite: soma((l) => l.limite), gasto: soma((l) => l.gasto), estouradas: com.filter((l) => l.gasto > l.limite).length };
  });

  protected mudarMes(n: number): void {
    this.mes.update((m) => somarMeses(m, n));
  }

  protected salvar(categoria: string, campo: HTMLInputElement, atual: number): void {
    const valor = campo.value === '' ? 0 : Number(campo.value);
    if (!(valor >= 0)) {
      campo.value = atual ? String(atual) : '';
      return;
    }
    if (valor !== atual) void this.store.salvarOrcamento({ categoria, valor });
  }
}
