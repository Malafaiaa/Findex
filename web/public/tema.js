// Roda antes do Angular, para a página já abrir no tema escolhido, sem piscar.
// Quem grava isto é o tema.service.ts.
try {
  const t = JSON.parse(localStorage.getItem('findex:tema-atual') || 'null');
  if (t && t.variaveis) {
    const raiz = document.documentElement;
    raiz.dataset.estilo = t.estilo;
    raiz.dataset.desenho = t.desenho;
    for (const [nome, valor] of Object.entries(t.variaveis)) raiz.style.setProperty(nome, valor);
    raiz.style.colorScheme = t.modo === 'claro' ? 'light' : 'dark';
  }
} catch {}
