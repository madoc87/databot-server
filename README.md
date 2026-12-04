# Databot Server (backend)

API do Databot em Node.js + Express com banco SQLite. É usada pelo frontend
[databot-app](https://github.com/madoc87/databot-app).

## Como rodar

```bash
npm install
npm start
```

A API sobe em `http://localhost:5008`.

| Variável   | Padrão                         | Descrição                                   |
| ---------- | ------------------------------ | ------------------------------------------- |
| `PORT`     | `5008`                         | Porta da API                                |
| `DB_PATH`  | `../database/databot.db`       | Arquivo do banco SQLite (relativo à pasta do projeto) |
| `NODE_ENV` | —                              | Reservado para a configuração de CORS       |

As tabelas e as colunas novas são criadas automaticamente ao iniciar, sem apagar dados existentes.

## Endpoints

### Vendas — `/api/vendas`

| Método | Rota             | Descrição |
| ------ | ---------------- | --------- |
| GET    | `/`              | Lista vendas. Filtros: `data`, `datas` (lista separada por vírgula), `de`, `ate`, `busca`. Sem `limit` retorna um array; com `limit`/`offset` retorna `{ items, total }`, mais recentes primeiro. |
| GET    | `/datas`         | Datas que possuem vendas, com a quantidade. |
| POST   | `/`              | Cria uma venda e retorna o registro salvo. |
| PUT    | `/:id`           | Atualiza apenas os campos enviados e retorna o registro salvo. |
| PATCH  | `/:id/etapa`     | Marca/desmarca uma etapa: `{ etapa: "lancado" \| "validado" \| "comprovante", valor: true/false, mensagem }`. Em `lancado`, `mensagem` é a opção escolhida no menu. |

O CPF é sempre gravado mascarado (`000.###.###-00`); CNPJ é gravado formatado. Documentos
com quantidade de dígitos diferente de 11 ou 14 são recusados.

### Configurações — `/api/configuracoes`

| Método | Rota                  | Descrição |
| ------ | --------------------- | --------- |
| GET    | `/`                   | Retorna as configurações (ex.: `opcoes_lancamento`). |
| PUT    | `/opcoes_lancamento`  | Salva a lista de opções: `{ valor: ["Lançado no sistema", ...] }`. |

### Campanhas — `/api/campanhas`

`GET /`, `GET /:id`, `POST /`, `PUT /:id`, `DELETE /:id`.

## Docker

```bash
docker build -t databot-server .
docker run -p 5008:5008 -v /caminho/database:/database databot-server
```

O banco fica em `/database/databot.db` dentro do container (ou no caminho de `DB_PATH`);
monte um volume para não perder os dados.
