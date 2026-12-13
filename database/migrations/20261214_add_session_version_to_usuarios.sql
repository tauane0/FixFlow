-- Migration manual: invalida sessões existentes após troca de senha ou estado da conta.
-- Execute uma única vez em system_training após confirmar o schema de destino.
ALTER TABLE `system_training`.`usuarios`
  ADD COLUMN `session_version` INT UNSIGNED NOT NULL DEFAULT 0 AFTER `ativo`;
