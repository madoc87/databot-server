const fs = require('fs');
const path = require('path');

// Em desenvolvimento, lê as variáveis do arquivo .env (em produção elas vêm do ambiente)
const arquivoEnv = path.join(__dirname, '.env');
if (fs.existsSync(arquivoEnv)) process.loadEnvFile(arquivoEnv);

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { carregarConfigAuth } = require('./config/auth');
const { exigirLogin } = require('./middleware/auth');

const PORT = process.env.PORT || 5008;

// Sem usuário e senha configurados a API não sobe, para nunca ficar aberta por engano
const configAuth = carregarConfigAuth();
if (configAuth.erros) {
  console.error('[auth] Login não configurado:');
  configAuth.erros.forEach((e) => console.error(`  - ${e}`));
  console.error('Veja o README (seção "Login") para configurar.');
  process.exit(1);
}

// Registros antigos, sem dono, ficam com o administrador (primeiro usuário)
require('./config/database').atribuirDonoPadrao(configAuth.admin);

const app = express();

// A API roda atrás do proxy do Easypanel: usa o IP real do cliente no limite de tentativas de login
app.set('trust proxy', Number(process.env.TRUST_PROXY ?? 1));
app.disable('x-powered-by');
app.use(helmet());

// Somente os endereços do frontend podem chamar a API pelo navegador
const origens = (process.env.CORS_ORIGIN || 'https://databot.rd1.app,http://localhost:3008')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);
app.use(cors({ origin: origens, optionsSuccessStatus: 200 }));

app.use(express.json({ limit: '200kb' }));

// Rotas abertas
app.get('/', (req, res) => {
  res.send('API do DataBot está funcionando! 🚀');
});
app.use('/api/auth', require('./routes/auth')(configAuth));

// Daqui para baixo, tudo exige login
app.use('/api', exigirLogin(configAuth));
app.use('/api/campanhas', require('./routes/campanhas'));
app.use('/api/vendas', require('./routes/vendas'));
app.use('/api/configuracoes', require('./routes/configuracoes'));

// Erros não tratados (ex.: JSON inválido no corpo) sem expor detalhes internos
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Erro interno do servidor.' : 'Requisição inválida.' });
});

app.listen(PORT, () => {
  console.log(`Servidor rodando em http://localhost:${PORT}`);
  const nomes = configAuth.usuarios.map((u) => u.nome).join(', ');
  console.log(`[auth] Usuários: ${nomes} (administrador: ${configAuth.admin}). Origens permitidas: ${origens.join(', ')}`);
});
