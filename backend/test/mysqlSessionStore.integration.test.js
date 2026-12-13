'use strict';

const assert = require('node:assert/strict');
const http = require('node:http');
const { test } = require('node:test');
const express = require('express');
const expressSession = require('express-session');
const { MysqlSessionStore } = require('../stores/mysqlSessionStore');

function criarPoolEmMemoria() {
    const linhas = new Map();

    return {
        linhas,
        async execute(sql, parametros) {
            const normalizada = sql.replace(/\s+/g, ' ').trim();

            if (normalizada.startsWith('SELECT')) {
                const linha = linhas.get(parametros[0]);
                return [linha ? [{ ...linha }] : [], []];
            }

            if (normalizada.startsWith('INSERT') && normalizada.includes('VALUES (?, ?, ?, 0)')) {
                const [sid, sess, expiresAt] = parametros;
                const existente = linhas.get(sid);
                if (!existente) {
                    linhas.set(sid, { sess, expires_at: expiresAt, revoked: 0 });
                } else if (existente.revoked === 0) {
                    linhas.set(sid, { sess, expires_at: expiresAt, revoked: 0 });
                }
                return [{ affectedRows: 1 }, []];
            }

            if (normalizada.startsWith('INSERT') && normalizada.includes("VALUES (?, '{}', ?, 1)")) {
                const [sid, expiresAt] = parametros;
                const existente = linhas.get(sid);
                linhas.set(sid, {
                    sess: '{}',
                    expires_at: existente ? existente.expires_at : expiresAt,
                    revoked: 1
                });
                return [{ affectedRows: 1 }, []];
            }

            if (normalizada.startsWith('UPDATE') && normalizada.includes('`revoked` = 0')) {
                const [expiresAt, sid] = parametros;
                const linha = linhas.get(sid);
                if (linha && linha.revoked === 0) linha.expires_at = expiresAt;
                return [{ affectedRows: linha && linha.revoked === 0 ? 1 : 0 }, []];
            }

            throw new Error(`Consulta inesperada no pool em memória: ${normalizada}`);
        }
    };
}

test('express-session real persiste, recupera e revoga sessão usando Store e pool mockados', async () => {
    const pool = criarPoolEmMemoria();
    const store = new MysqlSessionStore({ pool });
    const app = express();
    const nomeCookie = 'fixflow.sid';

    app.use(expressSession({
        name: nomeCookie,
        secret: 'segredo-de-teste-com-entropia-suficiente-123456',
        store,
        resave: false,
        saveUninitialized: false,
        cookie: { httpOnly: true, sameSite: 'lax', maxAge: 60_000 }
    }));

    app.get('/increment', (req, res) => {
        req.session.contador = (req.session.contador || 0) + 1;
        res.json({ contador: req.session.contador });
    });

    app.get('/inspect', (req, res) => {
        res.json({ contador: req.session.contador || 0 });
    });

    app.post('/logout', (req, res, next) => {
        req.session.destroy(erro => {
            if (erro) return next(erro);
            res.clearCookie(nomeCookie, { httpOnly: true, sameSite: 'lax' });
            return res.sendStatus(204);
        });
    });

    const servidor = http.createServer(app);
    await new Promise((resolve, reject) => {
        servidor.once('error', reject);
        servidor.listen(0, '127.0.0.1', resolve);
    });

    try {
        const baseUrl = `http://127.0.0.1:${servidor.address().port}`;
        const primeira = await fetch(`${baseUrl}/increment`);
        assert.equal(primeira.status, 200);
        assert.deepEqual(await primeira.json(), { contador: 1 });

        const setCookie = primeira.headers.get('set-cookie');
        assert.ok(setCookie);
        assert.match(setCookie, /HttpOnly/i);
        assert.match(setCookie, /SameSite=Lax/i);
        const cookie = setCookie.split(';', 1)[0];

        const recuperada = await fetch(`${baseUrl}/increment`, { headers: { cookie } });
        assert.equal(recuperada.status, 200);
        assert.deepEqual(await recuperada.json(), { contador: 2 });
        assert.equal(pool.linhas.size, 1);
        const expiracaoOriginal = pool.linhas.values().next().value.expires_at;

        const logout = await fetch(`${baseUrl}/logout`, {
            method: 'POST',
            headers: { cookie }
        });
        assert.equal(logout.status, 204);

        const replayCookieAntigo = await fetch(`${baseUrl}/inspect`, { headers: { cookie } });
        assert.equal(replayCookieAntigo.status, 200);
        assert.deepEqual(await replayCookieAntigo.json(), { contador: 0 });
        assert.equal([...pool.linhas.values()][0].revoked, 1);
        assert.equal([...pool.linhas.values()][0].expires_at, expiracaoOriginal);
    } finally {
        const encerramento = new Promise((resolve, reject) => {
            servidor.close(erro => erro ? reject(erro) : resolve());
        });
        servidor.closeAllConnections?.();
        await encerramento;
    }
});
