import { Component, ElementRef, inject, output, signal, viewChild } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { LucideDynamicIcon } from '@lucide/angular';
import { FinancasStore } from '../core/financas.store';
import { Categoria, ICONES_CATEGORIA } from '../core/modelos';

const CORES = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#3b82f6', '#8b5cf6', '#ec4899'];

/** Janela para criar ou editar uma categoria. Abra com `abrir()`. */
@Component({
  selector: 'app-form-categoria',
  imports: [ReactiveFormsModule, LucideDynamicIcon],
  template: `
    <dialog #janela aria-labelledby="titulo-categoria">
      <div class="topo">
        <h2 id="titulo-categoria">{{ editando() ? 'Editar categoria' : 'Nova categoria' }}</h2>
        <button type="button" class="icone" aria-label="Fechar" (click)="janela.close()"><svg lucideIcon="x" aria-hidden="true"></svg></button>
      </div>
      <form [formGroup]="form" (ngSubmit)="salvar()">
        <div class="nome">
          <span class="selo" [style.--c]="form.controls.cor.value"><svg [lucideIcon]="form.controls.icone.value" aria-hidden="true"></svg></span>
          <label>Nome <input formControlName="nome" maxlength="40" autocomplete="off" placeholder="Pets, Academia, Uber..." autofocus /></label>
        </div>
        <fieldset>
          <legend>Ícone</legend>
          <div class="opcoes-visuais">
            @for (i of icones; track i.id) {
              <label [title]="i.nome"><input type="radio" formControlName="icone" [value]="i.id" [attr.aria-label]="i.nome" /><svg [lucideIcon]="i.id" aria-hidden="true"></svg></label>
            }
          </div>
        </fieldset>
        <fieldset>
          <legend>Cor</legend>
          <div class="opcoes-visuais">
            @for (c of cores; track c; let n = $index) {
              <label class="cor" [style.--c]="c"><input type="radio" formControlName="cor" [value]="c" [attr.aria-label]="'Cor ' + (n + 1)" /></label>
            }
            <input type="color" [value]="form.controls.cor.value" (input)="form.controls.cor.setValue($any($event.target).value)" aria-label="Outra cor" title="Outra cor" />
          </div>
        </fieldset>
        @if (erro()) { <p class="ruim" role="alert">{{ erro() }}</p> }
        <div class="acoes">
          <button class="botao" [disabled]="salvando()">{{ salvando() ? 'Aguarde...' : editando() ? 'Salvar' : 'Criar categoria' }}</button>
          <button type="button" class="botao leve" (click)="janela.close()">Cancelar</button>
        </div>
      </form>
    </dialog>
  `,
  styles: `
    .nome { display: grid; grid-template-columns: 46px minmax(0, 1fr); gap: 12px; align-items: end; }
    .nome .selo { width: 46px; height: 46px; }
    fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
    legend { padding: 0; margin-bottom: 8px; font-weight: 550; }
    .opcoes-visuais { display: flex; flex-wrap: wrap; gap: 8px; }
    .opcoes-visuais label { position: relative; display: grid; place-items: center; width: 44px; height: 44px; border: 1px solid var(--linha-forte); border-radius: 12px; color: var(--texto-2); cursor: pointer; }
    .opcoes-visuais label input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
    .opcoes-visuais label:has(:checked) { color: var(--link); border-color: var(--link); box-shadow: 0 0 0 1px var(--link); }
    .opcoes-visuais label:has(:focus-visible) { outline: 2px solid var(--link); outline-offset: 3px; }
    .opcoes-visuais .cor { background: var(--c); }
    .opcoes-visuais .cor:has(:checked) { border-color: var(--painel); box-shadow: inset 0 0 0 2px var(--painel), 0 0 0 2px var(--link); }
    .opcoes-visuais input[type='color'] { width: 60px; height: 44px; padding: 5px; cursor: pointer; }
  `,
})
export class FormCategoria {
  private readonly store = inject(FinancasStore);
  private readonly janela = viewChild.required<ElementRef<HTMLDialogElement>>('janela');
  protected readonly icones = ICONES_CATEGORIA;
  protected readonly cores = CORES;
  protected readonly editando = signal<Categoria | null>(null);
  protected readonly erro = signal('');
  protected readonly salvando = signal(false);
  /** Nome da categoria que acabou de ser salva. */
  readonly salva = output<string>();

  protected readonly form = inject(NonNullableFormBuilder).group({ nome: [''], icone: ['star'], cor: [CORES[0]] });

  abrir(c: Categoria | null = null): void {
    this.editando.set(c);
    this.erro.set('');
    // Cada categoria nova já começa com uma cor diferente.
    this.form.reset(c ?? { cor: CORES[this.store.minhasCategorias().length % CORES.length] });
    this.janela().nativeElement.showModal();
  }

  protected async salvar(): Promise<void> {
    if (this.salvando()) return;
    const { nome: digitado, icone, cor } = this.form.getRawValue();
    const nome = digitado.trim();
    const atual = this.editando();
    if (!nome) return this.erro.set('Escreva o nome da categoria.');
    if (this.store.categoriaExiste(nome, atual?.nome)) return this.erro.set(`Já existe uma categoria "${nome}".`);
    this.salvando.set(true);
    const ok = await this.store.salvarCategoria({ id: atual?.id ?? crypto.randomUUID(), nome, icone, cor });
    this.salvando.set(false);
    if (!ok) return this.erro.set('A categoria não foi salva. Tente de novo.');
    this.salva.emit(nome);
    this.janela().nativeElement.close();
  }
}
