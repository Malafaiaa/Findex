import type { Cartao } from './esquemas.ts';

const dois = (n: number) => String(n).padStart(2, '0');
const texto = (t: string) => t.replace(/[\\;,]/g, '\\$&').replace(/\s+/g, ' ');

/** O formato pede linhas de até 75 bytes. A continuação começa com um espaço. */
function dobrar(linha: string): string {
  const partes = [''];
  for (const letra of linha) {
    const limite = partes.length > 1 ? 74 : 75;
    if (Buffer.byteLength(partes.at(-1)! + letra) > limite) partes.push('');
    partes[partes.length - 1] += letra;
  }
  return partes.join('\r\n ');
}

/** Calendário com um evento por cartão, todo mês, e aviso às 9h da véspera. Não leva valores. `hoje` = AAAA-MM-DD. */
export function calendarioDeVencimentos(cartoes: Cartao[], hoje: string): string {
  const [ano = 0, mes = 0, dia = 0] = hoje.split('-').map(Number);
  const eventos = cartoes.flatMap((c) => {
    const no = (m: number) => {
      const ultimo = new Date(Date.UTC(ano, m, 0)).getUTCDate();
      return new Date(Date.UTC(ano, m - 1, Math.min(c.diaVencimento, ultimo)));
    };
    const inicio = no(mes).getUTCDate() >= dia ? no(mes) : no(mes + 1);
    // Dia 29, 30 ou 31: nos meses mais curtos, vale o último dia.
    const dias = Array.from({ length: Math.max(1, c.diaVencimento - 27) }, (_, i) => Math.min(28, c.diaVencimento) + i);
    return [
      'BEGIN:VEVENT', `UID:fatura-${c.id}@findex`, `DTSTAMP:${hoje.replaceAll('-', '')}T000000Z`,
      `DTSTART;VALUE=DATE:${inicio.getUTCFullYear()}${dois(inicio.getUTCMonth() + 1)}${dois(inicio.getUTCDate())}`,
      `RRULE:FREQ=MONTHLY;BYMONTHDAY=${dias.join(',')}${dias.length > 1 ? ';BYSETPOS=-1' : ''}`,
      `SUMMARY:Vence a fatura ${texto(c.nome)}`, 'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:Amanhã vence a fatura ${texto(c.nome)}`, 'TRIGGER:-PT15H', 'END:VALARM',
      'END:VEVENT',
    ];
  });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//FinDex//Vencimentos//PT', 'CALSCALE:GREGORIAN', ...eventos, 'END:VCALENDAR', '']
    .map(dobrar).join('\r\n');
}
