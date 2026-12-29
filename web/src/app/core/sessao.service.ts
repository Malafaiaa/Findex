import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiService, PedeCodigo, Usuario } from './api.service';
import { FinancasStore } from './financas.store';

/** Quem está usando o app. O cookie da sessão é httpOnly: o JavaScript não consegue ler. */
@Injectable({ providedIn: 'root' })
export class SessaoService {
  private readonly api = inject(ApiService);
  private readonly store = inject(FinancasStore);
  private readonly router = inject(Router);
  readonly usuario = signal<Usuario | null>(null);

  /** Usa a sessão aberta antes, se ainda valer. Erros de rede passam para quem chamou. */
  async recuperar(): Promise<boolean> {
    if (this.usuario()) return true;
    try {
      this.usuario.set(await firstValueFrom(this.api.eu()));
      return true;
    } catch (e) {
      if ((e as { status?: number }).status === 401) return false;
      throw e;
    }
  }

  /** Devolve true se entrou, ou false se falta o código enviado por e-mail. */
  async entrar(email: string, senha: string): Promise<boolean> {
    return this.receber(await firstValueFrom(this.api.entrar(email, senha)));
  }

  async cadastrar(nome: string, email: string, senha: string): Promise<boolean> {
    return this.receber(await firstValueFrom(this.api.cadastrar(nome, email, senha)));
  }

  async verificar(email: string, codigo: string, senha: string): Promise<void> {
    this.receber(await firstValueFrom(this.api.verificar(email, codigo, senha)));
  }

  private receber(r: Usuario | PedeCodigo): boolean {
    if ('verificar' in r) return false;
    this.usuario.set(r);
    return true;
  }

  async sair(): Promise<void> {
    await firstValueFrom(this.api.sair());
    await this.encerrar();
  }

  async excluirConta(senha: string): Promise<void> {
    const r = await firstValueFrom(this.api.excluirConta(senha));
    await this.encerrar(r?.loginApagado === false ? '/entrar?loginNoNeon=1' : '/entrar');
  }

  /** Limpa tudo da tela. Primeiro sai da página, para ela não ficar sem dados. */
  async encerrar(destino = '/entrar'): Promise<void> {
    this.usuario.set(null);
    await this.router.navigateByUrl(destino);
    this.store.limpar();
  }
}
