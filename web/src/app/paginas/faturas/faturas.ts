import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { aPagar, centavos, itensFatura, proximaFatura, valorFatura, valorPago } from '../../core/calculos';
import { diaNoMes, mesDe, somarMeses } from '../../core/datas';
import { conferirFatura } from '../../core/conferir';
import { FinancasStore } from '../../core/financas.store';
import { Mes } from '../../core/modelos';
import { ImportarCompras } from '../../compartilhado/importar-compras';
import { LerBancos } from '../../compartilhado/ler-bancos';
import { DiaExtensoPipe, MesPipe } from '../../compartilhado/mes.pipe';

const somar = (valores: number[]) => centavos(valores.reduce((s, v) => s + v, 0));

@Component({
  selector: 'app-faturas',
  imports: [CurrencyPipe, RouterLink, LucideDynamicIcon, ImportarCompras, LerBancos, MesPipe, DiaExtensoPipe],
  templateUrl: './faturas.html',
  styleUrl: './faturas.css',
})
export class Faturas {
  protected readonly store = inject(FinancasStore);
  /** Vem da rota /faturas/:cartaoId. */
  readonly cartaoId = input<string>();

  /** null = visão "Todos os cartões". */
  protected readonly cartao = computed(() => this.store.cartoes().find((c) => c.id === this.cartaoId()) ?? null);
  /** Primeiro mês em que algum cartão ainda tem fatura para vencer. */
  protected readonly mesTotal = computed(() =>
    this.store.cartoes().map((c) => proximaFatura(c, this.store.hoje())).sort()[0] ?? mesDe(this.store.hoje()),
  );
  /** Volta para a próxima fatura sempre que o cartão muda. */
  protected readonly mes = linkedSignal({
    source: () => this.cartao()?.id,
    computation: () => {
      const cartao = this.cartao();
      return cartao ? proximaFatura(cartao, this.store.hoje()) : this.mesTotal();
    },
  });

  /** Uma linha por cartão, na ordem em que vencem. */
  protected readonly porCartao = computed(() => this.faturasDe(this.mes()));
  /** Números do bloco "Todos os cartões", sempre do mês atual. */
  protected readonly resumoTotal = computed(() => {
    const faturas = this.faturasDe(this.mesTotal());
    const total = somar(faturas.map((f) => f.total));
    const pago = somar(faturas.map((f) => f.pago));
    return { total, percentual: total ? Math.min(100, Math.round((pago / total) * 100)) : 0 };
  });

  protected readonly escolhidos = computed(() => {
    const cartao = this.cartao();
    return cartao ? this.porCartao().filter((f) => f.cartao.id === cartao.id) : this.porCartao();
  });
  protected readonly itens = computed(() =>
    this.escolhidos()
      .flatMap((f) => itensFatura(this.store.dados(), f.cartao.id, this.mes()).map((i) => ({ ...i, cartao: f.cartao.nome })))
      .sort((a, b) => b.valor - a.valor),
  );
  protected readonly total = computed(() => somar(this.escolhidos().map((f) => f.total)));
  protected readonly falta = computed(() => somar(this.escolhidos().map((f) => f.falta)));
  protected readonly pago = computed(() => somar(this.escolhidos().map((f) => f.pago)));
  protected readonly previstas = computed(() => somar(this.itens().filter((i) => i.prevista).map((i) => i.valor)));

  /** O total do banco para esta fatura, comparado com o que está lançado. */
  protected readonly conferencia = computed(() => {
    const cartao = this.cartao();
    const t = this.store.dados().totaisBanco.find((x) => x.cartaoId === cartao?.id && x.mes === this.mes());
    return cartao && t ? { ...conferirFatura(this.store.dados(), cartao.id, t.mes, t.valor, t.dia), total: t } : null;
  });
  /** true = mostra o campo mesmo já tendo um total. Fecha ao trocar de fatura. */
  protected readonly editandoTotal = linkedSignal({ source: () => `${this.cartao()?.id} ${this.mes()}`, computation: () => false });
  protected readonly erroTotal = linkedSignal({ source: () => `${this.cartao()?.id} ${this.mes()} ${this.editandoTotal()}`, computation: () => false });

  protected async salvarTotal(texto: string): Promise<void> {
    const cartao = this.cartao();
    const valor = texto === '' ? NaN : Number(texto);
    this.erroTotal.set(!(valor >= 0));
    if (!cartao || !(valor >= 0)) return;
    if (await this.store.salvarTotalBanco({ cartaoId: cartao.id, mes: this.mes(), valor, dia: this.store.hoje() })) this.editandoTotal.set(false);
  }

  /** Assinaturas marcadas como não cobradas nesta fatura. */
  protected readonly puladas = computed(() => {
    const ids = this.escolhidos().map((f) => f.cartao.id);
    return this.store.assinaturas().filter((a) => ids.includes(a.cartaoId) && a.pulos?.includes(this.mes()));
  });

  protected pular(id: string, sim: boolean): void {
    const a = this.store.assinaturas().find((x) => x.id === id);
    if (!a) return;
    const outros = (a.pulos ?? []).filter((m) => m !== this.mes());
    void this.store.salvarAssinatura({ ...a, pulos: sim ? [...outros, this.mes()] : outros });
  }

  private faturasDe(mes: Mes) {
    const e = this.store.dados();
    return e.cartoes
      .map((cartao) => ({
        cartao,
        total: valorFatura(e, cartao.id, mes),
        pago: valorPago(e, cartao.id, mes),
        falta: aPagar(e, cartao.id, mes),
        vencimento: diaNoMes(mes, cartao.diaVencimento),
      }))
      .sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  }

  protected mudarMes(n: number): void {
    this.mes.update((m) => somarMeses(m, n));
  }
}
