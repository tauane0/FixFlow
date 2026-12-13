-- DDL isolado derivado de database/FixFlow_database.sql.
-- Aplicar somente em system_training_test vazio, antes da migration de idempotência.
-- Não contém DROP, INSERT, seleção de schema ou a tabela idempotencia_ordem.

CREATE TABLE `clientes` (
  `id_cliente` int(11) NOT NULL AUTO_INCREMENT,
  `nome` varchar(120) NOT NULL,
  `telefone` varchar(20) NOT NULL,
  `email` varchar(120) DEFAULT NULL,
  `criado_em` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id_cliente`),
  UNIQUE KEY `email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `tecnicos` (
  `id_tecnico` int(11) NOT NULL AUTO_INCREMENT,
  `nome` varchar(120) NOT NULL,
  `especialidade` varchar(100) NOT NULL,
  `telefone` varchar(20) NOT NULL,
  `email` varchar(120) DEFAULT NULL,
  `ativo` tinyint(1) NOT NULL DEFAULT 1,
  `criado_em` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id_tecnico`),
  UNIQUE KEY `email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `equipamentos` (
  `id_equipamento` int(11) NOT NULL AUTO_INCREMENT,
  `id_cliente` int(11) NOT NULL,
  `tipo` varchar(80) NOT NULL,
  `marca` varchar(80) NOT NULL,
  `modelo` varchar(100) NOT NULL,
  `numero_serie` varchar(100) DEFAULT NULL,
  `observacoes` text DEFAULT NULL,
  `criado_em` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id_equipamento`),
  UNIQUE KEY `numero_serie` (`numero_serie`),
  KEY `fk_equipamentos_cliente` (`id_cliente`),
  CONSTRAINT `fk_equipamentos_cliente` FOREIGN KEY (`id_cliente`) REFERENCES `clientes` (`id_cliente`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `servicos` (
  `id_servico` int(11) NOT NULL AUTO_INCREMENT,
  `nome` varchar(120) NOT NULL,
  `descricao` text DEFAULT NULL,
  `preco_base` decimal(10,2) NOT NULL,
  `ativo` tinyint(1) NOT NULL DEFAULT 1,
  `criado_em` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id_servico`),
  CONSTRAINT `chk_servico_preco` CHECK (`preco_base` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `ordens_servico` (
  `id_os` int(11) NOT NULL AUTO_INCREMENT,
  `id_equipamento` int(11) NOT NULL,
  `id_tecnico` int(11) DEFAULT NULL,
  `descricao_problema` text NOT NULL,
  `diagnostico` text DEFAULT NULL,
  `solucao` text DEFAULT NULL,
  `status` varchar(40) NOT NULL DEFAULT 'Aberta',
  `valor_estimado` decimal(10,2) NOT NULL DEFAULT 0.00,
  `data_abertura` datetime NOT NULL DEFAULT current_timestamp(),
  `data_conclusao` datetime DEFAULT NULL,
  PRIMARY KEY (`id_os`),
  KEY `fk_os_equipamento` (`id_equipamento`),
  KEY `fk_os_tecnico` (`id_tecnico`),
  CONSTRAINT `fk_os_equipamento` FOREIGN KEY (`id_equipamento`) REFERENCES `equipamentos` (`id_equipamento`) ON UPDATE CASCADE,
  CONSTRAINT `fk_os_tecnico` FOREIGN KEY (`id_tecnico`) REFERENCES `tecnicos` (`id_tecnico`) ON UPDATE CASCADE,
  CONSTRAINT `chk_os_valor` CHECK (`valor_estimado` >= 0),
  CONSTRAINT `chk_os_status` CHECK (`status` IN ('Aberta', 'Concluída', 'Em diagnóstico', 'Cancelada'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `historico_ordem` (
  `id_historico` int(11) NOT NULL AUTO_INCREMENT,
  `id_os` int(11) NOT NULL,
  `status_anterior` varchar(40) DEFAULT NULL,
  `status_novo` varchar(40) NOT NULL,
  `observacao` text DEFAULT NULL,
  `id_tecnico` int(11) DEFAULT NULL,
  `alterado_em` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id_historico`),
  KEY `fk_historico_os` (`id_os`),
  KEY `fk_historico_tecnico` (`id_tecnico`),
  CONSTRAINT `fk_historico_os` FOREIGN KEY (`id_os`) REFERENCES `ordens_servico` (`id_os`) ON UPDATE CASCADE,
  CONSTRAINT `fk_historico_tecnico` FOREIGN KEY (`id_tecnico`) REFERENCES `tecnicos` (`id_tecnico`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `ordem_servico_servicos` (
  `id_os` int(11) NOT NULL,
  `id_servico` int(11) NOT NULL,
  `quantidade` int(11) NOT NULL DEFAULT 1,
  `preco_unitario` decimal(10,2) NOT NULL,
  `observacao` text DEFAULT NULL,
  PRIMARY KEY (`id_os`, `id_servico`),
  KEY `fk_os_servicos_servico` (`id_servico`),
  CONSTRAINT `fk_os_servicos_os` FOREIGN KEY (`id_os`) REFERENCES `ordens_servico` (`id_os`) ON UPDATE CASCADE,
  CONSTRAINT `fk_os_servicos_servico` FOREIGN KEY (`id_servico`) REFERENCES `servicos` (`id_servico`) ON UPDATE CASCADE,
  CONSTRAINT `chk_os_servicos_quantidade` CHECK (`quantidade` > 0),
  CONSTRAINT `chk_os_servicos_preco` CHECK (`preco_unitario` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
