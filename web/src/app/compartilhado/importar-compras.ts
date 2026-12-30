import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import { FinancasStore } from '../core/financas.store';
import { Importacao, lerImportacao } from '../core/importar';
import { pareceOfx, textoDoArquivo } from '../core/ofx';
import { PdfComSenha, parecePdf, textoDoPdf } from '../core/pdf';
import { MesPipe } from './mes.pipe';
import { lerCsv, lerXlsx, pareceXls, pareceXlsx } from '../core/xlsx';
import { RevisarOfx } from './revisar-ofx';
import { RevisarPlanilha } from './revisar-planilha';

/** Botão que lê um arquivo (fatura .ofx do banco ou .json de compras) e mostra o que vai mudar antes de salvar. */
@Component({
  selector: 'app-importar-compras',
  imports: [CurrencyPipe, DatePipe, LucideDynamicIcon, MesPipe, RevisarOfx, RevisarPlanilha],
  template: `
    <button type="button" class="botao leve" (click)="abrir()"><svg lucideIcon="upload" aria-hidden="true"></svg> Importar</button>
    <input #arquivo type="file" hidden (change)="ler($event)" />
    <dialog #janela aria-labelledby="titulo-importar">
      <div class="topo">
        <h2 id="titulo-importar">Importar</h2>
        <button type="button" class="icone" aria-label="Fechar" (click)="janela.close()"><svg lucideIcon="x" aria-hidden="true"></svg></button>
      </div>
      <div class="corpo">
        @if (erro()) { <p class="ruim" role="alert">{{ erro() }} Nada foi salvo.</p> }
        @if (pdf()) {
          <form class="escolher" (submit)="$event.preventDefault(); lerPdf(senha.value)">
            <label>Senha do PDF <input #senha type="password" autocomplete="off" /><small>Costuma ser parte do seu CPF. Ela é usada só aqui no aparelho.</small></label>
            <div><button class="botao" [disabled]="lendo()">{{ lendo() ? 'Lendo...' : 'Abrir PDF' }}</button></div>
          </form>
        } @else if (!dados()) {
          <div class="escolher">
            <button type="button" class="botao leve" [disabled]="lendo()" (click)="arquivo.click()"><svg lucideIcon="upload" aria-hidden="true"></svg> {{ lendo() ? 'Lendo...' : 'Escolher arquivo' }}</button>
            <p class="dica">Planilha do Excel ou CSV, fatura em OFX ou PDF, ou compras em JSON. Não tem planilha? <a href="modelo-findex.xlsx" download>Baixe o modelo</a>.</p>
            <label>Ou cole o texto da fatura
              <textarea #texto rows="7" placeholder="28/12 Padaria 12,50&#10;27/12 Loja X 2/6 104,26"></textarea>
            </label>
            <div><button type="button" class="botao" (click)="colar(texto.value)">Conferir texto</button></div>
          </div>
        }
        @if (dados(); as d) {
          @if (d.novas.length) { <h3>Entram {{ d.novas.length }}, {{ total() | currency }} em parcelas</h3> }
          @else { <p>Todas as compras do arquivo já estão no app.</p> }
          @if (d.repetidas && d.novas.length) { <p class="dica">Outras {{ d.repetidas }} já estavam no app e ficam como estão.</p> }
          <ul>
            @for (c of d.novas; track c.id) {
              <li><span>{{ c.descricao }}<small>{{ c.dataCompra ? (c.dataCompra | date: 'dd/MM/yyyy') + ', ' : '' }}fatura de {{ c.primeiraFatura | mes }}, {{ c.categoria }}</small></span>
                <b>{{ c.parcelas > 1 ? c.parcelas + 'x ' : '' }}{{ c.valorParcela | currency }}</b></li>
            }
          </ul>
          @if (d.saem.length) {
            <h3>Saem {{ d.saem.length }}</h3>
            <ul>@for (c of d.saem; track c.id) { <li><span>{{ c.descricao }}</span><b>{{ c.valorParcela | currency }}</b></li> }</ul>
          }
          @if (d.faturas.length) {
            <h3>Como ficam as faturas</h3>
            <p class="dica">Compare com o app do banco antes de confirmar.</p>
            <ul>@for (f of d.faturas; track f.cartao + f.mes) { <li><span>{{ f.cartao }}, {{ f.mes | mes }}</span><b>{{ f.valor | currency }}</b></li> }</ul>
          }
        }
      </div>
      <div class="acoes">
        @if (muda()) { <button type="button" class="botao" [disabled]="salvando()" (click)="confirmar()">{{ salvando() ? 'Aguarde...' : 'Confirmar' }}</button> }
        <button type="button" class="botao leve" (click)="janela.close()">{{ muda() ? 'Cancelar' : 'Fechar' }}</button>
      </div>
    </dialog>
    <app-revisar-ofx />
    <app-revisar-planilha />
  `,
  styles: `
    .corpo { padding: 14px 24px 0; max-height: 60dvh; overflow-y: auto; }
    h3 { margin: 18px 0 6px; font-size: 1rem; }
    h3:first-child { margin-top: 0; }
    ul { list-style: none; margin: 0; padding: 0; }
    li { display: flex; justify-content: space-between; gap: 16px; padding: 9px 0; border-bottom: 1px solid var(--linha); }
    li span { min-width: 0; overflow-wrap: anywhere; }
    .escolher { display: grid; gap: 14px; padding: 0; }
    textarea { width: 100%; padding: 11px 13px; font: inherit; font-size: 1rem; color: inherit; background: var(--campo); border: 1px solid var(--campo-borda); border-radius: 12px; resize: vertical; }
    li small { display: block; color: var(--texto-2); }
    li b { white-space: nowrap; font-weight: 600; }
    .acoes { padding: 18px 24px 24px; }
  `,
})
export class ImportarCompras {
  private readonly store = inject(FinancasStore);
  private readonly janela = viewChild.required<ElementRef<HTMLDialogElement>>('janela');
  private readonly ofx = viewChild.required(RevisarOfx);
  private readonly planilha = viewChild.required(RevisarPlanilha);
  /** PDF esperando a senha. */
  protected readonly pdf = signal<ArrayBuffer | null>(null);
  protected readonly lendo = signal(false);
  protected readonly dados = signal<Importacao | null>(null);
  protected readonly erro = signal('');
  protected readonly salvando = signal(false);
  protected readonly total = computed(() => (this.dados()?.novas ?? []).reduce((s, c) => s + c.valorParcela, 0));
  protected readonly muda = computed(() => !!this.dados() && this.dados()!.novas.length + this.dados()!.saem.length > 0);

  protected async ler(evento: Event): Promise<void> {
    const campo = evento.target as HTMLInputElement;
    const arquivo = campo.files?.[0];
    if (!arquivo) return;
    const bytes = await arquivo.arrayBuffer();
    campo.value = '';
    if (parecePdf(bytes)) {
      this.pdf.set(bytes);
      return this.lerPdf('');
    }
    const csv = /\.(csv|tsv)$/i.test(arquivo.name);
    if (!csv && !pareceXlsx(bytes) && !pareceXls(bytes)) return this.colar(textoDoArquivo(bytes));
    this.erro.set('');
    this.dados.set(null);
    try {
      if (pareceXls(bytes)) throw new Error('Esse é o formato antigo do Excel. Abra e salve como .xlsx.');
      this.planilha().abrir(csv ? lerCsv(textoDoArquivo(bytes), arquivo.name.replace(/\.\w+$/, '')) : lerXlsx(bytes));
      this.janela().nativeElement.close();
    } catch (e) {
      this.erro.set((e as Error).message);
    }
  }

  protected abrir(): void {
    this.erro.set('');
    this.dados.set(null);
    this.pdf.set(null);
    this.janela().nativeElement.showModal();
  }

  protected async lerPdf(senha: string): Promise<void> {
    const bytes = this.pdf();
    if (!bytes || this.lendo()) return;
    this.erro.set('');
    this.lendo.set(true);
    try {
      const texto = await textoDoPdf(bytes, senha);
      this.pdf.set(null);
      this.colar(texto);
    } catch (e) {
      if (!(e instanceof PdfComSenha)) this.pdf.set(null);
      this.erro.set((e as Error).message);
    }
    this.lendo.set(false);
  }

  /** Descobre o formato pelo conteúdo e abre a revisão certa. */
  protected colar(texto: string): void {
    this.erro.set('');
    this.dados.set(null);
    try {
      if (/^\s*[[{]/.test(texto)) return this.dados.set(lerImportacao(texto, this.store.dados()));
      if (pareceOfx(texto)) this.ofx().abrir(texto);
      else this.ofx().abrirTexto(texto);
      this.janela().nativeElement.close();
    } catch (e) {
      this.erro.set((e as Error).message);
    }
  }

  protected async confirmar(): Promise<void> {
    const d = this.dados();
    if (!d || this.salvando()) return;
    this.salvando.set(true);
    await this.store.importarCompras(d.novas, d.saem);
    this.salvando.set(false);
    this.janela().nativeElement.close();
  }
}
