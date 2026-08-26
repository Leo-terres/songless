# Songless

Um jogo de adivinhação musical de página única (SPA) inspirado no "Heardle". O aplicativo se conecta à sua conta do Spotify para gerar um jogo personalizado com base na sua biblioteca de **Músicas Curtidas** (Liked Songs) e reproduz os trechos de áudio utilizando a API do YouTube.

## Funcionalidades

* **Autenticação Segura (PKCE):** Login direto com o Spotify usando o fluxo *Authorization Code with PKCE*, ideal para aplicações rodando 100% no navegador (sem necessidade de backend ou Client Secret).
* **Baseado no seu Gosto:** O jogo sorteia as faixas e monta as opções do *autocomplete* exclusivamente com as músicas que você curtiu no Spotify.
* **Áudio via YouTube IFrame:** Contorna a descontinuação do campo `preview_url` do Spotify e as severas restrições do "Development Mode". O app busca automaticamente um vídeo de *lyrics* no YouTube e o reproduz de forma invisível para garantir o áudio da rodada.
* **Dificuldade Progressiva:** O jogador começa ouvindo apenas 1 segundo da música. A cada erro ou "pulo", o tempo limite aumenta (1s ➔ 2s ➔ 4s ➔ 8s ➔ 15s).
* **Auto-Skip Integrado:** Se a reprodução do áudio for bloqueada por regras de direitos autorais da gravadora no YouTube, o sistema detecta o erro e sorteia outra música silenciosamente.
* **UI/UX Moderna:** Interface responsiva, *Dark Mode* nativo, barra de progresso em tempo real e sistema visual de tentativas.

## Tecnologias Utilizadas

* **HTML5 & CSS3** (Flexbox, CSS Variables)
* **Vanilla JavaScript** (ES6+, Async/Await, Fetch API)
* **[Spotify Web API](https://developer.spotify.com/documentation/web-api)** (Autenticação e busca de metadados)
* **[YouTube Data API v3](https://developers.google.com/youtube/v3)** (Busca de IDs de vídeo)
* **YouTube IFrame Player API** (Controle de reprodução de mídia)

## Como Rodar Localmente

Devido aos requisitos de segurança do Spotify (redirecionamento de OAuth2) e a política de CORS do YouTube, este projeto **não pode** ser aberto diretamente com um duplo clique no arquivo `index.html`. É necessário rodá-lo em um servidor local.

### 1. Pré-requisitos
* Uma chave (`Client ID`) do **Spotify for Developers**.
* Uma chave de API (`API Key`) do **Google Cloud Console** com a *YouTube Data API v3* ativada.
* Editor de código com servidor local (Ex: VS Code com a extensão **Live Server**).

### 2. Configuração das APIs
No arquivo `script.js`, insira as suas chaves no topo do código:

```javascript
const SPOTIFY_CLIENT_ID = 'SEU_CLIENT_ID_AQUI'; 
const YOUTUBE_API_KEY = 'SUA_API_KEY_AQUI';
No Painel de Desenvolvedor do Spotify, vá nas configurações do seu App e adicione a URL exata do seu servidor local no campo Redirect URIs.

Exemplo: http://127.0.0.1:5500/index.html

3. Executando o Jogo
Abra a pasta do projeto no VS Code.

Clique com o botão direito no arquivo index.html e selecione "Open with Live Server".

O jogo abrirá no navegador. Clique em Conectar com Spotify, faça o login e divirta-se!

⚠️ Observações Técnicas e Limitações da API
Este projeto foi desenhado com uma arquitetura híbrida (Spotify + YouTube) propositalmente para contornar bloqueios recentes implementados nas APIs originais:

Restrições do "Development Mode" (Spotify): A API do Spotify bloqueia o acesso à lista de faixas de playlists (endpoint /playlists/{id}/tracks) caso a conta logada não seja a proprietária exata da playlist, retornando erros 403 Forbidden ou 404 Not Found. Por isso, o app utiliza o escopo user-library-read e acessa o endpoint /me/tracks (Músicas Curtidas), que é infalível para a conta logada.

Direitos Autorais (YouTube): Vídeos de videoclipes oficiais geralmente bloqueiam reprodução embedada (fora do domínio youtube.com). Para reduzir as chances de erro e evitar longas introduções silenciosas, o buscador do app adiciona automaticamente a tag "lyrics audio" às pesquisas.