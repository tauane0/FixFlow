const path = require('node:path');

require('dotenv').config({
    path: path.resolve(__dirname, '.env'),
    override: false
});

const database = require('./config/database');
const { MysqlSessionStore } = require('./stores/mysqlSessionStore');
const { criarApp } = require('./app');
const PORT = Number(process.env.PORT) || 3000;
const app = criarApp({
    sessionStore: new MysqlSessionStore({ pool: database }),
    sessionSecret: process.env.SESSION_SECRET,
    secureCookies: process.env.NODE_ENV === 'production'
});

app.listen(PORT, () => {
    console.log(`Servidor rodando na porta ${PORT}`);
});
