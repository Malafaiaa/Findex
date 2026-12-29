import { HttpInterceptorFn } from '@angular/common/http';
import { Injector, inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { FinancasStore } from './financas.store';
import { SessaoService } from './sessao.service';

/** Telas de finanças: exige login e dados carregados. */
export const comDados: CanActivateFn = async () => {
  const [sessao, store, router] = [inject(SessaoService), inject(FinancasStore), inject(Router)];
  try {
    if (!(await sessao.recuperar())) return router.parseUrl('/entrar');
    await store.carregar();
    return store.vazio() ? router.parseUrl('/comecar') : true;
  } catch {
    return router.parseUrl('/entrar?semServidor=1');
  }
};

/** Boas-vindas: só para quem entrou e ainda não tem dados. */
export const contaNova: CanActivateFn = async () => {
  const [sessao, store, router] = [inject(SessaoService), inject(FinancasStore), inject(Router)];
  try {
    if (!(await sessao.recuperar())) return router.parseUrl('/entrar');
    await store.carregar();
    return store.vazio() || router.parseUrl('/');
  } catch {
    return router.parseUrl('/entrar?semServidor=1');
  }
};

/** Sessão vencida no meio do uso: volta para o login. */
export const sessaoVencida: HttpInterceptorFn = (req, next) => {
  const injector = inject(Injector);
  return next(req).pipe(
    catchError((e) => {
      if (e.status === 401 && !req.url.startsWith('/api/conta/')) void injector.get(SessaoService).encerrar();
      return throwError(() => e);
    }),
  );
};
