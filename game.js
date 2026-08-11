(() => {
  "use strict";

  const GAME_WIDTH = 960;
  const GAME_HEIGHT = 460;
  const GROUND_Y = 374;
  const PLAYER_X = 132;
  const SPRITE_FRAME_WIDTH = 543;
  const SPRITE_FRAME_HEIGHT = 724;
  const PLAYER_SPRITE_WIDTH = 108;
  const PLAYER_SPRITE_HEIGHT = 144;
  const SPRITE_FRAME_LEFT_CROP = [0, 76, 0, 0];
  const DAY_CYCLE_SECONDS = 208;
  const BACKGROUND_SCENES = [
    "assets/backgrounds/shop-morning.webp",
    "assets/backgrounds/blue-house-day.webp",
    "assets/backgrounds/coastal-road-day.webp",
    "assets/backgrounds/seawall-sky-day.webp",
    "assets/backgrounds/rocky-shore-day.webp",
    "assets/backgrounds/quiet-bay-day.webp",
    "assets/backgrounds/white-wall-noon.webp",
    "assets/backgrounds/green-bridge-afternoon.webp",
    "assets/backgrounds/retro-cafe-golden.webp",
    "assets/backgrounds/japanese-store-evening.webp",
    "assets/backgrounds/rainy-crossing-dusk.webp",
    "assets/backgrounds/city-night.webp",
    "assets/backgrounds/aquarium-night.webp",
  ];

  const DAY_PALETTES = [
    { at: 0, skyTop: [113,179,222], skyMiddle: [255,205,180], skyBottom: [255,235,198], ocean: [91,176,205], oceanLight: [211,240,238], sand: [242,210,158], sandShadow: [213,172,111] },
    { at: 0.3, skyTop: [120,211,244], skyMiddle: [220,246,251], skyBottom: [255,247,213], ocean: [103,198,226], oceanLight: [232,252,251], sand: [246,220,172], sandShadow: [225,190,134] },
    { at: 0.58, skyTop: [68,78,145], skyMiddle: [230,119,139], skyBottom: [255,184,117], ocean: [83,125,167], oceanLight: [232,179,170], sand: [211,164,130], sandShadow: [170,119,100] },
    { at: 0.78, skyTop: [9,18,52], skyMiddle: [27,45,91], skyBottom: [74,80,126], ocean: [34,66,103], oceanLight: [107,129,157], sand: [128,121,128], sandShadow: [87,80,96] },
    { at: 1, skyTop: [113,179,222], skyMiddle: [255,205,180], skyBottom: [255,235,198], ocean: [91,176,205], oceanLight: [211,240,238], sand: [242,210,158], sandShadow: [213,172,111] },
  ];

  const clamp01 = (value) => Math.min(1, Math.max(0, value));
  const smoothstep = (value) => {
    const x = clamp01(value);
    return x * x * (3 - 2 * x);
  };
  const mix = (from, to, amount) => Math.round(from + (to - from) * amount);
  const mixColor = (from, to, amount) =>
    `rgb(${mix(from[0], to[0], amount)}, ${mix(from[1], to[1], amount)}, ${mix(from[2], to[2], amount)})`;

  function paletteAt(phase) {
    const nextIndex = DAY_PALETTES.findIndex((stop) => phase <= stop.at);
    const rightIndex = Math.max(1, nextIndex);
    const left = DAY_PALETTES[rightIndex - 1];
    const right = DAY_PALETTES[rightIndex];
    const amount = smoothstep((phase - left.at) / (right.at - left.at));
    return {
      skyTop: mixColor(left.skyTop, right.skyTop, amount),
      skyMiddle: mixColor(left.skyMiddle, right.skyMiddle, amount),
      skyBottom: mixColor(left.skyBottom, right.skyBottom, amount),
      ocean: mixColor(left.ocean, right.ocean, amount),
      oceanLight: mixColor(left.oceanLight, right.oceanLight, amount),
      sand: mixColor(left.sand, right.sand, amount),
      sandShadow: mixColor(left.sandShadow, right.sandShadow, amount),
    };
  }

  const canvas = document.querySelector("#game");
  const context = canvas.getContext("2d");
  const canvasWrap = document.querySelector("#canvas-wrap");
  const overlay = document.querySelector("#game-overlay");
  const overlayLabel = document.querySelector("#overlay-label");
  const overlayTitle = document.querySelector("#overlay-title");
  const overlayText = document.querySelector("#overlay-text");
  const startButton = document.querySelector("#start-button");
  const startLabel = document.querySelector("#start-label");
  const mobileJump = document.querySelector("#mobile-jump");
  const soundButton = document.querySelector("#sound-button");
  const musicButton = document.querySelector("#music-button");
  const musicVolume = document.querySelector("#music-volume");
  const volumeControl = document.querySelector("#volume-control");
  const backgroundMusic = document.querySelector("#background-music");
  const scoreElement = document.querySelector("#score");
  const treatsElement = document.querySelector("#treats");
  const bestElement = document.querySelector("#best");

  let mode = "ready";
  let soundOn = true;
  let musicOn = true;
  const storedVolume = Number(
    window.localStorage.getItem("run-away-music-volume") || 45,
  );
  let volume = Number.isFinite(storedVolume)
    ? Math.min(100, Math.max(0, storedVolume))
    : 45;
  let best = Number(window.localStorage.getItem("run-away-best") || 0);
  let sprite = null;
  let backgroundScenes = [];
  const collectibleImages = { popsicle: null, cocktail: null };

  const game = {
    y: GROUND_Y - 112,
    velocity: 0,
    scroll: 0,
    speed: 6,
    score: 0,
    treats: 0,
    nextSpawn: 720,
    nextCollectible: 470,
    obstacles: [],
    collectibles: [],
    sparkles: [],
    lastTime: 0,
    runFrame: 0,
    cycleTime: 0,
  };

  const padScore = (value) => String(Math.floor(value)).padStart(4, "0");

  function updateStats() {
    scoreElement.textContent = padScore(game.score);
    treatsElement.textContent = String(game.treats);
    bestElement.textContent = padScore(best);
  }

  function loadSprite() {
    const image = new Image();
    image.src = "assets/runaway-sprite.png?v=13";
    image.onload = () => {
      sprite = image;
    };
  }

  function loadBackgrounds() {
    backgroundScenes = BACKGROUND_SCENES.map(() => new Image());

    const loadNext = (index) => {
      if (index >= BACKGROUND_SCENES.length) return;
      const image = backgroundScenes[index];
      image.decoding = "async";
      image.onload = () => loadNext(index + 1);
      image.onerror = () => loadNext(index + 1);
      image.src = BACKGROUND_SCENES[index];
    };

    // Mobile Chrome can pause canvas painting while many large WebP files are
    // decoded at once. Loading the locations in order keeps the first frame
    // responsive and lets later scenes arrive before the cycle reaches them.
    loadNext(0);
  }

  function loadCollectibles() {
    ["popsicle", "cocktail"].forEach((type) => {
      const image = new Image();
      image.src = `assets/collectibles/${type}.png?v=14`;
      image.onload = () => {
        collectibleImages[type] = image;
      };
    });
  }

  function beep(frequency, duration = 0.08) {
    if (!soundOn) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;

    const audio = new AudioContextClass();
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.06, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + duration);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start();
    oscillator.stop(audio.currentTime + duration);
  }

  function resetGame() {
    game.y = GROUND_Y - 112;
    game.velocity = 0;
    game.scroll = 0;
    game.speed = 6;
    game.score = 0;
    game.treats = 0;
    game.nextSpawn = 720;
    game.nextCollectible = 470;
    game.obstacles = [];
    game.collectibles = [];
    game.sparkles = [];
    game.lastTime = performance.now();
    game.runFrame = 0;
    game.cycleTime = 0;
    updateStats();
  }

  function startGame() {
    resetGame();
    mode = "playing";
    overlay.hidden = true;
    if (musicOn) {
      backgroundMusic.play().catch(() => undefined);
    }
  }

  function endGame() {
    mode = "over";
    const finalScore = Math.floor(game.score);
    best = Math.max(best, finalScore);
    window.localStorage.setItem("run-away-best", String(best));
    updateStats();
    overlayLabel.textContent = "ОЙ! ПРЕПЯТСТВИЕ";
    overlayTitle.textContent = "RUN AWAY снова?";
    overlayText.textContent = `Твой результат: ${finalScore}. Ещё одна попытка?`;
    startLabel.textContent = "ЕЩЁ РАЗ";
    overlay.hidden = false;
    beep(150, 0.2);
  }

  function jump() {
    if (mode === "ready" || mode === "over") {
      startGame();
      return;
    }

    if (game.y >= GROUND_Y - 114) {
      game.velocity = -15.8;
      beep(520);
    }
  }

  function drawPixelGirl(ctx, x, y, frame, jumping) {
    const px = 4;
    const rect = (rx, ry, width, height, color) => {
      ctx.fillStyle = color;
      ctx.fillRect(
        Math.round(x + rx * px),
        Math.round(y + ry * px),
        width * px,
        height * px,
      );
    };

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    const bounce = jumping ? 0 : frame % 2 === 0 ? 0 : 1;
    ctx.translate(0, bounce * px);

    rect(4, 0, 8, 2, "#302a3a");
    rect(2, 2, 12, 7, "#302a3a");
    rect(1, 5, 3, 9, "#302a3a");
    rect(12, 5, 3, 11, "#302a3a");
    rect(4, 3, 8, 7, "#ffd9c9");
    rect(5, 5, 1, 1, "#3c3552");
    rect(10, 5, 1, 1, "#3c3552");
    rect(7, 8, 3, 1, "#df799b");
    rect(5, 10, 7, 2, "#effaff");
    rect(4, 12, 9, 6, "#79c9ed");
    rect(3, 14, 2, 5, "#ffd9c9");
    rect(12, 13, 2, 5, "#ffd9c9");
    rect(5, 18, 7, 2, "#f6fbff");

    if (jumping) {
      rect(5, 20, 3, 5, "#fff7ed");
      rect(10, 19, 3, 4, "#fff7ed");
      rect(3, 24, 5, 2, "#ffffff");
      rect(12, 22, 4, 2, "#ffffff");
    } else if (frame % 4 < 2) {
      rect(5, 20, 3, 7, "#fff7ed");
      rect(10, 20, 3, 5, "#fff7ed");
      rect(3, 26, 5, 2, "#ffffff");
      rect(11, 24, 5, 2, "#ffffff");
    } else {
      rect(5, 20, 3, 5, "#fff7ed");
      rect(10, 20, 3, 7, "#fff7ed");
      rect(3, 24, 5, 2, "#ffffff");
      rect(10, 26, 5, 2, "#ffffff");
    }

    rect(0, 7, 2, 1, "#6b5a83");
    rect(-1, 8, 2, 1, "#8c76a2");
    ctx.restore();
  }

  function drawFallbackBackground(ctx, scroll, phase, time) {
    const palette = paletteAt(phase);
    const sky = ctx.createLinearGradient(0, 0, 0, GAME_HEIGHT);
    sky.addColorStop(0, palette.skyTop);
    sky.addColorStop(0.56, palette.skyMiddle);
    sky.addColorStop(1, palette.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    const nightFade = smoothstep((phase - 0.61) / 0.13) *
      (1 - smoothstep((phase - 0.9) / 0.1));
    const starsAlpha = nightFade * 0.9;
    for (let index = 0; index < 32; index += 1) {
      const x = (index * 137 + 31) % GAME_WIDTH;
      const y = 24 + ((index * 71) % 184);
      const twinkle = 0.45 + Math.sin(time * 0.0022 + index * 1.73) * 0.3;
      const size = index % 7 === 0 ? 3 : 2;
      ctx.fillStyle = `rgba(242,248,255,${starsAlpha * twinkle})`;
      ctx.fillRect(x, y, size, size);
    }

    const sunProgress = clamp01(phase / 0.67);
    const sunAlpha = 1 - smoothstep((phase - 0.55) / 0.12);
    if (sunAlpha > 0.01) {
      const sunX = 92 + sunProgress * 786;
      const sunY = 205 - Math.sin(sunProgress * Math.PI) * 155;
      ctx.save();
      ctx.globalAlpha = sunAlpha;
      ctx.fillStyle = "rgba(255,226,146,.18)";
      ctx.fillRect(sunX - 23, sunY - 23, 66, 66);
      ctx.fillStyle = "rgba(255,226,146,.3)";
      ctx.fillRect(sunX - 13, sunY - 13, 46, 46);
      ctx.fillStyle = "#ffe69b";
      ctx.fillRect(sunX, sunY, 20, 20);
      ctx.restore();
    }

    const moonProgress = clamp01((phase - 0.59) / 0.41);
    const moonAlpha = smoothstep((phase - 0.59) / 0.11) *
      (1 - smoothstep((phase - 0.94) / 0.06));
    if (moonAlpha > 0.01) {
      const moonX = 84 + moonProgress * 780;
      const moonY = 190 - Math.sin(moonProgress * Math.PI) * 142;
      ctx.save();
      ctx.globalAlpha = moonAlpha;
      ctx.fillStyle = "rgba(218,235,255,.15)";
      ctx.fillRect(moonX - 18, moonY - 18, 58, 58);
      ctx.fillStyle = "#e6f1ff";
      ctx.fillRect(moonX, moonY, 24, 24);
      ctx.fillStyle = palette.skyTop;
      ctx.fillRect(moonX + 9, moonY - 3, 21, 21);
      ctx.restore();
    }

    const cloudAlpha = 0.72 - nightFade * 0.49;
    ctx.fillStyle = `rgba(255,255,255,${cloudAlpha})`;
    for (let index = 0; index < 5; index += 1) {
      const x = ((index * 250 - scroll * 0.12) % 1250) - 80;
      const y = 62 + (index % 3) * 38;
      ctx.fillRect(x, y, 80, 16);
      ctx.fillRect(x + 18, y - 18, 52, 20);
      ctx.fillRect(x + 40, y - 8, 70, 24);
    }

    ctx.fillStyle = palette.ocean;
    ctx.fillRect(0, 232, GAME_WIDTH, 104);
    ctx.fillStyle = palette.oceanLight;
    ctx.globalAlpha = 0.55;
    for (let index = 0; index < 12; index += 1) {
      const waveX = ((index * 110 - scroll * 0.3) % 1320) - 120;
      ctx.fillRect(waveX, 258 + (index % 3) * 20, 54, 3);
    }
    ctx.globalAlpha = 1;

    ctx.fillStyle = palette.sand;
    ctx.fillRect(0, 326, GAME_WIDTH, 134);
    ctx.fillStyle = palette.sandShadow;
    ctx.fillRect(0, GROUND_Y + 25, GAME_WIDTH, 4);
    for (let index = 0; index < 16; index += 1) {
      const x = ((index * 73 - scroll) % 1168) - 100;
      ctx.fillStyle = index % 2 ? palette.sandShadow : palette.skyBottom;
      ctx.globalAlpha = index % 2 ? 0.62 : 0.42;
      ctx.fillRect(x, 428 + (index % 2) * 10, 18, 3);
    }
    ctx.globalAlpha = 1;
    drawAsphaltTrack(ctx, scroll, phase);
  }

  function drawSceneCover(ctx, image, pan) {
    const scale = Math.max(
      GAME_WIDTH / image.naturalWidth,
      GAME_HEIGHT / image.naturalHeight,
    );
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    const overflowX = Math.max(0, width - GAME_WIDTH);
    const overflowY = Math.max(0, height - GAME_HEIGHT);
    const x = -overflowX * (0.16 + pan * 0.68);
    const y = -overflowY * 0.56;
    ctx.drawImage(image, x, y, width, height);
  }

  function canDrawImage(image) {
    return Boolean(image?.complete && image.naturalWidth > 0 && image.naturalHeight > 0);
  }

  function drawAsphaltTrack(ctx, scroll, phase) {
    const night = smoothstep((phase - 0.68) / 0.14) *
      (1 - smoothstep((phase - 0.96) / 0.04));
    const road = ctx.createLinearGradient(0, GROUND_Y, 0, GAME_HEIGHT);
    road.addColorStop(0, night > 0.35 ? "#36434d" : "#596a70");
    road.addColorStop(1, night > 0.35 ? "#18252f" : "#34464d");
    ctx.fillStyle = road;
    ctx.fillRect(0, GROUND_Y, GAME_WIDTH, GAME_HEIGHT - GROUND_Y);

    ctx.fillStyle = night > 0.35 ? "#81909a" : "#c8d2d1";
    ctx.fillRect(0, GROUND_Y - 4, GAME_WIDTH, 4);
    ctx.fillStyle = night > 0.35 ? "#25343e" : "#43565c";
    ctx.fillRect(0, GROUND_Y, GAME_WIDTH, 3);

    for (let index = 0; index < 24; index += 1) {
      const x = ((index * 83 - scroll * 0.92) % 1160) - 100;
      const y = GROUND_Y + 15 + ((index * 29) % 66);
      ctx.fillStyle = index % 3 === 0
        ? `rgba(210,224,222,${0.18 - night * 0.06})`
        : `rgba(15,32,40,${0.18 + night * 0.08})`;
      ctx.fillRect(x, y, 13 + (index % 4) * 5, index % 5 === 0 ? 3 : 2);
    }

    ctx.fillStyle = `rgba(242,239,207,${0.54 - night * 0.12})`;
    for (let index = 0; index < 8; index += 1) {
      const x = ((index * 176 - scroll * 1.15) % 1408) - 180;
      ctx.fillRect(x, GAME_HEIGHT - 18, 82, 4);
    }
  }

  function drawBackground(ctx, scroll, phase, time) {
    const scenePosition = phase * BACKGROUND_SCENES.length;
    const currentIndex = Math.floor(scenePosition) % BACKGROUND_SCENES.length;
    const nextIndex = (currentIndex + 1) % BACKGROUND_SCENES.length;
    const currentImage = backgroundScenes[currentIndex];
    const nextImage = backgroundScenes[nextIndex];
    if (!canDrawImage(currentImage)) {
      drawFallbackBackground(ctx, scroll, phase, time);
      return;
    }

    const sceneProgress = scenePosition - Math.floor(scenePosition);
    const blend = smoothstep((sceneProgress - 0.72) / 0.28);
    const pan = (Math.sin(scroll * 0.0025) + 1) / 2;

    ctx.save();
    let failed = false;
    try {
      ctx.imageSmoothingEnabled = false;
      drawSceneCover(ctx, currentImage, pan);
      if (blend > 0 && canDrawImage(nextImage)) {
        ctx.globalAlpha = blend;
        drawSceneCover(ctx, nextImage, 1 - pan);
      }
    } catch {
      failed = true;
    } finally {
      ctx.restore();
    }
    if (failed) {
      drawFallbackBackground(ctx, scroll, phase, time);
      return;
    }

    const sunset = smoothstep((phase - 0.5) / 0.11) *
      (1 - smoothstep((phase - 0.72) / 0.1));
    const night = smoothstep((phase - 0.7) / 0.12) *
      (1 - smoothstep((phase - 0.965) / 0.035));

    ctx.fillStyle = `rgba(235,112,123,${sunset * 0.11})`;
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    ctx.fillStyle = `rgba(8,20,54,${night * 0.34})`;
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    if (night > 0.08) {
      for (let index = 0; index < 24; index += 1) {
        const x = (index * 137 + 31) % GAME_WIDTH;
        const y = 20 + ((index * 71) % 210);
        const twinkle = 0.48 + Math.sin(time * 0.0022 + index * 1.73) * 0.32;
        ctx.fillStyle = `rgba(240,248,255,${night * twinkle * 0.72})`;
        const size = index % 7 === 0 ? 3 : 2;
        ctx.fillRect(x, y, size, size);
      }
    }

    const floorFade = ctx.createLinearGradient(0, 305, 0, GAME_HEIGHT);
    floorFade.addColorStop(0, "rgba(7,25,40,0)");
    floorFade.addColorStop(1, `rgba(7,25,40,${0.12 + night * 0.18})`);
    ctx.fillStyle = floorFade;
    ctx.fillRect(0, 305, GAME_WIDTH, GAME_HEIGHT - 305);

    drawAsphaltTrack(ctx, scroll, phase);
  }

  function drawObstacle(ctx, obstacle) {
    const { x, y, width, height, type } = obstacle;
    const rect = (rx, ry, rectWidth, rectHeight, color) => {
      ctx.fillStyle = color;
      ctx.fillRect(Math.round(x + rx), Math.round(y + ry), rectWidth, rectHeight);
    };

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    if (type === "puddle") {
      rect(0, 9, width, 7, "#397f9f");
      rect(8, 5, width - 20, 9, "#6fc8df");
      rect(18, 7, 31, 3, "#c9f5fb");
      rect(width - 22, 10, 13, 3, "#a2e7f3");
      ctx.restore();
      return;
    }

    if (type === "suitcase") {
      rect(9, 0, width - 18, 8, "#173c55");
      rect(13, 4, width - 26, 8, "#d9f3f5");
      rect(2, 10, width - 4, height - 14, "#173c55");
      rect(6, 14, width - 12, height - 22, "#7ebbc6");
      rect(10, 20, width - 20, 5, "#d8f3eb");
      rect(11, height - 9, 7, 7, "#173c55");
      rect(width - 18, height - 9, 7, 7, "#173c55");
      ctx.restore();
      return;
    }

    if (type === "guitar-case") {
      rect(0, 18, width, 12, "#4e372d");
      rect(7, 10, 40, 24, "#725141");
      rect(46, 14, width - 52, 17, "#725141");
      rect(12, 14, 30, 16, "#ba7a52");
      rect(52, 18, width - 63, 8, "#ba7a52");
      rect(38, 8, 16, 5, "#4e372d");
      rect(10, 31, 8, 4, "#173c55");
      rect(width - 18, 29, 8, 4, "#173c55");
      ctx.restore();
      return;
    }

    if (type === "camera") {
      rect(8, 4, width - 16, 24, "#173c55");
      rect(3, 10, width - 6, 16, "#244f63");
      rect(13, 0, 17, 8, "#173c55");
      rect(15, 9, 17, 17, "#89cee0");
      rect(19, 13, 9, 9, "#e7fbff");
      rect(20, 28, 6, 9, "#173c55");
      rect(12, 35, 5, height - 35, "#173c55");
      rect(30, 35, 5, height - 35, "#173c55");
      rect(21, 35, 5, height - 35, "#173c55");
      ctx.restore();
      return;
    }

    if (type === "cone") {
      rect(15, 0, 10, 8, "#d85e47");
      rect(11, 8, 18, 13, "#f07d52");
      rect(7, 21, 26, 15, "#f29158");
      rect(9, 17, 22, 6, "#fff4d6");
      rect(3, 36, 34, 9, "#d85e47");
      rect(0, 45, width, height - 45, "#173c55");
      ctx.restore();
      return;
    }

    if (type === "rocks") {
      rect(0, 23, width, height - 23, "#4d6770");
      rect(7, 11, 27, 23, "#607b80");
      rect(29, 4, 26, 30, "#769091");
      rect(49, 16, 18, 18, "#536f75");
      rect(12, 15, 13, 5, "#aac1b9");
      rect(35, 9, 12, 5, "#bfd0c5");
      rect(54, 20, 8, 4, "#9fb6ae");
      ctx.restore();
      return;
    }

    rect(0, 24, width, height - 24, "#d99976");
    rect(5, 14, 25, 22, "#f4c49d");
    rect(22, 4, 29, 32, "#fff0ca");
    rect(42, 17, width - 42, 19, "#e7ad82");
    rect(27, 9, 7, 18, "#d78971");
    rect(10, 19, 6, 11, "#fff7df");
    rect(width - 14, 21, 6, 10, "#fff7df");
    ctx.restore();
  }

  function drawCollectible(ctx, item, image, time) {
    const y = item.y + Math.sin(time * 0.005 + item.bob) * 6;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (image?.complete && image.naturalWidth > 0) {
      ctx.drawImage(image, item.x, y, item.width, item.height);
    } else if (item.type === "popsicle") {
      ctx.fillStyle = "#8b643e";
      ctx.fillRect(item.x + 19, y + 42, 7, 14);
      ctx.fillStyle = "#42cde8";
      ctx.fillRect(item.x + 7, y + 6, 31, 38);
      ctx.fillStyle = "#a9f4f7";
      ctx.fillRect(item.x + 12, y + 10, 7, 22);
    } else {
      ctx.fillStyle = "#a9f4f7";
      ctx.fillRect(item.x + 9, y + 16, 32, 29);
      ctx.fillStyle = "#42cde8";
      ctx.fillRect(item.x + 12, y + 20, 26, 22);
      ctx.fillStyle = "#dffbff";
      ctx.fillRect(item.x + 22, y + 44, 6, 9);
      ctx.fillRect(item.x + 14, y + 52, 22, 4);
    }
    ctx.restore();
  }

  function drawSparkle(ctx, sparkle) {
    const alpha = clamp01(sparkle.life / sparkle.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = sparkle.life > sparkle.maxLife * 0.5 ? "#d9fbff" : "#38c9ee";
    const size = Math.max(2, Math.round(sparkle.size * alpha));
    ctx.fillRect(Math.round(sparkle.x - size / 2), Math.round(sparkle.y - size / 2), size, size);
    ctx.restore();
  }

  function drawPlayerShadow(ctx, playerY) {
    const jumpHeight = Math.max(0, GROUND_Y - 112 - playerY);
    const scale = Math.max(0.38, 1 - jumpHeight / 180);
    ctx.save();
    ctx.globalAlpha = Math.max(0.12, 0.34 - jumpHeight / 560);
    ctx.fillStyle = "#102936";
    ctx.beginPath();
    ctx.ellipse(PLAYER_X + 31, GROUND_Y + 2, 31 * scale, 6 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function spawnObstacle() {
    const types = [
      "shells",
      "suitcase",
      "puddle",
      "guitar-case",
      "camera",
      "cone",
      "rocks",
    ];
    const type = types[Math.floor(Math.random() * types.length)];
    const dimensions = {
      shells: { width: 65, height: 40 },
      suitcase: { width: 48, height: 58 },
      puddle: { width: 86, height: 18 },
      "guitar-case": { width: 88, height: 36 },
      camera: { width: 46, height: 64 },
      cone: { width: 40, height: 55 },
      rocks: { width: 68, height: 42 },
    }[type];

    game.obstacles.push({
      x: GAME_WIDTH + 30,
      y: GROUND_Y - dimensions.height,
      ...dimensions,
      type,
    });
    game.nextSpawn = 480 + Math.random() * 440;
  }

  function spawnCollectible() {
    const type = Math.random() < 0.76 ? "popsicle" : "cocktail";
    const dimensions = type === "popsicle"
      ? { width: 44, height: 58 }
      : { width: 50, height: 58 };
    game.collectibles.push({
      x: GAME_WIDTH + 40,
      y: GROUND_Y - 145 - Math.random() * 86,
      ...dimensions,
      collected: false,
      bob: Math.random() * 5,
      type,
    });
    game.nextCollectible = 370 + Math.random() * 430;
  }

  function updateGame(delta) {
    game.scroll += game.speed * delta;
    game.speed = Math.min(12.2, 6 + game.score / 780);
    game.score += game.speed * 0.038 * delta;
    game.velocity += 0.82 * delta;
    game.y += game.velocity * delta;

    if (game.y > GROUND_Y - 112) {
      game.y = GROUND_Y - 112;
      game.velocity = 0;
    }

    game.runFrame += 0.22 * delta;
    game.cycleTime = (game.cycleTime + delta / 60) % DAY_CYCLE_SECONDS;
    game.nextSpawn -= game.speed * delta;
    game.nextCollectible -= game.speed * delta;

    if (game.nextSpawn <= 0) spawnObstacle();
    if (game.nextCollectible <= 0) spawnCollectible();

    game.obstacles.forEach((item) => {
      item.x -= game.speed * delta;
    });
    game.collectibles.forEach((item) => {
      item.x -= game.speed * delta;
    });
    game.sparkles.forEach((sparkle) => {
      sparkle.x += sparkle.vx * delta;
      sparkle.y += sparkle.vy * delta;
      sparkle.vy += 0.04 * delta;
      sparkle.life -= delta;
    });

    game.obstacles = game.obstacles.filter((item) => item.x > -120);
    game.collectibles = game.collectibles.filter(
      (item) => item.x > -80 && !item.collected,
    );
    game.sparkles = game.sparkles.filter((sparkle) => sparkle.life > 0);

    const playerBox = {
      x: PLAYER_X + 11,
      y: game.y + 8,
      width: 48,
      height: 101,
    };

    const collision = game.obstacles.some(
      (item) =>
        playerBox.x < item.x + item.width - 4 &&
        playerBox.x + playerBox.width > item.x + 6 &&
        playerBox.y < item.y + item.height &&
        playerBox.y + playerBox.height > item.y + 5,
    );

    if (collision) {
      endGame();
      return;
    }

    game.collectibles.forEach((item) => {
      const collected =
        !item.collected &&
        playerBox.x < item.x + item.width &&
        playerBox.x + playerBox.width > item.x &&
        playerBox.y < item.y + item.height &&
        playerBox.y + playerBox.height > item.y;

      if (collected) {
        item.collected = true;
        const value = item.type === "cocktail" ? 3 : 1;
        game.treats += value;
        game.score += value * 25;
        const centerX = item.x + item.width / 2;
        const centerY = item.y + item.height / 2;
        for (let index = 0; index < 7; index += 1) {
          const angle = (Math.PI * 2 * index) / 7;
          game.sparkles.push({
            x: centerX,
            y: centerY,
            vx: Math.cos(angle) * (1.4 + (index % 2) * 0.5),
            vy: Math.sin(angle) * (1.4 + (index % 3) * 0.35) - 0.35,
            life: 24,
            maxLife: 24,
            size: index % 2 === 0 ? 7 : 5,
          });
        }
        beep(item.type === "cocktail" ? 980 : 820, 0.11);
      }
    });

    updateStats();
  }

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const displayWidth = Math.max(1, rect.width || canvas.clientWidth || GAME_WIDTH);
    const width = Math.max(1, Math.floor(displayWidth * dpr));
    const height = Math.max(1, Math.floor(displayWidth * (GAME_HEIGHT / GAME_WIDTH) * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    return canvas.width / GAME_WIDTH;
  }

  function render(time) {
    try {
      const scale = resizeCanvas();
      context.setTransform(scale, 0, 0, scale, 0, 0);
      const delta = Math.min((time - (game.lastTime || time)) / 16.67, 2);
      game.lastTime = time;

      if (mode === "playing") {
        updateGame(delta);
      } else {
        game.runFrame += 0.08 * delta;
        game.scroll += 0.3 * delta;
      }

      context.clearRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
      drawBackground(
        context,
        game.scroll,
        game.cycleTime / DAY_CYCLE_SECONDS,
        time,
      );
      drawPlayerShadow(context, game.y);
      game.collectibles.forEach((item) =>
        drawCollectible(context, item, collectibleImages[item.type], time)
      );
      game.sparkles.forEach((sparkle) => drawSparkle(context, sparkle));
      game.obstacles.forEach((item) => drawObstacle(context, item));

      const isJumping = game.y < GROUND_Y - 114;
      if (sprite && canDrawImage(sprite)) {
        const spriteFrame = isJumping ? 3 : Math.floor(game.runFrame) % 3;
        const sourceCropLeft = SPRITE_FRAME_LEFT_CROP[spriteFrame];
        const sourceWidth = SPRITE_FRAME_WIDTH - sourceCropLeft;
        const destinationCropLeft =
          (sourceCropLeft / SPRITE_FRAME_WIDTH) * PLAYER_SPRITE_WIDTH;
        context.save();
        try {
          context.imageSmoothingEnabled = false;
          context.drawImage(
            sprite,
            spriteFrame * SPRITE_FRAME_WIDTH + sourceCropLeft,
            0,
            sourceWidth,
            SPRITE_FRAME_HEIGHT,
            PLAYER_X - 22 + destinationCropLeft,
            game.y - 20,
            PLAYER_SPRITE_WIDTH - destinationCropLeft,
            PLAYER_SPRITE_HEIGHT,
          );
        } catch {
          drawPixelGirl(context, PLAYER_X, game.y, Math.floor(game.runFrame), isJumping);
        } finally {
          context.restore();
        }
      } else {
        drawPixelGirl(
          context,
          PLAYER_X,
          game.y,
          Math.floor(game.runFrame),
          isJumping,
        );
      }
    } catch {
      // A single failed mobile image decode must never permanently stop the
      // animation loop. The next frame retries with the lightweight fallback.
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, canvas.width, canvas.height);
    } finally {
      window.requestAnimationFrame(render);
    }
  }

  window.addEventListener("keydown", (event) => {
    if (event.code === "Space" || event.code === "ArrowUp") {
      event.preventDefault();
      jump();
    }
  });

  canvasWrap.addEventListener("pointerdown", (event) => {
    if (event.target.closest("button")) return;
    event.preventDefault();
    jump();
  });

  startButton.addEventListener("click", startGame);
  mobileJump.addEventListener("click", jump);
  soundButton.addEventListener("click", () => {
    soundOn = !soundOn;
    soundButton.textContent = soundOn ? "SFX" : "×";
    soundButton.setAttribute(
      "aria-label",
      soundOn ? "Выключить звук" : "Включить звук",
    );
    soundButton.setAttribute("aria-pressed", String(soundOn));
  });

  musicButton.addEventListener("click", () => {
    musicOn = !musicOn;
    musicButton.textContent = musicOn ? "♫" : "×";
    musicButton.setAttribute(
      "aria-label",
      musicOn ? "Выключить музыку" : "Включить музыку",
    );
    musicButton.setAttribute("aria-pressed", String(musicOn));
    if (musicOn) {
      backgroundMusic.play().catch(() => undefined);
    } else {
      backgroundMusic.pause();
    }
  });

  function applyMusicVolume(nextVolume) {
    volume = Math.min(100, Math.max(0, Number(nextVolume)));
    backgroundMusic.volume = volume / 100;
    musicVolume.value = String(volume);
    musicVolume.style.setProperty("--volume", `${volume}%`);
    musicVolume.setAttribute("aria-valuetext", `${volume}%`);
    volumeControl.title = `Громкость музыки: ${volume}%`;
    window.localStorage.setItem("run-away-music-volume", String(volume));
  }

  musicVolume.addEventListener("input", (event) => {
    applyMusicVolume(event.target.value);
  });

  applyMusicVolume(volume);
  updateStats();
  loadSprite();
  loadBackgrounds();
  loadCollectibles();
  window.requestAnimationFrame(render);
})();
