import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiService, mensagemDeErro } from '../../core/api.service';
import { SessaoService } from '../../core/sessao.service';

/** Esqueci a senha: pede o e-mail, depois o código e a senha nova. */
@Component({
  selector: 'app-nova-senha',
  imports: [ReactiveFormsModule, RouterLink],
  styleUrl: './entrar.css',
  template: `
    <section class="painel">
      <p class="marca">Fin<span class="degrade">Dex</span></p>
      <h1>Nova senha</h1>
      <p class="sub">{{ enviado() ? 'Se existe uma conta com ' + form.controls.email.value + ', o código chega em instantes. Olhe também no spam.' : 'Enviamos um código para o e-mail da sua conta.' }}</p>
      <form [formGroup]="form" (ngSubmit)="enviado() ? trocar() : pedir()">
        @if (enviado()) {
          <label>Código <input class="codigo" formControlName="codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="6" /></label>
          <label>Senha nova <input type="password" formControlName="senha" autocomplete="new-password" /><small>Pelo menos 8 caracteres.</small></label>
        } @else {
          <label>E-mail <input type="email" formControlName="email" autocomplete="email" /></label>
        }
        @if (erro()) { <p class="erro" role="alert">{{ erro() }}</p> }
        @if (recado()) { <p class="recado" role="status">{{ recado() }}</p> }
        <button class="botao" [disabled]="enviando()">{{ enviando() ? 'Aguarde...' : enviado() ? 'Trocar senha e entrar' : 'Enviar código' }}</button>
      </form>
      @if (enviado()) { <div class="lado"><button type="button" class="link" [disabled]="enviando()" (click)="pedir()">Reenviar código</button></div> }
      <p class="troca"><a routerLink="/entrar">Voltar para o login</a></p>
    </section>
  `,
})
export class NovaSenha {
  private readonly api = inject(ApiService);
  private readonly sessao = inject(SessaoService);
  private readonly router = inject(Router);
  protected readonly enviado = signal(false);
  protected readonly enviando = signal(false);
  protected readonly erro = signal('');
  protected readonly recado = signal('');
  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
    codigo: [''],
    senha: [''],
  });

  protected async pedir(): Promise<void> {
    if (this.form.controls.email.invalid) return this.erro.set('Escreva um e-mail válido.');
    const outra = this.enviado();
    await this.tentar(async () => {
      await firstValueFrom(this.api.esqueciSenha(this.form.getRawValue().email));
      this.enviado.set(true);
      if (outra) this.recado.set('Pedimos outro código. Use o mais recente.');
    });
  }

  protected async trocar(): Promise<void> {
    const { email, codigo, senha } = this.form.getRawValue();
    if (!/^\d{6}$/.test(codigo.trim())) return this.erro.set('Digite os 6 números do código.');
    if (senha.length < 8) return this.erro.set('A senha precisa ter pelo menos 8 caracteres.');
    await this.tentar(async () => {
      await firstValueFrom(this.api.novaSenha(email, codigo.trim(), senha));
      const entrou = await this.sessao.entrar(email, senha);
      await this.router.navigateByUrl(entrou ? '/' : '/entrar');
    });
  }

  private async tentar(acao: () => Promise<void>): Promise<void> {
    this.erro.set('');
    this.recado.set('');
    this.enviando.set(true);
    try {
      await acao();
    } catch (e) {
      this.erro.set(mensagemDeErro(e));
    } finally {
      this.enviando.set(false);
    }
  }
}
