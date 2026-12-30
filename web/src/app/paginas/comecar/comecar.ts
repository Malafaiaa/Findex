import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { DADOS_EXEMPLO } from '../../core/dados-exemplo';
import { apagarDadosDesteNavegador, dadosDesteNavegador, lerBackup } from '../../core/dados-locais';
import { FinancasStore } from '../../core/financas.store';
import { Estado } from '../../core/modelos';
import { SessaoService } from '../../core/sessao.service';

/** Primeira vez na conta: de onde vêm os dados. */
@Component({
  selector: 'app-comecar',
  imports: [LucideDynamicIcon],
  templateUrl: './comecar.html',
  styleUrl: './comecar.css',
})
export class Comecar {
  private readonly store = inject(FinancasStore);
  private readonly router = inject(Router);
  protected readonly nome = inject(SessaoService).usuario()?.nome ?? '';
  protected readonly antigos = dadosDesteNavegador();
  protected readonly erro = signal('');
  protected readonly enviando = signal(false);

  protected usarAntigos = async () => {
    if (await this.usar(this.antigos)) apagarDadosDesteNavegador();
  };
  protected usarExemplo = () => this.usar(DADOS_EXEMPLO);

  protected doZero = () =>
    this.usar({
      compras: [], assinaturas: [], faturasPagas: [], categorias: [], totaisBanco: [], rendas: [], viagens: [], orcamentos: [], recebimentos: [], contas: [],
      cartoes: [{ id: crypto.randomUUID(), nome: 'Meu cartão', limite: 0, diaFechamento: 25, diaVencimento: 5, cor: '#a855f7' }],
      ajustes: { saldo: 0, dataSaldo: this.store.hoje(), salario: 0, vale: 0, diaVale: 15, meta: 0 },
    }, '/ajustes');

  protected async carregar(evento: Event): Promise<void> {
    const campo = evento.target as HTMLInputElement;
    const arquivo = campo.files?.[0];
    if (arquivo) await this.usar(lerBackup(await arquivo.text()));
    campo.value = '';
  }

  private async usar(dados: Estado | null, destino = '/'): Promise<boolean> {
    this.erro.set('');
    if (!dados) {
      this.erro.set('Esse arquivo não é um backup do FinDex. Escolha o .json baixado em Ajustes.');
      return false;
    }
    this.enviando.set(true);
    const ok = await this.store.importar(dados);
    this.enviando.set(false);
    if (ok) await this.router.navigateByUrl(destino);
    return ok;
  }
}
