-- Total da fatura que aparece no app do banco, para conferir com o que está lançado aqui.
create table totais_banco (
  usuario_id uuid not null,
  cartao_id text not null,
  mes char(7) not null,
  valor numeric(12, 2) not null check (valor >= 0),
  informado_em date not null,
  primary key (usuario_id, cartao_id, mes),
  foreign key (usuario_id, cartao_id) references cartoes (usuario_id, id) on delete cascade
);
