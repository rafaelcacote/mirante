# Mirante Ingressos

Site de venda de ingressos do **Mirante Edileusa Lóz**, em Boa Vista. O visitante consulta eventos, escolhe setor, compra o ingresso, acompanha a conta e os ingressos já emitidos. Operadores entram em uma área separada para check-in.

O projeto tem duas partes que rodam juntas:

- **Frontend** (raiz do repositório): Vue 3, Vite, Vue Router, PrimeVue e Tailwind CSS.
- **Backend** (`backend/`): Laravel 12. Faz de intermediário entre o site e a API BuySystem (catálogo, clientes, checkout e check-in) e também busca as notícias da Prefeitura de Boa Vista.

Em desenvolvimento, o Vite sobe na porta `5173` e encaminha tudo que começa com `/api` para o Laravel em `http://127.0.0.1:8000`.

## O que o site cobre

- Página inicial com eventos em destaque
- Detalhe do evento, escolha de setor e compra
- Checkout e confirmação da compra
- Login, conta do cliente e meus ingressos
- Página sobre o Mirante
- Login do operador, painel e check-in

## Requisitos

- [Node.js](https://nodejs.org/) 20 ou superior
- [npm](https://www.npmjs.com/)
- [PHP](https://www.php.net/) 8.2 ou superior, com as extensões usadas pelo Laravel (`mbstring`, `openssl`, `pdo`, `tokenizer`, `xml`, `curl`)
- [Composer](https://getcomposer.org/)
- SQLite (já vem no `.env` de exemplo). MySQL também funciona, se você ajustar o banco no `.env`

## Instalação

### 1. Clonar o repositório

```bash
git clone https://github.com/rafaelcacote/mirante.git
cd mirante
```

### 2. Instalar o frontend

Na raiz do projeto:

```bash
npm install
```

Não é obrigatório criar um `.env` na raiz para desenvolver. Sem ele, o site usa `/api` e o Vite encaminha essas chamadas para o Laravel.

### 3. Instalar o backend

```bash
cd backend
composer install
cp .env.example .env
php artisan key:generate
touch database/database.sqlite
php artisan migrate
```

O `composer setup` do Laravel faz essa sequência de uma vez (`composer install`, cópia do `.env`, chave, migrate e build dos assets do próprio Laravel). Se preferir o atalho:

```bash
cd backend
composer setup
```

### 4. Configurar a API BuySystem

Abra `backend/.env` e preencha as variáveis do BuySystem. Sem o token da unidade, catálogo, login e checkout não respondem.

```env
BUYSYSTEM_BASE_URL=https://api.miranteedileusaloz.com.br/v2
BUYSYSTEM_UNIT_TOKEN=
BUYSYSTEM_TOKEN_TYPE=site
BUYSYSTEM_PDV_ID=1
BUYSYSTEM_INIT_USER_ID=1
BUYSYSTEM_INIT_MINUTES=120
```

`BUYSYSTEM_UNIT_TOKEN` é o token unitário fornecido pelo administrador da API. Não commite o `.env`.

Para validar o fluxo de token (gerar o bootstrap e ativar) e atualizar a configuração de init no `.env`:

```bash
cd backend
php artisan buysystem:refresh-unit-token
```

As notícias da prefeitura já apontam para o endereço público. Só altere se o endpoint mudar:

```env
BOAVISTA_NOTICIAS_URL=https://boavista.rr.gov.br/api/noticias
```

### 5. Subir os dois servidores

Em um terminal, o Laravel:

```bash
cd backend
php artisan serve
```

Em outro, o site:

```bash
npm run dev
```

Abra [http://localhost:5173](http://localhost:5173). A API fica em [http://127.0.0.1:8000](http://127.0.0.1:8000).

## Scripts úteis

Na raiz:

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Sobe o Vite em modo de desenvolvimento |
| `npm run build` | Gera a pasta `dist/` |
| `npm run build:deploy` | Gera o build e copia `index.html` e `assets/` para `backend/public` |
| `npm run preview` | Serve o build localmente |

No `backend/`:

| Comando | O que faz |
| --- | --- |
| `php artisan serve` | Sobe a API em `http://127.0.0.1:8000` |
| `composer dev` | Sobe servidor, fila, logs e Vite do Laravel juntos |
| `php artisan test` | Roda os testes do Laravel |
| `php artisan buysystem:refresh-unit-token` | Valida o fluxo de token do BuySystem |

## Build para publicar

O deploy junta o site estático dentro do `public` do Laravel, sem substituir o `index.php`:

```bash
npm run build:deploy
```

Isso copia `dist/index.html`, `dist/assets/` e o favicon para `backend/public`. O Laravel continua servindo `/api`; o restante das rotas do site cai no `index.html` do Vue.

## Estrutura

```
.
├── src/                  # Páginas, componentes e cliente HTTP do Vue
│   ├── pages/            # Home, evento, checkout, conta, operador
│   ├── components/
│   ├── router/
│   └── api/              # Chamadas para o Laravel
├── backend/              # API Laravel (proxy BuySystem e notícias)
│   ├── app/Http/Controllers/
│   ├── routes/api.php
│   └── public/           # Destino do build do site
├── scripts/              # Cópia do SPA para o backend
└── ticket-sales-site/    # Protótipo antigo em React; o site em uso é o Vue da raiz
```
