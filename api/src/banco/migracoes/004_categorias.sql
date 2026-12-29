-- Só as categorias criadas pela pessoa. As que já vêm no app ficam em web/src/app/core/modelos.ts.
create table categorias (
  usuario_id uuid not null references usuarios on delete cascade,
  id text not null,
  ordem bigint generated always as identity,
  nome text not null,
  icone text not null,
  cor text not null,
  primary key (usuario_id, id)
);
create unique index categorias_nome on categorias (usuario_id, lower(nome));
