import { Component, computed, input } from '@angular/core';
import { Tema, variaveis } from '../temas/tema';

/** Miniatura do app com as cores de um tema. Sem tema, mostra o original. */
@Component({
  selector: 'app-previa-tema',
  template: `
    <div class="tela" [style]="vars()" [class.com-topo]="tema()?.estilo === 'topo'" [class.painel-cor]="tema()?.estilo === 'painel'" aria-hidden="true">
      <div class="barra-topo"><b>Fin<i>Dex</i></b><span></span><span></span></div>
      <div class="titulo" [class.amostra]="tema()?.estilo === 'painel'" [attr.data-desenho]="tema()?.desenho ?? 'nenhum'">
        <strong>R$ 404,29</strong><em>+ Nova</em>
      </div>
      <div class="blocos"><span></span><span></span><span></span></div>
      <svg viewBox="0 0 200 46" preserveAspectRatio="none"><path class="cheio" d="M0 14H34V26H70V10H96V34H132V18H168V6H200V46H0Z" /><path class="traco" d="M0 14H34V26H70V10H96V34H132V18H168V6H200" /></svg>
    </div>
  `,
  styles: `
    :host { display: block; container-type: inline-size; }
    .tela { position: relative; height: 178px; padding: 0 12px; display: grid; grid-template-rows: 32px 54px 24px 1fr; gap: 8px; overflow: hidden; background: var(--fundo); color: var(--texto); text-align: left; }
    .barra-topo { display: flex; align-items: center; gap: 6px; }
    b { flex: 1; font-size: .92rem; font-weight: 800; letter-spacing: -.03em; }
    .barra-topo i, strong { font-style: normal; background: var(--degrade); -webkit-background-clip: text; background-clip: text; color: transparent; }
    .barra-topo span { width: 14px; height: 14px; border-radius: 5px; background: var(--linha-forte); }
    .titulo { position: relative; isolation: isolate; overflow: hidden; display: flex; align-items: center; justify-content: space-between; border-radius: 11px; }
    strong { white-space: nowrap; font-size: clamp(.95rem, 7.5cqi, 1.22rem); font-weight: 800; letter-spacing: -.03em; }
    em { white-space: nowrap; font-style: normal; font-size: .72rem; font-weight: 600; padding: 5px 9px; border-radius: 7px; background: var(--botao); color: var(--botao-texto); }
    @container (max-width: 200px) { em { font-size: .66rem; padding: 4px 6px; } }
    .blocos { display: grid; grid-template-columns: repeat(3, 1fr); gap: 7px; }
    .blocos span { border-radius: 8px; background: var(--painel); border: 1px solid var(--linha-forte); }
    svg { width: 100%; height: 100%; }
    .cheio { fill: color-mix(in srgb, var(--acento) 24%, transparent); }
    .traco { fill: none; stroke: var(--traco); stroke-width: 2; vector-effect: non-scaling-stroke; }
    .com-topo { background: linear-gradient(var(--faixa), var(--faixa)) no-repeat 0 0 / 100% 66px, var(--fundo); }
    .com-topo b { color: var(--faixa-texto); }
    .com-topo .barra-topo i { background: none; color: var(--faixa-marca); }
    .com-topo .barra-topo span { background: var(--faixa-clara); }
    .com-topo .titulo { padding: 0 11px; background: var(--painel); box-shadow: 0 3px 10px var(--sombra); }
    .painel-cor .titulo { padding: 0 11px; background: var(--faixa); }
    .painel-cor strong { background-image: var(--faixa-degrade); }
    .painel-cor em { background: var(--faixa-botao); color: var(--faixa-botao-texto); }
  `,
})
export class PreviaTema {
  readonly tema = input.required<Tema | null>();
  protected readonly vars = computed(() => {
    const t = this.tema();
    return t ? variaveis(t) : ORIGINAL;
  });
}

/** Cópia das cores de styles.css: a miniatura precisa delas mesmo com outro tema em uso. */
const ORIGINAL: Record<string, string> = {
  '--fundo': '#09090b', '--painel': '#121215', '--texto': '#f4f4f5', '--linha-forte': 'rgb(255 255 255 / .17)',
  '--botao': '#7c3aed', '--botao-texto': '#fff', '--acento': '#8b5cf6', '--traco': '#a78bfa',
  '--degrade': 'linear-gradient(90deg, #a78bfa, #e879f9)',
};
