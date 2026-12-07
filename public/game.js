(() => {
  const { STATUS_DEFS, STAGES, CLASSES, ITEM_DEFS, CLASS_ITEMS, getBaseStarCoords, getRotatedGeometry } = window.GameData;
  const { drawItemGraphic, getItemSpriteDataUrl, drawBossPortrait } = window.ItemSprites;

  const CELL_SIZE = 48;
  let GRID_COLS = 14;
  let GRID_ROWS = 10;

  let ws = null;
  let myPlayerId = null;
  let gameState = null;
  let meState = null;

  let drag = null;
  let mouseClientX = 0;
  let mouseClientY = 0;
  let hoveredBoardItemId = null;

  const floatingTexts = [];
  const itemTriggerAnim = new Map();
  let bossShakeTimer = 0;
  let bossHitFlash = 0;
  let toastTimer = null;
  let bannerTimer = null;

  // DOM 參照
  const loginOverlay = document.getElementById('login-overlay');
  const roomLobby = document.getElementById('room-lobby');
  const gameContainer = document.getElementById('game-container');
  const inputName = document.getElementById('input-name');
  const inputRoom = document.getElementById('input-room');
  const btnJoin = document.getElementById('btn-join');
  const lobbyError = document.getElementById('lobby-error');

  const lobbyRoomCodeEl = document.getElementById('lobby-room-code');
  const lobbyPlayerCountEl = document.getElementById('lobby-player-count');
  const lobbyPlayersListEl = document.getElementById('lobby-players-list');
  const stageSelectGridEl = document.getElementById('stage-select-grid');
  const classSelectGridEl = document.getElementById('class-select-grid');
  const btnStartGame = document.getElementById('btn-start-game');

  const bossPortraitCanvas = document.getElementById('boss-portrait');
  const bossPortraitCtx = bossPortraitCanvas.getContext('2d');
  const bossDebuffsRowEl = document.getElementById('boss-debuffs-row');
  const teamBuffsRowEl = document.getElementById('team-buffs-row');

  const canvas = document.getElementById('board-canvas');
  const ctx = canvas.getContext('2d');
  const pauseBadgeEl = document.getElementById('pause-badge');
  const stashDropzone = document.getElementById('stash-dropzone');
  const shopListEl = document.getElementById('shop-list');
  const stashListEl = document.getElementById('stash-list');
  const stashCountEl = document.getElementById('stash-count');
  const myClassBadgeEl = document.getElementById('my-class-badge');
  const tooltipEl = document.getElementById('tooltip');
  const toastMsgEl = document.getElementById('toast-msg');
  const bannerEl = document.getElementById('banner');

  const btnNextStage = document.getElementById('btn-next-stage');
  const btnPause = document.getElementById('btn-pause');
  const btnRefresh = document.getElementById('btn-refresh');
  const btnRestart = document.getElementById('btn-restart');
  const btnBackLobby = document.getElementById('btn-back-lobby');

  const btnTacOverdrive = document.getElementById('tac-overdrive');
  const btnTacFortify = document.getElementById('tac-fortify');
  const btnTacBreathe = document.getElementById('tac-breathe');

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  function getItemCenterPx(item) {
    const { cells } = getRotatedGeometry(item.key, item.rotation);
    let sx = 0, sy = 0;
    for (const c of cells) {
      sx += (item.x + c.x + 0.5) * CELL_SIZE;
      sy += (item.y + c.y + 0.5) * CELL_SIZE;
    }
    return { x: sx / cells.length, y: sy / cells.length };
  }

  function canPlaceClient(itemKey, gx, gy, rotation, ignoreItemId = null) {
    if (!gameState) return false;
    const { cells } = getRotatedGeometry(itemKey, rotation);
    const occupied = new Set();
    for (const it of gameState.boardItems) {
      if (it.id === ignoreItemId) continue;
      for (const c of getRotatedGeometry(it.key, it.rotation).cells) {
        occupied.add(`${it.x + c.x},${it.y + c.y}`);
      }
    }
    for (const c of cells) {
      const tx = gx + c.x;
      const ty = gy + c.y;
      if (tx < 0 || tx >= GRID_COLS || ty < 0 || ty >= GRID_ROWS) return false;
      if (occupied.has(`${tx},${ty}`)) return false;
    }
    return true;
  }

  function getCanvasGridPos(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    return {
      inside: px >= 0 && py >= 0 && px < rect.width && py < rect.height,
      px, py,
      gx: Math.floor(px / CELL_SIZE),
      gy: Math.floor(py / CELL_SIZE)
    };
  }

  function findBoardItemAt(gx, gy) {
    if (!gameState) return null;
    for (const it of gameState.boardItems) {
      for (const c of getRotatedGeometry(it.key, it.rotation).cells) {
        if (it.x + c.x === gx && it.y + c.y === gy) return it;
      }
    }
    return null;
  }

  function showToast(msg) {
    toastMsgEl.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastMsgEl.textContent = ''; }, 2800);
  }

  function showBanner(msg) {
    bannerEl.textContent = msg;
    bannerEl.classList.remove('hidden');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => { bannerEl.classList.add('hidden'); }, 4000);
  }

  function spawnFloatingText(x, y, text, color) {
    floatingTexts.push({ x, y, text, color, life: 1.05, maxLife: 1.05 });
  }

  function sendMsg(payload) {
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
  }

  function initStageCards() {
    stageSelectGridEl.innerHTML = '';
    for (const st of Object.values(STAGES)) {
      const card = document.createElement('div');
      card.className = 'stage-card';
      card.dataset.stage = String(st.stage);

      const miniCanvas = document.createElement('canvas');
      miniCanvas.width = 62;
      miniCanvas.height = 62;
      drawBossPortrait(miniCanvas.getContext('2d'), st.stage, 62, 62, { time: 0 });

      const info = document.createElement('div');
      info.className = 'stage-card-info';
      info.innerHTML = `
        <div class="stage-card-title" style="color:${st.themeColor}">第 ${st.stage} 關：${st.name}</div>
        <div class="stage-card-stats">HP ${st.hp} ｜ 攻 ${st.attackDamage} ｜ 淨化 ${st.cleanseInterval}s</div>
        <div class="stage-card-desc">${st.traitDesc}</div>
      `;

      card.appendChild(miniCanvas);
      card.appendChild(info);
      card.addEventListener('click', () => sendMsg({ type: 'select_stage', stage: st.stage }));
      stageSelectGridEl.appendChild(card);
    }
  }

  function initClassCards() {
    classSelectGridEl.innerHTML = '';
    for (const cls of Object.values(CLASSES)) {
      const names = CLASS_ITEMS[cls.id].map((k) => ITEM_DEFS[k].name).join('、');
      const card = document.createElement('div');
      card.className = 'class-card';
      card.dataset.classId = cls.id;
      card.innerHTML = `
        <div class="class-card-head" style="color:${cls.color}">${cls.icon} ${cls.name}</div>
        <div class="class-passive">被動：${cls.passiveDesc}</div>
        <div class="class-items-preview"><strong>30 件專屬道具池：</strong><br/>${names}</div>
      `;
      card.addEventListener('click', () => sendMsg({ type: 'select_class', classId: cls.id }));
      classSelectGridEl.appendChild(card);
    }
  }
  initStageCards();
  initClassCards();

  function connectAndJoin() {
    const name = inputName.value.trim() || `勇者${Math.floor(Math.random() * 90 + 10)}`;
    const room = inputRoom.value.trim().toUpperCase() || 'BOSS01';
    lobbyError.textContent = '連線中...';

    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}`);

    ws.onopen = () => ws.send(JSON.stringify({ type: 'join', name, room }));

    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'error') {
        if (!myPlayerId) lobbyError.textContent = msg.message;
        else showToast(msg.message);
        return;
      }
      if (msg.type === 'joined') {
        myPlayerId = msg.playerId;
        GRID_COLS = msg.grid.cols;
        GRID_ROWS = msg.grid.rows;
        canvas.width = GRID_COLS * CELL_SIZE;
        canvas.height = GRID_ROWS * CELL_SIZE;
        loginOverlay.classList.add('hidden');
        return;
      }
      if (msg.type === 'state') {
        gameState = msg.state;
        meState = msg.me;
        syncViewMode();
        if (gameState.status === 'lobby') {
          updateRoomLobby();
        } else {
          processEvents(gameState.events || []);
          updateHUD();
          renderShopAndStash();
        }
      }
    };

    ws.onclose = () => {
      if (myPlayerId) showToast('與伺服器斷線，請重新整理頁面。');
    };
  }

  function syncViewMode() {
    if (!gameState) return;
    if (gameState.status === 'lobby') {
      roomLobby.classList.remove('hidden');
      gameContainer.classList.add('hidden');
      drag = null;
      hideTooltip();
    } else {
      roomLobby.classList.add('hidden');
      gameContainer.classList.remove('hidden');
    }
  }

  let lastLobbySig = '';
  function updateRoomLobby() {
    const sig = JSON.stringify({
      players: gameState.players,
      myCls: meState.classId,
      code: gameState.code,
      stage: gameState.selectedStage
    });
    if (sig === lastLobbySig) return;
    lastLobbySig = sig;

    lobbyRoomCodeEl.textContent = gameState.code;
    lobbyPlayerCountEl.textContent = gameState.players.length;
    lobbyPlayersListEl.innerHTML = gameState.players
      .map((p) => {
        const cls = CLASSES[p.classId];
        return `<div class="lobby-player-pill ${p.id === myPlayerId ? 'me' : ''}">
          <span>${cls.icon}</span>
          <strong>${escapeHtml(p.name)}</strong>
          <span style="color:${cls.color};font-size:12px;">(${cls.name})</span>
        </div>`;
      })
      .join('');

    for (const card of stageSelectGridEl.querySelectorAll('.stage-card')) {
      card.classList.toggle('selected', Number(card.dataset.stage) === gameState.selectedStage);
    }
    for (const card of classSelectGridEl.querySelectorAll('.class-card')) {
      card.classList.toggle('selected', card.dataset.classId === meState.classId);
    }
  }

  function processEvents(events) {
    for (const ev of events) {
      if (ev.type === 'trigger') {
        itemTriggerAnim.set(ev.itemId, 0.35);
        if (ev.dmg > 0) bossHitFlash = 0.25;
        const it = gameState.boardItems.find((i) => i.id === ev.itemId);
        if (it) {
          const pos = getItemCenterPx(it);
          const parts = [];
          let color = '#fb923c';
          if (ev.dmg > 0) {
            const tag = ev.isBurst ? '💥引爆 ' : ev.isCrit ? '⚡暴擊 ' : '';
            parts.push(`${tag}-${ev.dmg}`);
            color = ev.isBurst ? '#f43f5e' : ev.isCrit ? '#fde047' : '#ff7b54';
          }
          if (ev.shield > 0) { parts.push(`+${ev.shield}盾`); if (!ev.dmg) color = '#60a5fa'; }
          if (ev.heal > 0) { parts.push(`+${ev.heal}HP`); if (!ev.dmg) color = '#4ade80'; }
          if (ev.stamGain > 0) { parts.push(`+${ev.stamGain}體`); if (!ev.dmg && !ev.heal) color = '#facc15'; }
          if (parts.length) spawnFloatingText(pos.x, pos.y - 12, parts.join(' '), color);
        }
      } else if (ev.type === 'dot_tick') {
        spawnFloatingText(canvas.width * 0.25, 24, `☠️ 持續傷害 -${ev.amount}`, '#fb923c');
      } else if (ev.type === 'regen_tick') {
        spawnFloatingText(canvas.width * 0.75, 24, `🌿 再生 +${ev.amount} HP`, '#4ade80');
      } else if (ev.type === 'boss_regen') {
        spawnFloatingText(canvas.width / 2, 24, `Boss 再生 +${ev.amount} HP`, '#fb7185');
      } else if (ev.type === 'boss_attack') {
        bossShakeTimer = 0.28;
        const label = ev.label || 'Boss 攻擊';
        const txt = ev.blocked > 0 ? `${label} -${ev.hpLost} HP (格擋 ${ev.blocked})` : `${label} -${ev.hpLost} HP`;
        spawnFloatingText(canvas.width / 2, 36, txt, '#f43f5e');
      } else if (ev.type === 'toast') {
        showToast(ev.text);
      } else if (ev.type === 'phase' || ev.type === 'banner') {
        showBanner(ev.text);
      }
    }
  }

  function renderStatusBadges(containerEl, statusMap, emptyText) {
    const active = Object.entries(statusMap || {}).filter(([, count]) => count > 0);
    if (active.length === 0) {
      containerEl.innerHTML = `<span class="st-badge empty">${emptyText}</span>`;
      return;
    }
    containerEl.innerHTML = active
      .map(([id, count]) => {
        const s = STATUS_DEFS[id];
        if (!s) return '';
        return `<span class="st-badge" style="border-color:${s.color};color:${s.color}" title="${s.desc}">${s.icon}${s.name} ×${count}</span>`;
      })
      .join('');
  }

  function updateHUD() {
    const { boss, team, metrics, tacticCooldowns } = gameState;
    document.getElementById('boss-stage-tag').textContent = `第${boss.stage}關`;
    document.getElementById('boss-name').textContent = boss.name;
    document.getElementById('boss-phase').textContent = boss.stunTimer > 0 ? `💫 暈眩 ${boss.stunTimer}s` : `階段 ${boss.phase}`;
    document.getElementById('boss-hp-fill').style.width = `${(boss.hp / boss.maxHp) * 100}%`;
    document.getElementById('boss-hp-text').textContent = `${boss.hp} / ${boss.maxHp}`;
    document.getElementById('boss-atk-dmg').textContent = boss.attackDamage;
    document.getElementById('boss-atk-fill').style.width = `${Math.min(100, (boss.attackTimer / boss.attackInterval) * 100)}%`;
    document.getElementById('boss-cleanse-timer').textContent = `✨淨化: ${boss.cleanseIn}s`;

    renderStatusBadges(bossDebuffsRowEl, gameState.bossDebuffs, 'Boss 無負面狀態');
    renderStatusBadges(teamBuffsRowEl, gameState.teamBuffs, '全隊無增益狀態');

    const chargeBox = document.getElementById('boss-charge-box');
    if (boss.charging) {
      chargeBox.classList.remove('hidden');
      document.getElementById('boss-charge-label').textContent = `⚠️ 毀滅蓄力 (${boss.charging.remaining}s)`;
      document.getElementById('boss-charge-progress').textContent = `打斷傷害: ${boss.charging.damageTaken} / ${boss.charging.damageNeeded}`;
      document.getElementById('boss-charge-fill').style.width = `${Math.min(100, (boss.charging.damageTaken / boss.charging.damageNeeded) * 100)}%`;
    } else {
      chargeBox.classList.add('hidden');
    }

    if (gameState.status === 'victory' && boss.stage < 4) {
      btnNextStage.classList.remove('hidden');
      btnNextStage.textContent = `🔥 挑戰第 ${boss.stage + 1} 關`;
    } else {
      btnNextStage.classList.add('hidden');
    }

    document.getElementById('hud-room-code').textContent = gameState.code;
    document.getElementById('hud-time').textContent = `${gameState.elapsedTime.toFixed(1)}s`;
    document.getElementById('hud-gold').textContent = gameState.gold;

    if (gameState.paused) {
      btnPause.textContent = '▶️ 繼續 (Space)';
      btnPause.classList.add('paused');
      pauseBadgeEl.classList.remove('hidden');
      pauseBadgeEl.textContent = `⏸️ ${gameState.pausedBy || '玩家'} 暫停了戰鬥 — 可自由買商店、擺放與調整陣型（Space 繼續）`;
    } else {
      btnPause.textContent = '⏸️ 暫停 (Space)';
      btnPause.classList.remove('paused');
      pauseBadgeEl.classList.add('hidden');
    }

    document.getElementById('team-shield').textContent = team.shield;
    document.getElementById('team-hp-fill').style.width = `${(team.hp / team.maxHp) * 100}%`;
    document.getElementById('team-hp-text').textContent = `HP ${team.hp} / ${team.maxHp}`;
    document.getElementById('team-stamina-fill').style.width = `${(team.stamina / team.maxStamina) * 100}%`;
    document.getElementById('team-stamina-text').textContent = `體力 ${Math.floor(team.stamina)} / ${team.maxStamina} (+5/s)`;

    document.getElementById('m-dps').textContent = metrics.dps.toFixed(1);
    document.getElementById('m-hps').textContent = metrics.hps.toFixed(1);
    document.getElementById('m-sps').textContent = metrics.sps.toFixed(1);
    document.getElementById('m-total-dmg').textContent = metrics.totalDamage;

    updateTacticBtn(btnTacOverdrive, '🔥 全力猛攻', tacticCooldowns.overdrive, gameState.overdriveRemaining > 0);
    updateTacticBtn(btnTacFortify, '🛡️ 緊急鐵壁', tacticCooldowns.fortify, false);
    updateTacticBtn(btnTacBreathe, '⚡ 戰術調息', tacticCooldowns.breathe, false);

    const myCls = CLASSES[meState.classId];
    myClassBadgeEl.innerHTML = `<span style="color:${myCls.color}">${myCls.icon} ${myCls.name}</span>`;

    document.getElementById('hud-players').innerHTML = gameState.players
      .map((p) => {
        const c = CLASSES[p.classId];
        return `<span class="player-chip ${p.id === myPlayerId ? 'me' : ''}">${c.icon} ${escapeHtml(p.name)}</span>`;
      })
      .join('');
  }

  function updateTacticBtn(btn, label, cd, isActive) {
    btn.classList.toggle('active', isActive);
    if (gameState.paused) {
      btn.disabled = true;
      btn.textContent = cd > 0 ? `${label} (${cd}s)` : label;
      return;
    }
    if (isActive) {
      btn.disabled = true;
      btn.textContent = `${label} (${gameState.overdriveRemaining}s)`;
    } else if (cd > 0) {
      btn.disabled = true;
      btn.textContent = `${label} (${cd}s)`;
    } else {
      btn.disabled = false;
      btn.textContent = label;
    }
  }

  function buildMiniShapeHtml(def) {
    const cellSet = new Set(def.shape);
    const starIds = new Set(
      getBaseStarCoords(def)
        .filter((s) => s.x >= 0 && s.x < 4 && s.y >= 0 && s.y < 3)
        .map((s) => s.y * 4 + s.x + 1)
    );
    let html = '<div class="mini-shape">';
    for (let id = 1; id <= 12; id++) {
      if (cellSet.has(id)) html += `<div class="mini-cell" style="background:${def.color}"></div>`;
      else if (starIds.has(id)) html += `<div class="mini-cell star"></div>`;
      else html += `<div class="mini-cell"></div>`;
    }
    return html + '</div>';
  }

  let lastShopSig = '';
  function renderShopAndStash() {
    const sig = JSON.stringify({ shop: meState.shop, stash: meState.stash });
    if (sig === lastShopSig) return;
    lastShopSig = sig;

    shopListEl.innerHTML = '';
    meState.shop.forEach((slot, idx) => {
      const def = ITEM_DEFS[slot.key];
      const spriteUrl = getItemSpriteDataUrl(slot.key);
      const card = document.createElement('div');
      card.className = `item-card ${slot.bought ? 'bought' : ''}`;
      card.innerHTML = `
        <div class="item-card-top">
          <span style="color:${def.color}">${def.name}</span>
          <span class="item-price">${def.cost}💰</span>
        </div>
        <div class="item-card-visual">
          <img class="item-sprite-img" src="${spriteUrl}" alt="${def.name}" />
          ${buildMiniShapeHtml(def)}
        </div>
        <div class="item-card-meta">
          ${def.cooldown > 0 ? `CD ${def.cooldown}s` : '純被動飾品'}
          ${def.staminaCost > 0 ? `｜體 ${def.staminaCost}` : ''}
        </div>
      `;
      card.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || slot.bought) return;
        e.preventDefault();
        drag = { source: 'shop', shopIndex: idx, key: slot.key, rotation: 0, startX: e.clientX, startY: e.clientY, moved: false };
      });
      card.addEventListener('mouseenter', (e) => showDefTooltip(def, e.clientX, e.clientY));
      card.addEventListener('mousemove', (e) => moveTooltip(e.clientX, e.clientY));
      card.addEventListener('mouseleave', hideTooltip);
      shopListEl.appendChild(card);
    });

    stashCountEl.textContent = `${meState.stash.length} / 12`;
    stashListEl.innerHTML = '';
    meState.stash.forEach((st) => {
      const def = ITEM_DEFS[st.key];
      const spriteUrl = getItemSpriteDataUrl(st.key);
      const card = document.createElement('div');
      card.className = 'item-card';
      card.innerHTML = `
        <div class="item-card-top">
          <span style="color:${def.color}">${def.name}</span>
          <span class="muted">賣${Math.floor(def.cost / 2)}💰</span>
        </div>
        <div class="item-card-visual">
          <img class="item-sprite-img" src="${spriteUrl}" alt="${def.name}" />
          ${buildMiniShapeHtml(def)}
        </div>
      `;
      card.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        drag = { source: 'stash', stashId: st.id, key: st.key, rotation: 0, startX: e.clientX, startY: e.clientY, moved: false };
      });
      card.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (!drag) sendMsg({ type: 'sell_stash', stashId: st.id });
      });
      card.addEventListener('mouseenter', (e) => showDefTooltip(def, e.clientX, e.clientY));
      card.addEventListener('mousemove', (e) => moveTooltip(e.clientX, e.clientY));
      card.addEventListener('mouseleave', hideTooltip);
      stashListEl.appendChild(card);
    });
  }

  function showDefTooltip(def, cx, cy, boardItem = null) {
    let extra = '';
    if (boardItem) {
      const adj = boardItem.adjSummary || {};
      const effCd = boardItem.effectiveCooldown || def.cooldown;
      extra = `<div style="margin-top:4px;color:#93c5fd;">
        放置者：${escapeHtml(boardItem.ownerName)}（${CLASSES[boardItem.ownerClassId].name}）<br/>
        ${boardItem.removeLockRemaining > 0 ? `🔒 ${boardItem.removeLockRemaining.toFixed(1)}s 後可拔出（可自由移動）` : '✅ 可自由移動與拔出'}
        ${adj.bonusDamage > 0 ? `<br/>鄰接傷害加成：+${adj.bonusDamage}` : ''}
        ${adj.bonusShield > 0 ? `<br/>鄰接護盾加成：+${adj.bonusShield}` : ''}
        ${adj.bonusHeal > 0 ? `<br/>鄰接治療加成：+${adj.bonusHeal}` : ''}
        ${adj.hastePct > 0 ? `<br/>鄰接冷卻加速：+${adj.hastePct}%（實際 ${effCd.toFixed(2)}s）` : ''}
      </div>`;
    }
    tooltipEl.innerHTML = `
      <div class="tooltip-title">${def.name}（${def.cost}💰｜${def.cooldown > 0 ? `CD ${def.cooldown}s` : '被動'}）</div>
      <div>${def.desc}</div>
      ${extra}
    `;
    tooltipEl.classList.remove('hidden');
    moveTooltip(cx, cy);
  }
  function moveTooltip(cx, cy) {
    tooltipEl.style.left = `${Math.min(window.innerWidth - 290, cx + 14)}px`;
    tooltipEl.style.top = `${Math.min(window.innerHeight - 150, cy + 14)}px`;
  }
  function hideTooltip() { tooltipEl.classList.add('hidden'); }

  // === 互動控制 ===
  canvas.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !gameState || gameState.status !== 'playing') return;
    const pos = getCanvasGridPos(e.clientX, e.clientY);
    if (!pos.inside) return;
    const item = findBoardItemAt(pos.gx, pos.gy);
    if (!item) return;

    drag = { source: 'board', itemId: item.id, key: item.key, rotation: item.rotation, startX: e.clientX, startY: e.clientY, moved: false };
    hideTooltip();
  });

  window.addEventListener('mousemove', (e) => {
    mouseClientX = e.clientX;
    mouseClientY = e.clientY;
    if (drag) {
      if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 6) drag.moved = true;
      const r = stashDropzone.getBoundingClientRect();
      const overStash = drag.source === 'board' && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      stashDropzone.classList.toggle('drop-highlight', overStash);
      return;
    }
    if (gameState && gameState.status === 'playing') {
      const pos = getCanvasGridPos(e.clientX, e.clientY);
      if (pos.inside) {
        const it = findBoardItemAt(pos.gx, pos.gy);
        if (it) {
          hoveredBoardItemId = it.id;
          showDefTooltip(ITEM_DEFS[it.key], e.clientX, e.clientY, it);
          return;
        }
      }
      if (hoveredBoardItemId) { hoveredBoardItemId = null; hideTooltip(); }
    }
  });

  window.addEventListener('mouseup', (e) => {
    if (!drag || e.button !== 0) return;
    const cur = drag;
    drag = null;
    stashDropzone.classList.remove('drop-highlight');

    const pos = getCanvasGridPos(e.clientX, e.clientY);

    if (cur.source === 'shop' && !pos.inside && !cur.moved) {
      sendMsg({ type: 'buy_to_stash', shopIndex: cur.shopIndex });
      return;
    }

    if (cur.source === 'board') {
      const r = stashDropzone.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
        sendMsg({ type: 'retrieve_item', itemId: cur.itemId });
        return;
      }
    }

    if (pos.inside) {
      const ignoreId = cur.source === 'board' ? cur.itemId : null;
      if (!canPlaceClient(cur.key, pos.gx, pos.gy, cur.rotation, ignoreId)) {
        showToast('無法放置：與其他道具重疊或超出邊界');
        return;
      }
      if (cur.source === 'shop') {
        sendMsg({ type: 'buy_and_place', shopIndex: cur.shopIndex, x: pos.gx, y: pos.gy, rotation: cur.rotation });
      } else if (cur.source === 'stash') {
        sendMsg({ type: 'place_from_stash', stashId: cur.stashId, x: pos.gx, y: pos.gy, rotation: cur.rotation });
      } else if (cur.source === 'board') {
        sendMsg({ type: 'move_item', itemId: cur.itemId, x: pos.gx, y: pos.gy, rotation: cur.rotation });
      }
    }
  });

  window.addEventListener('keydown', (e) => {
    if (drag && (e.key === 'r' || e.key === 'R')) {
      e.preventDefault();
      drag.rotation = (drag.rotation + 1) % 4;
    } else if (e.code === 'Space' && gameState && gameState.status === 'playing' && document.activeElement.tagName !== 'INPUT') {
      e.preventDefault();
      sendMsg({ type: 'toggle_pause' });
    }
  });
  window.addEventListener('contextmenu', (e) => {
    if (drag) {
      e.preventDefault();
      drag.rotation = (drag.rotation + 1) % 4;
    }
  });

  btnJoin.addEventListener('click', connectAndJoin);
  inputRoom.addEventListener('keydown', (e) => { if (e.key === 'Enter') connectAndJoin(); });
  inputName.addEventListener('keydown', (e) => { if (e.key === 'Enter') connectAndJoin(); });
  btnStartGame.addEventListener('click', () => sendMsg({ type: 'start_game' }));
  btnNextStage.addEventListener('click', () => sendMsg({ type: 'next_stage' }));
  btnPause.addEventListener('click', () => sendMsg({ type: 'toggle_pause' }));
  btnRefresh.addEventListener('click', () => sendMsg({ type: 'refresh_shop' }));
  btnRestart.addEventListener('click', () => sendMsg({ type: 'restart' }));
  btnBackLobby.addEventListener('click', () => sendMsg({ type: 'back_to_lobby' }));

  btnTacOverdrive.addEventListener('click', () => sendMsg({ type: 'use_tactic', tactic: 'overdrive' }));
  btnTacFortify.addEventListener('click', () => sendMsg({ type: 'use_tactic', tactic: 'fortify' }));
  btnTacBreathe.addEventListener('click', () => sendMsg({ type: 'use_tactic', tactic: 'breathe' }));

  // === Canvas 60fps 渲染 ===
  let lastFrame = performance.now();
  function renderFrame(now) {
    const dt = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;

    if (bossShakeTimer > 0) bossShakeTimer = Math.max(0, bossShakeTimer - dt);
    if (bossHitFlash > 0) bossHitFlash = Math.max(0, bossHitFlash - dt);
    for (const [id, t] of itemTriggerAnim.entries()) {
      if (t - dt <= 0) itemTriggerAnim.delete(id);
      else itemTriggerAnim.set(id, t - dt);
    }

    if (gameState && gameState.status !== 'lobby') {
      drawBossPortrait(bossPortraitCtx, gameState.boss.stage || 1, 84, 84, {
        time: now,
        charging: Boolean(gameState.boss.charging),
        stunned: gameState.boss.stunTimer > 0,
        hitFlash: bossHitFlash
      });
      drawBoard(dt);
    }
    requestAnimationFrame(renderFrame);
  }

  function drawBoard(dt) {
    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (bossShakeTimer > 0) {
      const mag = bossShakeTimer * 16;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    for (let y = 0; y < GRID_ROWS; y++) {
      for (let x = 0; x < GRID_COLS; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#161c2b' : '#192031';
        ctx.fillRect(x * CELL_SIZE, y * CELL_SIZE, CELL_SIZE, CELL_SIZE);
        ctx.strokeStyle = '#252f44';
        ctx.lineWidth = 1;
        ctx.strokeRect(x * CELL_SIZE + 0.5, y * CELL_SIZE + 0.5, CELL_SIZE - 1, CELL_SIZE - 1);
      }
    }

    const itemById = new Map();
    for (const it of gameState.boardItems) {
      itemById.set(it.id, it);
      const isDragged = drag && drag.source === 'board' && drag.itemId === it.id;
      drawBoardItem(it, isDragged ? 0.3 : 1.0);
    }

    if (hoveredBoardItemId && !drag) {
      const hv = itemById.get(hoveredBoardItemId);
      if (hv) drawStars(hv.x, hv.y, getRotatedGeometry(hv.key, hv.rotation).stars, '#facc15');
    }

    for (const link of gameState.links || []) {
      const from = itemById.get(link.fromId);
      const to = itemById.get(link.toId);
      if (!from || !to) continue;
      const p1 = getItemCenterPx(from);
      const p2 = getItemCenterPx(to);

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.strokeStyle = link.kind === 'haste' ? '#38bdf8' : '#facc15';
      ctx.lineWidth = 2.5;
      ctx.globalAlpha = 0.8;
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = 8;
      ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('★', (p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
      ctx.restore();
    }

    if (drag) {
      const pos = getCanvasGridPos(mouseClientX, mouseClientY);
      if (pos.inside) {
        const ignoreId = drag.source === 'board' ? drag.itemId : null;
        const valid = canPlaceClient(drag.key, pos.gx, pos.gy, drag.rotation, ignoreId);
        const { cells, stars } = getRotatedGeometry(drag.key, drag.rotation);
        drawStars(pos.gx, pos.gy, stars, valid ? '#fde047' : '#fca5a5');
        let sx = 0, sy = 0;
        for (const c of cells) {
          const tx = pos.gx + c.x;
          const ty = pos.gy + c.y;
          sx += (tx + 0.5) * CELL_SIZE;
          sy += (ty + 0.5) * CELL_SIZE;
          ctx.fillStyle = valid ? 'rgba(34, 197, 94, 0.45)' : 'rgba(239, 68, 68, 0.5)';
          ctx.fillRect(tx * CELL_SIZE + 2, ty * CELL_SIZE + 2, CELL_SIZE - 4, CELL_SIZE - 4);
          ctx.strokeStyle = valid ? '#4ade80' : '#f87171';
          ctx.lineWidth = 2;
          ctx.strokeRect(tx * CELL_SIZE + 2, ty * CELL_SIZE + 2, CELL_SIZE - 4, CELL_SIZE - 4);
        }
        drawItemGraphic(ctx, ITEM_DEFS[drag.key], sx / cells.length, sy / cells.length, 0.95, 0);
      }
    }

    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.life -= dt;
      ft.y -= 30 * dt;
      if (ft.life <= 0) { floatingTexts.splice(i, 1); continue; }
      ctx.save();
      ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
      ctx.font = 'bold 15px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 3;
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    ctx.restore();
  }

  function drawStars(ox, oy, stars, color) {
    ctx.save();
    for (const s of stars) {
      const tx = ox + s.x;
      const ty = oy + s.y;
      if (tx < 0 || tx >= GRID_COLS || ty < 0 || ty >= GRID_ROWS) continue;
      ctx.fillStyle = 'rgba(250, 204, 21, 0.14)';
      ctx.fillRect(tx * CELL_SIZE + 4, ty * CELL_SIZE + 4, CELL_SIZE - 8, CELL_SIZE - 8);
      ctx.fillStyle = color;
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('★', (tx + 0.5) * CELL_SIZE, (ty + 0.5) * CELL_SIZE);
    }
    ctx.restore();
  }

  function drawBoardItem(item, alpha) {
    const def = ITEM_DEFS[item.key];
    if (!def) return;
    const { cells } = getRotatedGeometry(item.key, item.rotation);
    const anim = itemTriggerAnim.get(item.id) || 0;
    const swingProgress = anim > 0 ? 1 - anim / 0.35 : 0;
    const center = getItemCenterPx(item);

    ctx.save();
    ctx.globalAlpha = alpha;

    if (anim > 0) {
      const progress = anim / 0.35;
      const shakeX = Math.sin(progress * Math.PI * 6) * 3.5 * progress;
      const shakeY = -Math.sin(progress * Math.PI) * 3.5;
      ctx.translate(shakeX, shakeY);
    }

    const effCd = item.effectiveCooldown || def.cooldown;
    const ratio = def.cooldown > 0 ? Math.min(1, item.cdElapsed / effCd) : 1;

    for (const c of cells) {
      const px = (item.x + c.x) * CELL_SIZE;
      const py = (item.y + c.y) * CELL_SIZE;
      const innerX = px + 2, innerY = py + 2, size = CELL_SIZE - 4;

      if (def.cooldown > 0) {
        ctx.fillStyle = '#252f44';
        ctx.fillRect(innerX, innerY, size, size);

        const fillH = size * ratio;
        ctx.fillStyle = def.color;
        ctx.globalAlpha = alpha * 0.55;
        ctx.fillRect(innerX, innerY + (size - fillH), size, fillH);
        ctx.globalAlpha = alpha;
      } else {
        ctx.fillStyle = def.color;
        ctx.globalAlpha = alpha * 0.45;
        ctx.fillRect(innerX, innerY, size, size);
        ctx.globalAlpha = alpha;
      }

      if (anim > 0) {
        ctx.fillStyle = `rgba(255, 255, 255, ${(anim / 0.35) * 0.55})`;
        ctx.fillRect(innerX, innerY, size, size);
      }

      ctx.strokeStyle = anim > 0 ? '#fef08a' : item.outOfStamina ? '#ef4444' : 'rgba(255,255,255,0.45)';
      ctx.lineWidth = anim > 0 || item.outOfStamina ? 2.5 : 1.5;
      ctx.strokeRect(innerX + 0.5, innerY + 0.5, size - 1, size - 1);
    }

    const spriteScale = cells.length >= 4 ? 1.15 : 0.92;
    drawItemGraphic(ctx, def, center.x, center.y - 3, spriteScale, swingProgress);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 10px Microsoft JhengHei, sans-serif';
    ctx.fillStyle = '#0f172a';
    ctx.fillText(def.name, center.x + 1, center.y + 16);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(def.name, center.x, center.y + 15);

    if (item.outOfStamina) {
      ctx.font = 'bold 10px Microsoft JhengHei, sans-serif';
      ctx.fillStyle = '#fca5a5';
      ctx.fillText('缺體力', center.x, center.y - 16);
    } else if (item.removeLockRemaining > 0) {
      ctx.font = 'bold 9px sans-serif';
      ctx.fillStyle = '#fde047';
      ctx.fillText(`🔒${item.removeLockRemaining.toFixed(1)}s`, center.x, center.y - 16);
    }

    ctx.restore();
  }

  requestAnimationFrame(renderFrame);
})();
