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
    { id: 'quick', label: '快捷語', icon: '💬', accent: '#a855f7' }
  ];

  const CHAT_STICKERS = [
    // 初音（Miku）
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
      id: 'miku_panic',
      charId: 'miku',
      name: '初音・沒體喘氣',
      caption: '沒體喘氣💦',
      badge: '救命！',
      accent: '#38bdf8',
      src: '/src/assets/images/sticker_miku_panic_1796888546354.jpg'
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

    // 夢子（Yumeko）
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
      id: 'yumeko_win',
      charId: 'yumeko',
      name: '夢子・王牌必勝',
      caption: '這局必勝👑',
      badge: '王牌',
      accent: '#fda4af',
      src: '/src/assets/images/anime_guide_yumeko_1796868268585.jpg'
    },

    // 蕾米（Remilia）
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
      id: 'remilia_tea',
      charId: 'remilia',
      name: '蕾米・優雅喝茶',
      caption: '優雅喝茶🍷',
      badge: '悠閒',
      accent: '#c084fc',
      src: '/src/assets/images/sticker_remilia_tea_1796888549752.jpg'
    },
    {
      id: 'remilia_crimson',
      charId: 'remilia',
      name: '蕾米・紅月降臨',
      caption: '紅月降臨🌙',
      badge: '神槍',
      accent: '#f43f5e',
      src: '/src/assets/images/anime_guide_remilia_1796868269023.jpg'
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
    { id: 'q_heal', text: '🙏 救命！快補血！' },
    { id: 'q_coop', text: '(｡•̀ᴗ-)✧ 團隊連攜好爽！' },
    { id: 'q_gg', text: '🎉 GG 太神啦！' }
  ];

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
    sanitizeChatText,
    validateChatPayload,
    createChatRateLimiter
  };
});
