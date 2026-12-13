CREATE DATABASE  IF NOT EXISTS `system_training` /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */;
USE `system_training`;
-- MySQL dump 10.13  Distrib 8.0.46, for Win64 (x86_64)
--
-- Host: 127.0.0.1    Database: system_training
-- ------------------------------------------------------
-- Server version	5.5.5-10.4.32-MariaDB

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Table structure for table `usuarios`
--

DROP TABLE IF EXISTS `usuarios`;
CREATE TABLE `usuarios` (
  `id_usuario` int(11) NOT NULL AUTO_INCREMENT,
  `nome` varchar(120) NOT NULL,
  `email` varchar(120) NOT NULL,
  `senha_hash` varchar(255) NOT NULL,
  `perfil` enum('admin','funcionario') NOT NULL,
  `ativo` tinyint(1) NOT NULL DEFAULT 1,
  `session_version` int(10) unsigned NOT NULL DEFAULT 0,
  `criado_em` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id_usuario`),
  UNIQUE KEY `uq_usuarios_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Table structure for table `fixflow_sessions`
--

DROP TABLE IF EXISTS `fixflow_sessions`;
CREATE TABLE `fixflow_sessions` (
  `sid` varbinary(255) NOT NULL COMMENT 'Identificador da sessão do express-session',
  `sess` longtext NOT NULL COMMENT 'Dados serializados da sessão',
  `expires_at` bigint(20) NOT NULL COMMENT 'Expiração em milissegundos desde Unix epoch',
  `revoked` tinyint(1) NOT NULL DEFAULT 0 COMMENT 'Marca persistente de revogação',
  PRIMARY KEY (`sid`),
  KEY `idx_fixflow_sessions_revoked_expires` (`revoked`, `expires_at`),
  CONSTRAINT `chk_fixflow_sessions_json` CHECK (json_valid(`sess`))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Table structure for table `clientes`
--

DROP TABLE IF EXISTS `clientes`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `clientes` (
  `id_cliente` int(11) NOT NULL AUTO_INCREMENT,
  `nome` varchar(120) NOT NULL,
  `telefone` varchar(20) NOT NULL,
  `email` varchar(120) DEFAULT NULL,
  `criado_em` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id_cliente`),
  UNIQUE KEY `email` (`email`)
) ENGINE=InnoDB AUTO_INCREMENT=7 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `clientes`
--

LOCK TABLES `clientes` WRITE;
/*!40000 ALTER TABLE `clientes` DISABLE KEYS */;
INSERT INTO `clientes` VALUES (1,'Lucas Mendes','71999990000','lucas@email.com','2026-11-29 14:51:43'),(3,'Mariana Alves','71988880000','mariana@email.com','2026-11-29 14:54:21'),(4,'Pedro Henrique','71977770000','pedro@email.com','2026-11-29 14:54:21'),(5,'Juliana Costa','71966660000','juliana@email.com','2026-11-29 14:54:21'),(6,'Rafael Souza','71955550000','rafael@email.com','2026-11-29 14:54:21');
/*!40000 ALTER TABLE `clientes` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `equipamentos`
--

DROP TABLE IF EXISTS `equipamentos`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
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
) ENGINE=InnoDB AUTO_INCREMENT=13 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `equipamentos`
--

LOCK TABLES `equipamentos` WRITE;
/*!40000 ALTER TABLE `equipamentos` DISABLE KEYS */;
INSERT INTO `equipamentos` VALUES (7,1,'Notebook','Dell','Inspiron 15','DELL001','Notebook com lentidão','2026-11-29 15:08:37'),(8,1,'Computador','Lenovo','IdeaCentre','LEN001','Computador para diagnóstico','2026-11-29 15:08:37'),(9,3,'Notebook','Acer','Aspire 5','ACER001','Tela com defeito','2026-11-29 15:08:37'),(10,4,'Celular','Samsung','Galaxy A54','SAM001','Problema no carregamento','2026-11-29 15:08:37'),(11,5,'Notebook','HP','Pavilion 15','HP001','Teclado com algumas teclas falhando','2026-11-29 15:08:37'),(12,6,'Computador','ASUS','ExpertCenter','ASUS001','Revisão preventiva','2026-11-29 15:08:37');
/*!40000 ALTER TABLE `equipamentos` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `historico_ordem`
--

DROP TABLE IF EXISTS `historico_ordem`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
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
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `historico_ordem`
--

LOCK TABLES `historico_ordem` WRITE;
/*!40000 ALTER TABLE `historico_ordem` DISABLE KEYS */;
INSERT INTO `historico_ordem` VALUES (1,13,NULL,'Em diagnóstico','Registro inicial da ordem de serviço.',1,'2026-11-29 15:39:03'),(2,14,NULL,'Aberta','Registro inicial da ordem de serviço.',2,'2026-11-29 15:39:03'),(3,15,NULL,'Em diagnóstico','Registro inicial da ordem de serviço.',3,'2026-11-29 15:39:03'),(4,16,NULL,'Concluída','Registro inicial da ordem de serviço.',4,'2026-11-29 15:39:03');
/*!40000 ALTER TABLE `historico_ordem` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `ordem_servico_servicos`
--

DROP TABLE IF EXISTS `ordem_servico_servicos`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `ordem_servico_servicos` (
  `id_os` int(11) NOT NULL,
  `id_servico` int(11) NOT NULL,
  `quantidade` int(11) NOT NULL DEFAULT 1,
  `preco_unitario` decimal(10,2) NOT NULL,
  `observacao` text DEFAULT NULL,
  PRIMARY KEY (`id_os`,`id_servico`),
  KEY `fk_os_servicos_servico` (`id_servico`),
  CONSTRAINT `fk_os_servicos_os` FOREIGN KEY (`id_os`) REFERENCES `ordens_servico` (`id_os`) ON UPDATE CASCADE,
  CONSTRAINT `fk_os_servicos_servico` FOREIGN KEY (`id_servico`) REFERENCES `servicos` (`id_servico`) ON UPDATE CASCADE,
  CONSTRAINT `chk_os_servicos_quantidade` CHECK (`quantidade` > 0),
  CONSTRAINT `chk_os_servicos_preco` CHECK (`preco_unitario` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `ordem_servico_servicos`
--

LOCK TABLES `ordem_servico_servicos` WRITE;
/*!40000 ALTER TABLE `ordem_servico_servicos` DISABLE KEYS */;
INSERT INTO `ordem_servico_servicos` VALUES (13,2,1,150.00,'Serviço previsto na ordem de serviço.'),(14,1,1,120.00,'Serviço previsto na ordem de serviço.'),(15,3,1,350.00,'Serviço previsto na ordem de serviço.'),(16,5,1,200.00,'Serviço registrado na ordem de serviço.');
/*!40000 ALTER TABLE `ordem_servico_servicos` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `ordens_servico`
--

DROP TABLE IF EXISTS `ordens_servico`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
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
  CONSTRAINT `chk_os_status` CHECK (`status` in ('Aberta','Concluída','Em diagnóstico','Cancelada'))
) ENGINE=InnoDB AUTO_INCREMENT=17 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `ordens_servico`
--

LOCK TABLES `ordens_servico` WRITE;
/*!40000 ALTER TABLE `ordens_servico` DISABLE KEYS */;
INSERT INTO `ordens_servico` VALUES (13,7,1,'Notebook lento','Excesso de programas iniciando com o sistema',NULL,'Em diagnóstico',150.00,'2026-11-29 15:23:36',NULL),(14,8,2,'Computador não conecta à internet',NULL,NULL,'Aberta',120.00,'2026-11-29 15:23:36',NULL),(15,9,3,'Tela apresentando falhas','Possível problema no display',NULL,'Em diagnóstico',350.00,'2026-11-29 15:23:36',NULL),(16,10,4,'Celular não carrega','Conector de carga com desgaste','Substituição do conector','Concluída',200.00,'2026-11-29 15:23:36',NULL);
/*!40000 ALTER TABLE `ordens_servico` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `idempotencia_ordem`
--

DROP TABLE IF EXISTS `idempotencia_ordem`;
CREATE TABLE `idempotencia_ordem` (
  `chave` varbinary(128) NOT NULL,
  `fingerprint` binary(32) NOT NULL,
  `id_os` int(11) DEFAULT NULL,
  `criado_em` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`chave`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Table structure for table `servicos`
--

DROP TABLE IF EXISTS `servicos`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `servicos` (
  `id_servico` int(11) NOT NULL AUTO_INCREMENT,
  `nome` varchar(120) NOT NULL,
  `descricao` text DEFAULT NULL,
  `preco_base` decimal(10,2) NOT NULL,
  `ativo` tinyint(1) NOT NULL DEFAULT 1,
  `criado_em` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id_servico`),
  CONSTRAINT `chk_servico_preco` CHECK (`preco_base` >= 0)
) ENGINE=InnoDB AUTO_INCREMENT=6 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `servicos`
--

LOCK TABLES `servicos` WRITE;
/*!40000 ALTER TABLE `servicos` DISABLE KEYS */;
INSERT INTO `servicos` VALUES (1,'Formatação','Formatação e instalação do sistema operacional',120.00,1,'2026-11-29 15:26:21'),(2,'Limpeza interna','Limpeza física e manutenção preventiva',150.00,1,'2026-11-29 15:26:21'),(3,'Troca de tela','Substituição de tela danificada',350.00,1,'2026-11-29 15:26:21'),(4,'Reparo de placa','Diagnóstico e reparo de placa eletrônica',500.00,1,'2026-11-29 15:26:21'),(5,'Troca de conector','Substituição de conector de carga',200.00,1,'2026-11-29 15:26:21');
/*!40000 ALTER TABLE `servicos` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `tecnicos`
--

DROP TABLE IF EXISTS `tecnicos`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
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
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `tecnicos`
--

LOCK TABLES `tecnicos` WRITE;
/*!40000 ALTER TABLE `tecnicos` DISABLE KEYS */;
INSERT INTO `tecnicos` VALUES (1,'Bruno Martins','Hardware e computadores','71981112222','bruno@fixflow.com',1,'2026-11-29 14:59:31'),(2,'Camila Rocha','Redes e infraestrutura','71982223333','camila@fixflow.com',1,'2026-11-29 14:59:31'),(3,'Diego Santos','Manutenção de notebooks','71983334444','diego@fixflow.com',1,'2026-11-29 14:59:31'),(4,'Larissa Almeida','Diagnóstico eletrônico','71984445555','larissa@fixflow.com',0,'2026-11-29 14:59:31');
/*!40000 ALTER TABLE `tecnicos` ENABLE KEYS */;
UNLOCK TABLES;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2026-11-30 12:09:24
