-- Diferença entre o limite livre calculado aqui e o que o banco mostra (compra pendente, reserva, Pix no crédito).
-- Negativo = o banco libera mais do que a conta daqui.
create table limites_banco (
  usuario_id uuid not null,
  cartao_id text not null,
  preso numeric(12, 2) not null,
  informado_em date not null,
  primary key (usuario_id, cartao_id),
  foreign key (usuario_id, cartao_id) references cartoes (usuario_id, id) on delete cascade
);

create table viagens (
  usuario_id uuid not null references usuarios on delete cascade,
  id text not null,
  nome text not null,
  inicio date not null,
  fim date not null check (fim >= inicio),
  orcamento numeric(12, 2) not null check (orcamento >= 0),
  -- Quanto tem no vale-refeição para usar na viagem. 0 = não vai usar.
  vale numeric(12, 2) not null check (vale >= 0),
  -- Gastos fora do cartão: [{ id, descricao, valor, data, vale }].
  gastos jsonb not null,
  -- Ids de compras feitas nesses dias que não são da viagem.
  fora jsonb not null,
  primary key (usuario_id, id)
);
