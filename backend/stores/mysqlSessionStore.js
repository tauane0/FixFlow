'use strict';

const { Store } = require('express-session');

const TABLE = '`fixflow_sessions`';
const DEFAULT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

function callbackOnce(callback) {
    if (typeof callback !== 'function') {
        throw new TypeError('O callback do Session Store é obrigatório.');
    }

    let chamado = false;
    return (...argumentos) => {
        if (chamado) return;
        chamado = true;
        callback(...argumentos);
    };
}

function calcularExpiracao(session, agora, maxAgePadrao) {
    const cookie = session?.cookie;
    if (!cookie || typeof cookie !== 'object') {
        throw new TypeError('A sessão precisa conter o objeto cookie.');
    }

    if (cookie.expires !== undefined && cookie.expires !== null) {
        const expiracao = cookie.expires instanceof Date
            ? cookie.expires.getTime()
            : new Date(cookie.expires).getTime();

        if (!Number.isFinite(expiracao)) {
            throw new TypeError('A data de expiração da sessão é inválida.');
        }
        return expiracao;
    }

    if (cookie.maxAge !== undefined && cookie.maxAge !== null) {
        if (typeof cookie.maxAge !== 'number' || !Number.isFinite(cookie.maxAge) || cookie.maxAge < 0) {
            throw new TypeError('O maxAge da sessão deve ser um número não negativo.');
        }
        return agora + cookie.maxAge;
    }

    return agora + maxAgePadrao;
}

function desserializarSessao(valor) {
    let sessao = valor;
    if (typeof sessao === 'string' || Buffer.isBuffer(sessao)) {
        sessao = JSON.parse(String(sessao));
    }

    if (!sessao || typeof sessao !== 'object' || Array.isArray(sessao)) {
        throw new TypeError('Os dados persistidos da sessão não são um objeto JSON.');
    }
    if (!sessao.cookie || typeof sessao.cookie !== 'object' || Array.isArray(sessao.cookie)) {
        throw new TypeError('Os dados persistidos da sessão não contêm um cookie válido.');
    }

    return sessao;
}

class MysqlSessionStore extends Store {
    constructor({ pool, defaultMaxAgeMs = DEFAULT_MAX_AGE_MS, now = Date.now } = {}) {
        super();

        if (!pool || typeof pool.execute !== 'function') {
            throw new TypeError('O Session Store precisa receber o pool mysql2/promise existente.');
        }
        if (!Number.isSafeInteger(defaultMaxAgeMs) || defaultMaxAgeMs <= 0) {
            throw new TypeError('defaultMaxAgeMs deve ser um inteiro positivo.');
        }
        if (typeof now !== 'function') {
            throw new TypeError('now deve ser uma função.');
        }

        this.pool = pool;
        this.defaultMaxAgeMs = defaultMaxAgeMs;
        this.now = now;
    }

    get(sid, callback) {
        const done = callbackOnce(callback);

        Promise.resolve().then(async () => {
            const [linhas] = await this.pool.execute(
                `SELECT \`sess\`, \`expires_at\`, \`revoked\` FROM ${TABLE} WHERE \`sid\` = ? LIMIT 1`,
                [sid]
            );
            const linha = linhas[0];
            if (!linha) return null;
            if (Number(linha.revoked) === 1) return null;

            const expiracao = Number(linha.expires_at);
            if (!Number.isFinite(expiracao) || expiracao <= this.now()) {
                await this.pool.execute(
                    `UPDATE ${TABLE}
                     SET \`sess\` = '{}', \`revoked\` = 1
                     WHERE \`sid\` = ? AND \`expires_at\` = ? AND \`revoked\` = 0`,
                    [sid, linha.expires_at]
                );
                return null;
            }

            try {
                return desserializarSessao(linha.sess);
            } catch {
                // Dados estruturalmente inválidos não são entregues ao
                // express-session; deixamos a linha intacta para evitar uma
                // exclusão concorrente de uma sessão que acabou de ser salva.
                return null;
            }
        }).then(
            sessao => done(null, sessao),
            erro => done(erro)
        );
    }

    set(sid, session, callback) {
        const done = callbackOnce(callback);

        Promise.resolve().then(async () => {
            const serialized = JSON.stringify(session);
            if (typeof serialized !== 'string') {
                throw new TypeError('A sessão não pode ser serializada como JSON.');
            }

            const expiresAt = calcularExpiracao(session, this.now(), this.defaultMaxAgeMs);
            await this.pool.execute(
                `INSERT INTO ${TABLE} (\`sid\`, \`sess\`, \`expires_at\`, \`revoked\`) VALUES (?, ?, ?, 0)
                 ON DUPLICATE KEY UPDATE
                 \`sess\` = IF(\`revoked\` = 0, VALUES(\`sess\`), \`sess\`),
                 \`expires_at\` = IF(\`revoked\` = 0, VALUES(\`expires_at\`), \`expires_at\`)`,
                [sid, serialized, expiresAt]
            );
        }).then(
            () => done(null),
            erro => done(erro)
        );
    }

    destroy(sid, callback) {
        const done = callbackOnce(callback);

        Promise.resolve().then(() => this.pool.execute(
            `INSERT INTO ${TABLE} (\`sid\`, \`sess\`, \`expires_at\`, \`revoked\`) VALUES (?, '{}', ?, 1)
             ON DUPLICATE KEY UPDATE \`sess\` = '{}', \`revoked\` = 1`,
            [sid, this.now()]
        )).then(
            () => done(null),
            erro => done(erro)
        );
    }

    touch(sid, session, callback) {
        const done = callbackOnce(callback);

        Promise.resolve().then(async () => {
            const expiresAt = calcularExpiracao(session, this.now(), this.defaultMaxAgeMs);
            await this.pool.execute(
                `UPDATE ${TABLE} SET \`expires_at\` = ? WHERE \`sid\` = ? AND \`revoked\` = 0`,
                [expiresAt, sid]
            );
        }).then(
            () => done(null),
            erro => done(erro)
        );
    }
}

module.exports = {
    MysqlSessionStore,
    calcularExpiracao
};
