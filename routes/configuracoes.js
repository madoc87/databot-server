const express = require('express');
const router = express.Router();
const db = require('../config/database');

// Somente chaves conhecidas podem ser gravadas
const CHAVES_PERMITIDAS = Object.keys(db.CONFIG_PADRAO);

// Cada usuário tem as próprias configurações, gravadas como "<chave>@<usuário>".
// Enquanto o usuário não salvar as dele, vale a configuração geral ("<chave>") ou o padrão.
const chaveDoUsuario = (chave, usuario) => `${chave}@${usuario}`;

const lerConfiguracoes = (usuario) => new Promise((resolve, reject) => {
  const chaves = CHAVES_PERMITIDAS.flatMap((c) => [c, chaveDoUsuario(c, usuario)]);
  db.all(
    `SELECT chave, valor FROM Configuracoes WHERE chave IN (${chaves.map(() => '?').join(',')})`,
    chaves,
    (err, rows) => {
      if (err) return reject(err);
      const valores = {};
      rows.forEach(({ chave, valor }) => {
        try {
          valores[chave] = JSON.parse(valor);
        } catch (e) {
          console.error(`Configuração ${chave} inválida no banco:`, e.message);
        }
      });
      const config = { ...db.CONFIG_PADRAO };
      CHAVES_PERMITIDAS.forEach((c) => {
        config[c] = valores[chaveDoUsuario(c, usuario)] ?? valores[c] ?? config[c];
      });
      resolve(config);
    }
  );
});

// GET /api/configuracoes -> { opcoes_lancamento: [...] }
router.get('/', async (req, res) => {
  try {
    res.json(await lerConfiguracoes(req.usuario));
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
    [chaveDoUsuario(chave, req.usuario), JSON.stringify(valorFinal), new Date().toISOString()],
    async (err) => {
      if (err) return res.status(500).json({ error: err.message });
      try {
        res.json(await lerConfiguracoes(req.usuario));
      } catch (e) {
        res.status(500).json({ error: e.message });
      }
    }
  );
});

module.exports = router;
