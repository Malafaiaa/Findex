import { Pipe, PipeTransform } from '@angular/core';
import { diaPorExtenso, nomeMes } from '../core/datas';

@Pipe({ name: 'mes' })
export class MesPipe implements PipeTransform {
  transform = (mes: string) => nomeMes(mes);
}

@Pipe({ name: 'diaExtenso' })
export class DiaExtensoPipe implements PipeTransform {
  transform = (dia: string) => diaPorExtenso(dia);
}
