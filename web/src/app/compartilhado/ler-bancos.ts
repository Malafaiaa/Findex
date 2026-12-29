import { DatePipe } from '@angular/common';
import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { ApiService, mensagemDeErro } from '../core/api.service';
import { CartaoDoBanco, cartaoDoApp } from '../core/bancos';
import { FinancasStore } from '../core/financas.store';
import { RevisarOfx } from './revisar-ofx';

/** Botão do Open Finance. Só aparece na conta do dono: a API responde `ativo: false` para as outras. */
@Component({
  selector: 'app-ler-bancos',
  imports: [DatePipe, LucideDynamicIcon, RevisarOfx],
  template: `
    @if (ativo()) {
      <button type="button" class="botao leve" [disabled]="lendo()" (click)="ler()">
        <svg lucideIcon="landmark" aria-hidden="true"></svg> {{ lendo() ? 'Lendo os bancos...' : 'Atualizar dos bancos' }}
      </button>
    }
    <dialog #janela aria-labelledby="titulo-bancos">
      <div class="topo">
        <h2 id="titulo-bancos">Cartões nos bancos</h2>
        <button type="button" class="icone" aria-label="Fechar" (click)="janela.close()"><svg lucideIcon="x" aria-hidden="true"></svg></button>
      </div>
      <div class="corpo">
        @if (erro()) { <p class="ruim" role="alert">{{ erro() }}</p> }
        @for (a of avisos(); track a) { <p class="ruim" role="alert">{{ a }}</p> }
        @if (cartoes().length) { <p class="dica">Revise um por vez. Nada muda até você confirmar.</p> }
        <ul>
          @for (c of cartoes(); track c.id) {
            <li>
              <span>{{ nome(c) }}@if (c.final) { final {{ c.final }} }
                <small>{{ c.nome }}, {{ recebidas(c) }}. {{ c.atualizado ? 'Lido no banco em ' + (c.atualizado | date: "dd/MM 'às' HH:mm") : 'Sem a data da leitura' }}</small></span>
              <button type="button" class="botao leve" [attr.aria-label]="'Revisar ' + nome(c)" (click)="revisar().abrirBanco(c)">Revisar</button>
            </li>
          }
        </ul>
      </div>
    </dialog>
    <app-revisar-ofx />
  `,
  styles: `
    .corpo { display: grid; gap: 12px; padding: 14px 24px 24px; }
    ul { list-style: none; margin: 0; padding: 0; }
    li { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 12px 0; border-top: 1px solid var(--linha); }
    li span { min-width: 0; overflow-wrap: anywhere; font-weight: 550; }
    li small { display: block; color: var(--texto-2); font-weight: 400; }
  `,
})
export class LerBancos {
  private readonly api = inject(ApiService);
  private readonly store = inject(FinancasStore);
  private readonly janela = viewChild.required<ElementRef<HTMLDialogElement>>('janela');
  protected readonly revisar = viewChild.required(RevisarOfx);
  protected readonly ativo = signal(false);
  protected readonly lendo = signal(false);
  protected readonly erro = signal('');
  protected readonly avisos = signal<string[]>([]);
  protected readonly cartoes = signal<CartaoDoBanco[]>([]);

  constructor() {
    // Sem resposta, o botão só não aparece: o resto da tela não depende disso.
    firstValueFrom(this.api.openFinance()).then((r) => this.ativo.set(r.ativo), () => {});
  }

  /** "gold" não diz de que banco é: mostra o nome do cartão no FinDex. */
  protected nome = (c: CartaoDoBanco) => cartaoDoApp(c, this.store.dados(), this.store.hoje()).nome;

  /** Zero aqui quer dizer que o banco não mandou nada, e não que a fatura está vazia. */
  protected recebidas(c: CartaoDoBanco): string {
    const n = c.cobrancas.filter((x) => x.aberta && x.tipo === 'compra').length;
    return n === 0 ? 'nenhuma compra em aberto recebida' : n === 1 ? '1 compra em aberto' : `${n} compras em aberto`;
  }

  protected async ler(): Promise<void> {
    if (this.lendo()) return;
    this.lendo.set(true);
    this.erro.set('');
    try {
      const r = await firstValueFrom(this.api.cartoesDosBancos());
      this.cartoes.set(r.cartoes);
      this.avisos.set(r.avisos);
    } catch (e) {
      this.cartoes.set([]);
      this.avisos.set([]);
      this.erro.set(mensagemDeErro(e));
    }
    this.lendo.set(false);
    this.janela().nativeElement.showModal();
  }
}
