-- Contas fora do cartão: aluguel, luz, boleto. Uma linha por mês, porque o valor muda.
create table contas (
  usuario_id uuid not null references usuarios on delete cascade,
  id text not null,
  ordem bigint generated always as identity,
  nome text not null,
  mes char(7) not null,
  -- Dia do vencimento. Vazio = não informado.
  dia int check (dia between 1 and 31),
  valor numeric(12, 2) not null check (valor > 0),
  -- De onde sai o dinheiro: salario, vale ou vazio.
  origem text check (origem in ('salario', 'vale')),
  paga boolean not null default false,
  -- true = o valor já saiu do saldo guardado.
  descontada boolean not null default false,
  primary key (usuario_id, id)
);
