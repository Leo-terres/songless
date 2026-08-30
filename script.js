// ================= CHAVES DAS APIS =================
const SPOTIFY_CLIENT_ID = '61dc9fcc49a749949c5d975dbefcb2c9'; 
const YOUTUBE_API_KEY = 'AIzaSyDmidYubTFxC6AqHKCf4S-ezoRlx866clA'; 
const REDIRECT_URI = window.location.origin + window.location.pathname; 

// ================= ESTADO GLOBAL =================
let playlistTracks = [];
let searchableOptions = [];
let currentTrack = null;
let attempt = 0; 
let currentScore = 0; 
let currentStreak = 0; 
const pointsTable = [100, 80, 60, 40, 20];
const timeIntervals = [1, 2, 4, 8, 15]; 
const MAX_ATTEMPTS = 5;

let ytPlayer;
let isYtReady = false;
let isPlaying = false;
let isAudioLoaded = false;
let animationFrame;
let failedYtSearches = 0; 

let currentYtResults = [];
let currentYtIndex = 0;

// ================= CONFIGURAÇÃO DO YOUTUBE (INJEÇÃO SEGURA) =================
window.onYouTubeIframeAPIReady = function() {
    console.log("📺 API do YouTube conectada! Construindo o player invisível...");
    ytPlayer = new YT.Player('ytplayer', {
        height: '10', width: '10',
        playerVars: { 'autoplay': 0, 'controls': 0, 'disablekb': 1, 'fs': 0, 'playsinline': 1 },
        events: { 
            'onReady': () => {
                console.log("✅ Player do YouTube está PRONTO!");
                isYtReady = true;
            },
            'onError': (e) => {
                console.warn(`❌ Vídeo ${currentYtIndex + 1} bloqueado pela gravadora. Tentando o próximo...`);
                currentYtIndex++; 
                if (currentYtIndex < currentYtResults.length) {
                    ytPlayer.cueVideoById(currentYtResults[currentYtIndex]);
                } else {
                    console.error("🚫 Todos os vídeos foram bloqueados. Sorteando outra...");
                    startNewRound();
                }
            }
        }
    });
};

// Injeta o script do YouTube direto no cabeçalho (Garante que vai carregar!)
const ytScriptTag = document.createElement('script');
ytScriptTag.src = "https://www.youtube.com/iframe_api";
document.head.appendChild(ytScriptTag);


// ================= BUSCA NO YT COM CACHE =================
async function fetchYouTubeVideoIds(query) { 
    let cache = JSON.parse(localStorage.getItem('ytSearchCache')) || {};
    
    // O cache agora salva usando a query original da música
    if (cache[query]) {
        console.log("💾 ID puxado do Cache local! (0 pontos de API gastos)");
        return cache[query];
    }

    try {

        // Removemos o "letras" e colocamos '"audio"' (com aspas dentro da string) para focar nas faixas oficiais do YouTube Music// O '"letras"' obriga o YouTube a retornar APENAS vídeos que contenham essa palavra exata no título, canal ou descrição
const res = await fetch(`https://www.googleapis.com/youtube/v3/search?part=id&q=${encodeURIComponent(query + ' "letra"')}&type=video&key=${YOUTUBE_API_KEY}`);
        const data = await res.json();
        
        if (!res.ok) {
            console.error("ERRO DO YOUTUBE:", data.error.message);
            return [];
        }
        
        if (data.items && data.items.length > 0) {
            const results = data.items.map(item => item.id.videoId);
            cache[query] = results;
            localStorage.setItem('ytSearchCache', JSON.stringify(cache));
            return results;
        }
        return [];
    } catch(e) { 
        console.error("Erro de rede ao buscar YouTube:", e);
        return []; 
    }
}
// ================= PKCE AUTH SPOTIFY =================
const generateRandomString = (length) => {
    const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const values = crypto.getRandomValues(new Uint8Array(length));
    return values.reduce((acc, x) => acc + possible[x % possible.length], "");
}
const sha256 = async (plain) => window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(plain));
const base64encode = (input) => btoa(String.fromCharCode(...new Uint8Array(input))).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');

async function loginWithSpotify() {
    const codeVerifier = generateRandomString(64);
    window.localStorage.setItem('code_verifier', codeVerifier);
    const codeChallenge = base64encode(await sha256(codeVerifier));
    const authUrl = new URL("https://accounts.spotify.com/authorize")
    authUrl.search = new URLSearchParams({
        response_type: 'code', client_id: SPOTIFY_CLIENT_ID,
        scope: 'user-library-read',
        code_challenge_method: 'S256', code_challenge: codeChallenge, redirect_uri: REDIRECT_URI,
    }).toString();
    window.location.href = authUrl.toString();
}

async function getToken(code) {
    const payload = {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            client_id: SPOTIFY_CLIENT_ID, grant_type: 'authorization_code',
            code: code, redirect_uri: REDIRECT_URI, code_verifier: localStorage.getItem('code_verifier'),
        })
    }
    const res = await (await fetch('https://accounts.spotify.com/api/token', payload)).json();
    if(res.access_token) {
        localStorage.setItem('access_token', res.access_token);
        window.history.replaceState({}, document.title, REDIRECT_URI);
        showSection('setup-section');
    } else {
        showError("Erro na autenticação."); showSection('login-section');
    }
}

window.onload = () => {
    const code = new URLSearchParams(window.location.search).get('code');
    const token = localStorage.getItem('access_token');
    if (code) getToken(code);
    else if (token) showSection('setup-section');
    else showSection('login-section');
};

// ================= LÓGICA DO APP =================
async function loadLikedSongs() {
    try {
        console.log("▶️ 1. Iniciando carregamento das músicas...");
        showError("Carregando sua biblioteca completa (isso leva uns segundinhos)...");
        const token = localStorage.getItem('access_token');
        
        const resTotal = await fetch(`https://api.spotify.com/v1/me/tracks?limit=1`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });

        if (resTotal.status === 401) { 
            console.log("🚨 Token expirado, voltando para o login...");
            localStorage.removeItem('access_token'); return showSection('login-section'); 
        }
        
        const dataTotal = await resTotal.json();
        const totalMusicas = dataTotal.total;
        console.log(`▶️ 2. O Spotify avisou que você tem ${totalMusicas} músicas no total.`);
        
        if (!totalMusicas || totalMusicas === 0) {
            return showError("Você não tem nenhuma música curtida salva no Spotify!");
        }

        const quantidadePaginas = Math.min(4, Math.ceil(totalMusicas / 50)); 
        const offsetsSorteados = [];
        
        for (let i = 0; i < quantidadePaginas; i++) {
            let maxOffset = totalMusicas - 50;
            if (maxOffset < 0) maxOffset = 0;
            offsetsSorteados.push(Math.floor(Math.random() * (maxOffset + 1)));
        }
        console.log("▶️ 3. Sorteamos estas páginas (offsets) para baixar:", offsetsSorteados);

        const promessas = offsetsSorteados.map(offset => 
            fetch(`https://api.spotify.com/v1/me/tracks?limit=50&offset=${offset}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            }).then(r => r.json())
        );

        const respostas = await Promise.all(promessas);
        console.log("▶️ 4. Todas as 4 páginas foram baixadas com sucesso.");
        
        playlistTracks = [];
        respostas.forEach(pagina => {
            if (pagina.items) {
                const tracksValidas = pagina.items.filter(i => i.track && !i.is_local).map(i => i.track);
                playlistTracks.push(...tracksValidas);
            }
        });

        if (playlistTracks.length === 0) {
            console.log("🚨 ERRO: O Spotify não entregou os dados das músicas.");
            return showError("Erro ao processar as músicas. Aperte F5 e tente novamente.");
        }

        playlistTracks = Array.from(new Map(playlistTracks.map(t => [t.id, t])).values());
        console.log(`▶️ 5. Finalizado! Temos ${playlistTracks.length} músicas únicas prontas para sorteio.`);

        searchableOptions = playlistTracks.map(t => `${t.name} - ${t.artists[0].name}`);
        
        showError("");
        failedYtSearches = 0;
        
        console.log("▶️ 6. Indo para a tela do jogo iniciar a rodada...");
        startNewRound();
    } catch (err) { 
        console.error("🚨 ERRO FATAL no Try/Catch:", err);
        showError("Erro interno ao buscar as músicas. Olhe o Console (F12)."); 
    }
}

async function startNewRound() {
    try {
        if (failedYtSearches >= 4) {
            setPlayButtonState(false);
            showError("ERRO: O YouTube não está retornando os áudios. Verifique sua chave de API.");
            return;
        }

        if (!isYtReady) {
            console.log("⏳ Aguardando o player do YouTube ficar pronto na página...");
            setTimeout(startNewRound, 500); 
            return;
        }

        showSection('game-section');
        setPlayButtonState(false); 
        
        attempt = 0; isPlaying = false; isAudioLoaded = false;
        document.getElementById('guess-input').value = "";
        document.getElementById('progress-current').style.width = '0%';
        updateAttemptsUI();

        currentTrack = playlistTracks[Math.floor(Math.random() * playlistTracks.length)];
        
        // ================= FILTRO DE LIMPEZA =================
        // Pega o nome e corta no primeiro traço ou parêntese. 
        // Ex: "Música - Ao Vivo" vira "Música". "Música (feat)" vira "Música"
        let cleanTrackName = currentTrack.name.split('-')[0].split('(')[0].trim();
        let artistName = currentTrack.artists[0].name;
        
        let searchQuery = `${cleanTrackName} ${artistName}`;
        
        console.log(`🎵 Sorteou: ${currentTrack.name}. Buscando no YT como: "${searchQuery}"...`);
        
        currentYtResults = await fetchYouTubeVideoIds(searchQuery);
        // =====================================================
        
        if(currentYtResults.length === 0) {
            console.log("❌ YouTube não achou nada. Tentando outra música...");
            failedYtSearches++;
            return startNewRound(); 
        }

        failedYtSearches = 0; 
        currentYtIndex = 0; 
        
        ytPlayer.cueVideoById(currentYtResults[currentYtIndex]);
        isAudioLoaded = true;
        setPlayButtonState(true); 
        showError("");
        console.log("✅ Opções de vídeo carregadas! Tentando o primeiro...");
        
    } catch(err) {
        console.error("🚨 Erro dentro do startNewRound:", err);
    }
}

// ================= CONTROLES DE ÁUDIO & YT =================
function toggleAudio() {
    if (!isAudioLoaded) return;
    if (isPlaying) {
        ytPlayer.pauseVideo(); ytPlayer.seekTo(0); isPlaying = false;
    } else {
        ytPlayer.unMute(); 
        ytPlayer.setVolume(100); 
        ytPlayer.seekTo(0); ytPlayer.playVideo(); isPlaying = true; startProgressTracker();
    }
    updatePlayIcon();
}

function triggerPlayVisual() {
    if(isPlaying) {
        ytPlayer.pauseVideo(); ytPlayer.seekTo(0); isPlaying = false; updatePlayIcon();
    }
}

function startProgressTracker() {
    const maxTime = timeIntervals[attempt];
    function step() {
        if (!isPlaying) return;
        const currentTime = ytPlayer.getCurrentTime() || 0;
        if (currentTime >= maxTime) {
            ytPlayer.pauseVideo(); ytPlayer.seekTo(0); isPlaying = false; updatePlayIcon();
            document.getElementById('progress-current').style.width = '0%';
        } else {
            document.getElementById('progress-current').style.width = `${(currentTime / 15) * 100}%`;
            animationFrame = requestAnimationFrame(step);
        }
    }
    animationFrame = requestAnimationFrame(step);
}

// ================= INTERFACE =================
function setPlayButtonState(ready) {
    const btn = document.getElementById('play-btn');
    const svg = document.getElementById('play-icon');
    if(ready) {
        btn.disabled = false; btn.classList.remove('loading'); updatePlayIcon();
    } else {
        btn.disabled = true; btn.classList.add('loading');
        svg.innerHTML = `<path d="M12 4V2A10 10 0 0 0 2 12h2a8 8 0 0 1 8-8z"/>`;
    }
}

function updatePlayIcon() {
    const svg = document.getElementById('play-icon');
    if (isPlaying) svg.innerHTML = `<path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>`;
    else svg.innerHTML = `<path d="M8 5v14l11-7z"/>`;
}

function updateAttemptsUI() {
    const boxes = document.querySelectorAll('.attempt-box');
    boxes.forEach((box, index) => box.className = index >= attempt ? 'attempt-box' : box.className);
    document.getElementById('progress-allowed').style.width = `${(timeIntervals[attempt] / 15) * 100}%`;
}

function getFullTrackString(track) { return `${track.name} - ${track.artists[0].name}`; }
function submitGuess() {
    const guess = document.getElementById('guess-input').value;
    if (!guess) return;
    if (guess === getFullTrackString(currentTrack)) endGame(true); else processMistake('wrong');
}
function skipTurn() { processMistake('skipped'); }

function processMistake(type) {
    document.querySelectorAll('.attempt-box')[attempt]?.classList.add(type);
    attempt++;
    if (attempt >= MAX_ATTEMPTS) endGame(false); else { updateAttemptsUI(); triggerPlayVisual(); }
}
function endGame(won) {
    ytPlayer.pauseVideo(); 
    isPlaying = false; 
    updatePlayIcon(); 
    cancelAnimationFrame(animationFrame);
    
    // Lógica de Pontuação e Streak
    if (won) {
        currentStreak++; // Aumenta a sequência
        let roundPoints = pointsTable[attempt]; 
        currentScore += roundPoints; 
        
        // Atualiza os números no HTML
        document.getElementById('score-value').innerText = currentScore; 
        document.getElementById('streak-value').innerText = currentStreak;
        
        document.getElementById('result-status').innerText = `🎉 Você Acertou! (+${roundPoints} pts) | 🔥 ${currentStreak}x`;
        document.getElementById('result-status').style.color = "var(--primary-color)";
    } else {
        currentStreak = 0; // O erro quebra o streak!
        document.getElementById('streak-value').innerText = currentStreak;
        
        document.getElementById('result-status').innerText = "😢 Quebrou a sequência...";
        document.getElementById('result-status').style.color = "var(--error-color)";
    }

    // Atualiza a tela de resultado com a capa do álbum e os nomes
    document.getElementById('result-image').src = currentTrack.album.images[0]?.url || '';
    document.getElementById('result-track-name').innerText = currentTrack.name;
    document.getElementById('result-artist-name').innerText = currentTrack.artists.map(a => a.name).join(', ');
    
    showSection('result-section');
}

// ================= AUTOCOMPLETE =================
const guessInput = document.getElementById('guess-input');
const autocompleteList = document.getElementById('autocomplete-list');
guessInput.addEventListener('input', function() {
    const val = this.value.toLowerCase();
    autocompleteList.innerHTML = '';
    if (!val) return autocompleteList.classList.remove('active');
    const matches = searchableOptions.filter(opt => opt.toLowerCase().includes(val));
    if (matches.length > 0) {
        autocompleteList.classList.add('active');
        matches.slice(0, 5).forEach(match => {
            const div = document.createElement('div');
            div.className = 'autocomplete-item'; div.innerText = match;
            div.onclick = () => { guessInput.value = match; autocompleteList.classList.remove('active'); };
            autocompleteList.appendChild(div);
        });
    } else autocompleteList.classList.remove('active');
});

document.addEventListener('click', e => { if (e.target !== guessInput && e.target !== autocompleteList) autocompleteList.classList.remove('active'); });
function showSection(id) { document.querySelectorAll('.section').forEach(el => el.classList.remove('active')); document.getElementById(id).classList.add('active'); }
function showError(msg) { document.getElementById('error-msg').innerText = msg; }
function voltarInicio() { showSection('setup-section'); ytPlayer?.pauseVideo(); }