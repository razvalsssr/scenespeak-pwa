let SCENES = [];
let FILTER_GENRE = 'all';
let currentScene = null;

let player = null;
let playerReady = false;
let stopTimer = null;
let playbackRate = 1.0;

// --- PWA SW
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// --- UI helpers
const $ = (id) => document.getElementById(id);

function show(screenId) {
  $('screenCatalog').classList.add('hidden');
  $('screenLesson').classList.add('hidden');
  $(screenId).classList.remove('hidden');
}

function openModal(title, html) {
  $('modalTitle').textContent = title;
  $('modalBody').innerHTML = html;
  $('modal').classList.remove('hidden');
}
function closeModal() {
  $('modal').classList.add('hidden');
}

$('modalClose').addEventListener('click', closeModal);
$('modal').addEventListener('click', (e) => {
  if (e.target.id === 'modal') closeModal();
});

$('btnHome').addEventListener('click', () => {
  show('screenCatalog');
});
$('btnBack').addEventListener('click', () => {
  show('screenCatalog');
});
$('btnAdd').addEventListener('click', () => {
  openModal(
    'Добавить на экран iPhone',
    `
    <div class="kv">
      <div><b>Safari</b> → кнопка <b>Поделиться</b> → <b>На экран “Домой”</b>.</div>
      <div class="small" style="margin-top:8px">
        После этого SceneSpeak появится как приложение (иконка) и будет открываться во весь экран.
      </div>
    </div>
    `
  );
});

$('btnPlayScene').addEventListener('click', () => {
  if (!currentScene) return;
  playSegment(currentScene.startSec, currentScene.endSec);
});

$('btnSpeed').addEventListener('click', () => {
  playbackRate = playbackRate === 1.0 ? 0.75 : 1.0;
  $('btnSpeed').textContent = playbackRate.toFixed(2).replace(/0+$/,'').replace(/\.$/,'') + '×';
  if (playerReady && player) {
    try { player.setPlaybackRate(playbackRate); } catch (_) {}
  }
});

// --- Load scenes
async function loadScenes() {
  const res = await fetch('./scenes.json', { cache: 'no-store' });
  const data = await res.json();
  SCENES = data.scenes || [];
  renderGenreChips();
  renderSceneList();
}

function renderGenreChips() {
  const genres = Array.from(new Set(SCENES.map(s => s.genre))).sort();
  const chips = ['all', ...genres];
  $('genreChips').innerHTML = chips.map(g => {
    const label = g === 'all' ? 'все' : g;
    const active = g === FILTER_GENRE ? 'active' : '';
    return `<div class="chip ${active}" data-genre="${g}">${label}</div>`;
  }).join('');

  $('genreChips').querySelectorAll('.chip').forEach(el => {
    el.addEventListener('click', () => {
      FILTER_GENRE = el.dataset.genre;
      renderGenreChips();
      renderSceneList();
    });
  });
}

function renderSceneList() {
  const list = $('sceneList');
  const scenes = FILTER_GENRE === 'all'
    ? SCENES
    : SCENES.filter(s => s.genre === FILTER_GENRE);

  if (!scenes.length) {
    list.innerHTML = `<div class="scene-card"><div class="scene-title">Нет сцен</div><div class="scene-meta">Поменяй фильтр или добавь сцены в scenes.json</div></div>`;
    return;
  }

  list.innerHTML = scenes.map(s => {
    const sec = Math.max(1, Math.round((s.endSec - s.startSec)));
    const bullets = (s.lines || []).slice(0,2).map(l => `• ${escapeHtml(l.textEn)}`).join('<br/>');
    return `
      <div class="scene-card">
        <div class="row">
          <div>
            <div class="scene-title">${escapeHtml(s.title)}</div>
            <div class="scene-meta">${escapeHtml(s.genre)} • сложн. ${s.difficulty}/5 • ${sec} сек</div>
          </div>
        </div>
        <div class="scene-bullets">${bullets}</div>
        <div class="actions">
          <button class="btn primary" data-open="${s.id}">Начать</button>
        </div>
      </div>
    `;
  }).join('');

  list.querySelectorAll('button[data-open]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.open;
      const scene = SCENES.find(x => x.id === id);
      if (scene) openLesson(scene);
    });
  });
}

function openLesson(scene) {
  currentScene = scene;
  $('lessonTitle').textContent = scene.title;
  const sec = Math.max(1, Math.round(scene.endSec - scene.startSec));
  $('lessonInfo').textContent = `${scene.genre} • сложн. ${scene.difficulty}/5 • ${sec} сек`;

  // init or load youtube
  ensurePlayer(scene.youtubeId, scene.startSec);

  // render lines
  const lines = scene.lines || [];
  $('lineList').innerHTML = lines.map(line => {
    const ru = line.hintRu ? `<div class="line-ru">${escapeHtml(line.hintRu)}</div>` : '';
    return `
      <div class="line-card">
        <div class="line-main">
          <div class="line-en">${escapeHtml(line.textEn)}</div>
          ${ru}
        </div>
        <div class="line-actions">
          <button class="iconbtn" data-play="${line.id}" title="Показать в видео">▶︎</button>
          <button class="iconbtn" data-speak="${line.id}" title="Сказать">🎙</button>
        </div>
      </div>
    `;
  }).join('');

  $('lineList').querySelectorAll('button[data-play]').forEach(btn => {
    btn.addEventListener('click', () => {
      const line = lines.find(l => l.id === btn.dataset.play);
      if (!line) return;
      playSegment(line.startSec, line.endSec);
    });
  });

  $('lineList').querySelectorAll('button[data-speak]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const line = lines.find(l => l.id === btn.dataset.speak);
      if (!line) return;
      await speakPractice(line.textEn);
    });
  });

  show('screenLesson');
}

// --- YouTube Player
window.onYouTubeIframeAPIReady = function () {
  // player will be created on demand
};

function ensurePlayer(youtubeId, startSec) {
  if (player && playerReady) {
    // if new video
    try {
      player.loadVideoById({ videoId: youtubeId, startSeconds: startSec });
      player.pauseVideo();
      try { player.setPlaybackRate(playbackRate); } catch (_) {}
    } catch (_) {}
    return;
  }

  playerReady = false;
  player = new YT.Player('player', {
    videoId: youtubeId,
    playerVars: {
      playsinline: 1,
      rel: 0,
      modestbranding: 1
    },
    events: {
      onReady: () => {
        playerReady = true;
        try { player.setPlaybackRate(playbackRate); } catch (_) {}
        try { player.seekTo(startSec, true); player.pauseVideo(); } catch (_) {}
      }
    }
  });
}

function playSegment(startSec, endSec) {
  if (!playerReady || !player) return;

  if (stopTimer) {
    clearTimeout(stopTimer);
    stopTimer = null;
  }

  const duration = Math.max(0.2, endSec - startSec);
  try {
    player.seekTo(startSec, true);
    player.playVideo();
  } catch (_) {}

  stopTimer = setTimeout(() => {
    try { player.pauseVideo(); } catch (_) {}
  }, Math.round(duration * 1000));
}

// --- Speaking practice (SpeechRecognition if exists, else record)
async function speakPractice(expectedText) {
  const safe = escapeHtml(expectedText);

  // 1) SpeechRecognition (если поддерживается)
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SR) {
    return new Promise((resolve) => {
      const rec = new SR();
      rec.lang = 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;

      openModal('Скажи фразу', `
        <div class="kv"><b>Фраза:</b><br/>${safe}</div>
        <div class="kv" id="srStatus">Слушаю... Говори сейчас.</div>
        <div class="small">Если распознавание работает нестабильно — это ограничение браузера. Тогда можно тренироваться через запись (ниже).</div>
      `);

      rec.onresult = (e) => {
        const text = (e.results?.[0]?.[0]?.transcript || '').trim();
        const score = simpleScore(expectedText, text);
        $('srStatus').innerHTML = `
          <b>Распознано:</b><br/>${escapeHtml(text || '(пусто)')}
          <div style="margin-top:10px"><b>Совпадение:</b> ${score.percent}%</div>
          ${score.missing.length ? `<div class="small" style="margin-top:6px">Пропущено: ${escapeHtml(score.missing.join(', '))}</div>` : ''}
          ${score.extra.length ? `<div class="small" style="margin-top:6px">Лишнее: ${escapeHtml(score.extra.join(', '))}</div>` : ''}
        `;
      };
      rec.onerror = () => {
        $('srStatus').textContent = 'Распознавание не сработало. Попробуй ещё раз или используй запись.';
      };
      rec.onend = () => resolve();

      try { rec.start(); } catch (_) {
        $('srStatus').textContent = 'Не удалось запустить распознавание. Используй запись.';
        resolve();
      }
    });
  }

  // 2) Fallback: запись голоса и прослушивание
  if (!navigator.mediaDevices?.getUserMedia) {
    openModal('Голос', `
      <div class="kv"><b>Фраза:</b><br/>${safe}</div>
      <div class="kv">Этот браузер не поддерживает запись с микрофона.</div>
    `);
    return;
  }

  openModal('Запись голоса', `
    <div class="kv"><b>Фраза:</b><br/>${safe}</div>
    <div class="kv">
      <button class="btn primary" id="recStart">● Записать 6 сек</button>
      <div style="margin-top:10px" class="small" id="recHint">Нажми кнопку и произнеси фразу. Потом можно будет прослушать.</div>
      <audio id="recAudio" controls style="width:100%; margin-top:10px; display:none"></audio>
    </div>
  `);

  const startBtn = document.getElementById('recStart');
  const hint = document.getElementById('recHint');
  const audio = document.getElementById('recAudio');

  startBtn.onclick = async () => {
    startBtn.disabled = true;
    hint.textContent = 'Идёт запись...';

    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = [];
    const mr = new MediaRecorder(stream);

    mr.ondataavailable = (e) => chunks.push(e.data);
    mr.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      const blob = new Blob(chunks, { type: 'audio/webm' });
      const url = URL.createObjectURL(blob);
      audio.src = url;
      audio.style.display = 'block';
      hint.textContent = 'Готово. Прослушай и повтори ещё раз, если нужно.';
      startBtn.disabled = false;
    };

    mr.start();
    setTimeout(() => {
      try { mr.stop(); } catch (_) {}
    }, 6000);
  };
}

// --- scoring (simple + fast)
function norm(s) {
  return (s || '')
    .toLowerCase()
    .replace(/[^a-z'\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
function simpleScore(expected, actual) {
  const exp = norm(expected).split(' ').filter(Boolean);
  const act = norm(actual).split(' ').filter(Boolean);
  const expSet = new Set(exp);
  const actSet = new Set(act);
  let hit = 0;
  expSet.forEach(w => { if (actSet.has(w)) hit++; });
  const missing = [...expSet].filter(w => !actSet.has(w)).sort();
  const extra = [...actSet].filter(w => !expSet.has(w)).sort();
  const percent = expSet.size ? Math.round((hit / expSet.size) * 100) : 0;
  return { percent, missing, extra };
}

function escapeHtml(s) {
  return (s || '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

// --- init
loadScenes().catch((e) => {
  openModal('Ошибка', `<div class="kv">Не удалось загрузить scenes.json</div><div class="small">${escapeHtml(String(e))}</div>`);
});
