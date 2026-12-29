import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { mensagemDeErro } from '../../core/api.service';
import { lerBackup } from '../../core/dados-locais';
import { FinancasStore } from '../../core/financas.store';
import { Cartao, Categoria } from '../../core/modelos';
import { SessaoService } from '../../core/sessao.service';
import { FormCategoria } from '../../compartilhado/form-categoria';

@Component({
  selector: 'app-ajustes',
  imports: [ReactiveFormsModule, RouterLink, LucideDynamicIcon, FormCategoria],
  templateUrl: './ajustes.html',
  styleUrl: './ajustes.css',
})
export class AjustesPagina {
  protected readonly store = inject(FinancasStore);
  protected readonly sessao = inject(SessaoService);
  private readonly fb = inject(NonNullableFormBuilder);
  /** Id da categoria esperando a confirmação para excluir. */
  protected readonly excluindo = signal('');
  protected readonly aviso = signal<{ ok: boolean; texto: string } | null>(null);
  protected readonly erroConta = signal('');
  protected form = this.montar();

  private montar() {
    const a = this.store.ajustes();
    const valor = [Validators.required, Validators.min(0)];
    const dia = [Validators.required, Validators.min(1), Validators.max(31)];
    return this.fb.group({
      ajustes: this.fb.group({
        saldo: [a.saldo, Validators.required],
        dataSaldo: [a.dataSaldo, Validators.required],
        salario: [a.salario, valor],
        vale: [a.vale, valor],
        diaVale: [a.diaVale, dia],
        meta: [a.meta, valor],
      }),
      cartoes: this.fb.array(
        this.store.cartoes().map((c) => this.campoCartao(c)),
      ),
    });
  }

  private campoCartao(c: Cartao) {
    const dia = [Validators.required, Validators.min(1), Validators.max(31)];
    return this.fb.group({
      id: [c.id],
      nome: [c.nome, [Validators.required, Validators.maxLength(40)]],
      cor: [c.cor],
      limite: [c.limite, [Validators.required, Validators.min(0)]],
      diaFechamento: [c.diaFechamento, dia],
      diaVencimento: [c.diaVencimento, dia],
    });
  }

  protected emUso(id: string): boolean {
    return [...this.store.compras(), ...this.store.assinaturas()].some((x) => x.cartaoId === id);
  }

  protected adicionarCartao(): void {
    const cores = ['#a855f7', '#22b8f0', '#22c55e', '#f59e0b', '#f43f5e', '#e879f9'];
    const lista = this.form.controls.cartoes;
    lista.push(this.campoCartao({
      id: crypto.randomUUID(), nome: '', limite: 0, diaFechamento: 25, diaVencimento: 5,
      cor: cores[lista.length % cores.length],
    }));
  }

  protected async sair(): Promise<void> {
    try {
      await this.sessao.sair();
    } catch (e) {
      this.erroConta.set(mensagemDeErro(e));
    }
  }

  protected async excluirConta(senha: string): Promise<void> {
    try {
      await this.sessao.excluirConta(senha);
    } catch (e) {
      this.erroConta.set(mensagemDeErro(e));
    }
  }

  protected async salvar(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.aviso.set({ ok: false, texto: 'Nada foi salvo. Corrija os campos em vermelho: cartão precisa de nome, dias vão de 1 a 31 e valores não podem ser negativos.' });
      return;
    }
    const { ajustes, cartoes } = this.form.getRawValue();
    this.aviso.set(null);
    const ok = await this.store.salvarAjustes(ajustes, cartoes);
    this.aviso.set(ok ? { ok, texto: 'Ajustes salvos.' } : { ok, texto: 'Nada foi salvo.' });
  }

  protected excluirCategoria(c: Categoria): void {
    this.excluindo.set('');
    void this.store.removerCategoria(c);
  }

  protected baixar(): void {
    const url = URL.createObjectURL(new Blob([JSON.stringify(this.store.dados(), null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `findex-${this.store.hoje()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url));
  }

  protected async carregar(evento: Event): Promise<void> {
    const campo = evento.target as HTMLInputElement;
    const arquivo = campo.files?.[0];
    if (!arquivo) return;
    const dados = lerBackup(await arquivo.text());
    campo.value = '';
    if (!dados) return this.aviso.set({ ok: false, texto: 'Esse arquivo não é um backup do FinDex. Escolha um .json baixado aqui.' });
    const ok = await this.store.importar(dados);
    if (ok) this.form = this.montar();
    this.aviso.set(ok ? { ok, texto: 'Backup carregado.' } : { ok, texto: 'O backup não foi carregado. Seus dados continuam como estavam.' });
  }
}
