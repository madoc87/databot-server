// Configuração do login da aplicação.
//
// O usuário e a senha ficam em variáveis de ambiente. A senha nunca é gravada em texto puro:
// AUTH_PASSWORD_HASH guarda um hash scrypt gerado por `npm run gerar-senha`.
const crypto = require('crypto');

// Parâmetros do scrypt (custo ~50-100 ms por tentativa, o que também atrasa ataques de força bruta)
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const TAMANHO_HASH = 64;

// Formato: scrypt:<sal em hex>:<hash em hex> (sem "$", que dá problema em arquivos .env e no Docker)
const gerarHash = (senha) => {
  const sal = crypto.randomBytes(16);
  const hash = crypto.scryptSync(senha, sal, TAMANHO_HASH, SCRYPT);
  return `scrypt:${sal.toString('hex')}:${hash.toString('hex')}`;
};

const lerHash = (valor) => {
  const partes = String(valor || '').trim().split(':');
  if (partes.length !== 3 || partes[0] !== 'scrypt') return null;
  const sal = Buffer.from(partes[1], 'hex');
  const hash = Buffer.from(partes[2], 'hex');
  if (sal.length < 16 || hash.length !== TAMANHO_HASH) return null;
  return { sal, hash };
};

const verificarSenha = (senha, hashSalvo) =>
  new Promise((resolve) => {
    crypto.scrypt(String(senha), hashSalvo.sal, TAMANHO_HASH, SCRYPT, (err, calculado) => {
      resolve(!err && crypto.timingSafeEqual(calculado, hashSalvo.hash));
    });
  });

// Compara textos em tempo constante (evita descobrir o usuário pelo tempo de resposta)
const textosIguais = (a, b) => {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
};

// Quantos usuários extras são lidos (AUTH_USER_2 ... AUTH_USER_10)
const MAX_USUARIOS = 10;

// Lê e valida as variáveis. Se algo estiver faltando, a API não sobe (falha fechada).
// O primeiro usuário (AUTH_USER / AUTH_PASSWORD_HASH) é o administrador: pode ver os dados de todos.
// Usuários extras: AUTH_USER_2 / AUTH_PASSWORD_HASH_2, AUTH_USER_3 / AUTH_PASSWORD_HASH_3...
const carregarConfigAuth = () => {
  const erros = [];
  const usuarios = [];

  for (let i = 1; i <= MAX_USUARIOS; i++) {
    const sufixo = i === 1 ? '' : `_${i}`;
    const nome = (process.env[`AUTH_USER${sufixo}`] || '').trim();
    const hashTexto = (process.env[`AUTH_PASSWORD_HASH${sufixo}`] || '').trim();
    if (!nome && !hashTexto) {
      if (i === 1) erros.push('AUTH_USER não definido.', 'AUTH_PASSWORD_HASH não definido. Gere com: npm run gerar-senha');
      continue;
    }
    const hashSenha = lerHash(hashTexto);
    if (!nome) erros.push(`AUTH_USER${sufixo} não definido (existe AUTH_PASSWORD_HASH${sufixo}).`);
    if (!hashSenha) erros.push(`AUTH_PASSWORD_HASH${sufixo} ausente ou inválido. Gere com: npm run gerar-senha`);
    if (nome && !/^[\w.@-]{2,40}$/.test(nome)) {
      erros.push(`AUTH_USER${sufixo} inválido: use de 2 a 40 letras, números, ponto, hífen, _ ou @.`);
    }
    if (nome && usuarios.some((u) => u.nome.toLowerCase() === nome.toLowerCase())) {
      erros.push(`Usuário "${nome}" repetido.`);
    }
    if (nome && hashSenha) usuarios.push({ nome, hashSenha, hashTexto });
  }

  let segredo = (process.env.JWT_SECRET || '').trim();
  if (segredo && segredo.length < 32) erros.push('JWT_SECRET deve ter ao menos 32 caracteres.');

  if (erros.length) return { erros };

  if (!segredo) {
    // Sem JWT_SECRET, usa um segredo aleatório: funciona, mas todos precisam entrar de novo
    // sempre que a API reiniciar.
    segredo = crypto.randomBytes(48).toString('hex');
    console.warn('[auth] JWT_SECRET não definido: usando um segredo temporário (logins expiram ao reiniciar).');
  }

  const horas = Number(process.env.SESSAO_HORAS) || 12;
  const buscarUsuario = (nome) => usuarios.find((u) => u.nome === nome);

  return {
    usuarios,
    admin: usuarios[0].nome,
    buscarUsuario,
    // O hash da senha do usuário entra no segredo: trocar a senha encerra as sessões abertas dele
    segredoDoUsuario: (usuario) => `${segredo}:${usuario.hashTexto}`,
    duracaoSessao: `${horas}h`
  };
};

module.exports = { gerarHash, verificarSenha, textosIguais, carregarConfigAuth };
