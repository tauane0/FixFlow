const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
    validarCorpoJson,
    validarParametroId,
    tratarErroExpress
} = require('../middleware/requestValidation');

function respostaMock() {
    return {
        statusCode: 200,
        body: undefined,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; }
    };
}

test('corpo ausente, nulo ou array em POST/PUT/PATCH retorna HTTP 400', () => {
    for (const [method, body] of [
        ['POST', undefined],
        ['PUT', null],
        ['PATCH', []]
    ]) {
        const res = respostaMock();
        let chamadaNext = false;
        validarCorpoJson({ method, body }, res, () => { chamadaNext = true; });
        assert.equal(res.statusCode, 400);
        assert.equal(chamadaNext, false);
        assert.match(res.body.mensagem, /objeto JSON/);
    }
});

test('objeto JSON vazio passa pelo middleware para validação do controller', () => {
    const res = respostaMock();
    let chamadaNext = false;
    validarCorpoJson({ method: 'POST', body: {} }, res, () => { chamadaNext = true; });
    assert.equal(chamadaNext, true);
    assert.equal(res.statusCode, 200);
});

test('métodos sem corpo obrigatório não são bloqueados', () => {
    const res = respostaMock();
    let chamadaNext = false;
    validarCorpoJson({ method: 'DELETE' }, res, () => { chamadaNext = true; });
    assert.equal(chamadaNext, true);
});

test('parâmetro de ID aceita inteiro positivo seguro', () => {
    for (const id of ['27', '0027']) {
        const res = respostaMock();
        let chamadaNext = false;
        validarParametroId('id')({ params: { id } }, res, () => { chamadaNext = true; }, id);
        assert.equal(chamadaNext, true);
    }
});

test('parâmetro de ID rejeita zero, formato não inteiro e valor fora do INT com HTTP 400', () => {
    for (const id of ['0', '1.5', '1e2', '2147483648', '9007199254740992', 'abc']) {
        const res = respostaMock();
        let chamadaNext = false;
        validarParametroId('id')({ params: { id } }, res, () => { chamadaNext = true; }, id);
        assert.equal(res.statusCode, 400, `ID ${id} deveria ser rejeitado`);
        assert.equal(chamadaNext, false);
    }
});

test('erro de JSON malformado retorna 400 sem expor detalhes do parser', () => {
    const res = respostaMock();
    tratarErroExpress({ type: 'entity.parse.failed', message: 'detalhe interno' }, {}, res, () => {});
    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.body, { mensagem: 'O JSON enviado é inválido.' });
});

test('corpo JSON acima do limite retorna 413', () => {
    const res = respostaMock();
    tratarErroExpress({ type: 'entity.too.large' }, {}, res, () => {});
    assert.equal(res.statusCode, 413);
});

test('erro inesperado retorna mensagem genérica sem expor detalhes internos', () => {
    const res = respostaMock();
    const consoleOriginal = console.error;
    console.error = () => {};
    try {
        tratarErroExpress(new Error('segredo interno'), {}, res, () => {});
    } finally {
        console.error = consoleOriginal;
    }
    assert.equal(res.statusCode, 500);
    assert.deepEqual(res.body, { mensagem: 'Erro interno do servidor.' });
});
