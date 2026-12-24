# Ficha & Mesa

## Client ID (uma vez)
1. console.cloud.google.com → novo projeto.
2. APIs e serviços → Biblioteca: ative **Google Sheets API** e **Google Drive API**.
3. Google Auth Platform: público **Externo**, modo **Teste**, adicione o e-mail de cada jogador em usuários de teste.
4. Clientes → Criar → **Aplicativo da Web**. Origens JavaScript autorizadas: `http://localhost:5173` e `https://SEU_USUARIO.github.io`.
5. Copie o ID do cliente (não use a chave secreta).

## Rodar no computador (Node 22+)
    cp .env.example .env      # cole o ID
    npm install
    npm run dev

## Publicar no GitHub Pages
1. Envie a pasta para um repositório (branch `main`).
2. Settings → Pages → Source: **GitHub Actions**.
3. Settings → Secrets and variables → Actions → **Variables**: `VITE_GOOGLE_CLIENT_ID`.
