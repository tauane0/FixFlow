-- Migration manual de produção para persistir sessões do express-session.
-- Execute uma única vez em system_training após confirmar o schema de destino.
CREATE TABLE `system_training`.`fixflow_sessions` (
  -- SID binário para comparação exata, sem collation case-insensitive.
  `sid` VARBINARY(255) NOT NULL COMMENT 'Identificador da sessão do express-session',
  -- JSON produzido por JSON.stringify(session) no Store.
  `sess` LONGTEXT NOT NULL COMMENT 'Dados serializados da sessão',
  -- Epoch Unix em milissegundos; BIGINT assinado comporta MAX_SAFE_INTEGER usado como tombstone.
  `expires_at` BIGINT NOT NULL COMMENT 'Expiração em milissegundos desde Unix epoch',
  -- 0 = ativa; 1 = tombstone persistente que não pode ser reativado.
  `revoked` TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Marca persistente de revogação',
  PRIMARY KEY (`sid`),
  KEY `idx_fixflow_sessions_revoked_expires` (`revoked`, `expires_at`),
  CONSTRAINT `chk_fixflow_sessions_json` CHECK (JSON_VALID(`sess`))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
