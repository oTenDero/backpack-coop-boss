(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ChatStickers = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const CHAT_CONFIG = {
    maxTextLength: 140,
    maxHistory: 60,
    rateLimitMs: 400,
    burstLimit: 5,
    burstWindowMs: 5000
  };

  const CHAT_STICKER_TABS = [
    { id: 'miku', label: '初音', icon: '🎵', accent: '#2dd4bf' },
    { id: 'yumeko', label: '夢子', icon: '🃏', accent: '#fb7185' },
    { id: 'remilia', label: '蕾米', icon: '🦇', accent: '#f43f5e' },
    { id: 'boss', label: '頭目', icon: '👑', accent: '#f59e0b' },
    { id: 'quick', label: '快捷語', icon: '💬', accent: '#a855f7' }
  ];

  const CHAT_STICKERS = [
    // 初音（Miku — 5張）
    {
      id: 'miku_cheer',
      charId: 'miku',
      name: '初音・大蔥應援',
      caption: '大蔥應援♪',
      badge: '加油！',
      accent: '#2dd4bf',
      src: '/src/assets/images/sticker_miku_cheer_1796888544747.jpg'
    },
    {
      id: 'miku_love',
      charId: 'miku',
      name: '初音・比心超讚',
      caption: '超讚愛心♥',
      badge: '大推♪',
      accent: '#f472b6',
      src: '/src/assets/images/sticker_miku_love_1796892371241.jpg'
    },
    {
      id: 'miku_panic',
      charId: 'miku',
      name: '初音・沒體喘氣',
      caption: '沒體喘氣💦',
      badge: '救命！',
      accent: '#38bdf8',
      src: '/src/assets/images/sticker_miku_panic_1796888546354.jpg'
    },
    {
      id: 'miku_hurt',
      charId: 'miku',
      name: '初音・被打哭哭',
      caption: '好痛嗚嗚💧',
      badge: '痛痛！',
      accent: '#60a5fa',
      src: '/src/assets/images/sticker_miku_hurt_1796892375335.jpg'
    },
    {
      id: 'miku_concert',
      charId: 'miku',
      name: '初音・音律開唱',
      caption: '準備開唱✨',
      badge: 'LIVE♪',
      accent: '#5eead4',
      src: '/src/assets/images/anime_guide_miku_1796868268318.jpg'
    },

    // 夢子（Yumeko — 5張）
    {
      id: 'yumeko_smug',
      charId: 'yumeko',
      name: '夢子・豪賭梭哈',
      caption: '豪賭梭哈♦',
      badge: 'ALL IN',
      accent: '#fb7185',
      src: '/src/assets/images/sticker_yumeko_smug_1796888547002.jpg'
    },
    {
      id: 'yumeko_thrilled',
      charId: 'yumeko',
      name: '夢子・好興奮',
      caption: '好興奮♥',
      badge: '爽爆！',
      accent: '#f43f5e',
      src: '/src/assets/images/sticker_yumeko_thrilled_1796888546771.jpg'
    },
    {
      id: 'yumeko_shock',
      charId: 'yumeko',
      name: '夢子・暴擊狂喜',
      caption: '竟然暴擊！？',
      badge: '神抽✨',
      accent: '#fb7185',
      src: '/src/assets/images/sticker_yumeko_shock_1796892374730.jpg'
    },
    {
      id: 'yumeko_dizzy',
      charId: 'yumeko',
      name: '夢子・錢包見底',
      caption: '破產沒錢💦',
      badge: '空空！',
      accent: '#e879f9',
      src: '/src/assets/images/sticker_yumeko_dizzy_1796892374544.jpg'
    },
    {
      id: 'yumeko_win',
      charId: 'yumeko',
      name: '夢子・王牌必勝',
      caption: '這局必勝👑',
      badge: '王牌',
      accent: '#fda4af',
      src: '/src/assets/images/anime_guide_yumeko_1796868268585.jpg'
    },

    // 蕾米（Remilia — 5張）
    {
      id: 'remilia_proud',
      charId: 'remilia',
      name: '蕾米・區區Boss',
      caption: '區區Boss!',
      badge: '威嚴',
      accent: '#e11d48',
      src: '/src/assets/images/sticker_remilia_proud_1796888546991.jpg'
    },
    {
      id: 'remilia_laugh',
      charId: 'remilia',
      name: '蕾米・大小姐狂笑',
      caption: '哼哼不堪一擊',
      badge: '輕敵！',
      accent: '#f43f5e',
      src: '/src/assets/images/sticker_remilia_laugh_1796892374486.jpg'
    },
    {
      id: 'remilia_tea',
      charId: 'remilia',
      name: '蕾米・優雅喝茶',
      caption: '優雅喝茶🍷',
      badge: '悠閒',
      accent: '#c084fc',
      src: '/src/assets/images/sticker_remilia_tea_1796888549752.jpg'
    },
    {
      id: 'remilia_cry',
      charId: 'remilia',
      name: '蕾米・才沒有哭',
      caption: '才沒有怕！💧',
      badge: '破防',
      accent: '#fb7185',
      src: '/src/assets/images/sticker_remilia_cry_1796892376512.jpg'
    },
    {
      id: 'remilia_crimson',
      charId: 'remilia',
      name: '蕾米・紅月降臨',
      caption: '紅月降臨🌙',
      badge: '神槍',
      accent: '#f43f5e',
      src: '/src/assets/images/anime_guide_remilia_1796868269023.jpg'
    },

    // 頭目彩蛋貼圖（Boss — 4張）
    {
      id: 'boss_frost_glare',
      charId: 'boss',
      name: '極霜女皇・冷靜點',
      caption: '給我冷靜❄️',
      badge: '冰封',
      accent: '#38bdf8',
      src: '/src/assets/images/boss_frost_empress_1796891855085.jpg'
    },
    {
      id: 'boss_phoenix_burn',
      charId: 'boss',
      name: '太陽鳳凰・燃起來',
      caption: '火力全開🔥',
      badge: '燃燒',
      accent: '#f97316',
      src: '/src/assets/images/boss_phoenix_maiden_1796867193981.jpg'
    },
    {
      id: 'boss_valkyrie_smirk',
      charId: 'boss',
      name: '緋月吸血姬・放馬過來',
      caption: '放馬過來🩸',
      badge: '挑釁',
      accent: '#f43f5e',
      src: '/src/assets/images/boss_crimson_valkyrie_1796891860561.jpg'
    },
    {
      id: 'boss_seraph_gg',
      charId: 'boss',
      name: '創世神機・系統過載',
      caption: '數值爆表✨',
      badge: '神域',
      accent: '#facc15',
      src: '/src/assets/images/boss_void_seraph_1796891858383.jpg'
    }
  ];

  const CHAT_STICKER_MAP = Object.create(null);
  for (const st of CHAT_STICKERS) {
    CHAT_STICKER_MAP[st.id] = st;
  }

  const QUICK_EMOTES = [
    { id: 'q_go', text: '(ﾉ◕ヮ◕)ﾉ*:･ﾟ✧ 衝啊！' },
    { id: 'q_fortify', text: '🛡️ 快開鐵壁擋大招！' },
    { id: 'q_breathe', text: '⚡ 幫按調息，沒體力啦！' },
    { id: 'q_overdrive', text: '🔥 全力猛攻開起來！' },
    { id: 'q_roulette', text: '🌀 轉命運大輪盤啦！' },
    { id: 'q_upgrade', text: '⚒️ 滿版了開始點淬鍊！' },
    { id: 'q_broke', text: '💸 沒錢啦省著買！' },
    { id: 'q_heal', text: '🙏 救命！快補血！' },
    { id: 'q_coop', text: '(｡•̀ᴗ-)✧ 團隊連攜好爽！' },
    { id: 'q_shield', text: '🛡️ 開局護盾好安心！' },
    { id: 'q_endless', text: '♾️ 繼續衝無盡下一關！' },
    { id: 'q_gg', text: '🎉 GG 太神啦！' }
  ];

  // ==================== 戰鬥棋盤自動浮現表情貼導演（10 秒內最多 2~3 張，不吵雜） ====================
  const BOARD_STICKER_CONFIG = {
    windowMs: 10000,       // 10 秒滑動視窗
    maxPerWindow: 3,       // 每 10 秒最多出現 3 張（實戰約 2~3 張）
    minIntervalMs: 3100,   // 任意兩張至少間隔 3.1 秒
    maxActive: 2,          // 棋盤同時最多存在 2 張漸淡貼圖
    durationMs: 2650       // 單張「彈出 → 漂浮 → 漸淡消失」總時長
  };

  const BOARD_STICKER_CONTEXTS = {
    low_stamina: {
      stickers: ['miku_panic', 'yumeko_dizzy'],
      captions: ['體力告急💦', '武器喘氣啦！', '快按調息⚡']
    },
    boss_hit: {
      stickers: ['miku_hurt', 'remilia_cry'],
      captions: ['好痛嗚嗚💧', '差點破防！', '區區一擊...']
    },
    low_hp: {
      stickers: ['miku_panic', 'miku_hurt', 'remilia_cry'],
      captions: ['血線告急🩸', '快補血救命！', '撐住啊！']
    },
    big_damage: {
      stickers: ['yumeko_thrilled', 'yumeko_shock', 'remilia_laugh', 'miku_love'],
      captions: ['超高傷害💥', '暴擊爽爆♥', '哼哼～不堪一擊！', '超讚輸出♪']
    },
    coop_reaction: {
      stickers: ['miku_love', 'yumeko_shock', 'remilia_laugh'],
      captions: ['連攜爆發✨', '完美共鳴♪', '就是這節奏♦']
    },
    shield_save: {
      stickers: ['remilia_proud', 'remilia_tea', 'miku_cheer'],
      captions: ['完美格擋🛡️', '優雅喝茶🍷', '完全不痛♪']
    },
    gold_upgrade: {
      stickers: ['yumeko_smug', 'miku_love'],
      captions: ['淬鍊強化✨', '戰力提升♦']
    }
  };

  const BOARD_STICKER_ZONES = [
    { id: 'tl', xPct: 14, yPct: 18 },
    { id: 'tr', xPct: 84, yPct: 18 },
    { id: 'ml', xPct: 12, yPct: 50 },
    { id: 'mr', xPct: 86, yPct: 50 },
    { id: 'bl', xPct: 16, yPct: 78 },
    { id: 'br', xPct: 82, yPct: 78 },
    { id: 'tc', xPct: 50, yPct: 16 }
  ];

  function createBoardStickerDirector(options = {}) {
    const windowMs = Number.isFinite(options.windowMs) ? options.windowMs : BOARD_STICKER_CONFIG.windowMs;
    const maxPerWindow = Number.isFinite(options.maxPerWindow) ? options.maxPerWindow : BOARD_STICKER_CONFIG.maxPerWindow;
    const minIntervalMs = Number.isFinite(options.minIntervalMs) ? options.minIntervalMs : BOARD_STICKER_CONFIG.minIntervalMs;
    const durationMs = Number.isFinite(options.durationMs) ? options.durationMs : BOARD_STICKER_CONFIG.durationMs;

    let recentTimestamps = [];
    let lastStickerId = null;
    let lastZoneId = null;

    return {
      tryTrigger(contextKey, nowMs = Date.now(), rng = Math.random, customCaption = null) {
        const ctxDef = BOARD_STICKER_CONTEXTS[contextKey];
        if (!ctxDef) return { ok: false, reason: 'unknown_context' };

        recentTimestamps = recentTimestamps.filter((t) => nowMs - t < windowMs);
        if (recentTimestamps.length >= maxPerWindow) {
          return { ok: false, reason: 'window_cap' };
        }
        if (recentTimestamps.length > 0) {
          const sinceLast = nowMs - recentTimestamps[recentTimestamps.length - 1];
          if (sinceLast < minIntervalMs) {
            return { ok: false, reason: 'cooldown' };
          }
        }

        const stickerPool = ctxDef.stickers.filter((id) => CHAT_STICKER_MAP[id]);
        if (stickerPool.length === 0) return { ok: false, reason: 'empty_pool' };

        const nonRepeatPool = stickerPool.length > 1
          ? stickerPool.filter((id) => id !== lastStickerId)
          : stickerPool;
        const chosenId = nonRepeatPool[Math.floor(rng() * nonRepeatPool.length)] || stickerPool[0];
        const sticker = CHAT_STICKER_MAP[chosenId];

        const zonePool = BOARD_STICKER_ZONES.filter((z) => z.id !== lastZoneId);
        const zone = zonePool[Math.floor(rng() * zonePool.length)] || BOARD_STICKER_ZONES[0];

        const caption = customCaption || ctxDef.captions[Math.floor(rng() * ctxDef.captions.length)] || sticker.caption;

        recentTimestamps.push(nowMs);
        lastStickerId = chosenId;
        lastZoneId = zone.id;

        return {
          ok: true,
          contextKey,
          sticker,
          caption,
          zone,
          durationMs
        };
      },
      reset() {
        recentTimestamps = [];
        lastStickerId = null;
        lastZoneId = null;
      }
    };
  }

  function sanitizeChatText(rawText, maxLen = CHAT_CONFIG.maxTextLength) {
    if (typeof rawText !== 'string') return '';
    return rawText
      .replace(/[\u0000-\u001F\u007F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, maxLen);
  }

  function validateChatPayload(rawPayload, stickerMap = CHAT_STICKER_MAP) {
    if (!rawPayload || typeof rawPayload !== 'object') {
      return { ok: false, reason: 'invalid_payload', text: '', stickerId: null };
    }

    const text = sanitizeChatText(rawPayload.text || '', CHAT_CONFIG.maxTextLength);
    let stickerId = null;
    if (rawPayload.stickerId != null && rawPayload.stickerId !== '') {
      const candidate = String(rawPayload.stickerId).trim();
      if (!stickerMap[candidate]) {
        return { ok: false, reason: 'invalid_sticker', text: '', stickerId: null };
      }
      stickerId = candidate;
    }

    if (!text && !stickerId) {
      return { ok: false, reason: 'empty', text: '', stickerId: null };
    }

    return { ok: true, reason: null, text, stickerId };
  }

  function createChatRateLimiter(options = {}) {
    const minIntervalMs = Number.isFinite(options.rateLimitMs) ? options.rateLimitMs : CHAT_CONFIG.rateLimitMs;
    const burstLimit = Number.isFinite(options.burstLimit) ? options.burstLimit : CHAT_CONFIG.burstLimit;
    const burstWindowMs = Number.isFinite(options.burstWindowMs) ? options.burstWindowMs : CHAT_CONFIG.burstWindowMs;
    const historyByPlayer = new Map();

    return {
      allow(playerId, nowMs = Date.now()) {
        if (!playerId) return { ok: false, retryAfterMs: minIntervalMs };
        const stamps = historyByPlayer.get(playerId) || [];
        const recent = stamps.filter((t) => nowMs - t < burstWindowMs);

        if (recent.length > 0) {
          const sinceLast = nowMs - recent[recent.length - 1];
          if (sinceLast < minIntervalMs) {
            historyByPlayer.set(playerId, recent);
            return { ok: false, retryAfterMs: Math.max(50, minIntervalMs - sinceLast) };
          }
        }

        if (recent.length >= burstLimit) {
          const oldest = recent[0];
          historyByPlayer.set(playerId, recent);
          return { ok: false, retryAfterMs: Math.max(100, burstWindowMs - (nowMs - oldest)) };
        }

        recent.push(nowMs);
        historyByPlayer.set(playerId, recent);
        return { ok: true, retryAfterMs: 0 };
      },
      reset(playerId) {
        if (playerId) historyByPlayer.delete(playerId);
        else historyByPlayer.clear();
      }
    };
  }

  return {
    CHAT_CONFIG,
    CHAT_STICKER_TABS,
    CHAT_STICKERS,
    CHAT_STICKER_MAP,
    QUICK_EMOTES,
    BOARD_STICKER_CONFIG,
    BOARD_STICKER_CONTEXTS,
    BOARD_STICKER_ZONES,
    createBoardStickerDirector,
    sanitizeChatText,
    validateChatPayload,
    createChatRateLimiter
  };
});
