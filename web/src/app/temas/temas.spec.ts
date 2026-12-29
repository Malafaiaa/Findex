import { describe, expect, it } from 'vitest';
import { contraste, textoSobre } from './cores';
import { TEMAS } from './lista';
import { Receita, Tema, criarTema, variaveis } from './tema';

/** Falha se algum texto ficar difícil de ler. */
function conferir(t: Tema): void {
  const v = variaveis(t);
  const pares: [string, string, number][] = [
    ['--texto', '--fundo', 7], ['--texto', '--painel', 7], ['--texto-2', '--fundo', 4.5], ['--texto-2', '--painel', 4.5],
    ['--link', '--painel', 4.5], ['--botao-texto', '--botao', 4.5], ['--traco', '--painel', 3], ['--campo-borda', '--painel', 3],
    ['--bom', '--painel', 4.5], ['--ruim', '--painel', 4.5], ['--meta', '--painel', 4.5],
  ];
  if (t.estilo === 'topo') pares.push(['--faixa-texto', '--faixa-cor', 4.5], ['--faixa-marca', '--faixa-cor', 4]);
  if (t.estilo === 'painel') {
    pares.push(['--faixa-texto', '--faixa-cor', 4.5], ['--faixa-texto-2', '--faixa-cor', 4.5], ['--faixa-botao-texto', '--faixa-botao', 4.5]);
    expect(contraste(t.destaque![0], t.faixa![0]), `${t.nome}: destaque`).toBeGreaterThanOrEqual(3);
  }
  for (const [a, b, min] of pares) expect(contraste(v[a], v[b]), `${t.nome}: ${a} em ${b}`).toBeGreaterThanOrEqual(min);
}

describe('temas', () => {
  it('não repete id', () => {
    expect(new Set(TEMAS.map((t) => t.id)).size).toBe(TEMAS.length);
  });
  it.each(TEMAS)('$nome dá para ler', conferir);

  it('qualquer cor escolhida em "Criar tema" dá para ler', () => {
    const cores = ['#ffffff', '#000000', '#ffd62e', '#ff0000', '#00ff00', '#0000ff', '#808080', '#ff00ff', '#7fffd4'];
    for (const principal of cores) for (const botoes of cores) for (const modo of ['claro', 'escuro'] as const)
      for (const estilo of ['simples', 'topo', 'painel'] as const) {
        const r: Receita = { nome: `${principal}/${botoes}/${modo}/${estilo}`, modo, estilo, desenho: 'ondas', principal, botoes };
        conferir(criarTema('x', r));
      }
  });
  it('escolhe branco ou preto conforme o fundo', () => {
    expect(textoSobre('#ffd62e')).toBe('#17131f');
    expect(textoSobre('#4338ca')).toBe('#ffffff');
  });
});
