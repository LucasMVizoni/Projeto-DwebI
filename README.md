# GamerIndex BR

Rede social e catálogo de videogames em português. Usuários poderão
avaliar jogos, comentar, criar listas e participar de comunidades.
Os dados dos jogos (capas, títulos, descrições) vêm da API do IGDB.

Projeto da disciplina de Desenvolvimento Web I.

## Tecnologias

- Backend: Node.js + Express
- Frontend: HTML, CSS e JavaScript
- Banco de dados: a definir
- HTTPS: certificados locais com mkcert

## Como rodar

1. Instale as dependências: `npm install`
2. Gere os certificados:
   `mkcert -install` e, dentro de `certs/`, `mkcert -key-file certs/server-key.pem -cert-file certs/server-cert.pem localhost 127.0.0.1 ::1`
3. Crie o arquivo `.env` com `PORT`, `SSL_KEY` e `SSL_CERT`, veja `.env.example`
4. Instale o Banco: `npm install pg` e inicie com `docker compose up -d`
5. Inicie: `npm run dev`
6. Acesse `https://localhost:3000`

## Status

- [x] Servidor Express com HTTPS
- [x] Frontend base (tema claro/escuro)
- [x] Banco de dados
- [ ] Autenticação
- [ ] API REST
- [ ] Integração com IGDB
- [ ] Docker
- [ ] Testes
- [ ] Deploy