-- Dinheiro que entra além do salário e do vale, que continuam em ajustes.
create table rendas (
  usuario_id uuid not null references usuarios on delete cascade,
  id text not null,
  ordem bigint generated always as identity,
  nome text not null,
  valor numeric(12, 2) not null check (valor > 0),
  -- Dia em que cai. Na mensal, é a primeira vez.
  data date not null,
  mensal boolean not null,
  -- Último mês da renda mensal. Vazio = sem fim.
  ate char(7),
  primary key (usuario_id, id)
);
