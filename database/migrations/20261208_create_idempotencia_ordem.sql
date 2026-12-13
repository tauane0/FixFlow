-- Migration manual para registrar chaves de idempotência no cadastro de OS.
-- Execute uma única vez em system_training.
-- Não altera registros existentes nem adiciona FK que restrinja a exclusão de OS.

CREATE TABLE `system_training`.`idempotencia_ordem` (
  `chave` VARBINARY(128) NOT NULL,
  `fingerprint` BINARY(32) NOT NULL,
  `id_os` INT(11) DEFAULT NULL,
  `criado_em` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP(),
  PRIMARY KEY (`chave`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
