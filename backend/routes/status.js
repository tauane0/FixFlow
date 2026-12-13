const express = require('express');

const router = express.Router();

router.get('/status', (req, res) => {
    res.json({
        sistema: 'FixFlow',
        status: 'online',
        mensagem: 'API funcionando corretamente'
    });
});

module.exports = router;