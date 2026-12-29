import { contraste, garantir, misturar, rgb, textoSobre } from './cores';

/** simples: só cores. topo: faixa colorida no alto da página. painel: título em um painel colorido. */
export type Estilo = 'simples' | 'topo' | 'painel';
export type Desenho = 'nenhum' | 'cedula' | 'ondas' | 'sol' | 'grade' | 'listras' | 'bolinhas' | 'circulos';

export interface Tema {
  id: string;
  nome: string;
  modo: 'claro' | 'escuro';
  estilo: Estilo;
  /** Aparece dentro do painel do título. */
  desenho?: Desenho;
  /** Cor de fundo da página, dos painéis, do texto e do texto secundário. */
  fundo: string;
  painel: string;
  texto: string;
  texto2: string;
  botao: string;
  /** Gráfico, ícones e links. */
  acento: string;
  /** Cor do topo ou do painel do título. Mais de uma vira degradê. */
  faixa?: string[];
  /** Cores do número em destaque. */
  destaque?: [string, string];
  /** Botão dentro do painel do título. */
  botaoFaixa?: string;
  /** Luzes no fundo, só no estilo simples. */
  luzes?: [string, string];
}

/** Transforma o tema nas variáveis usadas em styles.css. O que falta é calculado. */
export function variaveis(t: Tema): Record<string, string> {
  const claro = t.modo === 'claro';
  const veu = rgb(t.texto).join(' ');
  const link = garantir(t.acento, claro ? t.fundo : t.painel, 4.5);
  const [d1, d2] = t.destaque ?? [link, link];
  const faixa = t.faixa ?? [t.botao];
  const sobre = textoSobre(faixa[0]);
  const botaoFaixa = t.botaoFaixa ?? t.botao;
  return {
    '--fundo': t.fundo,
    '--painel': t.painel,
    '--painel-2': claro ? t.painel : misturar(t.painel, t.texto, 0.1),
    '--veu': veu,
    '--linha': `rgb(${veu} / ${claro ? 0.13 : 0.1})`,
    '--linha-forte': `rgb(${veu} / ${claro ? 0.27 : 0.2})`,
    '--texto': t.texto,
    '--texto-2': t.texto2,
    '--texto-suave': misturar(t.texto2, t.texto, 0.4),
    '--campo': claro ? t.painel : t.fundo,
    '--campo-borda': garantir(misturar(t.painel, t.texto2, 0.6), t.painel, 3),
    '--campo-dica': t.texto2,
    '--botao': t.botao,
    '--botao-ativo': misturar(t.botao, '#000000', 0.16),
    '--botao-texto': textoSobre(t.botao),
    '--acento': t.acento,
    '--traco': garantir(t.acento, t.painel, 3),
    '--link': link,
    // Fora do painel o destaque só vale se der para ler no fundo da página.
    '--degrade': [d1, d2].every((d) => contraste(d, t.fundo) >= 3) ? `linear-gradient(90deg, ${d1}, ${d2})` : `linear-gradient(90deg, ${link}, ${link})`,
    '--faixa-degrade': `linear-gradient(90deg, ${d1}, ${d2})`,
    '--bom': claro ? '#0a7350' : '#4be0ae',
    '--ruim': claro ? '#bd2440' : '#ff8a92',
    '--meta': claro ? '#9c5200' : '#ffd166',
    '--topo': `color-mix(in srgb, ${t.fundo} 88%, transparent)`,
    '--barra-celular': t.painel,
    '--luz-1': t.luzes?.[0] ?? 'transparent',
    '--luz-2': t.luzes?.[1] ?? 'transparent',
    '--sombra': claro ? `rgb(${veu} / .2)` : 'rgb(0 0 0 / .5)',
    '--cor-icone': claro ? '58%' : '100%',
    // Faixa do topo e painel do título
    '--faixa': faixa.length > 1 ? `linear-gradient(105deg, ${faixa.join(', ')})` : faixa[0],
    '--faixa-cor': faixa[0],
    '--faixa-clara': misturar(faixa[0], sobre === '#ffffff' ? '#000000' : '#ffffff', sobre === '#ffffff' ? 0.22 : 0.45),
    '--faixa-texto': sobre,
    '--faixa-texto-2': garantir(misturar(sobre, faixa[0], 0.2), faixa[0], 4.5),
    '--faixa-marca': garantir(t.botao, faixa[0], 4),
    '--faixa-ruim': garantir(sobre === '#ffffff' ? '#ffb4a8' : '#a3122f', faixa[0], 4.5),
    '--faixa-botao': botaoFaixa,
    '--faixa-botao-ativo': misturar(botaoFaixa, textoSobre(botaoFaixa) === '#ffffff' ? '#000000' : '#ffffff', 0.18),
    '--faixa-botao-texto': textoSobre(botaoFaixa),
  };
}

/** O que a pessoa escolhe na tela "Criar tema". O resto sai dessas cores. */
export interface Receita {
  nome: string;
  modo: 'claro' | 'escuro';
  estilo: Estilo;
  desenho: Desenho;
  principal: string;
  botoes: string;
}

export function criarTema(id: string, r: Receita): Tema {
  const claro = r.modo === 'claro';
  const fundo = claro ? misturar('#ffffff', r.principal, 0.06) : misturar('#07070a', r.principal, 0.08);
  const painel = claro ? '#ffffff' : misturar('#121216', r.principal, 0.11);
  const texto = claro ? misturar('#14121c', r.principal, 0.12) : misturar('#ffffff', r.principal, 0.05);
  const texto2 = garantir(misturar(texto, painel, 0.32), claro ? fundo : painel, 5);
  const sobre = textoSobre(r.principal);
  const numero = garantir(misturar(r.botoes, sobre, 0.55), r.principal, 4.5);
  const comPainel = r.estilo === 'painel';
  return {
    id, nome: r.nome, modo: r.modo, estilo: r.estilo, desenho: comPainel ? r.desenho : 'nenhum',
    fundo, painel, texto, texto2, botao: r.botoes, acento: r.botoes, faixa: [r.principal],
    destaque: comPainel ? [numero, numero] : undefined,
    botaoFaixa: comPainel ? sobre : undefined,
  };
}
