/** O PDF pede senha, ou a senha digitada está errada. */
export class PdfComSenha extends Error {
  constructor(readonly errada: boolean) {
    super(errada ? 'Senha errada.' : 'Esse PDF tem senha.');
  }
}

export const parecePdf = (bytes: ArrayBuffer) => new TextDecoder('latin1').decode(bytes.slice(0, 1024)).includes('%PDF-');

/** Texto do PDF, uma linha por linha da página. Tudo acontece no aparelho: o arquivo e a senha não são enviados. */
export async function textoDoPdf(bytes: ArrayBuffer, senha = ''): Promise<string> {
  // O segundo arquivo é o motor. Carregado assim, ele roda na própria página, sem um worker separado.
  const [pdf] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    // @ts-expect-error O pacote não traz os tipos deste arquivo.
    import('pdfjs-dist/legacy/build/pdf.worker.mjs'),
  ]);
  // A cópia é porque o leitor fica com o original, e a senha pode precisar de outra tentativa.
  const tarefa = pdf.getDocument({ data: new Uint8Array(bytes.slice(0)), password: senha || undefined });
  try {
    const documento = await tarefa.promise;
    const paginas: string[] = [];
    for (let n = 1; n <= Math.min(documento.numPages, 40); n++) {
      const { items } = await (await documento.getPage(n)).getTextContent();
      const linhas: { y: number; partes: { x: number; texto: string }[] }[] = [];
      for (const i of items) {
        if (!('str' in i) || !i.str.trim()) continue;
        const [x, y] = [i.transform[4], i.transform[5]];
        const linha = linhas.find((l) => Math.abs(l.y - y) <= 2.5);
        if (linha) linha.partes.push({ x, texto: i.str });
        else linhas.push({ y, partes: [{ x, texto: i.str }] });
      }
      paginas.push(linhas.sort((a, b) => b.y - a.y).map((l) => l.partes.sort((a, b) => a.x - b.x).map((p) => p.texto).join(' ')).join('\n'));
    }
    const texto = paginas.join('\n');
    if (!texto.trim()) throw new Error('Esse PDF é só imagem, sem texto para ler. Tente o OFX ou copie a lista do app do banco.');
    return texto;
  } catch (e) {
    if ((e as Error).name === 'PasswordException') throw new PdfComSenha(!!senha);
    if ((e as Error).name === 'InvalidPDFException') throw new Error('Não consegui abrir esse PDF.');
    throw e;
  } finally {
    void tarefa.destroy();
  }
}
