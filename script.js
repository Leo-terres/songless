// ================= CHAVES DAS APIS =================
const SPOTIFY_CLIENT_ID = 'SEU_CLIENT_ID_AQUI'; 
const YOUTUBE_API_KEY = 'SUA_API_KEY_AQUI';
const REDIRECT_URI = window.location.origin + window.location.pathname; 

// ================= ESTADO GLOBAL =================
let playlistTracks = [];
let searchableOptions = [];
let currentTrack = null;
let attempt = 0; 
const timeIntervals = [1, 2, 4, 8, 15]; 
const MAX_ATTEMPTS = 5;

let ytPlayer;
let isYtReady = false;
let isPlaying = false;
let isAudioLoaded = false;
let animationFrame;

// ================= CONFIGURAÇÃO DO YOUTUBE =================
function onYouTubeIframeAPIReady() {
    ytPlayer = new YT.Player('ytplayer', {
        height: '10', width: '10',
        playerVars: { 'autoplay': 0, 'controls': 0, 'disablekb': 1, 'fs': 0, 'playsinline': 1 },
        events: { 
            'onReady': () => isYtReady = true,
            'onError': (e) => {
                console.error("YouTube bloqueou esse áudio. Pulando pra próxima música silenciosamente...");
                startNewRound();
            }
        }
    });
}

async function fetchYouTubeVideoId(query) {
    try {
        const res = await fetch(`https://www.googleapis.com/youtube/v3/search?part=id&q=${encodeURIComponent(query + ' lyrics audio')}&type=video&key=${YOUTUBE_API_KEY}`);
        const data = await res.json();
        if(data.items && data.items.length > 0) return data.items[0].id.videoId;
        return null;
    } catch(e) { return null; }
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
        showError("Buscando suas músicas curtidas...");
        const res = await fetch(`https://api.spotify.com/v1/me/tracks?limit=50`, {
            headers: { 'Authorization': `Bearer ${localStorage.getItem('access_token')}` }
        });

        if (res.status === 401) { 
            localStorage.removeItem('access_token'); return showSection('login-section'); 
        }
        
        const data = await res.json();
        if (!res.ok) return showError(`Erro do Spotify: ${data.error?.message || "Acesso negado."}`);
        if (!data.items || data.items.length === 0) return showError("Você não tem nenhuma música curtida salva no Spotify!");
        
        playlistTracks = data.items.filter(i => i.track && !i.is_local).map(i => i.track);
        searchableOptions = playlistTracks.map(t => `${t.name} - ${t.artists[0].name}`);
        
        showError("");
        startNewRound();
    } catch (err) { showError("Erro interno ao buscar as músicas. Olhe o Console (F12)."); }
}

async function startNewRound() {
    showSection('game-section');
    setPlayButtonState(false); 
    
    attempt = 0; isPlaying = false; isAudioLoaded = false;
    document.getElementById('guess-input').value = "";
    document.getElementById('progress-current').style.width = '0%';
    updateAttemptsUI();

    currentTrack = playlistTracks[Math.floor(Math.random() * playlistTracks.length)];
    const ytId = await fetchYouTubeVideoId(`${currentTrack.name} ${currentTrack.artists[0].name}`);
    
    if(!ytId || !isYtReady) return startNewRound(); 

    ytPlayer.cueVideoById(ytId);
    isAudioLoaded = true;
    setPlayButtonState(true); 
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
    ytPlayer.pauseVideo(); isPlaying = false; updatePlayIcon(); cancelAnimationFrame(animationFrame);
    document.getElementById('result-status').innerText = won ? "🎉 Você Acertou!" : "😢 Fim de jogo";
    document.getElementById('result-status').style.color = won ? "var(--primary-color)" : "var(--error-color)";
    document.getElementById('result-image').src = currentTrack.album.images[0]?.url || '';
    document.getElementById('result-track-name').innerText = currentTrack.name;
    document.getElementById('result-artist-name').innerText = currentTrack.artists.map(a => a.name).join(', ');
    showSection('result-section');
}

// Autocomplete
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