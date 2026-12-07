const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

// Caminho do banco pode ser sobrescrito pela variável DB_PATH
const dbPath = process.env.DB_PATH || path.resolve(__dirname, '../../database/databot.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Erro ao conectar ao banco SQLite:', err.message);
  } else {
    console.log(`Conectado ao banco de dados SQLite (${dbPath}).`);
  }
});

// Espera até 5s quando o banco estiver ocupado, em vez de falhar com SQLITE_BUSY
db.configure('busyTimeout', 5000);

// Opções padrão do menu "Marcar venda como lançada" (editáveis na tela de Configurações)
const CONFIG_PADRAO = {
  opcoes_lancamento: [
    'Lançado no sistema',
    'Env para Jessica',
    'Env para Bruna',
    'Env para Ana',
    'Env para outro'
  ]
};

// Adiciona uma coluna somente se ela ainda não existir
const adicionarColuna = (tabela, coluna, definicao) => {
  db.run(`ALTER TABLE ${tabela} ADD COLUMN ${coluna} ${definicao}`, (err) => {
    if (err && !err.message.includes('duplicate column')) {
      console.error(`Erro ao adicionar coluna ${coluna}:`, err.message);
    }
  });
};

db.serialize(() => {
  // WAL permite leituras enquanto há escrita, evitando travamentos
  db.run('PRAGMA journal_mode = WAL');

  db.run(`CREATE TABLE IF NOT EXISTS Campanhas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL,
    custo_por_cliente REAL,
    data_inicio TEXT,
    numero_clientes INTEGER,
    numero_telefones INTEGER,
    vendido_manual INTEGER,
    vendido_ia INTEGER,
    trocar_depois INTEGER,
    confirmar INTEGER,
    outros INTEGER
  )`, (err) => {
    if (err) console.error('Erro criando Campanhas:', err.message);
  });

  db.run(`CREATE TABLE IF NOT EXISTS Vendas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    data_venda TEXT NOT NULL,
    status TEXT NOT NULL,
    cliente TEXT NOT NULL,
    telefone TEXT NOT NULL,
    dia TEXT NOT NULL,
    periodo TEXT NOT NULL,
    pagamento TEXT NOT NULL,
    endereco TEXT NOT NULL,
    cpf TEXT NOT NULL,
    email TEXT NOT NULL,
    observacao TEXT
  )`, (err) => {
    if (err) console.error('Erro criando Vendas:', err.message);
  });

  // Etapa 1: lançamento no sistema (riscado + mensagem com quem/como foi lançado)
  adicionarColuna('Vendas', 'riscado', 'INTEGER DEFAULT 0');
  adicionarColuna('Vendas', 'mensagem', 'TEXT');
  adicionarColuna('Vendas', 'lancado_em', 'TEXT');
  // Pagamento antecipado e suas etapas extras
  adicionarColuna('Vendas', 'antecipado', 'INTEGER DEFAULT 0');
  adicionarColuna('Vendas', 'pagamento_validado', 'INTEGER DEFAULT 0');
  adicionarColuna('Vendas', 'validado_em', 'TEXT');
  adicionarColuna('Vendas', 'comprovante_anexado', 'INTEGER DEFAULT 0');
  adicionarColuna('Vendas', 'comprovante_em', 'TEXT');
  // Outros campos
  adicionarColuna('Vendas', 'pa', 'TEXT');
  adicionarColuna('Vendas', 'sem_email', 'INTEGER DEFAULT 0');
  adicionarColuna('Vendas', 'criado_em', 'TEXT');

  // Dono de cada registro (cada usuário vê só o que cadastrou)
  adicionarColuna('Vendas', 'usuario', 'TEXT');
  adicionarColuna('Campanhas', 'usuario', 'TEXT');

  db.run('CREATE INDEX IF NOT EXISTS idx_vendas_data ON Vendas (data_venda)');
  db.run('CREATE INDEX IF NOT EXISTS idx_vendas_usuario_data ON Vendas (usuario, data_venda)');
  db.run('CREATE INDEX IF NOT EXISTS idx_campanhas_usuario ON Campanhas (usuario)');

  db.run(`CREATE TABLE IF NOT EXISTS Configuracoes (
    chave TEXT PRIMARY KEY,
    valor TEXT NOT NULL,
    atualizado_em TEXT
  )`, (err) => {
    if (err) console.error('Erro criando Configuracoes:', err.message);
  });

  Object.entries(CONFIG_PADRAO).forEach(([chave, valor]) => {
    db.run(
      'INSERT OR IGNORE INTO Configuracoes (chave, valor, atualizado_em) VALUES (?, ?, ?)',
      [chave, JSON.stringify(valor), new Date().toISOString()]
    );
  });
});

db.CONFIG_PADRAO = CONFIG_PADRAO;

// Registros sem dono (criados antes do login por usuário) passam a ser do administrador.
db.atribuirDonoPadrao = (usuario) => {
  db.serialize(() => {
    ['Vendas', 'Campanhas'].forEach((tabela) => {
      db.run(`UPDATE ${tabela} SET usuario = ? WHERE usuario IS NULL OR usuario = ''`, [usuario], function (err) {
        if (err) console.error(`Erro ao definir o dono dos registros de ${tabela}:`, err.message);
        else if (this.changes) console.log(`[auth] ${this.changes} registro(s) de ${tabela} atribuídos a "${usuario}".`);
      });
    });
  });
};

module.exports = db;
