-- Com o Better Auth do Neon, a senha fica lá e aqui guardamos só o id da pessoa.
alter table usuarios alter column senha drop not null;
alter table usuarios add column auth_id text unique;
