# Ficha & Mesa

## Client ID (uma vez)
1. console.cloud.google.com → novo projeto.
2. APIs e serviços → Biblioteca: ative **Google Sheets API** e **Google Drive API**.
3. Google Auth Platform: público **Externo**, modo **Teste**, adicione o e-mail de cada jogador em usuários de teste.
4. Clientes → Criar → **Aplicativo da Web**. Origens JavaScript autorizadas: `http://localhost:5173` e o endereço publicado (ex.: `https://SEU_USUARIO.github.io`, sem barra nem caminho no fim).
5. Google Auth Platform → **Acesso a dados**: inclua os escopos `spreadsheets`, `drive.file` e `drive.appdata` (este guarda os links salvos de cada conta).
6. Copie o ID do cliente (não use a chave secreta).

## Rodar no computador (Node 22+)
    cp .env.example .env      # cole o ID
    npm install
    npm run dev

## Publicar no GitHub Pages
1. Envie a pasta para um repositório (branch `main`).
2. Settings → Pages → Source: **GitHub Actions**.
3. Settings → Secrets and variables → Actions → **Variables**: `VITE_GOOGLE_CLIENT_ID`.

## Publicar na Vercel ou Netlify (alternativa)
1. Importe o repositório (os arquivos `vercel.json` e `netlify.toml` já definem o build).
2. Crie a variável de ambiente `VITE_GOOGLE_CLIENT_ID` e publique.
3. Adicione o endereço gerado nas origens autorizadas do Client ID.

Para gerar os arquivos estáticos à mão: `npm run build` cria a pasta `dist/`, servida por qualquer hospedagem com HTTPS.

## Instalar
- **Android:** abra o endereço no Chrome ▸ menu ⋮ ▸ Instalar app.
- **iPhone/iPad:** Safari ▸ Compartilhar ▸ Adicionar à Tela de Início. Se o login não abrir no app instalado, use pelo Safari.
- **Windows/Linux:** Chrome ou Edge ▸ ícone de instalar na barra de endereço (ou ⚙ ▸ Instalar).
- **Mac:** Safari ▸ Arquivo ▸ Adicionar ao Dock, ou Chrome como no Windows.

## Atualizar
Envie a mudança para `main`: o GitHub publica e os aparelhos atualizam ao reabrir o app.

## O que o app grava na planilha
Abas próprias: `App_Prefs` (cores e layout), `App_Notas`, `App_Imagens`, `App_Grade` (inventário), `App_Testes` (mesa).

## Nova ficha
Defina `VITE_FICHA_MODELO` (link de uma ficha **em branco**) na Vercel/Netlify e faça novo deploy. Compartilhe o modelo como leitor com quem for criar fichas. Sem a variável, o app pede o link na hora.
