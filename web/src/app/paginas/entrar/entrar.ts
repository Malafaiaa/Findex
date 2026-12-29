import { toSignal } from '@angular/core/rxjs-interop';
import { Component, computed, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { catchError, firstValueFrom, of } from 'rxjs';
import { LucideDynamicIcon } from '@lucide/angular';
import { ApiService, mensagemDeErro } from '../../core/api.service';
import { SessaoService } from '../../core/sessao.service';

/** Login e cadastro: a rota diz qual dos dois mostrar. Os dois podem pedir o código do e-mail. */
@Component({
  selector: 'app-entrar',
  imports: [ReactiveFormsModule, RouterLink, LucideDynamicIcon],
  templateUrl: './entrar.html',
  styleUrl: './entrar.css',
})
export class Entrar {
  private readonly sessao = inject(SessaoService);
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly modo = input<'entrar' | 'cadastro'>('entrar');
  readonly semServidor = input<string>();
  readonly loginNoNeon = input<string>();
  protected readonly opcoes = toSignal(this.api.opcoes().pipe(catchError(() => of(null))), { initialValue: null });
  protected readonly novo = computed(() => this.modo() === 'cadastro');
  protected readonly mostrar = signal(false);
  protected readonly enviando = signal(false);
  protected readonly erro = signal('');
  protected readonly recado = signal('');
  /** true = conta criada ou senha certa, esperando o código. */
  protected readonly pedeCodigo = signal(false);

  protected readonly form = this.fb.group({
    nome: [''],
    email: ['', [Validators.required, Validators.email]],
    senha: ['', Validators.required],
    codigo: [''],
  });

  protected async enviar(): Promise<void> {
    const { nome, email, senha } = this.form.getRawValue();
    this.erro.set('');
    if (this.novo() && !nome.trim()) return this.erro.set('Escreva seu nome.');
    if (this.form.controls.email.invalid) return this.erro.set('Escreva um e-mail válido.');
    if (!senha) return this.erro.set('Escreva sua senha.');
    if (this.novo() && senha.length < 8) return this.erro.set('A senha precisa ter pelo menos 8 caracteres.');

    await this.tentar(async () => {
      const entrou = this.novo() ? await this.sessao.cadastrar(nome, email, senha) : await this.sessao.entrar(email, senha);
      if (entrou) return void (await this.router.navigateByUrl('/'));
      this.form.controls.codigo.reset();
      this.pedeCodigo.set(true);
    });
  }

  protected async confirmar(): Promise<void> {
    const { email, senha, codigo } = this.form.getRawValue();
    this.recado.set('');
    if (!/^\d{6}$/.test(codigo.trim())) return this.erro.set('Digite os 6 números do código.');
    await this.tentar(async () => {
      await this.sessao.verificar(email, codigo.trim(), senha);
      await this.router.navigateByUrl('/');
    });
  }

  protected async reenviar(): Promise<void> {
    this.recado.set('');
    await this.tentar(async () => {
      await firstValueFrom(this.api.reenviarCodigo(this.form.getRawValue().email));
      this.recado.set('Enviamos outro código. Use o mais recente.');
    });
  }

  protected voltar(): void {
    this.pedeCodigo.set(false);
    this.erro.set('');
    this.recado.set('');
  }

  private async tentar(acao: () => Promise<void>): Promise<void> {
    this.erro.set('');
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
