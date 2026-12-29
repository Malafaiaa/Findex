create table usuarios (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  email text not null unique,
  senha text not null,
  criado_em timestamptz not null default now()
);

create table sessoes (
  -- Guardamos só o hash: quem ler a tabela não consegue entrar na conta.
  token_hash text primary key,
  usuario_id uuid not null references usuarios on delete cascade,
  expira_em timestamptz not null
);
create index on sessoes (usuario_id);

create table ajustes (
  usuario_id uuid primary key references usuarios on delete cascade,
  saldo numeric(12, 2) not null,
  data_saldo date not null,
  salario numeric(12, 2) not null check (salario >= 0),
  vale numeric(12, 2) not null check (vale >= 0),
  dia_vale smallint not null check (dia_vale between 1 and 31),
  meta numeric(12, 2) not null check (meta >= 0)
);

create table cartoes (
  usuario_id uuid not null references usuarios on delete cascade,
  id text not null,
  ordem integer not null,
  nome text not null,
  limite numeric(12, 2) not null check (limite >= 0),
  dia_fechamento smallint not null check (dia_fechamento between 1 and 31),
  dia_vencimento smallint not null check (dia_vencimento between 1 and 31),
  cor text not null,
  primary key (usuario_id, id)
);

-- A chave estrangeira com usuario_id garante que ninguém use o cartão de outra pessoa.
create table compras (
  usuario_id uuid not null,
  id text not null,
  ordem bigint generated always as identity,
  descricao text not null,
  cartao_id text not null,
  valor_parcela numeric(12, 2) not null check (valor_parcela > 0),
  parcelas smallint not null check (parcelas between 1 and 48),
  primeira_fatura char(7) not null,
  categoria text not null,
  prevista boolean not null,
  ativa boolean not null,
  primary key (usuario_id, id),
  foreign key (usuario_id, cartao_id) references cartoes (usuario_id, id) on delete cascade
);

create table assinaturas (
  usuario_id uuid not null,
  id text not null,
  ordem bigint generated always as identity,
  nome text not null,
  cartao_id text not null,
  valor numeric(12, 2) not null check (valor > 0),
  dia_cobranca smallint check (dia_cobranca between 1 and 31),
  primary key (usuario_id, id),
  foreign key (usuario_id, cartao_id) references cartoes (usuario_id, id) on delete cascade
);

create table faturas_pagas (
  id bigint generated always as identity primary key,
  usuario_id uuid not null,
  cartao_id text not null,
  mes char(7) not null,
  valor numeric(12, 2) not null check (valor > 0),
  descontada boolean not null,
  foreign key (usuario_id, cartao_id) references cartoes (usuario_id, id) on delete cascade
);
create index on faturas_pagas (usuario_id);
