const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { verTodos } = require('../middleware/auth');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const COLUNAS = `
  id, data_venda, status, cliente, telefone, dia, periodo, pagamento,
  endereco AS end, cpf, email, observacao, riscado, mensagem, lancado_em,
  antecipado, pagamento_validado, validado_em, comprovante_anexado, comprovante_em,
  pa, sem_email, criado_em, usuario
`;

const all = (sql, params = []) => new Promise((resolve, reject) =>
  db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows))));
const get = (sql, params = []) => new Promise((resolve, reject) =>
  db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row))));
const run = (sql, params = []) => new Promise((resolve, reject) =>
  db.run(sql, params, function (err) { return err ? reject(err) : resolve(this); }));

// Busca uma venda que o usuário pode acessar (o administrador acessa todas)
const buscarPorId = (id, req) => (req.admin
  ? get(`SELECT ${COLUNAS} FROM Vendas WHERE id = ?`, [id])
  : get(`SELECT ${COLUNAS} FROM Vendas WHERE id = ? AND usuario = ?`, [id, req.usuario]));

const DATA_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const CPF_MASCARADO = /^\d{3}\.#{3}\.#{3}-\d{2}$/;

/**
 * Mascara o documento para não armazenar o CPF completo.
 * CPF (11 dígitos)  -> 000.###.###-00
 * CNPJ (14 dígitos) -> 00.000.000/0000-00 (formatado)
 * Retorna null se a quantidade de dígitos não for de um CPF/CNPJ completo.
 */
const mascararDocumento = (valor) => {
  const texto = String(valor || '').trim();
  if (CPF_MASCARADO.test(texto)) return texto; // já mascarado (edição)
  const d = texto.replace(/\D/g, '');
  if (d.length === 11) return `${d.slice(0, 3)}.###.###-${d.slice(9)}`;
  if (d.length === 14) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
  return null;
};

const bool = (v) => (v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0);

// Campos que podem ser gravados via POST/PUT (as etapas usam a rota PATCH /:id/etapa)
const CAMPOS_EDITAVEIS = [
  'data_venda', 'status', 'cliente', 'telefone', 'dia', 'periodo', 'pagamento',
  'end', 'cpf', 'email', 'observacao', 'antecipado', 'pa', 'sem_email',
  // Mantidos por compatibilidade com versões antigas do frontend
  'riscado', 'mensagem'
];

// Normaliza e valida o corpo da requisição. Retorna { dados } ou { erro }.
const prepararDados = (body, { parcial }) => {
  const dados = {};
  for (const campo of CAMPOS_EDITAVEIS) {
    if (body[campo] !== undefined) dados[campo] = body[campo];
  }

  if (dados.data_venda !== undefined && !DATA_REGEX.test(dados.data_venda || '')) {
    return { erro: 'data_venda inválida (use AAAA-MM-DD).' };
  }
  if (dados.cpf !== undefined) {
    const mascarado = mascararDocumento(dados.cpf);
    if (!mascarado) return { erro: 'CPF/CNPJ incompleto: informe 11 dígitos (CPF) ou 14 dígitos (CNPJ).' };
    dados.cpf = mascarado;
  }
  if (dados.antecipado !== undefined) dados.antecipado = bool(dados.antecipado);
  if (dados.sem_email !== undefined) dados.sem_email = bool(dados.sem_email);
  if (dados.riscado !== undefined) dados.riscado = bool(dados.riscado);
  if (dados.sem_email === 1) dados.email = '';
  if (dados.email !== undefined && dados.email === null) dados.email = '';
  if (dados.observacao !== undefined) dados.observacao = dados.observacao || null;
  if (dados.pa !== undefined) dados.pa = String(dados.pa || '').trim() || null;

  if (!parcial) {
    const obrigatorios = ['data_venda', 'status', 'cliente', 'telefone', 'dia', 'periodo', 'pagamento', 'end', 'cpf'];
    const faltando = obrigatorios.filter((c) => !dados[c] && dados[c] !== 0);
    if (faltando.length) return { erro: `Campos obrigatórios ausentes: ${faltando.join(', ')}` };
    if (!dados.sem_email && !dados.email) return { erro: 'Informe o e-mail ou marque "Cliente sem e-mail".' };
  }

  // "end" no frontend é a coluna "endereco" no banco
  if (dados.end !== undefined) {
    dados.endereco = dados.end;
    delete dados.end;
  }
  return { dados };
};

// Monta o WHERE a partir dos filtros: data, datas (lista separada por vírgula), de, ate, busca.
// Sempre limita às vendas do usuário logado, exceto para o administrador com ?todos=1.
const montarFiltros = (req) => {
  const where = [];
  const params = [];
  const { data, datas, de, ate, busca } = req.query;

  if (!verTodos(req)) {
    where.push('usuario = ?');
    params.push(req.usuario);
  }

  if (data) {
    where.push('data_venda = ?');
    params.push(data);
  }
  if (datas) {
    const lista = String(datas).split(',').map((d) => d.trim()).filter((d) => DATA_REGEX.test(d));
    if (lista.length) {
      where.push(`data_venda IN (${lista.map(() => '?').join(',')})`);
      params.push(...lista);
    }
  }
  if (de && DATA_REGEX.test(de)) {
    where.push('data_venda >= ?');
    params.push(de);
  }
  if (ate && DATA_REGEX.test(ate)) {
    where.push('data_venda <= ?');
    params.push(ate);
  }
  if (busca && String(busca).trim()) {
    const termo = `%${String(busca).trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const campos = ['cliente', 'telefone', 'cpf', 'email', 'endereco', 'observacao', 'pa', 'status', 'pagamento', 'mensagem', 'dia'];
    where.push(`(${campos.map((c) => `${c} LIKE ? ESCAPE '\\'`).join(' OR ')})`);
    params.push(...campos.map(() => termo));
  }

  return { where: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
};

const responderErro = (res, err, status = 500) => {
  console.error(err);
  res.status(status).json({ error: err.message || String(err) });
};

// ---------------------------------------------------------------------------
// Rotas
// ---------------------------------------------------------------------------

/**
 * GET /api/vendas
 * - Sem "limit": retorna um array (compatível com a versão anterior).
 *   Com "data", ordena do primeiro ao último cadastro do dia.
 * - Com "limit" (e "offset"): retorna { items, total } paginado, mais recentes primeiro.
 * Filtros aceitos: data, datas, de, ate, busca.
 */
router.get('/', async (req, res) => {
  try {
    const { where, params } = montarFiltros(req);

    if (req.query.limit === undefined) {
      const ordem = req.query.data ? 'ORDER BY id' : 'ORDER BY data_venda DESC, id DESC';
      const rows = await all(`SELECT ${COLUNAS} FROM Vendas ${where} ${ordem}`, params);
      return res.json(rows);
    }

    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 30, 1), 500);
    const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
    const [{ total }, items] = await Promise.all([
      get(`SELECT COUNT(*) AS total FROM Vendas ${where}`, params),
      all(`SELECT ${COLUNAS} FROM Vendas ${where} ORDER BY data_venda DESC, id DESC LIMIT ? OFFSET ?`,
        [...params, limit, offset])
    ]);
    res.json({ items, total, limit, offset });
  } catch (err) {
    responderErro(res, err);
  }
});

// GET /api/vendas/datas -> datas que possuem vendas, com a quantidade (mais recentes primeiro)
router.get('/datas', async (req, res) => {
  try {
    const todos = verTodos(req);
    const rows = await all(
      `SELECT data_venda, COUNT(*) AS total FROM Vendas ${todos ? '' : 'WHERE usuario = ?'}
       GROUP BY data_venda ORDER BY data_venda DESC`,
      todos ? [] : [req.usuario]
    );
    res.json(rows);
  } catch (err) {
    responderErro(res, err);
  }
});

// POST /api/vendas -> cria uma venda e retorna o registro completo
router.post('/', async (req, res) => {
  const { dados, erro } = prepararDados(req.body, { parcial: false });
  if (erro) return res.status(400).json({ error: erro });

  try {
    dados.riscado = dados.riscado || 0;
    dados.mensagem = dados.riscado ? dados.mensagem || null : null;
    dados.email = dados.email || '';
    dados.criado_em = new Date().toISOString();
    dados.usuario = req.usuario;

    const colunas = Object.keys(dados);
    const result = await run(
      `INSERT INTO Vendas (${colunas.join(', ')}) VALUES (${colunas.map(() => '?').join(', ')})`,
      colunas.map((c) => dados[c])
    );
    const venda = await buscarPorId(result.lastID, req);
    res.status(201).json(venda);
  } catch (err) {
    responderErro(res, err);
  }
});

// PUT /api/vendas/:id -> atualiza SOMENTE os campos enviados e retorna o registro completo
router.put('/:id', async (req, res) => {
  const { id } = req.params;
  const { dados, erro } = prepararDados(req.body, { parcial: true });
  if (erro) return res.status(400).json({ error: erro });

  try {
    const atual = await buscarPorId(id, req);
    if (!atual) return res.status(404).json({ error: 'Venda não encontrada.' });

    // Compatibilidade: frontend antigo marcava/desmarcava via PUT com riscado/mensagem
    if (dados.riscado !== undefined) {
      dados.mensagem = dados.riscado ? dados.mensagem || atual.mensagem : null;
      dados.lancado_em = dados.riscado ? atual.lancado_em || new Date().toISOString() : null;
    } else {
      delete dados.mensagem;
    }

    const colunas = Object.keys(dados);
    if (colunas.length) {
      await run(
        `UPDATE Vendas SET ${colunas.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`,
        [...colunas.map((c) => dados[c]), id]
      );
    }
    res.json(await buscarPorId(id, req));
  } catch (err) {
    responderErro(res, err);
  }
});

/**
 * PATCH /api/vendas/:id/etapa
 * body: { etapa: 'lancado' | 'validado' | 'comprovante', valor: boolean, mensagem?: string }
 * Atualiza apenas a etapa informada, sem tocar nos demais dados da venda.
 * Em "lancado", a mensagem (opção escolhida) fica gravada até a venda ser desmarcada.
 */
const ETAPAS = {
  lancado: { flag: 'riscado', data: 'lancado_em' },
  validado: { flag: 'pagamento_validado', data: 'validado_em' },
  comprovante: { flag: 'comprovante_anexado', data: 'comprovante_em' }
};

router.patch('/:id/etapa', async (req, res) => {
  const { id } = req.params;
  const { etapa, valor, mensagem } = req.body || {};
  const def = ETAPAS[etapa];
  if (!def) return res.status(400).json({ error: 'Etapa inválida.' });

  try {
    const atual = await buscarPorId(id, req);
    if (!atual) return res.status(404).json({ error: 'Venda não encontrada.' });

    const marcado = bool(valor);
    const sets = [`${def.flag} = ?`, `${def.data} = ?`];
    const params = [marcado, marcado ? new Date().toISOString() : null];

    if (etapa === 'lancado') {
      if (marcado && !String(mensagem || '').trim()) {
        return res.status(400).json({ error: 'Selecione uma opção de lançamento.' });
      }
      sets.push('mensagem = ?');
      params.push(marcado ? String(mensagem).trim() : null);
    }

    await run(`UPDATE Vendas SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
    res.json(await buscarPorId(id, req));
  } catch (err) {
    responderErro(res, err);
  }
});

module.exports = router;
module.exports.mascararDocumento = mascararDocumento;
