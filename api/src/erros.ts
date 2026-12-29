/** Erro que pode ser mostrado para quem usa o app. */
export class ErroHttp extends Error {
  readonly status: number;
  constructor(status: number, mensagem: string) {
    super(mensagem);
    this.status = status;
  }
}
