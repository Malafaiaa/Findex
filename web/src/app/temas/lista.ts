import { Tema } from './tema';

/**
 * Para colocar um tema novo, copie um bloco, mude o id, o nome e as cores.
 * Ele aparece sozinho na tela Temas.
 *
 * O "original" não está aqui: é o padrão de styles.css.
 */
export const TEMAS: Tema[] = [
  {
    id: 'girassol', nome: 'Girassol', modo: 'claro', estilo: 'topo',
    fundo: '#fbfbfe', painel: '#ffffff', texto: '#231f36', texto2: '#59556f',
    botao: '#4338ca', acento: '#5b50e6', faixa: ['#ffd62e'],
  },
  {
    id: 'menta', nome: 'Menta', modo: 'claro', estilo: 'topo',
    fundo: '#f8fcfa', painel: '#ffffff', texto: '#0d2b23', texto2: '#48625a',
    botao: '#0b5f4a', acento: '#12936f', faixa: ['#5fe0b0'],
  },
  {
    id: 'pessego', nome: 'Pêssego', modo: 'claro', estilo: 'topo',
    fundo: '#fffaf8', painel: '#ffffff', texto: '#34151a', texto2: '#73555a',
    botao: '#a3233f', acento: '#d13c5a', faixa: ['#ffa27a'],
  },
  {
    id: 'jade', nome: 'Jade', modo: 'claro', estilo: 'painel', desenho: 'cedula',
    fundo: '#ebf2ef', painel: '#ffffff', texto: '#0c2a23', texto2: '#48625a',
    botao: '#0b5d4b', acento: '#12876b', faixa: ['#0a382e'], destaque: ['#d5f57c', '#7ee2ad'], botaoFaixa: '#cdf26d',
  },
  {
    id: 'cobalto', nome: 'Cobalto', modo: 'claro', estilo: 'painel', desenho: 'listras',
    fundo: '#eef2fb', painel: '#ffffff', texto: '#0d1a42', texto2: '#4b5a85',
    botao: '#1f45d8', acento: '#2f5bff', faixa: ['#1a3fd0'], destaque: ['#ffe27a', '#ffd84a'], botaoFaixa: '#ffd84a',
  },
  {
    id: 'cereja', nome: 'Cereja', modo: 'claro', estilo: 'painel', desenho: 'bolinhas',
    fundo: '#fbf0f3', painel: '#ffffff', texto: '#3a0a1c', texto2: '#7d4a5c',
    botao: '#a8123f', acento: '#cf2258', faixa: ['#6d0c2e'], destaque: ['#ffd0de', '#ff9dbd'], botaoFaixa: '#ffc4d6',
  },
  {
    id: 'lavanda', nome: 'Lavanda', modo: 'claro', estilo: 'painel', desenho: 'circulos',
    fundo: '#f3f1fa', painel: '#ffffff', texto: '#241a4a', texto2: '#61578a',
    botao: '#5b3fd1', acento: '#7a5cf0', faixa: ['#d9d0ff', '#f3cdf0', '#ffd9d6'], destaque: ['#5236c2', '#a836b3'],
  },
  {
    id: 'oceano', nome: 'Oceano', modo: 'escuro', estilo: 'painel', desenho: 'ondas',
    fundo: '#061520', painel: '#0c2130', texto: '#eef7fd', texto2: '#93b1c6',
    botao: '#0a74ad', acento: '#4cc3f7', faixa: ['#0a2b42', '#0d4a66'], destaque: ['#5fd0ff', '#6ff0d2'],
  },
  {
    id: 'por-do-sol', nome: 'Pôr do sol', modo: 'escuro', estilo: 'painel', desenho: 'sol',
    fundo: '#170d18', painel: '#23141f', texto: '#fff3ee', texto2: '#c5a3a8',
    botao: '#c93f2f', acento: '#ff9b73', faixa: ['#5b2154', '#b93d5a', '#ee7f4c'], destaque: ['#ffe08a', '#fff3d0'], botaoFaixa: '#2a1020',
  },
  {
    id: 'esmeralda', nome: 'Esmeralda noturna', modo: 'escuro', estilo: 'simples',
    fundo: '#07110d', painel: '#0e1c16', texto: '#eefaf3', texto2: '#93b3a3',
    botao: '#0b7a53', acento: '#3fd79b', destaque: ['#d8f77a', '#4fe3a3'], luzes: ['rgb(23 166 115 / .24)', 'rgb(216 247 122 / .1)'],
  },
  {
    id: 'synthwave', nome: 'Synthwave', modo: 'escuro', estilo: 'painel', desenho: 'grade',
    fundo: '#0f0a24', painel: '#1a1238', texto: '#f7f2ff', texto2: '#aa9fd0',
    botao: '#c9208f', acento: '#38e1ff', faixa: ['#1b0f45', '#4a1470'], destaque: ['#ff6ac6', '#5fe6ff'],
  },
  {
    id: 'cafe', nome: 'Café', modo: 'escuro', estilo: 'simples',
    fundo: '#16100c', painel: '#221914', texto: '#faf1e8', texto2: '#bda592',
    botao: '#a45c22', acento: '#e8a35c', destaque: ['#f7d9a8', '#e79a52'], luzes: ['rgb(201 122 53 / .2)', 'rgb(247 217 168 / .07)'],
  },
];
