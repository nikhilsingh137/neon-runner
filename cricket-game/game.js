(() => {
  const canvas = document.getElementById('match-canvas');
  const ctx = canvas.getContext('2d');
  const $ = (id) => document.getElementById(id);
  const panel = document.querySelector('.score-panel');
  const needle = $('timing-needle');
  const timingBar = document.querySelector('.timing-bar');
  const fullscreenToggle = $('fullscreen-toggle');
  const shotSlider = $('shot-slider');
  const shots = [...document.querySelectorAll('.shot-pick')];
  async function enterLandscapeFullscreen() {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
      if (screen.orientation?.lock) await screen.orientation.lock('landscape');
    } catch (_) { /* CSS keeps the match landscape when browser orientation locking is unavailable. */ }
  }
  fullscreenToggle?.addEventListener('click', async () => {
    try {
      if (!document.fullscreenElement) await enterLandscapeFullscreen();
      else await document.exitFullscreen();
    } catch (_) { /* Fullscreen can be unavailable in embedded previews. */ }
  });
  $('rotate-fullscreen')?.addEventListener('click', enterLandscapeFullscreen);
  document.addEventListener('fullscreenchange', () => {
    if (fullscreenToggle) fullscreenToggle.setAttribute('aria-label', document.fullscreenElement ? 'Exit full screen' : 'Enter full screen');
  });
  const matchScene = new Image();
  const landscapeScene = 'assets/night-cricket-stadium-empty.png';
  const portraitScene = 'assets/night-cricket-stadium-portrait.png';
  let portraitMode = window.innerHeight > window.innerWidth;
  matchScene.src = portraitMode ? portraitScene : landscapeScene;
  window.addEventListener('resize', () => {
    const nextPortrait = window.innerHeight > window.innerWidth;
    if (nextPortrait !== portraitMode) {
      portraitMode = nextPortrait;
      matchScene.src = portraitMode ? portraitScene : landscapeScene;
    }
  });
  let swingTimer = 0, bowlerFollowTimer = 0;
  const loadAthleteSheet = (src) => {
    const sheet = new Image();
    sheet.frames = [];
    sheet.onload = () => {
      const source = document.createElement('canvas');
      source.width = sheet.naturalWidth; source.height = sheet.naturalHeight;
      const sourceContext = source.getContext('2d', { willReadFrequently: true });
      sourceContext.drawImage(sheet, 0, 0);
      const pixels = sourceContext.getImageData(0, 0, source.width, source.height);
      const cellWidth = source.width / 4;
      for (let y = 0; y < source.height; y++) {
        for (let x = 0; x < source.width; x++) {
          const i = (y * source.width + x) * 4, r = pixels.data[i], g = pixels.data[i + 1], b = pixels.data[i + 2];
          if (r > 125 && b > 125 && g < 165 && r - g > 45 && b - g > 45) {
            const strength = Math.min(1, (r - g - 28) / 150, (b - g - 28) / 150);
            const alpha = Math.max(0, 1 - strength);
            if (alpha < 0.98) {
              if (alpha > 0.06) {
                pixels.data[i] = Math.max(0, Math.min(255, (r - 255 * (1 - alpha)) / alpha));
                pixels.data[i + 1] = Math.max(0, Math.min(255, g / alpha));
                pixels.data[i + 2] = Math.max(0, Math.min(255, (b - 255 * (1 - alpha)) / alpha));
              }
              pixels.data[i + 3] = Math.round(pixels.data[i + 3] * alpha);
            }
          }
        }
      }
      sourceContext.putImageData(pixels, 0, 0);
      for (let frameIndex = 0; frameIndex < 4; frameIndex++) {
        const left = Math.round(frameIndex * cellWidth), right = Math.round((frameIndex + 1) * cellWidth);
        let minX = right, minY = source.height, maxX = left, maxY = 0;
        for (let y = 0; y < source.height; y += 2) for (let x = left; x < right; x += 2) {
          if (pixels.data[(y * source.width + x) * 4 + 3] > 32) {
            minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
          }
        }
        const pad = 3;
        sheet.frames.push({ x: Math.max(left, minX - pad), y: Math.max(0, minY - pad), w: Math.min(right, maxX + pad) - Math.max(left, minX - pad), h: Math.min(source.height, maxY + pad) - Math.max(0, minY - pad) });
      }
      sheet.keyedCanvas = source;
    };
    sheet.src = src;
    return sheet;
  };
  const bowlerSheet = loadAthleteSheet('assets/bowler-runup-sprites.png');
  const batsmanSheet = loadAthleteSheet('assets/batsman-shot-sprites.png');
  const formats = { quick: { overs: 2, target: 42 }, worldcup: { overs: 20, target: 180 }, test: { overs: 90, target: 0 } };
  const state = { runs: 0, wickets: 0, balls: 0, mode: 'ready', shot: 'straight', delivery: null, lastShot: null, result: null, time: 0, sound: true, ended: false, maxOvers: 2, target: 42, reviews: 2, pendingDecision: null, match: null };
  let width = 960, height = 560, scale = 1, previous = performance.now(), audio;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.width * (560 / 960) * dpr);
    width = 960; height = 560; scale = canvas.width / width;
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  function sound(frequency = 440, duration = 0.12, wave = 'sine') {
    if (!state.sound) return;
    try {
      audio ||= new AudioContext();
      if (audio.state === 'suspended') audio.resume();
      const oscillator = audio.createOscillator(), gain = audio.createGain();
      oscillator.type = wave; oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.09, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + duration);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start(); oscillator.stop(audio.currentTime + duration);
    } catch (_) { /* Sound is optional. */ }
  }

  function roundedRect(x, y, w, h, r, fill) {
    ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fillStyle = fill; ctx.fill();
  }

  function drawStadium() {
    const sky = ctx.createLinearGradient(0, 0, 0, 420);
    sky.addColorStop(0, '#102646'); sky.addColorStop(.48, '#344962'); sky.addColorStop(1, '#a16e52');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, width, height);
    const glow = ctx.createRadialGradient(500, 276, 8, 500, 276, 410);
    glow.addColorStop(0, '#ffe9ae50'); glow.addColorStop(1, '#ffdfa000');
    ctx.fillStyle = glow; ctx.fillRect(0, 70, width, 410);

    // Upper grandstand, balconies and tiny moving crowd silhouettes.
    const stands = ctx.createLinearGradient(0, 88, 0, 354);
    stands.addColorStop(0, '#182c45'); stands.addColorStop(.65, '#324354'); stands.addColorStop(1, '#52606a');
    ctx.fillStyle = stands; ctx.fillRect(0, 88, width, 256);
    ctx.fillStyle = '#eacb8a'; ctx.fillRect(0, 114, width, 3);
    ctx.fillStyle = '#91b9cb'; ctx.fillRect(0, 207, width, 2);
    ctx.fillStyle = '#e8b276'; ctx.fillRect(0, 296, width, 3);
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 92; col++) {
        const x = col * 11 + (row % 2) * 5;
        const y = 133 + row * 25 + Math.sin(state.time * 1.3 + col * .8 + row) * 1.6;
        const colors = ['#eac89c', '#b7d8dd', '#d58163', '#e4e2d4', '#7facc1', '#b8c875'];
        ctx.fillStyle = colors[(col * 7 + row * 3) % colors.length];
        ctx.beginPath(); ctx.arc(x, y, 2.1 + ((col + row) % 3) * .3, 0, Math.PI * 2); ctx.fill();
      }
    }
    // Floodlight towers and soft cones.
    for (const x of [88, 864]) {
      ctx.save(); ctx.globalAlpha = .08;
      ctx.fillStyle = '#f6ebc3'; ctx.beginPath(); ctx.moveTo(x - 30, 90); ctx.lineTo(x - 154, 430); ctx.lineTo(x + 154, 430); ctx.lineTo(x + 30, 90); ctx.fill();
      ctx.restore();
      ctx.strokeStyle = '#8794a1'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x, 28); ctx.lineTo(x, 230); ctx.stroke();
      roundedRect(x - 40, 25, 80, 16, 5, '#dce7e8');
      for (let i = 0; i < 8; i++) { ctx.fillStyle = '#fff7ce'; ctx.beginPath(); ctx.arc(x - 31 + i * 9, 33, 2.3, 0, Math.PI * 2); ctx.fill(); }
    }
    // Advertising ribbon around the bowl.
    ctx.fillStyle = '#101e31'; ctx.fillRect(0, 326, width, 30);
    for (let x = 14; x < width; x += 190) {
      ctx.fillStyle = '#c8e88a'; ctx.font = '800 10px DM Sans, sans-serif'; ctx.fillText('BOUNDARY XI  ·  PLAY BOLD', x, 345);
    }

    const field = ctx.createRadialGradient(480, 487, 30, 480, 500, 520);
    field.addColorStop(0, '#6c9b66'); field.addColorStop(1, '#315b50');
    ctx.fillStyle = field; ctx.beginPath(); ctx.ellipse(480, 503, 590, 200, 0, Math.PI, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#d2dba778'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(480, 498, 420, 124, 0, Math.PI, Math.PI * 2); ctx.stroke();
    // Pitch and crease lines.
    ctx.fillStyle = '#bb9b75'; ctx.beginPath(); ctx.moveTo(430, 350); ctx.lineTo(539, 350); ctx.lineTo(568, 560); ctx.lineTo(395, 560); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e0c49b35'; ctx.fillRect(445, 352, 78, 205);
    ctx.strokeStyle = '#f5eddb'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(432, 378); ctx.lineTo(540, 378); ctx.moveTo(407, 527); ctx.lineTo(556, 527); ctx.stroke();
    // Boundary rope.
    ctx.strokeStyle = '#e7dfbe99'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(480, 514, 600, 193, 0, Math.PI, Math.PI * 2); ctx.stroke();
  }

  function drawRealMatchScene() {
    ctx.fillStyle = '#102033'; ctx.fillRect(0, 0, width, height);
    if (!matchScene.complete || !matchScene.naturalWidth) {
      ctx.fillStyle = '#d2e78e'; ctx.font = '700 13px DM Sans, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('Preparing the stadium…', width / 2, height / 2); return;
    }
    if (portraitMode) {
      // The canvas is cropped to a portrait viewport with object-fit:cover, so
      // draw the full portrait plate first to keep both ends of the pitch in view.
      ctx.drawImage(matchScene, 0, 0, width, height);
    } else {
      const sourceHeight = matchScene.naturalWidth * height / width;
      const cropY = Math.max(0, (matchScene.naturalHeight - sourceHeight) * 0.5);
      ctx.drawImage(matchScene, 0, cropY, matchScene.naturalWidth, sourceHeight, 0, 0, width, height);
    }
    const shade = ctx.createLinearGradient(0, 0, 0, height);
    shade.addColorStop(0, '#08101c44'); shade.addColorStop(.3, '#08101c00'); shade.addColorStop(1, '#08101c1c');
    ctx.fillStyle = shade; ctx.fillRect(0, 0, width, height);
  }

  function drawAthlete(sheet, frameIndex, centerX, groundY, heightPx) {
    const frame = sheet.frames[frameIndex];
    if (!sheet.keyedCanvas || !frame || frame.w <= 0 || frame.h <= 0) return;
    const scale = heightPx / frame.h, drawW = frame.w * scale;
    ctx.save();
    ctx.fillStyle = '#06110d55'; ctx.beginPath(); ctx.ellipse(centerX, groundY - 1, drawW * .34, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.drawImage(sheet.keyedCanvas, frame.x, frame.y, frame.w, frame.h,
      centerX - drawW / 2, groundY - heightPx, drawW, heightPx);
    ctx.restore();
  }

  function drawMovingPlayers() {
    if (portraitMode) {
      let bowlerFrame = 0, bowlerGround = 220;
      if (state.mode === 'flying' && state.delivery) {
        const progress = state.delivery.elapsed / state.delivery.duration;
        if (progress < .12) bowlerFrame = 0;
        else if (progress < .39) { bowlerFrame = 1; bowlerGround = 220 + (progress - .12) / .27 * 42; }
        else if (progress < .59) { bowlerFrame = 2; bowlerGround = 262; }
        else { bowlerFrame = 3; bowlerGround = 270; }
      } else if (bowlerFollowTimer > 0) { bowlerFrame = 3; bowlerGround = 270; }
      drawAthlete(bowlerSheet, bowlerFrame, 480, bowlerGround, 115);
      let batterFrame = 0;
      if (swingTimer > 0) batterFrame = swingTimer > .28 ? 2 : 3;
      else if (state.mode === 'flying' && state.delivery && state.delivery.elapsed / state.delivery.duration > .64) batterFrame = 1;
      drawAthlete(batsmanSheet, batterFrame, 480, 300, 125);
      return;
    }
    let bowlerFrame = 0, bowlerX = 162;
    if (state.mode === 'flying' && state.delivery) {
      const progress = state.delivery.elapsed / state.delivery.duration;
      if (progress < .12) bowlerFrame = 0;
      else if (progress < .39) { bowlerFrame = 1; bowlerX = 162 + (progress - .12) / .27 * 72; }
      else if (progress < .59) { bowlerFrame = 2; bowlerX = 238; }
      else { bowlerFrame = 3; bowlerX = 246; }
    } else if (bowlerFollowTimer > 0) { bowlerFrame = 3; bowlerX = 246; }
    drawAthlete(bowlerSheet, bowlerFrame, bowlerX, 368, 192);

    let batterFrame = 0;
    if (swingTimer > 0) batterFrame = swingTimer > .28 ? 2 : 3;
    else if (state.mode === 'flying' && state.delivery && state.delivery.elapsed / state.delivery.duration > .64) batterFrame = 1;
    drawAthlete(batsmanSheet, batterFrame, 798, 487, 235);
  }

  function drawWickets(x, ground, size = 1) {
    ctx.save(); ctx.translate(x, ground); ctx.scale(size, size); ctx.strokeStyle = '#f3e6c5'; ctx.lineWidth = 4;
    for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(i * 9, 0); ctx.lineTo(i * 9, -32); ctx.stroke(); }
    ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-14, -34); ctx.lineTo(14, -34); ctx.stroke(); ctx.restore();
  }

  function drawPlayer(x, ground, shirt, role, phase) {
    ctx.save(); ctx.translate(x, ground); const batting = role === 'batter';
    const stride = Math.sin(phase * (batting ? 9 : 12));
    // Shadow, legs and white pads.
    ctx.fillStyle = '#08131b55'; ctx.beginPath(); ctx.ellipse(0, 1, batting ? 25 : 18, 6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#f0e9d9'; ctx.lineWidth = batting ? 13 : 10;
    ctx.beginPath(); ctx.moveTo(-7, -31); ctx.lineTo(-10 + stride * 7, -5); ctx.lineTo(-13 + stride * 8, -1); ctx.moveTo(7, -31); ctx.lineTo(11 - stride * 7, -8); ctx.lineTo(16 - stride * 7, -2); ctx.stroke();
    ctx.strokeStyle = '#27334a'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-13 + stride * 8, -1); ctx.lineTo(-3 + stride * 8, -1); ctx.moveTo(16 - stride * 7, -2); ctx.lineTo(25 - stride * 7, -2); ctx.stroke();
    // Jersey and shoulders.
    ctx.fillStyle = shirt; ctx.beginPath(); ctx.moveTo(-17, -70); ctx.lineTo(-10, -76); ctx.lineTo(10, -76); ctx.lineTo(18, -69); ctx.lineTo(14, -37); ctx.lineTo(-14, -37); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffffff28'; ctx.fillRect(-3, -72, 5, 31);
    ctx.strokeStyle = shirt; ctx.lineWidth = 9;
    const swing = batting && state.lastShot && state.lastShot.elapsed < .42 ? -1.5 : (batting && state.mode === 'flying' ? -0.7 : .18);
    ctx.beginPath(); ctx.moveTo(-13, -66); ctx.lineTo(-23, -53); ctx.lineTo(-28, -45);
    ctx.moveTo(13, -66); ctx.lineTo(25, -56); ctx.lineTo(batting ? 19 + swing * 11 : 31 + stride * 5, batting ? -76 + swing * 12 : -50); ctx.stroke();
    // Gloves, neck, face and helmet.
    ctx.fillStyle = '#e6b998'; ctx.beginPath(); ctx.arc(-28, -44, 4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(batting ? 19 + swing * 11 : 31 + stride * 5, batting ? -76 + swing * 12 : -50, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d6a786'; ctx.fillRect(-4, -82, 9, 12);
    ctx.fillStyle = '#e4b99b'; ctx.beginPath(); ctx.ellipse(1, -92, 12, 15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#432f2a'; ctx.beginPath(); ctx.arc(0, -100, 12, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1d293e'; ctx.beginPath(); ctx.arc(0, -96, 15, Math.PI, 0); ctx.lineTo(15, -91); ctx.lineTo(-15, -91); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#dbe0de'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-13, -89); ctx.lineTo(13, -89); ctx.moveTo(-8, -90); ctx.lineTo(-8, -79); ctx.moveTo(0, -90); ctx.lineTo(0, -78); ctx.moveTo(8, -90); ctx.lineTo(8, -80); ctx.stroke();
    // Bat in the batter's hands, animated through the swing.
    if (batting) {
      ctx.save(); ctx.translate(19, -75); ctx.rotate(swing);
      roundedRect(-4, -76, 9, 63, 3, '#d8b27a');
      roundedRect(-3, -19, 7, 21, 3, '#f0d08b');
      ctx.strokeStyle = '#a37547'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-2, -68); ctx.lineTo(3, -68); ctx.moveTo(-2, -61); ctx.lineTo(3, -61); ctx.stroke();
      ctx.restore();
      // Front pad and belt details.
      ctx.strokeStyle = '#b4bdc5'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-8, -31); ctx.lineTo(-12, -8); ctx.moveTo(9, -31); ctx.lineTo(13, -9); ctx.stroke();
    }
    ctx.restore();
  }

  function drawFielders() {
    const fielders = [[180,432,.65],[315,402,.62],[421,391,.56],[516,392,.55],[833,423,.64],[765,388,.57]];
    for (const [x,y,s] of fielders) {
      ctx.save(); ctx.translate(x,y); ctx.scale(s,s);
      ctx.fillStyle='#0c1c2255';ctx.beginPath();ctx.ellipse(0,1,17,4,0,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='#e5e8df';ctx.lineWidth=8;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(-5,-27);ctx.lineTo(-8,-3);ctx.moveTo(5,-27);ctx.lineTo(9,-3);ctx.stroke();
      ctx.fillStyle='#e6e5d9';ctx.beginPath();ctx.moveTo(-12,-61);ctx.lineTo(10,-61);ctx.lineTo(13,-30);ctx.lineTo(-13,-30);ctx.closePath();ctx.fill();
      ctx.fillStyle='#408c6a';ctx.fillRect(-12,-66,24,22);
      ctx.fillStyle='#dab69a';ctx.beginPath();ctx.arc(0,-73,9,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#163047';ctx.beginPath();ctx.arc(0,-77,10,Math.PI,0);ctx.fill();ctx.restore();
    }
  }

  function ballPosition() {
    const d = state.delivery;
    if (!d) return null;
    const progress = Math.min(1, d.elapsed / d.duration);
    const t = Math.max(0, Math.min(1, (progress - .47) / .53));
    const ease = t * t * (3 - 2 * t);
    if (portraitMode) return { x: 480 + Math.sin(t * Math.PI) * 35, y: 220 + ease * 78 - Math.sin(t * Math.PI) * 14, r: 5 + ease * 6, t };
    return { x: 246 + ease * 490, y: 262 + ease * 115 - Math.sin(t * Math.PI) * 52 + Math.sin(t * 8 + d.swing) * 3, r: 4 + ease * 5, t };
  }

  function drawBall() {
    let pos = ballPosition();
    if (state.lastShot && state.lastShot.elapsed < 1.2) {
      const s = state.lastShot, t = Math.min(1, s.elapsed / 1.2), eased = t * (2 - t);
      const x = portraitMode ? 480 + s.dx * 150 * eased : 748 + s.dx * eased;
      const y = portraitMode ? 292 - 185 * eased - Math.sin(t * Math.PI) * 72 : 365 - 194 * eased - Math.sin(t * Math.PI) * 116;
      ctx.save(); ctx.globalAlpha = 1 - t * .45; ctx.strokeStyle = '#fff1c466'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - 38, y + 14); ctx.lineTo(x, y); ctx.stroke();
      ctx.fillStyle = '#df5555'; ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle='#f6e4ce';ctx.lineWidth=1;ctx.beginPath();ctx.arc(x,y,5,-1.2,1.2);ctx.stroke();ctx.restore(); pos = null;
    }
    if (pos) {
      ctx.fillStyle = '#f1e6cf'; ctx.beginPath(); ctx.arc(pos.x, pos.y, pos.r + 2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ca4848'; ctx.beginPath(); ctx.arc(pos.x, pos.y, pos.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#f6ded0'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(pos.x, pos.y, pos.r - .8, -.9, 1.1); ctx.stroke();
    }
  }

  function drawOverlay() {
    if (state.mode === 'ready' && state.balls === 0 && !state.ended) {
      roundedRect(328, 77, 304, 42, 21, '#071321b9');
      ctx.fillStyle = '#d5ef92'; ctx.font = '800 12px DM Sans, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('YOUR INNINGS. YOUR MOMENT.', 480, 103);
    }
    if (state.result) {
      roundedRect(342, 142, 276, 82, 12, '#091426e8');
      ctx.textAlign = 'center'; ctx.fillStyle = state.result.wicket ? '#ff8a85' : '#e1fa9d'; ctx.font = '900 29px Barlow Condensed, sans-serif'; ctx.fillText(state.result.label, 480, 179);
      ctx.fillStyle = '#fff'; ctx.font = '700 11px DM Sans, sans-serif'; ctx.fillText(state.result.copy, 480, 203);
    }
    ctx.textAlign = 'left';
  }

  function render(now) {
    const delta = Math.min(.04, (now - previous) / 1000); previous = now; state.time += delta;
    if (state.delivery && state.mode === 'flying') {
      state.delivery.elapsed += delta;
      const p = ballPosition(); needle.style.left = `${Math.max(0, Math.min(100, p.t * 100))}%`; timingBar.classList.add('active');
      if (state.delivery.elapsed >= state.delivery.duration) missDelivery(true);
    } else timingBar.classList.remove('active');
    if (state.mode === 'after' && state.result && now >= state.result.until) {
      state.result = null;
      if ((state.target > 0 && state.runs >= state.target) || state.wickets >= 10 || state.balls >= state.maxOvers * 6) endInnings();
      else { state.mode = 'ready'; panel.classList.remove('bowling'); $('action-label').textContent = 'FACE NEXT BALL'; $('commentary').textContent = 'Set your shot. The next delivery is coming.'; }
    }
    if (state.lastShot) { state.lastShot.elapsed += delta; if (state.lastShot.elapsed > 1.2) state.lastShot = null; }
    swingTimer = Math.max(0, swingTimer - delta);
    bowlerFollowTimer = Math.max(0, bowlerFollowTimer - delta);
    window.cricket3d?.update({
      mode: state.mode,
      progress: state.delivery ? state.delivery.elapsed / state.delivery.duration : 0,
      swing: swingTimer,
      shot: state.lastShot?.elapsed || 0,
      direction: state.lastShot?.dx || 0,
      runs: state.lastShot?.runs || 0,
      time: state.time
    });
    if (!document.body.classList.contains('has-3d')) draw();
    requestAnimationFrame(render);
  }

  function draw() {
    ctx.setTransform(scale, 0, 0, scale, 0, 0); ctx.clearRect(0, 0, width, height);
    drawRealMatchScene(); drawMovingPlayers(); drawBall(); drawOverlay();
    if (state.mode === 'flying') {
      roundedRect(28, 40, 145, 32, 16, '#091525cb'); ctx.fillStyle = '#f0f3f4'; ctx.font = '800 10px DM Sans,sans-serif'; ctx.fillText('PACE', 44, 60);
      ctx.fillStyle = '#cfef81'; ctx.font = '800 11px Barlow Condensed,sans-serif'; ctx.fillText(`${state.delivery.speed} KM/H`, 99, 61);
    }
  }

  function updateHUD() {
    $('runs').textContent = state.runs; $('wickets').textContent = state.wickets;
    $('overs').textContent = `${Math.floor(state.balls / 6)}.${state.balls % 6}`;
    const remaining = Math.max(0, state.maxOvers * 6 - state.balls);
    $('balls-left').textContent = `${remaining} BALL${remaining === 1 ? '' : 'S'} LEFT`;
    $('ball-meter').setAttribute('aria-label', `${remaining} balls remaining`);
    const segments = 24, filled = Math.round(state.balls / (state.maxOvers * 6) * segments);
    $('ball-meter').innerHTML = Array.from({ length: segments }, (_, i) => `<i class="ball-dot${i < filled ? (state.result?.wicket && i === filled - 1 ? ' wicket' : ' played') : ''}"></i>`).join('');
    $('overs-format').textContent = `of ${state.maxOvers}`;
    $('target-label').textContent = state.match?.format === 'test' ? 'TEST SESSION' : state.match?.batFirst ? 'INNINGS SCORE GOAL' : 'TARGET TO WIN';
    $('target-value').textContent = state.target ? `${state.target} runs` : `DAY 1 · ${state.maxOvers} OVERS`;
    if (state.match) $('batting-team-label').textContent = `${state.match.home.name.toUpperCase()} BATTING`;
    $('reviews-left').textContent = `${state.reviews} LEFT`;
  }

  function bowl() {
    if (!state.match || state.mode !== 'ready' || state.ended) return;
    const duration = 1.18 + Math.random() * .33;
    state.delivery = { elapsed: 0, duration, ideal: duration * .89, speed: 128 + Math.floor(Math.random() * 21), swing: Math.random() * 2 };
    state.mode = 'flying'; panel.classList.add('bowling'); $('commentary').textContent = 'Here comes the delivery — watch it onto the bat.';
    $('innings-label').textContent = 'DELIVERY IN PLAY'; sound(180, .18, 'triangle');
  }

  function finishBall(outcome, reviewed = false) {
    if (!reviewed && outcome.wicket && outcome.reviewType && state.reviews > 0) {
      state.pendingDecision = outcome;
      state.mode = 'review';
      $('drs-title').textContent = outcome.reviewType === 'caught' ? 'The batter is caught.' : 'The umpire says LBW.';
      $('drs-copy').textContent = `Captain ${state.match?.squad?.[0]?.name?.split(' ')[1] || 'Captain'}, challenge the decision? ${state.reviews} reviews remain.`;
      $('drs-status').textContent = outcome.reviewType === 'caught' ? 'CHECKING · BAT OR GLOVE' : 'CHECKING · PITCHING / IMPACT / WICKETS';
      $('drs-overlay').classList.remove('hidden');
      return;
    }
    applyBallOutcome(outcome);
  }

  function applyBallOutcome({ runs = 0, wicket = false, label, copy, dx = 0 }) {
    state.balls++;
    if (wicket) state.wickets++; else state.runs += runs;
    state.mode = 'after'; state.delivery = null;
    bowlerFollowTimer = .52;
    state.result = { wicket, label, copy, until: performance.now() + 1200 };
    if (runs === 4 || runs === 6) { sound(runs === 6 ? 740 : 620, .32, 'triangle'); $('commentary').textContent = runs === 6 ? 'SIX! That is right out of the ground!' : 'FOUR! A beautiful shot into the gap.'; }
    else if (wicket) { sound(150, .3, 'sawtooth'); $('commentary').textContent = 'The field erupts. One wicket down.'; }
    else { sound(440 + runs * 60, .15, 'sine'); $('commentary').textContent = runs ? `${runs} run${runs === 1 ? '' : 's'} taken. Keep the scoreboard moving.` : 'A dot ball. Reset and watch the next one.'; }
    state.lastShot = dx || wicket ? { elapsed: 0, dx: dx || (wicket ? -120 : 0), runs } : null;
    panel.classList.remove('bowling'); $('innings-label').textContent = state.match?.batFirst ? '1ST INNINGS · BAT' : '2ND INNINGS · CHASE';
    $('last-ball').querySelector('b').textContent = wicket ? 'WICKET' : runs === 0 ? 'DOT BALL' : `${runs} RUN${runs === 1 ? '' : 'S'}${runs === 4 || runs === 6 ? '!' : ''}`;
    updateHUD();
  }

  function swing() {
    if (state.mode !== 'flying' || !state.delivery) return;
    swingTimer = .5;
    const d = state.delivery, difference = d.elapsed - d.ideal, absolute = Math.abs(difference);
    const direction = { left: -270, straight: 0, right: 270 }[state.shot];
    state.mode = 'after';
    if (absolute < Math.max(.075, d.duration * .058)) {
      const fieldEffect = state.match?.field === 'attack' ? .1 : state.match?.field === 'defend' ? -.1 : 0;
      const sixChance = Math.max(.1, Math.min(.8, (state.shot === 'straight' ? .52 : .35) + fieldEffect));
      const runs = Math.random() < sixChance ? 6 : 4;
      finishBall({ runs, label: runs === 6 ? 'SIX!' : 'PERFECT FOUR!', copy: state.shot === 'straight' ? 'Right off the middle. Pick that one up!' : 'Timed sweetly and placed into the open grass.', dx: direction });
    } else if (absolute < d.duration * .15) {
      const outcome = Math.random();
      const runs = outcome < .34 ? 4 : outcome < .69 ? 2 : 1;
      finishBall({ runs, label: 'GOOD TIMING', copy: `A tidy ${runs} ${runs === 1 ? 'run' : 'runs'} into the ${state.shot === 'left' ? 'covers' : state.shot === 'right' ? 'leg side' : 'open field'}.`, dx: direction * .8 });
    } else if (absolute < d.duration * .28) {
      const catchChance = state.match?.field === 'attack' ? .29 : state.match?.field === 'defend' ? .14 : .22;
      if (Math.random() < catchChance) finishBall({ wicket: true, reviewType: 'caught', label: 'CAUGHT!', copy: 'A mistimed loft and safe hands in the deep.' });
      else finishBall({ runs: 1, label: 'THICK EDGE', copy: 'It squirts away. The batter gets a single.', dx: direction * .3 });
    } else if (Math.random() < (difference > 0 ? .42 : .24)) {
      finishBall({ wicket: true, reviewType: difference > 0 ? null : 'lbw', label: difference > 0 ? 'BOWLED!' : 'LBW!', copy: difference > 0 ? 'Through the gate. The stumps are rattled.' : 'The ball beats the bat and clips the pads.' });
    } else finishBall({ runs: 0, label: difference > 0 ? 'BEATEN!' : 'TOO EARLY', copy: 'No run. Keep your eyes on the next delivery.' });
  }

  function missDelivery(automatic = false) {
    if (state.mode !== 'flying') return;
    const caught = Math.random() < .3;
    finishBall({ wicket: caught, label: caught ? 'BOWLED!' : 'DOT BALL', copy: automatic ? (caught ? 'The ball sneaks through and clips the stumps.' : 'The keeper gathers it cleanly. No run.') : 'The ball beats the bat.' });
  }

  function endInnings() {
    state.ended = true; state.mode = 'over'; panel.classList.remove('bowling');
    $('innings-label').textContent = 'INNINGS COMPLETE';
    const won = state.target > 0 && state.runs >= state.target;
    $('result-title').textContent = won ? 'You own the moment.' : state.wickets >= 10 ? 'The innings closes.' : state.match?.format === 'test' ? 'Stumps for the day.' : 'Time to take a bow.';
    $('result-score').textContent = `${state.runs} / ${state.wickets}  ·  ${Math.floor(state.balls / 6)}.${state.balls % 6} overs`;
    $('result-copy').textContent = state.target === 0 ? `A full day’s Test session: ${state.runs} runs for ${state.wickets} wickets.` : won ? `Target ${state.target} reached with ${Math.max(0, state.maxOvers * 6 - state.balls)} balls to spare. What a finish.` : `${state.runs} runs on the board. ${Math.max(0, state.target - state.runs)} more would have reached the target.`;
    $('result-overlay').classList.remove('hidden'); sound(won ? 800 : 220, .5, 'triangle');
  }

  function restart() {
    Object.assign(state, { runs: 0, wickets: 0, balls: 0, mode: 'ready', delivery: null, lastShot: null, result: null, ended: false, reviews: 2, pendingDecision: null });
    $('drs-overlay').classList.add('hidden');
    panel.classList.remove('bowling'); $('result-overlay').classList.add('hidden'); $('last-ball').querySelector('b').textContent = '—'; $('innings-label').textContent = state.match?.batFirst ? '1ST INNINGS · BAT' : '2ND INNINGS · CHASE'; $('commentary').textContent = 'The crowd is ready. Set your fielding eye.'; $('action-label').textContent = 'FACE NEXT BALL'; updateHUD();
  }

  shots.forEach((button) => button.addEventListener('click', () => {
    state.shot = button.dataset.shot; shots.forEach((b) => b.classList.toggle('active', b === button));
  }));
  $('action-button').addEventListener('click', bowl);
  let sliderPointerActive = false;
  shotSlider?.addEventListener('pointerdown', () => { sliderPointerActive = true; });
  shotSlider?.addEventListener('pointerup', () => { if (sliderPointerActive) swing(); sliderPointerActive = false; });
  shotSlider?.addEventListener('pointercancel', () => { sliderPointerActive = false; });
  shotSlider?.addEventListener('change', () => { if (!sliderPointerActive) swing(); });
  $('restart-button').addEventListener('click', restart);
  $('accept-call').addEventListener('click', () => {
    if (!state.pendingDecision) return;
    const decision = state.pendingDecision; state.pendingDecision = null;
    $('drs-overlay').classList.add('hidden');
    applyBallOutcome(decision);
  });
  $('request-review').addEventListener('click', () => {
    if (!state.pendingDecision || state.reviews <= 0) return;
    state.reviews--; updateHUD();
    const decision = state.pendingDecision;
    $('request-review').disabled = true; $('accept-call').disabled = true;
    $('drs-status').textContent = 'REPLAY RUNNING · TRACKING THE BALL';
    window.setTimeout(() => {
      const overturned = Math.random() < (decision.reviewType === 'caught' ? .34 : .39);
      if (overturned) state.reviews = Math.min(2, state.reviews + 1);
      $('drs-status').textContent = overturned ? 'DECISION OVERTURNED · NOT OUT' : 'UMPIRE’S CALL · DECISION STANDS';
      $('drs-title').textContent = overturned ? 'Not out!' : 'The call stands.';
      $('drs-copy').textContent = overturned ? 'The replay shows the batter survived. Review retained.' : 'The third umpire confirms the original decision.';
      window.setTimeout(() => {
        $('drs-overlay').classList.add('hidden'); $('request-review').disabled = false; $('accept-call').disabled = false;
        state.pendingDecision = null;
        if (overturned) applyBallOutcome({ runs: 0, wicket: false, label: 'NOT OUT · REVIEW WON', copy: 'The replay saves the batter. No wicket.' });
        else applyBallOutcome(decision);
      }, 850);
    }, 1400);
  });
  window.addEventListener('boundary-match-start', (event) => {
    document.body.classList.add('in-match');
    if (window.matchMedia('(max-width: 800px) and (orientation: portrait)').matches) enterLandscapeFullscreen();
    window.dispatchEvent(new Event('resize'));
    const match = event.detail;
    window.cricket3d?.setTeams(match.home.colors, match.away.colors);
    state.match = match;
    state.maxOvers = match.overs || formats.quick.overs;
    state.target = match.target || 0;
    if (!match.batFirst && state.target > 0) state.target = Math.round(state.target * (.88 + Math.random() * .24));
    state.reviews = 2;
    $('home-team-name').textContent = `${match.home.flag} ${match.home.name.toUpperCase()}`;
    $('away-team-name').textContent = `${match.away.flag} ${match.away.name.toUpperCase()}`;
    $('series-label').textContent = `${match.label.toUpperCase()} · CENTRAL GROUND`;
    $('innings-label').textContent = match.batFirst ? '1ST INNINGS · BAT' : '2ND INNINGS · CHASE';
    $('commentary').textContent = match.batFirst
      ? `${match.home.name} won the toss and chose to bat. ${match.field} field is set.`
      : state.target ? `${match.away.name} set ${state.target} runs. ${match.home.name} walk out to chase.`
        : `${match.away.name} completed the first innings. ${match.home.name} take the crease for a Test chase.`;
    $('last-ball').querySelector('b').textContent = '—';
    updateHUD();
  });
  $('sound-toggle').addEventListener('click', (event) => {
    state.sound = !state.sound; event.currentTarget.setAttribute('aria-pressed', String(state.sound)); event.currentTarget.textContent = state.sound ? '♫' : '♪̸';
  });
  window.addEventListener('keydown', (event) => {
    if (event.code === 'Space') { event.preventDefault(); if (state.mode === 'ready') bowl(); else swing(); }
    if (event.code === 'Enter' && state.mode === 'ready') bowl();
    if (event.code === 'ArrowLeft') document.querySelector('[data-shot="left"]').click();
    if (event.code === 'ArrowDown' || event.code === 'ArrowUp') document.querySelector('[data-shot="straight"]').click();
    if (event.code === 'ArrowRight') document.querySelector('[data-shot="right"]').click();
  });
  updateHUD(); requestAnimationFrame(render);
})();
