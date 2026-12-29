import { CurrencyPipe } from '@angular/common';
import { Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input, signal, viewChild } from '@angular/core';
import { mesDe, nomeMes, paraData, somarMeses } from '../core/datas';
import { Dia, Evento } from '../core/modelos';
import { DiaExtensoPipe } from './mes.pipe';

interface Ponto { data: Dia; saldo: number; x: number; y: number; itens: Evento[] }

const ALTURA = 280;
const M = { topo: 30, dir: 12, base: 30, esq: 12 };

/** Saldo da conta em degraus: cada degrau é um dia em que entra ou sai dinheiro. */
@Component({
  selector: 'app-grafico-saldo',
  imports: [CurrencyPipe, DiaExtensoPipe],
  templateUrl: './grafico-saldo.html',
  styleUrl: './grafico-saldo.css',
})
export class GraficoSaldo {
  readonly eventos = input.required<Evento[]>();
  readonly inicio = input.required<Dia>();
  readonly saldoInicial = input.required<number>();
  readonly meta = input.required<number>();
  readonly fim = input.required<Dia>();

  protected readonly altura = ALTURA;
  protected readonly m = M;
  protected readonly largura = signal(900);
  protected readonly escolhido = signal<Dia | null>(null);
  private readonly caixa = viewChild.required<ElementRef<HTMLElement>>('caixa');

  private readonly escala = computed(() => {
    const t0 = paraData(this.inicio()).getTime();
    const t1 = paraData(this.fim()).getTime();
    const saldos = [this.saldoInicial(), this.meta(), ...this.eventos().map((e) => e.saldo)];
    const topo = Math.max(...saldos) * 1.05 || 1; // Conta nova: tudo zero.
    const piso = Math.min(0, ...saldos);
    const w = this.largura() - M.esq - M.dir;
    const h = ALTURA - M.topo - M.base;
    return {
      x: (d: Dia) => M.esq + ((paraData(d).getTime() - t0) / (t1 - t0)) * w,
      y: (v: number) => M.topo + (1 - (v - piso) / (topo - piso)) * h,
    };
  });

  protected readonly pontos = computed<Ponto[]>(() => {
    const { x, y } = this.escala();
    const dias = new Map<Dia, Evento[]>();
    for (const e of this.eventos()) dias.set(e.data, [...(dias.get(e.data) ?? []), e]);
    return [...dias].map(([data, itens]) => {
      const saldo = itens.at(-1)!.saldo;
      return { data, itens, saldo, x: x(data), y: y(saldo) };
    });
  });

  protected readonly linha = computed(() => {
    const { y } = this.escala();
    const degraus = this.pontos().map((p) => `H${p.x.toFixed(1)}V${p.y.toFixed(1)}`).join('');
    return `M${M.esq},${y(this.saldoInicial()).toFixed(1)}${degraus}H${this.largura() - M.dir}`;
  });
  protected readonly area = computed(() => `${this.linha()}V${ALTURA - M.base}H${M.esq}Z`);
  protected readonly yMeta = computed(() => this.escala().y(this.meta()));

  protected readonly menor = computed(() =>
    this.pontos().reduce<Ponto | null>((a, p) => (!a || p.saldo < a.saldo ? p : a), null),
  );
  protected readonly foco = computed(
    () => this.pontos().find((p) => p.data === this.escolhido()) ?? this.menor(),
  );

  protected readonly meses = computed(() => {
    const { x } = this.escala();
    const lista: { x: number; nome: string }[] = [];
    for (let mes = somarMeses(mesDe(this.inicio()), 1); `${mes}-01` <= this.fim(); mes = somarMeses(mes, 1)) {
      lista.push({ x: x(`${mes}-01`), nome: nomeMes(mes).slice(0, 3) });
    }
    return lista;
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const obs = new ResizeObserver(([e]) => this.largura.set(Math.max(280, e.contentRect.width)));
      obs.observe(this.caixa().nativeElement);
      destroyRef.onDestroy(() => obs.disconnect());
    });
  }

  protected mover(e: PointerEvent): void {
    const x = e.clientX - this.caixa().nativeElement.getBoundingClientRect().left;
    const perto = this.pontos().reduce<Ponto | null>(
      (a, p) => (!a || Math.abs(p.x - x) < Math.abs(a.x - x) ? p : a), null,
    );
    this.escolhido.set(perto?.data ?? null);
  }
}
