-- Migration manual para permitir o status Cancelada em ordens_servico.
-- Execute uma única vez em system_training após confirmar que chk_os_status existe.
-- Não altera nem exclui registros existentes.

ALTER TABLE `system_training`.`ordens_servico`
    DROP CONSTRAINT `chk_os_status`,
    ADD CONSTRAINT `chk_os_status`
        CHECK (`status` IN ('Aberta', 'Concluída', 'Em diagnóstico', 'Cancelada'));
