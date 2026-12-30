import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { assinaturaNoMes, centavos, diaDaConta, gastosPorCategoria, usoDosOrcamentos, valorFatura, vencimentosPerto } from '../../core/calculos';
import { diaNoMes, diasAte, mesDe, somarMeses } from '../../core/datas';
import { resumirViagem, viagemPrincipal } from '../../core/viagem';
import { FinancasStore } from '../../core/financas.store';
import { Compra } from '../../core/modelos';
import { BarrasFaturas } from '../../compartilhado/barras-faturas';
import { FormCompra } from '../../compartilhado/form-compra';
import { GraficoSaldo } from '../../compartilhado/grafico-saldo';
import { DiaExtensoPipe, MesPipe } from '../../compartilhado/mes.pipe';
import { PrimeirosPassos } from '../../compartilhado/primeiros-passos';
import { RoscaCategorias } from '../../compartilhado/rosca-categorias';

@Component({
  selector: 'app-painel',
  imports: [
    CurrencyPipe, DatePipe, RouterLink, LucideDynamicIcon, GraficoSaldo, RoscaCategorias, BarrasFaturas,
    FormCompra, PrimeirosPassos, MesPipe, DiaExtensoPipe,
  ],
  templateUrl: './painel.html',
  styleUrl: './painel.css',
})
export class Painel {
  protected readonly store = inject(FinancasStore);
  protected readonly periodos = [3, 6, 12];
  protected readonly periodo = signal(3);
  protected readonly verTudo = signal(false);

  /** Primeiro mês com fatura a vencer depois da data do saldo. */
  private readonly primeiroMes = computed(() => {
    const { dataSaldo } = this.store.ajustes();
    const mes = mesDe(dataSaldo);
    return dataSaldo === diaNoMes(mes, 31) ? somarMeses(mes, 1) : mes;
  });
  protected readonly mesCategorias = linkedSignal(() => this.primeiroMes());

  protected readonly fim = computed(() =>
    diaNoMes(somarMeses(mesDe(this.store.ajustes().dataSaldo), this.periodo()), 31),
  );
  protected readonly visiveis = computed(() => this.store.eventos().filter((e) => e.data <= this.fim()));
  protected readonly proximos = computed(() => (this.verTudo() ? this.visiveis() : this.visiveis().slice(0, 5)));

  protected readonly atalhos = [
    { rota: '/contas', icone: 'house', nome: 'Contas do mês', texto: 'Aluguel, luz e boletos' },
    { rota: '/viagem', icone: 'plane', nome: 'Viagem', texto: 'Quanto cabe por dia' },
    { rota: '/orcamento', icone: 'target', nome: 'Orçamento', texto: 'Teto por categoria' },
    { rota: '/quem-me-deve', icone: 'users', nome: 'Quem me deve', texto: 'Compras para outras pessoas' },
    { rota: '/ajustes', icone: 'bell', nome: 'Lembretes', texto: 'Vencimentos no calendário' },
  ];
  protected readonly vencimentos = computed(() => vencimentosPerto(this.store.dados(), this.store.hoje()));
  /** Contas em aberto que venceram ou vencem em até 5 dias. */
  protected readonly contasPerto = computed(() => {
    const hoje = this.store.hoje();
    const lista = this.store.dados().contas.filter((c) => !c.paga && c.dia && diasAte(hoje, diaDaConta(c)) <= 5);
    return lista.length ? { quantas: lista.length, total: centavos(lista.reduce((s, c) => s + c.valor, 0)), vencidas: lista.filter((c) => diaDaConta(c) < hoje).length } : null;
  });
  /** Categorias que já usaram 80% do teto. */
  protected readonly apertados = computed(() => usoDosOrcamentos(this.store.dados(), this.mesCategorias()).filter((o) => o.percentual >= 80));

  /** Só a viagem de agora ou a próxima. As que passaram ficam na tela delas. */
  protected readonly viagem = computed(() => {
    const v = viagemPrincipal(this.store.viagens(), this.store.hoje());
    return v && v.fim >= this.store.hoje() ? { nome: v.nome, r: resumirViagem(v, this.store.compras(), this.store.hoje()) } : null;
  });

  protected readonly folga = computed(() => {
    const menor = this.store.menor();
    return centavos((menor?.saldo ?? this.store.ajustes().saldo) - this.store.ajustes().meta);
  });

  protected readonly indicadores = computed(() => {
    const cartoes = this.store.resumoCartoes();
    const soma = (f: (r: (typeof cartoes)[number]) => number) => centavos(cartoes.reduce((s, r) => s + f(r), 0));
    return [
      { icone: 'wallet', nome: 'Saldo na conta', valor: this.store.ajustes().saldo },
      { icone: 'receipt-text', nome: 'Próximas faturas', valor: soma((r) => r.fatura) },
      { icone: 'credit-card', nome: 'Limite livre', valor: soma((r) => r.livre) },
      { icone: 'repeat', nome: 'Assinaturas por mês', valor: centavos(this.store.assinaturas().filter((a) => assinaturaNoMes({ ...a, pulos: [] }, mesDe(this.store.hoje()))).reduce((s, a) => s + a.valor, 0)) },
    ];
  });

  protected readonly categorias = computed(() => gastosPorCategoria(this.store.dados(), this.mesCategorias()));
  protected readonly barras = computed(() =>
    Array.from({ length: 6 }, (_, i) => {
      const mes = somarMeses(this.primeiroMes(), i);
      return {
        mes,
        valores: this.store.cartoes().map((cartao) => ({ cartao, valor: valorFatura(this.store.dados(), cartao.id, mes) })),
      };
    }),
  );
  protected readonly previstas = computed(() => this.store.compras().filter((c) => c.prevista));

  protected cor(id?: string): string {
    return this.store.cartoes().find((c) => c.id === id)?.cor ?? 'var(--bom)';
  }
  protected alternar(c: Compra): void {
    this.store.salvarCompra({ ...c, ativa: !c.ativa });
  }
  protected mudarMes(n: number): void {
    this.mesCategorias.update((m) => somarMeses(m, n));
  }
}
