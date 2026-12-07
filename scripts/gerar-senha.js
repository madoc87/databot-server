// Gera o valor de AUTH_PASSWORD_HASH a partir de uma senha.
// Uso: npm run gerar-senha          senha do primeiro usuário (AUTH_PASSWORD_HASH)
//      npm run gerar-senha -- 2     senha do usuário 2 (AUTH_PASSWORD_HASH_2), e assim por diante
// A senha é pedida sem aparecer na tela.
const readline = require('readline');
const { gerarHash } = require('../config/auth');

const perguntarOculto = (pergunta) =>
  new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (texto) => {
      // Mostra só a pergunta; o que é digitado não aparece
      if (texto.includes(pergunta)) process.stdout.write(texto);
    };
    rl.question(pergunta, (resposta) => {
      rl.close();
      process.stdout.write('\n');
      resolve(resposta);
    });
  });

const lerSenhaDaEntrada = () =>
  new Promise((resolve) => {
    let dados = '';
    process.stdin.on('data', (c) => { dados += c; });
    process.stdin.on('end', () => resolve(dados.replace(/\r?\n$/, '')));
  });

(async () => {
  const numero = Number(process.argv[2] || 1);
  if (!Number.isInteger(numero) || numero < 1 || numero > 10) {
    console.error('Informe o número do usuário entre 1 e 10. Ex.: npm run gerar-senha -- 2');
    process.exit(1);
  }
  const sufixo = numero === 1 ? '' : `_${numero}`;
  let senha;
  if (process.stdin.isTTY) {
    senha = await perguntarOculto('Nova senha: ');
    const confirmacao = await perguntarOculto('Repita a senha: ');
    if (senha !== confirmacao) {
      console.error('As senhas não conferem.');
      process.exit(1);
    }
  } else {
    senha = await lerSenhaDaEntrada();
  }

  if (!senha || senha.length < 10) {
    console.error('Use uma senha com pelo menos 10 caracteres.');
    process.exit(1);
  }

  console.log('\nCopie a linha abaixo para as variáveis de ambiente da API:\n');
  console.log(`AUTH_PASSWORD_HASH${sufixo}=${gerarHash(senha)}`);
})();
