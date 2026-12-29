import { DOCUMENT, Injectable, computed, effect, inject, signal } from '@angular/core';
import { TEMAS } from '../temas/lista';
import { Receita, Tema, criarTema, variaveis } from '../temas/tema';

const ATUAL = 'findex:tema-atual';
const MEUS = 'findex:temas-meus';
const ANTIGO = 'findex:tema'; // versão que só tinha original e jade

export interface MeuTema { id: string; receita: Receita }

/** Tema usado neste aparelho e os temas criados aqui. */
@Injectable({ providedIn: 'root' })
export class TemaService {
  private readonly documento = inject(DOCUMENT);
  private aplicadas: string[] = [];

  readonly meus = signal<MeuTema[]>(this.lerMeus());
  /** Id do tema em uso. 'original' é o padrão de styles.css. */
  readonly atual = signal<string>(this.lerAtual());
  readonly todos = computed<Tema[]>(() => [...TEMAS, ...this.meus().map((m) => criarTema(m.id, m.receita))]);

  constructor() {
    // Remove também o que o tema.js aplicou antes do Angular abrir.
    this.aplicadas = [...this.documento.documentElement.style].filter((p) => p.startsWith('--'));
    effect(() => this.aplicar(this.todos().find((t) => t.id === this.atual()) ?? null));
    effect(() => this.gravar(MEUS, JSON.stringify(this.meus())));
  }

  usar(id: string): void {
    this.atual.set(id);
  }

  salvar(receita: Receita, id: string = 'meu-' + crypto.randomUUID()): void {
    const tema: MeuTema = { id, receita };
    this.meus.update((l) => (l.some((x) => x.id === id) ? l.map((x) => (x.id === id ? tema : x)) : [...l, tema]));
    this.usar(id);
  }

  excluir(id: string): void {
    if (this.atual() === id) this.usar('original');
    this.meus.update((l) => l.filter((x) => x.id !== id));
  }

  private aplicar(tema: Tema | null): void {
    const raiz = this.documento.documentElement;
    for (const nome of this.aplicadas) raiz.style.removeProperty(nome);
    const vars = tema ? variaveis(tema) : {};
    this.aplicadas = Object.keys(vars);
    for (const [nome, valor] of Object.entries(vars)) raiz.style.setProperty(nome, valor);
    raiz.style.colorScheme = tema?.modo === 'claro' ? 'light' : 'dark';

    if (tema) {
      raiz.dataset['estilo'] = tema.estilo;
      raiz.dataset['desenho'] = tema.desenho ?? 'nenhum';
    } else {
      delete raiz.dataset['estilo'];
      delete raiz.dataset['desenho'];
    }
    // Pinta também a barra do navegador no celular.
    const barra = tema ? (tema.estilo === 'topo' ? tema.faixa![0] : tema.fundo) : '#09090b';
    this.documento.querySelector('meta[name="theme-color"]')?.setAttribute('content', barra);
    this.gravar(ATUAL, JSON.stringify(
      tema ? { id: tema.id, estilo: tema.estilo, desenho: tema.desenho ?? 'nenhum', modo: tema.modo, variaveis: vars } : { id: 'original' },
    ));
  }

  private lerAtual(): string {
    try {
      const salvo = JSON.parse(localStorage.getItem(ATUAL) ?? 'null') as { id?: unknown } | null;
      if (typeof salvo?.id === 'string') return salvo.id;
      return localStorage.getItem(ANTIGO) === 'jade' ? 'jade' : 'original';
    } catch {
      return 'original';
    }
  }

  private lerMeus(): MeuTema[] {
    try {
      const lista: unknown = JSON.parse(localStorage.getItem(MEUS) ?? '[]');
      const cor = /^#[0-9a-f]{6}$/i;
      return Array.isArray(lista)
        ? lista.filter((m: MeuTema) => typeof m?.id === 'string' && cor.test(m.receita?.principal) && cor.test(m.receita?.botoes))
        : [];
    } catch {
      return [];
    }
  }

  private gravar(chave: string, valor: string): void {
    try {
      localStorage.setItem(chave, valor);
    } catch {
      // Sem armazenamento, o tema vale só até fechar a página.
    }
  }
}
