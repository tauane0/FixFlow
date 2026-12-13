'use strict';

const express = require('express');
const path = require('node:path');
const expressSession = require('express-session');

const authRoutes = require('./routes/auth');
const usuariosRoutes = require('./routes/usuarios');
const statusRoutes = require('./routes/status');
const clientesRoutes = require('./routes/clientes');
const tecnicosRoutes = require('./routes/tecnicos');
const equipamentosRoutes = require('./routes/equipamentos');
const servicosRoutes = require('./routes/servicos');
const ordensServicoRoutes = require('./routes/ordensServico');
const historicoOrdemRoutes = require('./routes/historicoOrdem');
const { tratarErroExpress } = require('./middleware/requestValidation');

function criarApp({ sessionStore, sessionSecret = process.env.SESSION_SECRET, secureCookies = process.env.NODE_ENV === 'production' } = {}) {
    if (!sessionStore || typeof sessionStore.get !== 'function' || typeof sessionStore.set !== 'function' ||
        typeof sessionStore.destroy !== 'function' || typeof sessionStore.touch !== 'function') {
        throw new TypeError('O servidor precisa receber o MysqlSessionStore.');
    }
    if (typeof sessionSecret !== 'string' || Buffer.byteLength(sessionSecret, 'utf8') < 32) {
        throw new Error('Configure SESSION_SECRET com pelo menos 32 bytes antes de iniciar o servidor.');
    }

    const app = express();
    app.use(express.json({ limit: '100kb' }));
    app.use(expressSession({
        name: 'fixflow.sid',
        secret: sessionSecret,
        store: sessionStore,
        resave: false,
        saveUninitialized: false,
        rolling: false,
        cookie: {
            httpOnly: true,
            sameSite: 'lax',
            secure: Boolean(secureCookies),
            maxAge: 8 * 60 * 60 * 1000,
            path: '/'
        }
    }));

    app.use('/api/auth', authRoutes);
    app.use('/api', statusRoutes);
    app.use('/api/usuarios', usuariosRoutes);
    app.use('/api/clientes', clientesRoutes);
    app.use('/api/tecnicos', tecnicosRoutes);
    app.use('/api/equipamentos', equipamentosRoutes);
    app.use('/api/servicos', servicosRoutes);
    app.use('/api/ordens-servico', ordensServicoRoutes);
    app.use('/api/historico-ordem', historicoOrdemRoutes);

    app.use(express.static(path.resolve(__dirname, '..', 'frontend')));
    app.get('/', (req, res) => res.sendFile(path.resolve(__dirname, '..', 'frontend', 'index.html')));
    app.use((req, res) => res.status(404).json({ mensagem: 'Rota não encontrada.' }));
    app.use(tratarErroExpress);
    return app;
}

module.exports = { criarApp };
