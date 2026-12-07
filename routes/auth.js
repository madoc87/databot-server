const express = require('express');
const jwt = require('jsonwebtoken');
const { rateLimit } = require('express-rate-limit');
const { verificarSenha, textosIguais } = require('../config/auth');
const { exigirLogin } = require('../middleware/auth');

const criarRotasAuth = (config) => {
  const router = express.Router();

  // Limita tentativas de login por IP para dificultar força bruta
  const limiteLogin = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Muitas tentativas de login. Aguarde 15 minutos e tente novamente.' }
  });

  router.post('/login', limiteLogin, async (req, res) => {
    const { usuario, senha } = req.body || {};
    if (typeof usuario !== 'string' || typeof senha !== 'string' || !usuario || !senha || senha.length > 256) {
      return res.status(400).json({ error: 'Informe usuário e senha.' });
    }

    // Compara com todos os usuários em tempo constante e sempre verifica uma senha,
    // para o tempo de resposta não revelar se o usuário existe
    const nome = usuario.trim();
    let encontrado = null;
    config.usuarios.forEach((u) => {
      if (textosIguais(nome, u.nome)) encontrado = u;
    });
    const senhaOk = await verificarSenha(senha, (encontrado || config.usuarios[0]).hashSenha);
    if (!encontrado || !senhaOk) {
      return res.status(401).json({ error: 'Usuário ou senha incorretos.' });
    }

    const token = jwt.sign({ sub: encontrado.nome }, config.segredoDoUsuario(encontrado), {
      algorithm: 'HS256',
      expiresIn: config.duracaoSessao
    });
    const { exp } = jwt.decode(token);
    return res.json({
      token,
      usuario: encontrado.nome,
      admin: encontrado.nome === config.admin,
      expiraEm: exp * 1000
    });
  });

  // Confirma se o token ainda vale (usado ao abrir a aplicação)
  router.get('/sessao', exigirLogin(config), (req, res) => {
    res.json({ usuario: req.usuario, admin: req.admin });
  });

  return router;
};

module.exports = criarRotasAuth;
