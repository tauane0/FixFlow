'use strict';

function criarLimitadorLogin({ limite = 5, janelaMs = 15 * 60 * 1000, agora = Date.now, maxChaves = 10000 } = {}) {
    const tentativas = new Map();

    return function limitarLogin(req, res, next) {
        const chave = String(req.ip || req.socket?.remoteAddress || 'unknown');
        const atual = agora();
        let registro = tentativas.get(chave);
        if (!registro || registro.expiraEm <= atual) {
            registro = { falhas: 0, expiraEm: atual + janelaMs };
            tentativas.set(chave, registro);
        }

        if (registro.falhas >= limite) {
            const segundos = Math.max(1, Math.ceil((registro.expiraEm - atual) / 1000));
            res.set('Retry-After', String(segundos));
            return res.status(429).json({ mensagem: 'Muitas tentativas de login. Tente novamente mais tarde.' });
        }

        req.registrarFalhaLogin = () => {
            registro.falhas += 1;
            if (tentativas.size > maxChaves) {
                for (const [ip, item] of tentativas) {
                    if (item.expiraEm <= agora()) tentativas.delete(ip);
                }
                while (tentativas.size > maxChaves) tentativas.delete(tentativas.keys().next().value);
            }
        };
        req.limparFalhasLogin = () => tentativas.delete(chave);
        return next();
    };
}

module.exports = { criarLimitadorLogin };
