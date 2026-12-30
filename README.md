# FinDex

Previsão do saldo da conta com cartões, parcelas, assinaturas, salário, vale e outras rendas.
Angular 22 no site, Node.js com Fastify na API e Postgres (Neon) no banco.

## Rodar no computador

Precisa do Node.js 22.22.3 ou mais novo da linha 22, ou 24.15+.

```bash
npm install
npm start
```

Abra http://localhost:4200 e crie sua conta. Sem configurar nada, a API usa um Postgres embutido e guarda tudo em `api/.dados`.

Mudou algo em `api/`? Pare com Ctrl+C e rode `npm start` de novo. O site atualiza sozinho.

## Usar o Neon

1. Em https://neon.tech, crie um projeto, clique em **Connect** e copie a **Connection string**.
2. Copie `api/.env.example` para `api/.env`.
3. Cole o endereço em `DATABASE_URL=` e rode `npm start` de novo. As tabelas são criadas sozinhas.

O banco do Neon começa vazio. Para levar seus dados, baixe o backup em Ajustes **antes** de trocar e carregue na conta nova.

O arquivo `.env` tem a senha do banco. Ele já está no `.gitignore`: nunca suba nem mande para ninguém.

## Login com o Better Auth do Neon

Com ele, o cadastro pede um código por e-mail e a tela de login ganha "Esqueci a senha".

1. No projeto do Neon, ligue o **Better Auth**. Em **Settings > Better Auth**, ligue **Sign-up with Email** e **Verify at Sign-up**, com o método **Verification code**.
2. Copie o **Auth URL** para `NEON_AUTH_BASE_URL=` em `api/.env` e rode `npm start` de novo.

Ao publicar, inclua o endereço do site nos domínios confiáveis do Better Auth e em `SITE_URL` (no Render, `SITE_URL` pode ficar vazio).

O navegador fala só com a nossa API, e ela fala com o Neon. A senha não é guardada no nosso banco. O e-mail compartilhado do Neon é para testes e tem limite de envios.

Sem `NEON_AUTH_BASE_URL`, o app usa o login próprio, sem e-mail. Nesse caso, para trocar a senha, pare o app e rode `npm run trocar-senha -w api`.

## Categorias

Crie as suas em Ajustes ou em "Criar categoria", ao lançar uma compra. A categoria já vem sugerida: primeiro pelo que você usou em compras parecidas, depois por palavras conhecidas (`core/categoria-automatica.ts`). As que já vêm no app estão em `web/src/app/core/modelos.ts`.

## Conferir a fatura com o banco

**Com o OFX do Nubank:** em Faturas ou Compras, clique em **Importar** e escolha o `.ofx` da fatura. O app compara com o que está lançado e mostra o que falta, o que está com valor, parcela ou fatura errada e o que sobra. Nada muda até confirmar, e nada é apagado. Carregar o mesmo arquivo de novo não duplica. O extrato da conta não serve, só o da fatura.

**Sem arquivo:** em Faturas, abra o cartão e digite o **Total no app do banco**. O app mostra a diferença.

A leitura do OFX fica em `web/src/app/core/ofx.ts` e a conferência em `core/conferir.ts`.

## Open Finance, só na sua conta

Lê os cartões direto dos bancos pelo [Pluggy Passport](https://passport.pluggy.ai), grátis para uso pessoal (até 5 bancos, um CPF). As chaves são de uma pessoa só: apenas a conta com o e-mail de `OPEN_FINANCE_EMAIL` vê o botão **Atualizar dos bancos**. Para as outras, a API responde como se isso não existisse. Conectar bancos de outras pessoas exige o plano pago da Pluggy.

1. No Passport, conecte os bancos. Em **Acesso via API**, crie o acesso e marque as conexões.
2. Em `api/.env`, preencha `OPEN_FINANCE_EMAIL` (o e-mail do seu login no FinDex), `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET` e `PLUGGY_ITEM_IDS` (um por banco, separados por vírgula).
3. Rode `npm start` de novo. Precisa do login do Neon ligado.

**Para desligar:** apague os quatro valores do `.env` e reinicie. Para cortar o acesso de vez, revogue no Passport. As compras já importadas ficam.

O app só consulta: não paga nem altera nada no banco. Em fatura aberta, o banco não envia o total, então compare a soma com o app dele. Código: `api/src/pluggy.ts`, `api/src/rotas/open-finance.ts` e `web/src/app/core/bancos.ts`.

## Viagem

No Dashboard, em **Planejar uma viagem**. Compras do cartão com data dentro da viagem entram sozinhas. Vale-refeição, Pix e dinheiro são lançados na própria tela. A conta por dia fica em `web/src/app/core/viagem.ts`.

## Orçamento, quem me deve e lembretes

- **Orçamento:** teto por categoria, comparado com as faturas do mês. O Dashboard avisa a partir de 80%.
- **Quem me deve:** ao lançar a compra, abra **Mais opções** e diga quem vai pagar. O que a pessoa devolve entra na previsão se for depois do dia do saldo.
- **Lembretes:** em Ajustes, **Adicionar ao calendário** baixa `/api/lembretes.ics`, com um evento mensal por cartão e aviso às 9h da véspera. Não leva valores.
- **Estorno e 1ª parcela diferente:** também em **Mais opções** da compra.
- **Assinatura:** tem primeira e última fatura. Se não veio em um mês, marque na própria fatura.

## Contas do mês

Contas fora do cartão, como aluguel e luz, ficam em **Contas do mês**. Marcar como paga tira o valor do saldo; as em aberto entram na previsão. Todo mês dá para copiar as contas do mês anterior.

## Importar planilha

Em **Importar**, escolha um `.xlsx` ou `.csv`. Tudo é lido no aparelho e revisado antes de salvar.

- **Uma aba por mês** (Janeiro27, fev/2027), com blocos de contas (nome, valor, pago), saldos e recebimentos.
- **Uma linha por lançamento**, com títulos como Compra, Valor, Cartão, Parcelas e Data. O modelo está em `web/public/modelo-findex.xlsx`.

Importar de novo atualiza as contas em vez de repetir. O leitor fica em `web/src/app/core/planilha.ts` e `xlsx.ts`.

## Importar por texto ou PDF

Em **Importar**, cole o texto da fatura ou escolha o PDF. O PDF é lido no aparelho, inclusive com senha: nada é enviado. Depois a revisão é a mesma do OFX. O leitor fica em `web/src/app/core/texto-fatura.ts`. Se a fatura do seu banco sair errada, copie um trecho para `texto-fatura.spec.ts` e ajuste.

## Importar compras por JSON

O mesmo botão **Importar** lê um arquivo como este. Antes de salvar, o app mostra o que entra, o que sai e como ficam as faturas.

```json
{
  "substitui": ["Neon: outras compras de janeiro"],
  "compras": [
    { "descricao": "Padaria", "cartao": "Neon", "data": "2026-12-20", "valorParcela": 12.5, "parcelas": 1, "categoria": "Alimentação" }
  ]
}
```

`cartao` é o nome do cartão no app. `parcelas`, `categoria` e `substitui` são opcionais. `primeiraFatura` (`"2027-01"`) também é: sem ela, o app calcula pela data. Carregar o mesmo arquivo duas vezes não duplica.

## Temas

A paleta no topo abre a tela **Temas**: 13 prontos e o botão "Criar tema". A escolha e os temas criados ficam guardados no aparelho.

Para colocar um tema fixo no código, copie um bloco em `web/src/app/temas/lista.ts` e mude id, nome e cores. Ele aparece sozinho na tela, e `npm test` avisa se algum texto ficar difícil de ler.

| Arquivo | O que tem |
| --- | --- |
| `temas/lista.ts` | Cores de cada tema |
| `temas/tema.ts` | Transforma um tema em variáveis CSS |
| `temas/cores.ts` | Mistura de cores e contraste |
| `src/temas.css` | Estilos (topo, painel) e desenhos |

## Testes

```bash
npm test
```

São 45 testes da API (login próprio e pelo Neon, isolamento entre pessoas, pagamentos, backup, Open Finance) e 126 do site (contas, importação, OFX, Open Finance e contraste dos temas).

## Colocar online

A API também entrega o site, então basta um serviço. O `render.yaml` já traz tudo configurado para o Render.

1. Suba esta pasta para um repositório **privado** no GitHub. O `.gitignore` já deixa de fora o `.env` e os dados.
2. No Render, clique em **New > Blueprint** e escolha o repositório.
3. Preencha os valores que ele pedir, copiando do seu `api/.env`.
4. No Neon, em **Settings > Better Auth**, inclua o endereço que o Render deu (`https://....onrender.com`) nos domínios confiáveis. Sem isso, o login é recusado.

O cadastro sobe fechado (`PERMITIR_CADASTRO=false`), porque sua conta já existe no banco. Para outra pessoa criar a dela, troque para `true` no Render e volte depois.

No plano grátis, o serviço dorme depois de 15 minutos sem uso, e a primeira abertura leva cerca de um minuto. O banco é o mesmo do computador: o que mudar em um aparece no outro.

Em outro lugar, use build `npm install --include=dev && npm run build`, start `npm run producao` e as mesmas variáveis.

## Instalar no celular

Precisa estar online. Abra o endereço e:

- **iPhone (Safari):** Compartilhar > Adicionar à Tela de Início.
- **Android (Chrome):** menu > Instalar app.

O app não guarda seus dados no aparelho: sem internet ele não abre.

## Como funciona

```
Navegador (Angular)  ->  /api (Fastify)  ->  Postgres
```

```
api/src/
  servidor.ts          liga tudo e abre a porta
  app.ts               segurança, erros e rotas
  esquemas.ts          valida tudo o que chega (Zod)
  neon-auth.ts         conversa com o Better Auth do Neon
  senha.ts             senhas do login próprio (scrypt)
  financas.repo.ts     consultas SQL
  rotas/               conta-neon.ts, conta.ts (login próprio) e financas.ts
  banco/migracoes/     tabelas, em SQL
web/src/app/
  core/api.service.ts      uma função por rota da API
  core/sessao.service.ts   quem está logado
  core/guardas.ts          protege as telas e trata sessão vencida
  core/financas.store.ts   dados das telas, com signals
  core/calculos.ts         regras de fatura e saldo, sem Angular
  paginas/                 uma pasta por tela
  compartilhado/           gráficos, janela de compra, ícones
```

### Rotas

| Método | Rota | O que faz |
| --- | --- | --- |
| POST | `/api/conta/cadastro`, `/entrar`, `/sair`, `/excluir` | Conta e sessão |
| GET | `/api/conta/eu` | Quem está logado |
| GET, PUT | `/api/dados` | Lê tudo ou carrega um backup |
| PUT, DELETE | `/api/compras/:id`, `/api/assinaturas/:id`, `/api/rendas/:id`, `/api/viagens/:id`, `/api/recebimentos/:id` | Salva ou exclui |
| PUT | `/api/ajustes` | Saldo, renda, meta e cartões |
| PUT, DELETE | `/api/faturas/:cartaoId/:mes/pagamento` | Marca ou desmarca como paga |
| PUT, DELETE | `/api/faturas/:cartaoId/:mes/total-banco` | Guarda ou apaga o total do app do banco |
| GET | `/api/open-finance`, `/api/open-finance/cartoes` | Diz se a conta lê os bancos e lê os cartões (só o dono) |

### Segurança

- A senha é guardada com scrypt e o token da sessão só como hash.
- O cookie é `HttpOnly` e `SameSite=Lax`: scripts da página não conseguem ler.
- O usuário vem sempre da sessão, nunca do que o navegador envia.
- O login aceita 10 tentativas por minuto.

## Ordem boa para estudar

1. `web/.../paginas/assinaturas`: formulário reativo, `@for` e `@if`.
2. `web/.../core/api.service.ts`: `HttpClient`.
3. `web/.../core/financas.store.ts`: `signal`, `computed` e a tela reagindo à API.
4. `web/.../core/guardas.ts`: `CanActivateFn` e interceptor.
5. `api/src/rotas/financas.ts` e `financas.repo.ts`: da rota até o SQL.
6. `api/src/rotas/conta.ts`: como um login funciona por dentro.

## Ainda não tem

- Uso sem internet.

Ícones: Lucide (ISC). Fonte: Geist (OFL).
