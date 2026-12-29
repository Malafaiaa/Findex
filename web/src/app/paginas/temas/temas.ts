import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideDynamicIcon } from '@lucide/angular';
import { map, startWith } from 'rxjs';
import { MeuTema, TemaService } from '../../core/tema.service';
import { TEMAS } from '../../temas/lista';
import { Desenho, Estilo, Receita, Tema, criarTema } from '../../temas/tema';
import { PreviaTema } from '../../compartilhado/previa-tema';

@Component({
  selector: 'app-temas',
  imports: [ReactiveFormsModule, LucideDynamicIcon, PreviaTema],
  templateUrl: './temas.html',
  styleUrl: './temas.css',
})
export class Temas {
  protected readonly temas = inject(TemaService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly janela = viewChild.required<ElementRef<HTMLDialogElement>>('janela');
  protected readonly editando = signal<string | null>(null);
  protected readonly excluir = signal<MeuTema | null>(null);

  protected readonly prontos: (Tema | null)[] = [null, ...TEMAS];
  protected readonly meus = computed(() => this.temas.meus().map((m) => ({ ...m, tema: criarTema(m.id, m.receita) })));

  protected readonly estilos: { id: Estilo; nome: string }[] = [
    { id: 'topo', nome: 'Topo colorido' }, { id: 'painel', nome: 'Painel no título' }, { id: 'simples', nome: 'Simples, só cores' },
  ];
  protected readonly desenhos: { id: Desenho; nome: string }[] = [
    { id: 'nenhum', nome: 'Nenhum' }, { id: 'cedula', nome: 'Linhas de cédula' }, { id: 'ondas', nome: 'Ondas' },
    { id: 'listras', nome: 'Listras' }, { id: 'bolinhas', nome: 'Bolinhas' }, { id: 'circulos', nome: 'Círculos' },
    { id: 'sol', nome: 'Sol' }, { id: 'grade', nome: 'Grade neon' },
  ];

  protected readonly form = this.fb.group({
    nome: ['', [Validators.required, Validators.maxLength(30)]],
    modo: ['claro' as Receita['modo']],
    estilo: ['topo' as Estilo],
    desenho: ['ondas' as Desenho],
    principal: ['#ffb347'],
    botoes: ['#3b3bb3'],
  });
  protected readonly previa = toSignal(
    this.form.valueChanges.pipe(startWith(null), map(() => criarTema('previa', this.form.getRawValue()))),
    { initialValue: criarTema('previa', this.form.getRawValue()) },
  );

  protected abrir(m: MeuTema | null = null): void {
    this.editando.set(m?.id ?? null);
    this.form.reset(m?.receita);
    this.janela().nativeElement.showModal();
  }

  protected salvar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const receita = this.form.getRawValue();
    this.temas.salvar({ ...receita, nome: receita.nome.trim() }, this.editando() ?? undefined);
    this.janela().nativeElement.close();
  }

  protected confirmarExclusao(m: MeuTema): void {
    this.temas.excluir(m.id);
    this.excluir.set(null);
  }
}
