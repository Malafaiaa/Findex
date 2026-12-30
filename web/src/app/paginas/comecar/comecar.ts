import { Component, inject, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { DADOS_EXEMPLO, estadoInicial } from '../../core/dados-exemplo';
import { apagarDadosDesteNavegador, dadosDesteNavegador, lerBackup } from '../../core/dados-locais';
import { FinancasStore } from '../../core/financas.store';
import { Estado } from '../../core/modelos';
import { SessaoService } from '../../core/sessao.service';
import { abrirPlanilha } from '../../core/xlsx';
import { RevisarPlanilha } from '../../compartilhado/revisar-planilha';

/** Primeira vez na conta: de onde vêm os dados. */
@Component({
  selector: 'app-comecar',
  imports: [LucideDynamicIcon, RevisarPlanilha],
  templateUrl: './comecar.html',
  styleUrl: './comecar.css',
})
export class Comecar {
  private readonly store = inject(FinancasStore);
  private readonly router = inject(Router);
  protected readonly nome = inject(SessaoService).usuario()?.nome ?? '';
  private readonly planilha = viewChild.required(RevisarPlanilha);
  protected readonly antigos = dadosDesteNavegador();
  protected readonly erro = signal('');
  protected readonly enviando = signal(false);

  protected usarAntigos = async () => {
    if (await this.usar(this.antigos)) apagarDadosDesteNavegador();
  };
  protected usarExemplo = () => this.usar(DADOS_EXEMPLO);

  protected doZero = () => this.usar(estadoInicial(this.store.hoje()), '/ajustes');

  protected async lerPlanilha(evento: Event): Promise<void> {
    const campo = evento.target as HTMLInputElement;
    const arquivo = campo.files?.[0];
    if (!arquivo) return;
    this.erro.set('');
    try {
      const abas = await abrirPlanilha(arquivo);
      if (!abas) throw new Error('Esse arquivo não é uma planilha. Escolha um .xlsx ou .csv.');
      this.planilha().abrir(abas);
    } catch (e) {
      this.erro.set((e as Error).message);
    }
    campo.value = '';
  }

  /** Vai para onde a pessoa reconhece a planilha dela. */
  protected planilhaSalva = () => this.router.navigateByUrl(this.store.dados().contas.length ? '/contas' : '/');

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
