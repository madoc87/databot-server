# Databot Server (backend)

API do Databot em Node.js + Express com banco SQLite. É usada pelo frontend
[databot-app](https://github.com/madoc87/databot-app).

## Como rodar

Requer Node.js 20.17 ou mais novo.

```bash
npm install
cp .env.example .env      # preencha AUTH_USER, AUTH_PASSWORD_HASH e JWT_SECRET
npm start
```

A API sobe em `http://localhost:5008`. Em desenvolvimento, as variáveis são lidas do arquivo `.env`
(ignorado pelo git); em produção, cadastre-as no ambiente do servidor (ex.: Easypanel).

| Variável             | Padrão                                       | Descrição |
| -------------------- | -------------------------------------------- | --------- |
| `AUTH_USER`          | — (obrigatória)                              | Primeiro usuário (administrador) |
| `AUTH_PASSWORD_HASH` | — (obrigatória)                              | Hash da senha, gerado por `npm run gerar-senha` |
| `AUTH_USER_2` ... `AUTH_USER_10` | —                              | Usuários extras (opcional) |
| `AUTH_PASSWORD_HASH_2` ... `_10` | —                              | Hash da senha de cada usuário extra (`npm run gerar-senha -- 2`) |
| `JWT_SECRET`         | aleatório a cada início                      | Segredo que assina os logins (32+ caracteres). Sem ele, todos precisam entrar de novo quando a API reinicia |
| `SESSAO_HORAS`       | `12`                                         | Por quanto tempo o login vale |
| `CORS_ORIGIN`        | `https://databot.rd1.app,http://localhost:3008` | Endereços do frontend que podem chamar a API, separados por vírgula |
| `PORT`               | `5008`                                       | Porta da API |
| `DB_PATH`            | `../database/databot.db`                     | Arquivo do banco SQLite (relativo à pasta do projeto) |
| `TRUST_PROXY`        | `1`                                          | Quantos proxies existem na frente da API (usado para identificar o IP no limite de tentativas) |

As tabelas e as colunas novas são criadas automaticamente ao iniciar, sem apagar dados existentes.

## Login

Toda a API (exceto `POST /api/auth/login`) exige login. Se `AUTH_USER` ou `AUTH_PASSWORD_HASH`
não estiverem definidos, a API **não inicia**, para nunca ficar aberta por engano.

### Usuários

- Cada usuário vê e altera **só as próprias** vendas e campanhas, e tem a própria lista de opções
  na tela de Configurações.
- O primeiro usuário (`AUTH_USER`) é o **administrador**: na lista de campanhas e na visão de vendas
  agrupadas ele pode ligar "Ver de todos os usuários" para ver os dados de todos, com o nome do dono.
- Vendas e campanhas cadastradas antes da separação por usuário ficam com o administrador.
- O nome do usuário é gravado em cada venda e campanha: **não renomeie** um usuário que já tem dados,
  senão eles deixam de aparecer para ele. Para trocar a senha, gere um novo hash e mantenha o nome.
- Para remover o acesso de alguém, apague as duas variáveis dele e reinicie a API. Os dados continuam no
  banco e o administrador ainda os vê com "Ver de todos os usuários".

#### Adicionar um usuário

1. Gere o hash da senha com o número do usuário (2, 3, ...):

   ```bash
   npm run gerar-senha -- 2
   ```

2. Cadastre no Easypanel (ou no `.env`) `AUTH_USER_2=nome` e a linha `AUTH_PASSWORD_HASH_2=...` gerada.
3. Reinicie a API. O log mostra a lista de usuários ativos.

- A senha não fica em texto puro: só o hash (scrypt, com sal aleatório) vai para as variáveis.
- O login devolve um token (JWT) que vale por `SESSAO_HORAS` horas; o frontend o envia no cabeçalho
  `Authorization: Bearer <token>`.
- Após 10 tentativas erradas em 15 minutos, o IP fica bloqueado por 15 minutos.
- Trocar a senha de um usuário encerra as sessões abertas dele.

### Definir ou trocar a senha

```bash
npm run gerar-senha
```

O comando pede a senha (mínimo de 10 caracteres) sem mostrá-la e imprime a linha `AUTH_PASSWORD_HASH=...`
(ou `AUTH_PASSWORD_HASH_2=...` com `npm run gerar-senha -- 2`).
Copie essa linha para o `.env` ou para as variáveis de ambiente do Easypanel e reinicie a API.

Para gerar o `JWT_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

## Endpoints

### Login — `/api/auth`

| Método | Rota      | Descrição |
| ------ | --------- | --------- |
| POST   | `/login`  | `{ usuario, senha }` → `{ token, usuario, admin, expiraEm }`. |
| GET    | `/sessao` | Confirma se o token ainda vale: `{ usuario, admin }`. |

Nas listas de vendas e campanhas (`GET /api/vendas`, `GET /api/vendas/datas`, `GET /api/campanhas`),
o administrador pode enviar `?todos=1` para receber os dados de todos os usuários.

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
docker run -p 5008:5008 -v /caminho/database:/database \
  -e AUTH_USER=admin -e AUTH_PASSWORD_HASH=scrypt:... -e JWT_SECRET=... databot-server
```

O banco fica em `/database/databot.db` dentro do container (ou no caminho de `DB_PATH`);
monte um volume para não perder os dados.
