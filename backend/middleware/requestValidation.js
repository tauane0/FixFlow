const METODOS_COM_CORPO = new Set(['POST', 'PUT', 'PATCH']);

function textoObrigatorioValido(valor) {
    return typeof valor === 'string' && valor.trim().length > 0;
}

function textoOpcionalValido(valor) {
    return valor === undefined || valor === null || typeof valor === 'string';
}

function textoDentroDoLimite(valor, limite) {
    return typeof valor === 'string' && Array.from(valor).length <= limite;
}

function textoOpcionalDentroDoLimite(valor, limite) {
    return valor === undefined || valor === null || textoDentroDoLimite(valor, limite);
}

function textoDentroDoLimiteEmBytes(valor, limite) {
    return typeof valor === 'string' && Buffer.byteLength(valor, 'utf8') <= limite;
}

function textoOpcionalDentroDoLimiteEmBytes(valor, limite) {
    return valor === undefined || valor === null || textoDentroDoLimiteEmBytes(valor, limite);
}

function emailOpcionalValido(valor) {
    if (valor === undefined || valor === null || valor === '') return true;
    return typeof valor === 'string' &&
        Array.from(valor).length <= 120 &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor);
}

function idPositivoValido(valor) {
    if (typeof valor !== 'number' && typeof valor !== 'string') return false;
    if (typeof valor === 'string' && !/^\d+$/.test(valor)) return false;
    const numero = Number(valor);
    return Number.isSafeInteger(numero) && numero > 0 && numero <= 2147483647;
}

function numeroNaoNegativoValido(valor) {
    if (typeof valor !== 'number' && typeof valor !== 'string') return false;
    if (typeof valor === 'string' && valor.trim() === '') return false;
    const numero = Number(valor);
    return Number.isFinite(numero) && numero >= 0;
}

function decimal10_2Valido(valor) {
    return numeroNaoNegativoValido(valor) && Number(valor) <= 99999999.99;
}

function flagAtivoValida(valor) {
    return valor === undefined || valor === null ||
        valor === 0 || valor === 1 || valor === false || valor === true ||
        valor === '0' || valor === '1';
}

function validarCorpoJson(req, res, next) {
    if (!METODOS_COM_CORPO.has(req.method)) return next();

    const corpo = req.body;
    const ehObjetoJson = corpo !== null &&
        typeof corpo === 'object' &&
        !Array.isArray(corpo) &&
        (Object.getPrototypeOf(corpo) === Object.prototype || Object.getPrototypeOf(corpo) === null);

    if (!ehObjetoJson) {
        return res.status(400).json({ mensagem: 'O corpo da requisição deve ser um objeto JSON.' });
    }

    return next();
}

function validarParametroId(nomeParametro) {
    return (req, res, next, valor) => {
        const id = valor ?? req.params[nomeParametro];
        if (typeof id !== 'string' || !/^\d+$/.test(id) ||
            !Number.isSafeInteger(Number(id)) || Number(id) <= 0 || Number(id) > 2147483647) {
            return res.status(400).json({ mensagem: `O parâmetro ${nomeParametro} deve ser um ID inteiro positivo.` });
        }
        return next();
    };
}

function tratarErroExpress(erro, req, res, next) {
    if (res.headersSent) return next(erro);

    if (erro.type === 'entity.parse.failed') {
        return res.status(400).json({ mensagem: 'O JSON enviado é inválido.' });
    }
    if (erro.type === 'entity.too.large') {
        return res.status(413).json({ mensagem: 'O corpo da requisição excede o limite permitido.' });
    }
    if (['encoding.unsupported', 'charset.unsupported'].includes(erro.type)) {
        return res.status(415).json({ mensagem: 'A codificação ou o charset enviado não é suportado.' });
    }
    if (['request.aborted', 'request.size.invalid'].includes(erro.type)) {
        return res.status(400).json({ mensagem: 'O corpo da requisição está incompleto ou inválido.' });
    }

    console.error('Erro não tratado na API:', erro);
    return res.status(500).json({ mensagem: 'Erro interno do servidor.' });
}

module.exports = {
    validarCorpoJson,
    validarParametroId,
    tratarErroExpress,
    textoObrigatorioValido,
    textoOpcionalValido,
    textoDentroDoLimite,
    textoOpcionalDentroDoLimite,
    textoDentroDoLimiteEmBytes,
    textoOpcionalDentroDoLimiteEmBytes,
    emailOpcionalValido,
    idPositivoValido,
    numeroNaoNegativoValido,
    decimal10_2Valido,
    flagAtivoValida
};
