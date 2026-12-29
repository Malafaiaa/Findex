import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, ElementRef, computed, inject, linkedSignal, signal, viewChild } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import { CartaoDoBanco, cartaoDoApp, faturaDoBanco } from '../core/bancos';
import { proximaFatura } from '../core/calculos';
import { conferirFatura } from '../core/conferir';
import { somarMeses } from '../core/datas';
import { FinancasStore, MudancasDaFatura } from '../core/financas.store';
import { Cartao, Estado, Mes } from '../core/modelos';
import { FaturaOfx, cartaoDoOfx, lerOfx, revisar } from '../core/ofx';
import { lerTextoDeFatura } from '../core/texto-fatura';
import { MesPipe } from './mes.pipe';

/** Compara a fatura do banco (arquivo .ofx ou Open Finance) com o app. Nada muda até confirmar. */
@Component({
  selector: 'app-revisar-ofx',
  imports: [CurrencyPipe, DatePipe, LucideDynamicIcon, MesPipe],
  templateUrl: './revisar-ofx.html',
  styleUrl: './revisar-ofx.css',
})
export class RevisarOfx {
  protected readonly store = inject(FinancasStore);
  private readonly janela = viewChild.required<ElementRef<HTMLDialogElement>>('janela');

  private readonly arquivo = signal<FaturaOfx | null>(null);
  /** Texto colado ou PDF: a pessoa escolhe a fatura. */
  protected readonly deTexto = signal(false);
  private readonly mesLido = signal<Mes | null>(null);
  protected readonly banco = signal<CartaoDoBanco | null>(null);
  /** Os dados do momento em que o arquivo abriu: a lista não muda enquanto a pessoa revisa. */
  private readonly base = signal<Estado | null>(null);
  protected readonly cartaoId = signal('');
  protected readonly salvando = signal(false);
  private readonly cartao = computed(() => this.base()?.cartoes.find((c) => c.id === this.cartaoId()) ?? null);

  /** No Open Finance dá para escolher a fatura: a próxima a vencer ou a seguinte. */
  protected readonly meses = computed((): Mes[] => {
    const cartao = this.cartao();
    if (!(this.banco() || this.deTexto()) || !cartao) return [];
    const proxima = proximaFatura(cartao, this.store.hoje());
    return this.deTexto() ? [-2, -1, 0, 1].map((n) => somarMeses(proxima, n)) : [proxima, somarMeses(proxima, 1)];
  });
  protected readonly mes = linkedSignal((): Mes => {
    const [meses, lido, cartao] = [this.meses(), this.mesLido(), this.cartao()];
    if (lido && meses.includes(lido)) return lido;
    return this.deTexto() && cartao ? proximaFatura(cartao, this.store.hoje()) : meses[0] ?? '';
  });
  protected readonly fatura = computed((): FaturaOfx | null => {
    const [b, cartao, arquivo] = [this.banco(), this.cartao(), this.arquivo()];
    return b ? (cartao && this.mes() ? faturaDoBanco(b, cartao, this.mes()) : null) : arquivo && this.deTexto() ? { ...arquivo, mes: this.mes() } : arquivo;
  });

  protected readonly revisao = computed(() => {
    const [f, e, cartao] = [this.fatura(), this.base(), this.cartao()];
    return f && e && cartao ? revisar(f, e, cartao) : null;
  });

  /** Ids desmarcados, nomes e categorias trocados. Recomeçam quando o cartão muda. */
  protected readonly fora = linkedSignal({ source: this.revisao, computation: () => new Set<string>() });
  protected readonly edicoes = linkedSignal({
    source: this.revisao, computation: (): Record<string, { descricao?: string; categoria?: string }> => ({}),
  });

  protected readonly mudancas = computed((): MudancasDaFatura | null => {
    const [f, r] = [this.fatura(), this.revisao()];
    if (!f || !r) return null;
    const entra = (x: { id: string }) => !this.fora().has(x.id);
    const correcoes = r.correcoes.filter(entra);
    return {
      novas: r.novas.filter(entra).map((c) => {
        const e = this.edicoes()[c.id];
        return { ...c, categoria: e?.categoria ?? c.categoria, descricao: e?.descricao?.trim() || c.descricao };
      }),
      alteradas: correcoes.flatMap((c) => c.compra ?? []),
      assinaturas: correcoes.flatMap((c) => c.assinatura ?? []),
      total: f.oficial ? { cartaoId: r.cartao.id, mes: r.mes, valor: f.total, dia: this.store.hoje() } : null,
    };
  });

  /** Como a fatura fica se confirmar agora. */
  protected readonly depois = computed(() => {
    const [m, e, f, r] = [this.mudancas(), this.base(), this.fatura(), this.revisao()];
    if (!m || !e || !f || !r) return null;
    const novo = new Map([...m.alteradas, ...m.assinaturas].map((x) => [x.id, x]));
    const estado = {
      ...e,
      compras: [...m.novas, ...e.compras.map((c) => m.alteradas.find((a) => a.id === c.id) ?? c)],
      assinaturas: e.assinaturas.map((a) => (novo.get(a.id) as typeof a | undefined) ?? a),
    };
    const c = conferirFatura(estado, r.cartao.id, r.mes, f.total);
    return { ...c, valor: f.total + c.diferenca };
  });
  protected readonly quantas = computed(() => {
    const m = this.mudancas();
    return m ? m.novas.length + m.alteradas.length + m.assinaturas.length : 0;
  });

  /** Lança um erro com a frase para mostrar na tela se o arquivo não servir. */
  abrir(texto: string): void {
    const f = lerOfx(texto);
    const e = this.store.dados();
    this.banco.set(null);
    this.deTexto.set(false);
    this.arquivo.set(f);
    this.mostrar(e, cartaoDoOfx(f, e));
  }

  /** Fatura copiada do app do banco ou tirada de um PDF. */
  abrirTexto(texto: string): void {
    const f = lerTextoDeFatura(texto, this.store.hoje());
    const e = this.store.dados();
    this.banco.set(null);
    this.deTexto.set(true);
    this.mesLido.set(f.mesLido);
    this.arquivo.set(f);
    this.mostrar(e, cartaoDoOfx((c) => ({ ...f, mes: f.mesLido ?? proximaFatura(c, this.store.hoje()) }), e));
  }

  abrirBanco(b: CartaoDoBanco): void {
    const e = this.store.dados();
    this.arquivo.set(null);
    this.deTexto.set(false);
    this.banco.set(b);
    this.mostrar(e, cartaoDoApp(b, e, this.store.hoje()));
  }

  private mostrar(e: Estado, cartao: Cartao): void {
    this.base.set(e);
    this.cartaoId.set(cartao.id);
    this.janela().nativeElement.showModal();
  }

  protected marcar(id: string, entra: boolean): void {
    this.fora.update((s) => {
      const novo = new Set(s);
      if (entra) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  protected editar(id: string, campo: 'descricao' | 'categoria', valor: string): void {
    this.edicoes.update((e) => ({ ...e, [id]: { ...e[id], [campo]: valor } }));
  }

  protected async confirmar(): Promise<void> {
    const m = this.mudancas();
    if (!m || this.salvando()) return;
    this.salvando.set(true);
    await this.store.aplicarFatura(m);
    this.salvando.set(false);
    this.fechar();
  }

  protected fechar(): void {
    this.janela().nativeElement.close();
  }
}
