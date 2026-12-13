-- Migration manual: tabela de contas da aplicação, sem criar usuários automaticamente.
-- Execute somente após confirmar que o schema selecionado é o destino autorizado.
CREATE TABLE `system_training`.`usuarios` (
  `id_usuario` INT(11) NOT NULL AUTO_INCREMENT,
  `nome` VARCHAR(120) NOT NULL,
  `email` VARCHAR(120) NOT NULL,
  `senha_hash` VARCHAR(255) NOT NULL,
  `perfil` ENUM('admin', 'funcionario') NOT NULL,
  `ativo` TINYINT(1) NOT NULL DEFAULT 1,
  `session_version` INT UNSIGNED NOT NULL DEFAULT 0,
  `criado_em` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP(),
  PRIMARY KEY (`id_usuario`),
  UNIQUE KEY `uq_usuarios_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
