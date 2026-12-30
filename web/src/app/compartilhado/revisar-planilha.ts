import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, ElementRef, computed, inject, output, signal, viewChild } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import { centavos, faturaDaCompra, proximaFatura } from '../core/calculos';
import { sugerirCategoria } from '../core/categoria-automatica';
import { normal } from '../core/conferir';
import { estadoInicial } from '../core/dados-exemplo';
import { diaNoMes, mesDe } from '../core/datas';
import { FinancasStore } from '../core/financas.store';
import { CompraLida, Leitura, lerPlanilha, saldoAtual } from '../core/planilha';
import { Compra, Conta, Dia, Mes, Renda } from '../core/modelos';
import { SessaoService } from '../core/sessao.service';
import { idDe } from '../core/texto-fatura';
import { Aba } from '../core/xlsx';
import { MesPipe } from './mes.pipe';

/** Mostra o que foi entendido da planilha e deixa escolher o que entra. */
@Component({
  selector: 'app-revisar-planilha',
  imports: [CurrencyPipe, DatePipe, LucideDynamicIcon, MesPipe],
  templateUrl: './revisar-planilha.html',
  styleUrl: './revisar-planilha.css',
})
export class RevisarPlanilha {
  protected readonly store = inject(FinancasStore);
  protected readonly dono = inject(SessaoService).usuario;
  private readonly janela = viewChild.required<ElementRef<HTMLDialogElement>>('janela');
  readonly salva = output<void>();
  protected readonly leitura = signal<Leitura | null>(null);
  protected readonly salvando = signal(false);
  protected readonly erro = signal('');
  /** O servidor recusou. Os outros erros somem quando a pessoa preenche. */
  protected readonly falhou = signal(false);

  /** Escolhas da pessoa. A chave é o mês, o nome da renda ou o grupo de compras. */
  protected readonly mesesFora = signal<ReadonlySet<string>>(new Set());
  protected readonly rendasFora = signal<ReadonlySet<string>>(new Set());
  protected readonly dias = signal<Record<string, number>>({});
  protected readonly cartaoDe = signal<Record<string, string>>({});
  protected readonly usarSaldo = signal(false);
  protected readonly diaSaldo = signal<Dia>('');

  protected readonly saldo = computed(() => {
    const l = this.leitura();
    return l && saldoAtual(l, this.store.hoje());
  });

  protected readonly meses = computed(() => {
    const grupos = agrupar(this.leitura()?.contas ?? [], (c) => c.mes);
    return [...grupos].sort(([a], [b]) => a.localeCompare(b)).map(([mes, contas]) => ({
      mes, contas, total: centavos(contas.reduce((s, c) => s + c.valor, 0)), pagas: contas.filter((c) => c.paga).length,
    }));
  });

  /** Origens com alguma conta sem dia de vencimento. */
  protected readonly semDia = computed(() => {
    const nomes = { salario: 'Contas pagas com o salário', vale: 'Contas pagas com o vale', outras: 'Contas sem dia de vencimento' };
    return (['salario', 'vale', 'outras'] as const)
      .filter((o) => this.leitura()?.contas.some((c) => !c.dia && !this.mesesFora().has(c.mes) && (c.origem ?? 'outras') === o))
      .map((o) => ({ chave: `conta:${o}`, nome: nomes[o] }));
  });

  protected readonly rendas = computed(() => [...agrupar(this.leitura()?.rendas ?? [], (r) => r.nome)].map(([nome, itens]) => ({
    nome, itens, pedeDia: itens.some((r) => !r.data), chave: `renda:${nome}`,
  })));

  /** Compras juntas por nome de cartão ou, sem ele, pela aba. */
  protected readonly grupos = computed(() => [...agrupar(this.leitura()?.compras ?? [], (c) => c.cartao || `aba ${c.aba}`)].map(([nome, itens]) => ({
    nome, itens, total: centavos(itens.reduce((s, c) => s + c.valor * c.parcelas, 0)), pessoa: itens[0].cartao ? '' : itens[0].pessoa,
  })));

  /** Salário e vale fixos já existem em Ajustes: a renda da planilha somaria de novo. */
  protected readonly rendaRepetida = computed(() => {
    const { salario, vale } = this.store.ajustes();
    return this.rendas().some((r) => !this.rendasFora().has(r.nome) && ((salario > 0 && /sal[aá]rio/i.test(r.nome)) || (vale > 0 && /\bvale\b/i.test(r.nome))));
  });

  private readonly montado = computed(() => {
    const l = this.leitura();
    if (!l) return { contas: [], rendas: [], compras: [], faltaDia: [] as string[], iguais: 0 };
    const { contas, rendas, compras } = this.store.dados();
    const dias = this.dias();
    const faltaDia = new Set<string>();
    let iguais = 0;
    const vez = contador();

    const novasContas = l.contas.flatMap((c): Conta[] => {
      const id = `pl-${idDe(vez(`conta|${c.origem}|${normal(c.nome)}|${c.mes}`))}`;
      if (this.mesesFora().has(c.mes)) return [];
      const existe = contas.find((x) => x.id === id) ?? contas.find((x) => !x.id.startsWith('pl-') && x.mes === c.mes && normal(x.nome) === normal(c.nome) && x.origem === c.origem);
      const chave = `conta:${c.origem ?? 'outras'}`;
      const dia = c.dia ?? existe?.dia ?? dias[chave] ?? null;
      if (!dia) faltaDia.add(chave);
      // Se já saiu do saldo com o valor antigo, mudar o valor aqui deixaria o saldo errado.
      const valor = existe?.descontada ? existe.valor : c.valor;
      // Paga no app continua paga, mesmo que a planilha esteja atrasada.
      const nova: Conta = { id: existe?.id ?? id, nome: c.nome, mes: c.mes, dia, valor, origem: c.origem, paga: c.paga || !!existe?.paga, descontada: !this.usarSaldo() && !!existe?.descontada };
      if (existe && existe.valor === nova.valor && existe.paga === nova.paga && existe.dia === nova.dia) {
        iguais++;
        return [];
      }
      return [nova];
    });

    const novasRendas = l.rendas.flatMap((r): Renda[] => {
      if (this.rendasFora().has(r.nome)) return [];
      const dia = dias[`renda:${r.nome}`];
      if (!r.data && !dia) {
        faltaDia.add(`renda:${r.nome}`);
        return [];
      }
      const data = r.data ?? diaNoMes(r.mes ?? mesDe(this.store.hoje()), dia);
      const id = `pl-${idDe(vez(`renda|${normal(r.nome)}|${r.mes ?? data}`))}`;
      const existe = rendas.find((x) => x.id === id) ?? rendas.find((x) => normal(x.nome) === normal(r.nome) && mesDe(x.data) === mesDe(data));
      if (existe && existe.valor === r.valor && existe.data === data) {
        iguais++;
        return [];
      }
      return [{ id: existe?.id ?? id, nome: r.nome, valor: r.valor, data, mensal: r.mensal, ate: existe?.ate ?? null }];
    });

    const novasCompras = l.compras.flatMap((c): Compra[] => {
      const cartao = this.store.cartoes().find((x) => x.id === this.cartaoDe()[c.cartao || `aba ${c.aba}`]);
      const id = `pl-${idDe(vez(`compra|${normal(c.nome)}|${c.data}|${c.valor}|${c.parcelas}|${c.cartao}|${c.aba}`))}`;
      if (!cartao) return [];
      const repetida = compras.some((x) => x.id === id || (x.cartaoId === cartao.id && x.valorParcela === c.valor && !!c.data && x.dataCompra === c.data && normal(x.descricao) === normal(c.nome)));
      if (repetida) {
        iguais++;
        return [];
      }
      return [{
        id, descricao: c.nome, cartaoId: cartao.id, valorParcela: c.valor, parcelas: c.parcelas, dataCompra: c.data,
        primeiraFatura: c.data ? faturaDaCompra(cartao, c.data) : proximaFatura(cartao, this.store.hoje()),
        categoria: this.categoria(c), prevista: false, ativa: true, pessoa: c.pessoa || null,
      }];
    });
    return { contas: novasContas, rendas: novasRendas, compras: novasCompras, faltaDia: [...faltaDia], iguais };
  });

  protected readonly faltaDia = computed(() => this.montado().faltaDia);
  protected readonly iguais = computed(() => this.montado().iguais);
  protected readonly resumo = computed(() => {
    const { contas, rendas, compras } = this.montado();
    return [[contas.length, 'conta', 'contas'], [rendas.length, 'renda', 'rendas'], [compras.length, 'compra', 'compras']]
      .filter(([n]) => n).map(([n, um, mais]) => `${n} ${n === 1 ? um : mais}`).concat(this.usarSaldo() ? ['saldo novo'] : []).join(', ');
  });

  abrir(abas: Aba[]): void {
    const hoje = this.store.hoje();
    const l = lerPlanilha(abas, hoje);
    if (!l.contas.length && !l.rendas.length && !l.compras.length && !l.saldos.length) {
      throw new Error('Não reconheci nada na planilha. Ela precisa ter títulos como "Conta" e "Valor". Veja o modelo.');
    }
    const { vale, diaVale, saldo } = this.store.ajustes();
    this.leitura.set(l);
    this.erro.set('');
    this.falhou.set(false);
    // O que já passou entra desmarcado: a previsão olha para a frente.
    this.mesesFora.set(new Set(l.contas.map((c) => c.mes).filter((m) => m < mesDe(hoje))));
    this.rendasFora.set(new Set());
    this.dias.set(vale > 0 && l.contas.some((c) => c.origem === 'vale') ? { 'conta:vale': diaVale } : {});
    this.cartaoDe.set(Object.fromEntries(l.compras.filter((c) => c.cartao).flatMap((c) => {
      const igual = this.store.cartoes().find((x) => normal(x.nome) === normal(c.cartao));
      return igual ? [[c.cartao, igual.id]] : [];
    })));
    this.usarSaldo.set(saldo === 0 && !!saldoAtual(l, hoje));
    this.diaSaldo.set(hoje);
    this.janela().nativeElement.showModal();
  }

  protected alternar(qual: 'mesesFora' | 'rendasFora', chave: string): void {
    this[qual].update((s) => {
      const novo = new Set(s);
      if (!novo.delete(chave)) novo.add(chave);
      return novo;
    });
  }

  protected mudarDia(chave: string, valor: string): void {
    const n = Number(valor);
    this.dias.update(({ [chave]: _, ...resto }) => (Number.isInteger(n) && n >= 1 && n <= 31 ? { ...resto, [chave]: n } : resto));
  }

  protected escolherCartao(grupo: { nome: string; pessoa: string }, id: string): void {
    this.cartaoDe.update((c) => ({ ...c, [grupo.nome]: id }));
    if (!grupo.pessoa) return;
    // A renda da pessoa sai se as compras dela entrarem: as duas juntas contariam em dobro.
    const mesma = this.rendas().find((r) => normal(r.nome) === normal(grupo.pessoa));
    if (mesma && this.rendasFora().has(mesma.nome) !== !!id) this.alternar('rendasFora', mesma.nome);
  }

  protected async confirmar(): Promise<void> {
    if (this.salvando()) return;
    if (this.faltaDia().length) {
      this.erro.set('Preencha os dias que faltam, ou desmarque o que não quer trazer.');
      setTimeout(() => this.janela().nativeElement.querySelector('.falta')?.scrollIntoView({ block: 'center' }));
      return;
    }
    const { contas, rendas, compras } = this.montado();
    const saldo = this.saldo();
    const texto = `Planilha importada: ${this.resumo()}.`;
    const envio = { contas, rendas, compras, saldo: this.usarSaldo() && saldo && this.diaSaldo() ? { valor: saldo.valor, dia: this.diaSaldo() } : null };
    this.salvando.set(true);
    // Conta nova: precisa existir antes de receber os lançamentos.
    const pronta = !this.store.vazio() || (await this.store.importar(estadoInicial(this.store.hoje())));
    const ok = pronta && await this.store.importarPlanilha(envio, texto);
    this.salvando.set(false);
    this.falhou.set(!ok);
    if (ok) {
      this.janela().nativeElement.close();
      this.salva.emit();
    } else {
      this.erro.set('Não foi possível salvar. Tente de novo.');
    }
  }

  private categoria(c: CompraLida): string {
    const minhas = this.store.categorias();
    return minhas.find((x) => normal(x) === normal(c.categoria)) ?? sugerirCategoria(c.nome, this.store.compras(), minhas) ?? 'Outros';
  }
}

/** Duas linhas iguais no mesmo mês são dois lançamentos: a segunda ganha outro número. */
function contador(): (chave: string) => string {
  const vistos = new Map<string, number>();
  return (chave) => {
    const n = (vistos.get(chave) ?? 0) + 1;
    vistos.set(chave, n);
    return `${chave}|${n}`;
  };
}

/** Junta por chave, na ordem em que aparecem. */
function agrupar<T>(lista: T[], chave: (x: T) => string): Map<string, T[]> {
  const grupos = new Map<string, T[]>();
  for (const x of lista) grupos.set(chave(x), [...(grupos.get(chave(x)) ?? []), x]);
  return grupos;
}
