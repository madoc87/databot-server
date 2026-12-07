const db = require('../config/database');
const { verTodos } = require('../middleware/auth');

// Campos gravados pelo formulário de campanha
const CAMPOS = [
  'nome', 'custo_por_cliente', 'data_inicio', 'numero_clientes', 'numero_telefones',
  'vendido_manual', 'vendido_ia', 'trocar_depois', 'confirmar', 'outros'
];

// Filtro de acesso por id: cada usuário só acessa as próprias campanhas; o administrador acessa todas
const filtroPorId = (req) => (req.admin
  ? { sql: 'id = ?', params: [req.params.id] }
  : { sql: 'id = ? AND usuario = ?', params: [req.params.id, req.usuario] });

// Lista as campanhas do usuário (o administrador vê todas com ?todos=1)
const listarCampanhas = (req, res) => {
  const todos = verTodos(req);
  const sql = `SELECT * FROM Campanhas ${todos ? '' : 'WHERE usuario = ?'} ORDER BY id`;
  db.all(sql, todos ? [] : [req.usuario], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
};

// Cria uma campanha para o usuário logado
const criarCampanha = (req, res) => {
  const padrao = { vendido_manual: 0, vendido_ia: 0, trocar_depois: 0, confirmar: 0, outros: 0 };
  const dados = { ...padrao };
  CAMPOS.forEach((c) => {
    if (req.body?.[c] !== undefined) dados[c] = req.body[c];
  });

  const colunas = [...CAMPOS, 'usuario'];
  const sql = `INSERT INTO Campanhas (${colunas.join(', ')}) VALUES (${colunas.map(() => '?').join(', ')})`;
  db.run(sql, [...CAMPOS.map((c) => dados[c] ?? null), req.usuario], function (err) {
    if (err) {
      console.error('Erro ao criar campanha:', err);
      return res.status(500).json({ error: err.message });
    }
    res.json({ id: this.lastID });
  });
};

// Busca uma campanha pelo id
const buscarCampanhaPorId = (req, res) => {
  const filtro = filtroPorId(req);
  db.get(`SELECT * FROM Campanhas WHERE ${filtro.sql}`, filtro.params, (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!row) return res.status(404).json({ error: 'Campanha não encontrada.' });
    res.json(row);
  });
};

// Atualiza uma campanha
const atualizarCampanha = (req, res) => {
  const filtro = filtroPorId(req);
  const sql = `UPDATE Campanhas SET ${CAMPOS.map((c) => `${c} = ?`).join(', ')} WHERE ${filtro.sql}`;
  db.run(sql, [...CAMPOS.map((c) => req.body?.[c] ?? null), ...filtro.params], function (err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Campanha não encontrada.' });
    res.json({ updatedID: req.params.id });
  });
};

// Apaga uma campanha
const apagarCampanha = (req, res) => {
  const filtro = filtroPorId(req);
  db.run(`DELETE FROM Campanhas WHERE ${filtro.sql}`, filtro.params, function (err) {
    if (err) {
      console.error('Erro ao apagar campanha:', err);
      return res.status(500).json({ error: err.message });
    }
    if (this.changes === 0) {
      return res.status(404).json({ error: 'Campanha não encontrada ou já apagada' });
    }
    res.json({ deletedID: req.params.id });
  });
};

module.exports = {
  listarCampanhas,
  criarCampanha,
  buscarCampanhaPorId,
  atualizarCampanha,
  apagarCampanha,
};
