import { Component, DOCUMENT, DestroyRef, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { FinancasStore } from './core/financas.store';
import { SessaoService } from './core/sessao.service';
import { TemaService } from './core/tema.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, LucideDynamicIcon],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  protected readonly store = inject(FinancasStore);
  protected readonly sessao = inject(SessaoService);
  /** Criado aqui para o tema valer desde a tela de login. */
  protected readonly temas = inject(TemaService);
  protected readonly telas = [
    { rota: '/', nome: 'Dashboard', curto: 'Início', icone: 'layout-dashboard', exata: true },
    { rota: '/faturas', nome: 'Faturas', curto: 'Faturas', icone: 'receipt-text', exata: false },
    { rota: '/compras', nome: 'Compras', curto: 'Compras', icone: 'shopping-bag', exata: false },
    { rota: '/rendas', nome: 'Rendas', curto: 'Rendas', icone: 'banknote', exata: false },
    { rota: '/posso-comprar', nome: 'Posso comprar?', curto: 'Simular', icone: 'calculator', exata: false },
    { rota: '/assinaturas', nome: 'Assinaturas', curto: 'Mensais', icone: 'repeat', exata: false },
  ];

  constructor() {
    const documento = inject(DOCUMENT);
    const aoVoltar = () => {
      if (documento.visibilityState === 'visible' && this.sessao.usuario()) void this.store.atualizar();
    };
    documento.addEventListener('visibilitychange', aoVoltar);
    inject(DestroyRef).onDestroy(() => documento.removeEventListener('visibilitychange', aoVoltar));
  }
}
