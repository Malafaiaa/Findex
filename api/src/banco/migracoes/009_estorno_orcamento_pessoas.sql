-- valor_primeira: a 1ª parcela, quando vem diferente das outras. pessoa: quem vai devolver o dinheiro.
alter table compras
  add column valor_primeira numeric(12, 2) check (valor_primeira > 0),
  add column estorno boolean not null default false,
  add column pessoa text;

-- Meses de fatura. pulos: meses em que a assinatura não foi cobrada, como ["2027-01"].
alter table assinaturas
  add column inicio char(7),
  add column fim char(7),
  add column pulos jsonb not null default '[]';

create table orcamentos (
  usuario_id uuid not null references usuarios on delete cascade,
  categoria text not null,
  valor numeric(12, 2) not null check (valor > 0),
  primary key (usuario_id, categoria)
);

-- Dinheiro que alguém devolveu por compras feitas para a pessoa.
create table recebimentos (
  usuario_id uuid not null references usuarios on delete cascade,
  id text not null,
  pessoa text not null,
  valor numeric(12, 2) not null check (valor > 0),
  data date not null,
  primary key (usuario_id, id)
);
