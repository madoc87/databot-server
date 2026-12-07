const jwt = require('jsonwebtoken');

// Exige um token válido no cabeçalho "Authorization: Bearer <token>".
// Preenche req.usuario (nome) e req.admin (true para o primeiro usuário configurado).
const exigirLogin = (config) => (req, res, next) => {
  const [tipo, token] = (req.headers.authorization || '').split(' ');
  if (tipo !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Faça login para continuar.' });
  }
  try {
    // O token é assinado com um segredo próprio de cada usuário: primeiro descobre de quem é
    // (sem confiar no conteúdo) e depois verifica a assinatura com o segredo desse usuário.
    const nome = jwt.decode(token)?.sub;
    const usuario = typeof nome === 'string' ? config.buscarUsuario(nome) : null;
    if (!usuario) throw new Error('usuário inexistente');
    jwt.verify(token, config.segredoDoUsuario(usuario), { algorithms: ['HS256'] });
    req.usuario = usuario.nome;
    req.admin = usuario.nome === config.admin;
    return next();
  } catch {
    return res.status(401).json({ error: 'Sua sessão expirou. Faça login novamente.' });
  }
};

// O administrador pode pedir os dados de todos os usuários com ?todos=1
const verTodos = (req) => req.admin && req.query.todos === '1';

module.exports = { exigirLogin, verTodos };
