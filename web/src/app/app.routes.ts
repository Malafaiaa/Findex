import { Routes } from '@angular/router';
import { comDados, contaNova } from './core/guardas';

export const routes: Routes = [
  { path: 'entrar', title: 'Entrar | FinDex', data: { modo: 'entrar' }, loadComponent: () => import('./paginas/entrar/entrar').then((m) => m.Entrar) },
  { path: 'cadastro', title: 'Criar conta | FinDex', data: { modo: 'cadastro' }, loadComponent: () => import('./paginas/entrar/entrar').then((m) => m.Entrar) },
  { path: 'esqueci-senha', title: 'Nova senha | FinDex', loadComponent: () => import('./paginas/entrar/nova-senha').then((m) => m.NovaSenha) },
  { path: 'comecar', title: 'Começar | FinDex', canActivate: [contaNova], loadComponent: () => import('./paginas/comecar/comecar').then((m) => m.Comecar) },
  {
    path: '',
    canActivateChild: [comDados],
    children: [
      { path: '', title: 'Dashboard | FinDex', loadComponent: () => import('./paginas/painel/painel').then((m) => m.Painel) },
      { path: 'faturas', title: 'Faturas | FinDex', loadComponent: () => import('./paginas/faturas/faturas').then((m) => m.Faturas) },
      { path: 'faturas/:cartaoId', title: 'Faturas | FinDex', loadComponent: () => import('./paginas/faturas/faturas').then((m) => m.Faturas) },
      { path: 'compras', title: 'Compras | FinDex', loadComponent: () => import('./paginas/compras/compras').then((m) => m.Compras) },
      { path: 'posso-comprar', title: 'Posso comprar? | FinDex', loadComponent: () => import('./paginas/simulador/simulador').then((m) => m.Simulador) },
      { path: 'assinaturas', title: 'Assinaturas | FinDex', loadComponent: () => import('./paginas/assinaturas/assinaturas').then((m) => m.Assinaturas) },
      { path: 'rendas', title: 'Rendas | FinDex', loadComponent: () => import('./paginas/rendas/rendas').then((m) => m.Rendas) },
      { path: 'viagem', title: 'Viagem | FinDex', loadComponent: () => import('./paginas/viagem/viagem').then((m) => m.ViagemPagina) },
      { path: 'contas', title: 'Contas | FinDex', loadComponent: () => import('./paginas/contas/contas').then((m) => m.Contas) },
      { path: 'orcamento', title: 'Orçamento | FinDex', loadComponent: () => import('./paginas/orcamento/orcamento').then((m) => m.OrcamentoPagina) },
      { path: 'quem-me-deve', title: 'Quem me deve | FinDex', loadComponent: () => import('./paginas/quem-deve/quem-deve').then((m) => m.QuemDeve) },
      { path: 'temas', title: 'Temas | FinDex', loadComponent: () => import('./paginas/temas/temas').then((m) => m.Temas) },
      { path: 'ajustes', title: 'Ajustes | FinDex', loadComponent: () => import('./paginas/ajustes/ajustes').then((m) => m.AjustesPagina) },
    ],
  },
  { path: '**', redirectTo: '' },
];
