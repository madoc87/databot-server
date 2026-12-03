const express = require('express');
const router = express.Router();
const db = require('../config/database');

// Somente chaves conhecidas podem ser gravadas
const CHAVES_PERMITIDAS = Object.keys(db.CONFIG_PADRAO);

const lerConfiguracoes = () => new Promise((resolve, reject) => {
  db.all('SELECT chave, valor FROM Configuracoes', [], (err, rows) => {
    if (err) return reject(err);
    const config = { ...db.CONFIG_PADRAO };
    rows.forEach(({ chave, valor }) => {
      try {
        config[chave] = JSON.parse(valor);
      } catch (e) {
        console.error(`Configuração ${chave} inválida no banco:`, e.message);
      }
    });
    resolve(config);
  });
});

// GET /api/configuracoes -> { opcoes_lancamento: [...] }
router.get('/', async (req, res) => {
  try {
    res.json(await lerConfiguracoes());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/configuracoes/:chave  body: { valor }
router.put('/:chave', (req, res) => {
  const { chave } = req.params;
  const { valor } = req.body || {};
  if (!CHAVES_PERMITIDAS.includes(chave)) {
    return res.status(400).json({ error: 'Configuração desconhecida.' });
  }

  let valorFinal = valor;
  if (chave === 'opcoes_lancamento') {
    if (!Array.isArray(valor)) return res.status(400).json({ error: 'Envie uma lista de opções.' });
    // Remove vazios e duplicados mantendo a ordem
    valorFinal = [...new Set(valor.map((v) => String(v || '').trim()).filter(Boolean))];
    if (!valorFinal.length) return res.status(400).json({ error: 'Mantenha ao menos uma opção.' });
  }

  db.run(
    `INSERT INTO Configuracoes (chave, valor, atualizado_em) VALUES (?, ?, ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em`,
    [chave, JSON.stringify(valorFinal), new Date().toISOString()],
    async (err) => {
      if (err) return res.status(500).json({ error: err.message });
      try {
        res.json(await lerConfiguracoes());
      } catch (e) {
        res.status(500).json({ error: e.message });
      }
    }
  );
});

module.exports = router;
