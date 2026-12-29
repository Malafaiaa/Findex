-- Dia em que a compra foi feita. Fica vazio nas compras salvas antes desta versão.
alter table compras add column data_compra date;
