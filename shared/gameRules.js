(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.GameRules = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const RARITY_ORDER = ['common', 'rare', 'epic', 'legendary'];

  const RARITY_DEFS = {
    common: {
      id: 'common',
      name: '普通',
      shortName: '普',
      color: '#cbd5e1',
      border: '#64748b',
      bg: 'rgba(100, 116, 139, 0.14)',
      badgeBg: '#334155',
      weaponStamMult: 1.15,
      weaponStamMin: 4.5
    },
    rare: {
      id: 'rare',
      name: '稀有',
      shortName: '稀',
      color: '#38bdf8',
      border: '#0284c7',
      bg: 'rgba(56, 189, 248, 0.14)',
      badgeBg: '#0c4a6e',
      weaponStamMult: 1.45,
      weaponStamMin: 8
    },
    epic: {
      id: 'epic',
      name: '史詩',
      shortName: '史',
      color: '#c084fc',
      border: '#9333ea',
      bg: 'rgba(192, 132, 252, 0.16)',
      badgeBg: '#581c87',
      weaponStamMult: 1.8,
      weaponStamMin: 12.5
    },
    legendary: {
      id: 'legendary',
      name: '傳說',
      shortName: '傳',
      color: '#fbbf24',
      border: '#d97706',
      bg: 'rgba(251, 191, 36, 0.18)',
      badgeBg: '#78350f',
      weaponStamMult: 2.2,
      weaponStamMin: 18
    }
  };

  // 道具定位類型
  const ITEM_TYPE_DEFS = {
    weapon:    { id: 'weapon',    name: '武器',   icon: '⚔️', color: '#f87171' },
    armor:     { id: 'armor',     name: '防具',   icon: '🛡️', color: '#60a5fa' },
    accessory: { id: 'accessory', name: '飾品',   icon: '💍', color: '#facc15' },
    potion:    { id: 'potion',    name: '藥水',   icon: '🧪', color: '#4ade80' },
    relic:     { id: 'relic',     name: '魔導器', icon: '🔮', color: '#c084fc' },
    food:      { id: 'food',      name: '食物',   icon: '🍖', color: '#fb923c' }
  };

  // Boss 剩餘血量百分比 -> 商店四稀有度動態機率節點（線性插值，總和必為 100）
  const ODDS_ANCHORS = [
    { hpPct: 100, common: 65, rare: 25, epic: 8, legendary: 2 },
    { hpPct: 75, common: 50, rare: 30, epic: 15, legendary: 5 },
    { hpPct: 50, common: 32, rare: 33, epic: 24, legendary: 11 },
    { hpPct: 25, common: 16, rare: 29, epic: 33, legendary: 22 },
    { hpPct: 0, common: 8, rare: 22, epic: 38, legendary: 32 }
  ];

  // 跨職業商店抽選權重設定：專屬職業核心詞條大幅提高出現率
  const SHOP_SOURCE_WEIGHTS = {
    ownClass: 72,       // 本職業專屬池 72%
    shared: 22,         // 全職業共用池 22%
    crossClass: 6,      // 跨職業池 6%（但他職核心詞條權重極低）
    ownCoreBoost: 1.65, // 本職核心詞條內部權重加成
    otherCorePenalty: 0.12 // 跨職業抽到他職核心詞條的極低權重
  };

  // 嚴格體力控管與武器上限參數
  const STAMINA_CONFIG = {
    baseMaxStamina: 80,
    startStamina: 60,
    baseRegenPerSec: 3.6,
    weaponSoftCap: 3,
    pantingDuration: 1.15,
    minCostMultiplier: 0.35
  };

  // 關鍵詞條高亮色彩表（供 Tooltip 與提示系統共用）
  const KEYWORD_STYLES = {
    '護盾引爆': { color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.18)', border: '#0284c7' },
    '尖刺':     { color: '#fb923c', bg: 'rgba(251, 146, 60, 0.18)', border: '#ea580c' },
    '尖刺反傷': { color: '#fb923c', bg: 'rgba(251, 146, 60, 0.20)', border: '#ea580c' },
    '堅壁':     { color: '#60a5fa', bg: 'rgba(96, 165, 250, 0.18)', border: '#2563eb' },
    '流血':     { color: '#fb7185', bg: 'rgba(244, 63, 94, 0.20)',  border: '#e11d48' },
    '暴擊連擊': { color: '#f43f5e', bg: 'rgba(244, 63, 94, 0.22)',  border: '#e11d48' },
    '嗜血連擊': { color: '#f43f5e', bg: 'rgba(244, 63, 94, 0.22)',  border: '#e11d48' },
    '血蝕':     { color: '#e879f9', bg: 'rgba(217, 70, 239, 0.24)', border: '#c026d3' },
    '血蝕反應': { color: '#f0abfc', bg: 'rgba(192, 38, 211, 0.26)', border: '#d946ef' },
    '戰意':     { color: '#f97316', bg: 'rgba(249, 115, 22, 0.18)', border: '#c2410c' },
    '破甲':     { color: '#fca5a5', bg: 'rgba(239, 68, 68, 0.18)',  border: '#dc2626' },
    '武器賦能': { color: '#c084fc', bg: 'rgba(192, 132, 252, 0.20)', border: '#9333ea' },
    '賦能':     { color: '#c084fc', bg: 'rgba(192, 132, 252, 0.20)', border: '#9333ea' },
    '魔力共鳴': { color: '#a78bfa', bg: 'rgba(167, 139, 250, 0.20)', border: '#7c3aed' },
    '熾灼':     { color: '#fbbf24', bg: 'rgba(251, 191, 36, 0.20)', border: '#d97706' },
    '獵印':     { color: '#fde047', bg: 'rgba(250, 204, 21, 0.20)', border: '#ca8a04' },
    '專注':     { color: '#facc15', bg: 'rgba(250, 204, 21, 0.18)', border: '#ca8a04' },
    '迅捷':     { color: '#34d399', bg: 'rgba(52, 211, 153, 0.18)', border: '#059669' },
    '回生':     { color: '#4ade80', bg: 'rgba(74, 222, 128, 0.20)', border: '#16a34a' },
    '生命連結': { color: '#86efac', bg: 'rgba(74, 222, 128, 0.22)', border: '#15803d' },
    '腐化':     { color: '#a3e635', bg: 'rgba(132, 204, 22, 0.20)', border: '#65a30d' },
    '虛弱':     { color: '#d8b4fe', bg: 'rgba(168, 85, 247, 0.18)', border: '#7e22ce' },
    '體力回復': { color: '#2dd4bf', bg: 'rgba(45, 212, 191, 0.20)', border: '#0d9488' },
    '體力灌注': { color: '#2dd4bf', bg: 'rgba(45, 212, 191, 0.22)', border: '#0d9488' },
    '減耗':     { color: '#5eead4', bg: 'rgba(45, 212, 191, 0.18)', border: '#0f766e' },
    '引爆':     { color: '#fb7185', bg: 'rgba(244, 63, 94, 0.22)',  border: '#be123c' },
    '鄰近星號': { color: '#fef08a', bg: 'rgba(250, 204, 21, 0.18)', border: '#eab308' }
  };

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function classifyItemRarity(rawItem) {
    if (rawItem.rarity && RARITY_DEFS[rawItem.rarity]) return rawItem.rarity;
    const cost = Number(rawItem.cost) || 5;
    if (cost >= 14) return 'legendary';
    if (cost >= 12) return 'epic';
    if (cost >= 9) return 'rare';
    return 'common';
  }

  /**
   * 根據 Boss 當前剩餘血量百分比（0~100）計算商店各稀有度整數百分比機率（保證總和 = 100）
   */
  function getShopRarityOdds(bossHpPercent) {
    const pct = clamp(Number.isFinite(bossHpPercent) ? bossHpPercent : 100, 0, 100);

    let hi = ODDS_ANCHORS[0];
    let lo = ODDS_ANCHORS[ODDS_ANCHORS.length - 1];
    for (let i = 0; i < ODDS_ANCHORS.length - 1; i++) {
      const a = ODDS_ANCHORS[i];
      const b = ODDS_ANCHORS[i + 1];
      if (pct <= a.hpPct && pct >= b.hpPct) {
        hi = a;
        lo = b;
        break;
      }
    }

    const span = hi.hpPct - lo.hpPct || 1;
    const t = clamp((hi.hpPct - pct) / span, 0, 1);

    const floored = {};
    const remainders = [];
    let sum = 0;

    for (const r of RARITY_ORDER) {
      const val = hi[r] + (lo[r] - hi[r]) * t;
      floored[r] = Math.floor(val);
      sum += floored[r];
      remainders.push({ r, frac: val - floored[r] });
    }

    remainders.sort((a, b) => b.frac - a.frac);
    let diff = 100 - sum;
    for (let i = 0; i < remainders.length && diff > 0; i++) {
      floored[remainders[i].r] += 1;
      diff -= 1;
    }

    return {
      bossHpPct: Number(pct.toFixed(1)),
      common: floored.common,
      rare: floored.rare,
      epic: floored.epic,
      legendary: floored.legendary
    };
  }

  function pickRarityByOdds(odds, rng = Math.random) {
    const roll = rng() * 100;
    let acc = 0;
    for (const r of RARITY_ORDER) {
      acc += odds[r] || 0;
      if (roll < acc) return r;
    }
    return 'common';
  }

  function pickWeightedKey(keys, itemDefs, weightFn, rng = Math.random) {
    if (!keys || keys.length === 0) return null;
    let total = 0;
    const weights = new Array(keys.length);
    for (let i = 0; i < keys.length; i++) {
      const w = Math.max(0.01, weightFn(itemDefs ? itemDefs[keys[i]] : null));
      weights[i] = w;
      total += w;
    }
    let roll = rng() * total;
    for (let i = 0; i < keys.length; i++) {
      roll -= weights[i];
      if (roll <= 0) return keys[i];
    }
    return keys[keys.length - 1];
  }

  /**
   * 依 Boss 剩餘血量百分比 + 職業專屬權重抽選商店欄位：
   * - 本職業專屬池佔 72%（核心詞條道具權重 ×1.65）
   * - 全職業共用池佔 22%
   * - 跨職業池佔 6%（他職核心詞條權重降至 ×0.12，保持職業不可替代性）
   */
  function rollShopWithClassWeights({
    classId,
    classBucketsByClass,
    sharedBuckets,
    itemDefs,
    slotsCount = 4,
    bossHpPercent = 100,
    rng = Math.random
  }) {
    const odds = getShopRarityOdds(bossHpPercent);
    const shop = [];
    const picked = new Set();
    const allClassIds = Object.keys(classBucketsByClass || {});
    const otherClassIds = allClassIds.filter((c) => c !== classId);

    const ownPoolBuckets = (classBucketsByClass && classBucketsByClass[classId]) || {};

    for (let i = 0; i < slotsCount; i++) {
      let chosenKey = null;

      for (let attempt = 0; attempt < 8; attempt++) {
        const rarity = pickRarityByOdds(odds, rng);
        const srcRoll = rng() * 100;
        let candidate = null;

        if (srcRoll < SHOP_SOURCE_WEIGHTS.ownClass) {
          const bucket = ownPoolBuckets[rarity] || [];
          candidate = pickWeightedKey(
            bucket,
            itemDefs,
            (def) => (def && def.isClassCore ? SHOP_SOURCE_WEIGHTS.ownCoreBoost : 1.0),
            rng
          );
        } else if (srcRoll < SHOP_SOURCE_WEIGHTS.ownClass + SHOP_SOURCE_WEIGHTS.shared) {
          const bucket = (sharedBuckets && sharedBuckets[rarity]) || [];
          candidate = pickWeightedKey(bucket, itemDefs, () => 1.0, rng);
        } else if (otherClassIds.length > 0) {
          const crossKeys = [];
          for (const oc of otherClassIds) {
            const b = (classBucketsByClass[oc] && classBucketsByClass[oc][rarity]) || [];
            for (const k of b) crossKeys.push(k);
          }
          candidate = pickWeightedKey(
            crossKeys,
            itemDefs,
            (def) => (def && def.isClassCore ? SHOP_SOURCE_WEIGHTS.otherCorePenalty : 1.0),
            rng
          );
        }

        if (!candidate) {
          const fallbackBucket = ownPoolBuckets[rarity] || (sharedBuckets && sharedBuckets[rarity]) || [];
          candidate = pickWeightedKey(fallbackBucket, itemDefs, () => 1.0, rng);
        }

        if (candidate) {
          chosenKey = candidate;
          if (!picked.has(candidate)) break;
        }
      }

      if (chosenKey) {
        picked.add(chosenKey);
        shop.push({ key: chosenKey, bought: false });
      }
    }

    return { shop, odds };
  }

  /**
   * 向下相容舊版簡易商店抽選 API
   */
  function rollShopWithOdds(classBuckets, fullPool, slotsCount, bossHpPercent, rng = Math.random) {
    const odds = getShopRarityOdds(bossHpPercent);
    const shop = [];
    const picked = new Set();

    for (let i = 0; i < slotsCount; i++) {
      let key = null;
      for (let attempt = 0; attempt < 6; attempt++) {
        const rarity = pickRarityByOdds(odds, rng);
        const bucket = (classBuckets && classBuckets[rarity] && classBuckets[rarity].length > 0)
          ? classBuckets[rarity]
          : fullPool;
        if (!bucket || bucket.length === 0) break;
        const candidate = bucket[Math.floor(rng() * bucket.length)];
        key = candidate;
        if (!picked.has(candidate)) break;
      }
      if (!key && fullPool && fullPool.length > 0) {
        key = fullPool[Math.floor(rng() * fullPool.length)];
      }
      if (key) {
        picked.add(key);
        shop.push({ key, bought: false });
      }
    }

    return { shop, odds };
  }

  function computeWeaponBaseStaminaCost(rawStam, type, rarity) {
    const base = Number(rawStam) || 0;
    if (base <= 0 || type !== 'weapon') return base;
    const rDef = RARITY_DEFS[rarity] || RARITY_DEFS.common;
    const scaled = Math.max(rDef.weaponStamMin, base * rDef.weaponStamMult);
    return Math.round(scaled * 2) / 2;
  }

  function computeWeaponOverloadMultiplier(activeWeaponCount) {
    const count = Math.max(0, Math.floor(Number(activeWeaponCount) || 0));
    if (count <= STAMINA_CONFIG.weaponSoftCap) return 1.0;
    if (count === 4) return 1.28;
    if (count === 5) return 1.68;
    return Number((1.68 + (count - 5) * 0.48).toFixed(2));
  }

  function evaluateBoardStaminaProfile(boardItems, itemDefs, evaluateItemFn) {
    let activeWeaponCount = 0;
    let passiveRegenBonus = 0;
    let estimatedDrainPerSec = 0;
    let estimatedActiveGainPerSec = 0;
    let pantingCount = 0;

    for (const item of boardItems) {
      const def = itemDefs[item.key];
      if (!def) continue;
      if (def.type === 'weapon' && def.cooldown > 0 && def.staminaCost > 0) {
        activeWeaponCount += 1;
      }
      if (def.staminaRegenBonus > 0) {
        passiveRegenBonus += def.staminaRegenBonus;
      }
      if (item.outOfStamina) {
        pantingCount += 1;
      }
    }

    const overloadMultiplier = computeWeaponOverloadMultiplier(activeWeaponCount);
    const totalRegenPerSec = Number((STAMINA_CONFIG.baseRegenPerSec + passiveRegenBonus).toFixed(2));

    if (typeof evaluateItemFn === 'function') {
      for (const item of boardItems) {
        const def = itemDefs[item.key];
        if (!def || def.cooldown <= 0) continue;
        const evalRes = evaluateItemFn(item, def, overloadMultiplier);
        const effCd = Math.max(0.25, evalRes.effectiveCooldown || def.cooldown);
        if (evalRes.staminaCost > 0) {
          estimatedDrainPerSec += evalRes.staminaCost / effCd;
        }
        if (evalRes.staminaGain > 0) {
          estimatedActiveGainPerSec += evalRes.staminaGain / effCd;
        }
      }
    }

    const totalSupplyPerSec = Number((totalRegenPerSec + estimatedActiveGainPerSec).toFixed(1));
    const drainRounded = Number(estimatedDrainPerSec.toFixed(1));
    const netPerSec = Number((totalSupplyPerSec - drainRounded).toFixed(1));

    let loadStatus = 'optimal';
    if (activeWeaponCount >= 5 || netPerSec < -2.0) loadStatus = 'overload';
    else if (activeWeaponCount === 4 || netPerSec < -0.2) loadStatus = 'strained';

    return {
      activeWeaponCount,
      weaponSoftCap: STAMINA_CONFIG.weaponSoftCap,
      overloadMultiplier,
      overloadPct: Math.round((overloadMultiplier - 1) * 100),
      passiveRegenBonus: Number(passiveRegenBonus.toFixed(2)),
      totalRegenPerSec,
      estimatedDrainPerSec: drainRounded,
      estimatedSupplyPerSec: totalSupplyPerSec,
      netPerSec,
      pantingCount,
      loadStatus
    };
  }

  // ==================== 正負面狀態層數上限配置 ====================
  // 原則：僅鎖定會破壞冷卻/暴擊/攻擊歸零等底層機制的狀態；
  // 純數值成長、持續傷害（DoT）與團隊連攜燃料（如回生/腐化/戰意/流血/破甲等）全面解除上限（null = 無上限）。
  const STATUS_STACK_CAPS = {
    // 團隊正面 (Buff)
    haste: 50,       // +2%/層冷卻加速，鎖 50 層 (+100%) 避免整版無 CD 卡頓
    focus: 35,       // +3%/層暴擊率（85% 暴擊上限），鎖 35 層留衰減緩衝
    might: null,     // 無上限
    thorns: null,    // 無上限
    fortify: null,   // 無上限
    empower: null,   // 無上限
    resonance: null, // 無上限
    revive: null,    // 無上限（解放【回生】與【血蝕反應】輸出上限）
    // Boss 負面 (Debuff)
    weaken: 40,      // -1.5%/層 Boss 攻擊力（最多降攻 55%），鎖 40 層避免 Boss 變 0 傷
    bleed: null,     // 無上限
    corrupt: null,   // 無上限（解放毒傷與【血蝕反應】成長）
    scorch: null,    // 無上限
    mark: null,      // 無上限
    vulnerable: null // 無上限（Boss 具週期性覇體淨化反制）
  };

  function getStatusStackCap(statusId) {
    if (!statusId || !Object.prototype.hasOwnProperty.call(STATUS_STACK_CAPS, statusId)) {
      return null;
    }
    return STATUS_STACK_CAPS[statusId];
  }

  function applyStatusStackDelta(statusId, currentStacks = 0, deltaStacks = 0) {
    const cur = Math.max(0, Math.floor(Number(currentStacks) || 0));
    const delta = Math.floor(Number(deltaStacks) || 0);
    const next = Math.max(0, cur + delta);
    const cap = getStatusStackCap(statusId);
    return cap !== null ? Math.min(cap, next) : next;
  }

  /**
   * 計算【腐化】層數對【血蝕反應】的增幅倍率（解除原本 19 層 2.5 倍的硬上限）：
   * - 前 25 層：每層 +8%（最多 +200%）
   * - 25 層以上：每層持續 +4% 無上限，讓高疊層煉金／回生流在後期與無盡關卡能打出高爆發
   */
  function computeBloodErosionCorruptScale(corruptStacks) {
    const corr = Math.max(0, Number(corruptStacks) || 0);
    if (corr <= 0) return 1;
    const basePart = Math.min(25, corr) * 0.08;
    const extraPart = Math.max(0, corr - 25) * 0.04;
    return Number((1 + basePart + extraPart).toFixed(4));
  }

  /**
   * 團隊連攜計算：回生 × 腐化 -> 【血蝕反應】
   * 將全隊回生/治療量的 convertRatio（預設 50%，可被團隊連攜道具增幅）轉化為無視護甲的血蝕傷害
   */
  function computeBloodErosionDamage(healAmount, corruptStacks, convertRatio = 0.5, allyClassBonus = 0) {
    const heal = Math.max(0, Number(healAmount) || 0);
    const corr = Math.max(0, Number(corruptStacks) || 0);
    if (heal <= 0 || corr <= 0) return 0;
    const ratio = clamp(Number(convertRatio) || 0.5, 0.25, 1.25);
    const corrScale = computeBloodErosionCorruptScale(corr);
    const allyScale = 1 + Math.max(0, allyClassBonus);
    return Math.max(1, Math.round(heal * ratio * corrScale * allyScale));
  }

  /**
   * 團隊連攜計算：聖騎士【護盾引爆】
   */
  function computeShieldDetonationDamage(shieldConsumed, thornsStacks = 0, shieldMult = 1.4, thornsMult = 6, allyBonus = 0) {
    const shd = Math.max(0, Number(shieldConsumed) || 0);
    const th = Math.max(0, Number(thornsStacks) || 0);
    if (shd <= 0 && th <= 0) return 0;
    const raw = shd * shieldMult + th * thornsMult;
    return Math.max(1, Math.round(raw * (1 + Math.max(0, allyBonus))));
  }

  /**
   * 瀕死壓迫感濾鏡參數：
   * HP >= 30%：關閉
   * 0 < HP < 30%：暗紅血絲暗角持續脈動，血量越低頻率越快、越深
   */
  function computeLowHpVignetteParams(hp, maxHp) {
    const safeMax = Math.max(1, Number(maxHp) || 1);
    const safeHp = Math.max(0, Number(hp) || 0);
    const ratio = clamp(safeHp / safeMax, 0, 1);

    if (safeHp <= 0 || ratio >= 0.3) {
      return {
        active: false,
        hpRatio: ratio,
        severity: 0,
        pulseHz: 0,
        minOpacity: 0,
        maxOpacity: 0,
        veinOpacity: 0,
        spreadPx: 0
      };
    }

    const severity = clamp((0.3 - ratio) / 0.3, 0, 1);
    return {
      active: true,
      hpRatio: Number(ratio.toFixed(4)),
      severity: Number(severity.toFixed(3)),
      pulseHz: Number((0.85 + severity * 2.05).toFixed(2)),
      minOpacity: Number((0.20 + severity * 0.34).toFixed(3)),
      maxOpacity: Number((0.48 + severity * 0.48).toFixed(3)),
      veinOpacity: Number((0.24 + severity * 0.68).toFixed(3)),
      spreadPx: Math.round(70 + severity * 110)
    };
  }

  /**
   * 統計全道具池與各職業／通用池的即時各稀有度、武器與團隊連攜件數
   */
  function summarizeItemPool(itemDefs) {
    const allItems = Object.values(itemDefs || {});
    const makeBucket = () => ({
      total: 0,
      common: 0,
      rare: 0,
      epic: 0,
      legendary: 0,
      weapons: 0,
      coop: 0
    });

    const overall = makeBucket();
    const byPool = {};

    for (const item of allItems) {
      if (!item) continue;
      const poolKey = item.cls || 'shared';
      if (!byPool[poolKey]) byPool[poolKey] = makeBucket();
      const target = byPool[poolKey];

      overall.total += 1;
      target.total += 1;
      if (RARITY_ORDER.includes(item.rarity)) {
        overall[item.rarity] += 1;
        target[item.rarity] += 1;
      }
      if (item.type === 'weapon') {
        overall.weapons += 1;
        target.weapons += 1;
      }
      if (item.coopSynergy) {
        overall.coop += 1;
        target.coop += 1;
      }
    }

    return { overall, byPool };
  }

  /**
   * 圖鑑多條件篩選與排序（依職業/通用、稀有度、道具類型、團隊連攜、關鍵字搜尋）
   */
  function filterCompendiumItems(itemDefs, filters = {}) {
    const {
      pool = 'all',
      rarity = 'all',
      type = 'all',
      coopOnly = false,
      query = ''
    } = filters;

    const q = String(query || '').trim().toLowerCase();
    const rarityRank = { common: 0, rare: 1, epic: 2, legendary: 3 };
    const typeRank = { weapon: 0, armor: 1, accessory: 2, relic: 3, potion: 4, food: 5 };

    const list = Object.values(itemDefs || []).filter((item) => {
      if (!item) return false;
      if (pool !== 'all' && item.cls !== pool) return false;
      if (rarity !== 'all' && item.rarity !== rarity) return false;
      if (type !== 'all' && item.type !== type) return false;
      if (coopOnly && !item.coopSynergy) return false;
      if (q) {
        const haystack = [
          item.name,
          item.desc,
          item.typeName,
          item.coopSynergy ? item.coopSynergy.label : '',
          item.coopSynergy ? item.coopSynergy.summary : ''
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      const rDiff = (rarityRank[a.rarity] ?? 9) - (rarityRank[b.rarity] ?? 9);
      if (rDiff !== 0) return rDiff;
      const tDiff = (typeRank[a.type] ?? 9) - (typeRank[b.type] ?? 9);
      if (tDiff !== 0) return tDiff;
      return String(a.key).localeCompare(String(b.key));
    });

    return list;
  }

  // 人氣指引夥伴（初音 / 夢子 / 東方蕾米）設定與情境提示
  const ANIME_TRIO_GUIDES = {
    miku: {
      id: 'miku',
      name: '初音・蒼音歌姬',
      shortName: '初音',
      badge: '🎵 音律應援',
      accent: '#2dd4bf',
      glow: 'rgba(45, 212, 191, 0.42)',
      particles: ['♪', '♫', '✦'],
      searchKeyword: '蒼音',
      signatureItemKeys: ['sh_c01', 'sh_r01', 'sh_e10'],
      lobbyTip: '先把 3 把核心武器配好「體力藥水 / 減耗飾品」，棋盤放滿大蔥合奏也超可愛喔♪ 記得按 Space 可隨時暫停調陣！',
      idleTips: [
        '提示♪ 按下 Space 可以暫停時間，慢慢把【鄰近星號】對齊主力武器喔！',
        '小秘密♪ 同時在棋盤擺多把【蒼音大蔥】，會看到好多個我一起同步揮蔥喔～',
        '節奏攻略♪ 搭配【蒼音蔥律湧泉】補回體力，就能維持高攻速不喘氣！'
      ],
      reactions: {
        boss_charging: { mood: 'alert', tag: '⚠️ 蓄力打斷', text: 'Boss 在蓄力大招啦！快把輸出全開打斷進度條，或補上防具護盾硬扛喔♪' },
        low_hp:        { mood: 'alert', tag: '💗 緊急治療', text: '血量低於 30% 啦！快補防具與回生藥水，撐住就能反敗為勝♪' },
        stamina_panting: { mood: 'alert', tag: '💦 體力喘氣', text: '武器太多在喘氣啦♪ 快擺【減耗飾品／體力藥水】救場，或精簡主力武器！' },
        boss_low_hp:   { mood: 'hype', tag: '✨ 機率大漲', text: 'Boss 殘血了♪ 商店史詩與傳說機率正在飆升，趁現在補齊終極連攜裝備！' },
        coop_triggered: { mood: 'hype', tag: '🌟 連攜合奏', text: '太棒啦♪ 剛剛的【團隊連攜】完美共鳴，繼續保持這個節奏！' },
        paused:        { mood: 'calm', tag: '⏸️ 調陣時間', text: '暫停中♪ 右鍵或按 R 可旋轉 90°，把星號格子都貼滿核心武器吧！' },
        victory:       { mood: 'hype', tag: '🎉 完美謝幕', text: '大勝利♪ 辛苦大家了，按下「挑戰下一關」迎戰更強的對手吧！' }
      }
    },
    yumeko: {
      id: 'yumeko',
      name: '夢子・緋瞳賭姬',
      shortName: '夢子',
      badge: '🃏 命運豪賭',
      accent: '#f43f5e',
      glow: 'rgba(244, 63, 94, 0.45)',
      particles: ['♥', '♦', '✦'],
      searchKeyword: '緋瞳',
      signatureItemKeys: ['sh_c02', 'sh_r10', 'sh_e01'],
      lobbyTip: 'Boss 血量越低，商店傳說機率越高喔～前期先存點金幣，等殘血一口氣刷牌翻盤才夠刺激呢♥',
      idleTips: [
        '呵呵～把【緋瞳狂賭籌碼】塞在武器正中央，上下左右四格都會同步強化喔♦',
        '【緋瞳同花順王牌】每貼住 1 件道具就加速 14%，塞滿周圍的攻速簡直令人顫慄♥',
        '商店刷新只要 2 金幣，但存錢等到 Boss 低血量再梭哈刷傳說可是必勝技巧喔～'
      ],
      reactions: {
        boss_charging: { mood: 'alert', tag: '🔥 高風險時刻', text: '多麼美妙的危機感！快全火力擊碎蓄力條，或者補好護盾接下這一賭局♥' },
        low_hp:        { mood: 'alert', tag: '🩸 背水一戰', text: '瀕死邊緣才最讓人心跳加速呢～不過可別真的輸掉囉，快補護盾與回血！' },
        stamina_panting: { mood: 'alert', tag: '😮‍💨 籌碼透支', text: '擺超過 4 把武器讓體力透支了呢～賣掉冗餘武器或補【減耗飾品】吧♦' },
        boss_low_hp:   { mood: 'hype', tag: '🎰 傳說梭哈', text: 'Boss 血量見底、傳說機率大漲了呢♥ 快按「刷新商店」，來場瘋狂的豪賭吧！' },
        coop_triggered: { mood: 'hype', tag: '💥 完美翻盤', text: '太精彩了♥ 這種壓倒性的【團隊連攜】爆發，真是讓人欲罷不能呢！' },
        paused:        { mood: 'calm', tag: '🃏 佈局計算', text: '趁暫停精算星號加成吧♦ 拖回暫存區右鍵可以半價賣出換現金喔～' },
        victory:       { mood: 'hype', tag: '👑 贏家通吃', text: '這場賭局是我們完勝呢♥ 下一關的籌碼可會更刺激喔！' }
      }
    },
    remilia: {
      id: 'remilia',
      name: '蕾米・紅魔大小姐',
      shortName: '蕾米',
      badge: '🦇 紅月命運',
      accent: '#e11d48',
      glow: 'rgba(225, 29, 72, 0.48)',
      particles: ['✦', '🌙', '♦'],
      searchKeyword: '紅魔',
      signatureItemKeys: ['sh_r08', 'sh_e02', 'sh_l02', 'sh_l08'],
      lobbyTip: '命運早已掌握在吾等手中。先疊高【破甲】再投擲【紅魔神槍・岡格尼爾】，任何強敵都將貫穿！',
      idleTips: [
        '哼哼，先幫 Boss 疊滿【破甲】，【紅魔真槍・緋紅岡格尼爾】的貫穿傷害就會倍增！',
        '【紅魔館紅月紅茶】賦予【回生】，若隊友同時施加【腐化】，就能喚醒毀滅性的【血蝕反應】！',
        '集齊多樣正面增益再啟動【紅魔命運懷錶・紅月】，見證命運紅線的光束審判吧！'
      ],
      reactions: {
        boss_charging: { mood: 'alert', tag: '🌙 紅月警戒', text: '區區這點威壓也敢放肆？立刻集中火力打斷蓄力，或補滿護盾正面迎擊！' },
        low_hp:        { mood: 'alert', tag: '🩸 猩紅危機', text: '別露出難看的姿態！快喝下【紅魔館紅月紅茶】與護盾防具穩住陣腳！' },
        stamina_panting: { mood: 'alert', tag: '⚡ 魔力枯竭', text: '貪心裝備過多武器會讓體力喘氣。快補【減耗飾品／回體藥水】重整態勢！' },
        boss_low_hp:   { mood: 'hype', tag: '🔱 命運終局', text: '終局已定！商店傳說神兵機率正高，快去尋找【紅魔真槍・緋紅岡格尼爾】收尾！' },
        coop_triggered: { mood: 'hype', tag: '🦇 紅月共鳴', text: '漂亮！這就是操縱命運之線的【團隊連攜】之力，繼續壓制對手！' },
        paused:        { mood: 'calm', tag: '⏳ 命運暫止', text: '時間暫停了……好好調整 14×10 棋盤陣型，讓每道星號都發揮極致！' },
        victory:       { mood: 'hype', tag: '🍷 紅魔凱旋', text: '理所當然的勝利呢。休息片刻，準備迎接下一輪挑戰吧！' }
      }
    }
  };

  /**
   * 依據當下戰況／畫面狀態，為選定的看板指引角色回傳最貼切的即時提示與情緒標籤
   */
  function pickCompanionTip(guideId, context = {}) {
    const guide = ANIME_TRIO_GUIDES[guideId] || ANIME_TRIO_GUIDES.miku;
    const {
      screen = 'battle',
      bossCharging = false,
      teamHpPct = 100,
      pantingCount = 0,
      bossHpPct = 100,
      recentCoop = false,
      paused = false,
      victory = false,
      tipIndex = 0
    } = context || {};

    if (screen === 'lobby' || screen === 'login') {
      return {
        guideId: guide.id,
        mood: 'happy',
        tag: guide.badge,
        text: guide.lobbyTip
      };
    }

    if (victory) {
      return { guideId: guide.id, ...guide.reactions.victory };
    }
    if (paused) {
      return { guideId: guide.id, ...guide.reactions.paused };
    }
    if (teamHpPct < 32) {
      return { guideId: guide.id, ...guide.reactions.low_hp };
    }
    if (bossCharging) {
      return { guideId: guide.id, ...guide.reactions.boss_charging };
    }
    if (pantingCount > 0) {
      return { guideId: guide.id, ...guide.reactions.stamina_panting };
    }
    if (recentCoop) {
      return { guideId: guide.id, ...guide.reactions.coop_triggered };
    }
    if (bossHpPct <= 45) {
      return { guideId: guide.id, ...guide.reactions.boss_low_hp };
    }

    const idx = Math.abs(Math.floor(Number(tipIndex) || 0)) % guide.idleTips.length;
    return {
      guideId: guide.id,
      mood: 'happy',
      tag: guide.badge,
      text: guide.idleTips[idx]
    };
  }

  // ==================== 玩家獨立金幣經濟（約原數值 30%，強化前期佈局策略） ====================
  const PERSONAL_GOLD_CONFIG = {
    baseStartGold: 10,
    startGoldPerStage: 1,          // 第1關 11g、第2關 12g、...、第8關 18g（每人獨立，約原 30%）
    basePassivePerSec: 0.35,       // 每位玩家基礎低保每秒 +0.35g（防坦克/奶媽沒錢）
    milestoneStepPct: 10,          // Boss 每掉 10% 血量全體各自發放賞金
    chargeInterruptBonus: 2,       // 打斷 Boss 蓄力每位玩家 +2g
    stageClearBase: 6,             // 過關每人基礎賞金
    stageClearPerStage: 2          // 過關賞金隨關卡遞增（8/10/12/14... 上限 30g）
  };

  function getPersonalStartGold(stageNum = 1) {
    const st = Math.max(1, Math.floor(Number(stageNum) || 1));
    return Math.min(32, PERSONAL_GOLD_CONFIG.baseStartGold + st * PERSONAL_GOLD_CONFIG.startGoldPerStage);
  }

  /**
   * 依據 Boss 最大血量與房內人數計算「每 1 個人金幣所需傷害量」，
   * 讓每場戰鬥傷害折算約 28 金幣（約原 95 金幣之 30%），避免前期過早滿版
   */
  function computeDamagePerPersonalGold(bossMaxHp, playerCount = 1) {
    const hp = Math.max(1000, Number(bossMaxHp) || 6500);
    const players = Math.max(1, Math.min(8, Number(playerCount) || 1));
    return Math.max(80, Math.round((hp / 28) * Math.pow(players, 0.25)));
  }

  function getBossMilestonePersonalGold(stageNum = 1) {
    const st = Math.max(1, Math.floor(Number(stageNum) || 1));
    return Math.min(10, 2 + Math.floor((st - 1) / 2)); // 第1~2關 2g、3~4關 3g、5~6關 4g、7~8關 5g，上限 10g
  }

  function getStageClearPersonalGold(stageNum = 1) {
    const st = Math.max(1, Math.floor(Number(stageNum) || 1));
    return Math.min(30, PERSONAL_GOLD_CONFIG.stageClearBase + st * PERSONAL_GOLD_CONFIG.stageClearPerStage);
  }

  // ==================== 商店免費自動刷新週期 ====================
  const SHOP_AUTO_REFRESH_SEC = 15;

  // ==================== 後期滿版金幣消耗：個人裝備淬鍊（純效能遞減微增幅，無冷卻加速防卡頓） ====================
  const GOLD_UPGRADE_CONFIG = {
    baseCost: 12,
    costStep: 6,                   // Lv.1=12g, Lv.2=18g, Lv.3=24g, Lv.4=30g...
    maxPowerBonus: 0.35,           // 最高 +35% 個人裝備效能（傷害/護盾/治療），不加速冷卻避免卡頓與失衡
    teamShieldPerUpgrade: 10       // 每次淬鍊額外為全隊補充 +10 即時護盾
  };

  function getGoldUpgradeCost(currentLevel = 0) {
    const lvl = Math.max(0, Math.floor(Number(currentLevel) || 0));
    return GOLD_UPGRADE_CONFIG.baseCost + lvl * GOLD_UPGRADE_CONFIG.costStep;
  }

  /**
   * 個人裝備淬鍊收益採三段遞減，純強化「效能（傷/盾/療）」，不影響冷卻速度：
   * - Lv.1~5：每級 +3% 效能
   * - Lv.6~10：每級 +2% 效能
   * - Lv.11+：每級 +1% 效能（硬上限 +35% 效能）
   */
  function getGoldUpgradeBonus(level = 0) {
    const lvl = Math.max(0, Math.floor(Number(level) || 0));
    const t1 = Math.min(lvl, 5);
    const t2 = Math.min(Math.max(0, lvl - 5), 5);
    const t3 = Math.max(0, lvl - 10);

    const rawPower = t1 * 0.03 + t2 * 0.02 + t3 * 0.01;
    const powerBonus = Number(Math.min(GOLD_UPGRADE_CONFIG.maxPowerBonus, rawPower).toFixed(4));
    const isCapped = powerBonus >= GOLD_UPGRADE_CONFIG.maxPowerBonus;

    return {
      level: lvl,
      powerBonus,
      hasteBonus: 0,
      powerPct: Math.round(powerBonus * 100),
      hastePct: 0,
      nextCost: getGoldUpgradeCost(lvl),
      isCapped
    };
  }

  // ==================== 戰鬥攻防平衡（適度削弱無限堆盾，強化 Boss 壓迫感以鼓勵輸出配裝） ====================
  const COMBAT_BALANCE_CONFIG = {
    shieldGainMultiplier: 0.82,      // 裝備產盾微調為 82%，避免純堆盾完全無壓
    shieldDecayIntervalSec: 2.0,     // 每 2 秒自然衰減部分過高護盾（開局 2 秒保護期不衰減）
    shieldDecayRatio: 0.08,          // 每次衰減目前護盾 8%
    shieldDecayMinFlat: 3,           // 至少衰減 3 點
    bossPhaseShieldShredStep: 0.15   // Boss 第 2 階段起每升 1 階對護盾造成額外 +15% 破盾傷害
  };

  function computeShieldDecay(currentShield, elapsedTimeSec = 0) {
    const sh = Math.max(0, Number(currentShield) || 0);
    if (sh <= 0 || elapsedTimeSec < 2.0) return 0;
    const decay = Math.max(COMBAT_BALANCE_CONFIG.shieldDecayMinFlat, Math.round(sh * COMBAT_BALANCE_CONFIG.shieldDecayRatio));
    return Math.min(sh, decay);
  }

  function computeBossShieldShredMultiplier(bossPhase = 1) {
    const ph = Math.max(1, Math.floor(Number(bossPhase) || 1));
    return Number((1 + Math.max(0, ph - 1) * COMBAT_BALANCE_CONFIG.bossPhaseShieldShredStep).toFixed(2));
  }

  // ==================== 關卡開局／換關防護護盾（防高攻 Boss 開局秒殺，同時不過度寬鬆） ====================
  const STAGE_TRANSITION_CONFIG = {
    entryShieldAtkMult: 1.25,      // 進關獲得約 Boss 攻擊力 1.25 倍的開局防護盾（保住首擊不秒殺）
    minEntryShield: 36,            // 最低開局護盾保底
    carryShieldRatio: 0.40,        // 換關時最多繼承上關剩餘護盾的 40%（取較高值）
    maxCarryAtkMult: 1.85,         // 繼承護盾上限為新 Boss 攻擊力的 1.85 倍
    openingGraceSec: 1.8,          // Boss 首擊延遲 1.8 秒，讓防具/奶裝先啟動
    nextStageCdPrecharge: 0.35     // 換關時棋盤道具預充 35% 冷卻進度
  };

  function computeStageEntryProtection(bossAttackDamage, previousShield = 0) {
    const atk = Math.max(10, Number(bossAttackDamage) || 24);
    const baseEntryShield = Math.max(
      STAGE_TRANSITION_CONFIG.minEntryShield,
      Math.round(atk * STAGE_TRANSITION_CONFIG.entryShieldAtkMult)
    );
    const prev = Math.max(0, Number(previousShield) || 0);
    const carriedShield = Math.min(
      Math.round(atk * STAGE_TRANSITION_CONFIG.maxCarryAtkMult),
      Math.round(prev * STAGE_TRANSITION_CONFIG.carryShieldRatio)
    );
    return {
      shield: Math.max(baseEntryShield, carriedShield),
      baseEntryShield,
      carriedShield,
      graceSec: STAGE_TRANSITION_CONFIG.openingGraceSec,
      cdPrecharge: STAGE_TRANSITION_CONFIG.nextStageCdPrecharge
    };
  }

  // ==================== 瀏覽器端特效強度分級（100% / 70% / 50% / 30% / 0%） ====================
  const VFX_LEVELS = [100, 70, 50, 30, 0];

  function normalizeVfxLevel(raw) {
    const n = Number(raw);
    if (!Number.isFinite(n)) return 100;
    let best = 100;
    let bestDist = Infinity;
    for (const lv of VFX_LEVELS) {
      const d = Math.abs(lv - n);
      if (d < bestDist) {
        bestDist = d;
        best = lv;
      }
    }
    return best;
  }

  function getVfxProfile(rawLevel = 100) {
    const level = normalizeVfxLevel(rawLevel);
    const ratio = level / 100;
    return {
      level,
      ratio,
      maxFloatingTexts: level === 0 ? 0 : Math.max(8, Math.round(40 * ratio)),
      maxSlashVfx: level === 0 ? 0 : Math.max(4, Math.round(24 * ratio)),
      maxCoopVfx: level === 0 ? 0 : Math.max(2, Math.round(10 * ratio)),
      coopParticleCount: level === 0 ? 0 : Math.max(4, Math.round(18 * ratio)),
      slashSpawnChance: ratio,
      floatTextSampleRate: level === 0 ? 0 : Math.min(1, ratio + 0.15),
      enableShake: level >= 50,
      enableHitFlash: level >= 30,
      enableBoardStickers: level >= 30,
      enableDomPops: level >= 50,
      enableTriggerAnim: level >= 30,
      enableCallouts: level >= 30,
      enablePlacementJuice: level >= 30,
      maxProjectiles: level === 0 ? 0 : Math.max(3, Math.round(14 * ratio)),
      maxCoins: level === 0 ? 0 : Math.max(4, Math.round(12 * ratio)),
      bossPortraitFps: level === 0 ? 6 : level <= 30 ? 12 : 24
    };
  }

  /**
   * 產生精簡且可讀的傷害計算公式字串（供戰報滑鼠懸停 Tooltip 顯示）
   */
  function buildDamageFormulaBreakdown(p = {}) {
    const parts = [];
    const base = Math.round(Number(p.baseDamage) || 0);
    if (base > 0) parts.push(`基礎 ${base}`);
    if (p.adjDamage > 0) parts.push(`鄰近星號 +${Math.round(p.adjDamage)}`);
    if (p.mightBonus > 0) parts.push(`戰意 +${Math.round(p.mightBonus)}`);
    if (p.resonanceBonus > 0) parts.push(`魔力共鳴 +${Math.round(p.resonanceBonus)}`);
    if (p.comboScaleBonus > 0) parts.push(`道具聯動 +${Math.round(p.comboScaleBonus)}`);

    const mults = [];
    if (p.classPct > 0) mults.push(`職業 +${p.classPct}%`);
    if (p.upgradePct > 0) mults.push(`淬鍊 +${p.upgradePct}%`);
    if (p.empowerPct > 0) mults.push(`賦能 +${p.empowerPct}%`);
    if (p.vulnerablePct > 0) mults.push(`破甲 +${p.vulnerablePct}%`);
    if (p.mutationMult && p.mutationMult !== 1) mults.push(`突變 ×${Number(p.mutationMult).toFixed(2)}`);

    let expr = parts.length ? `(${parts.join(' + ')})` : '特效傷害';
    if (mults.length) expr += ` × [${mults.join(' · ')}]`;
    if (p.comboBurst > 0) expr += ` + 引爆 ${Math.round(p.comboBurst)}`;
    if (p.isCrit) expr += ' × 暴擊 1.65';
    if (p.isComboStrike) expr += ' × 連擊追加';
    if (p.armorFlat > 0 && base > 0) expr += ` − 頭目減傷 ${p.armorFlat}`;
    if (p.markBonus > 0) expr += ` + 獵印穿透 ${p.markBonus}`;
    if (p.coopBonus > 0) expr += ` + 團隊連攜 ${Math.round(p.coopBonus)}`;
    expr += ` ＝ ${Math.round(Number(p.finalDamage) || 0)}`;
    return expr;
  }

  // ==================== 團隊共用資源【混沌星塵 (Chaos Dust)】與【命運大輪盤】 ====================
  const CHAOS_DUST_CONFIG = {
    initial: 3,
    max: 10,
    rouletteCost: 2,
    gainOnPhaseBreak: 1,
    gainOnCoopReaction: 1,
    coopGainCooldownSec: 2.5
  };

  function clampChaosDust(val) {
    return Math.max(0, Math.min(CHAOS_DUST_CONFIG.max, Math.floor(Number(val) || 0)));
  }

  // 12 種合乎邏輯、上下限嚴格受控的混沌突變詞條（5 正向 / 4 雙刃劍 / 3 負向翻車）
  const CHAOS_MUTATIONS = [
    // 正向增幅 (blessed)
    {
      id: 'chaos_sharpen',
      name: '混沌銳化',
      icon: '🔥',
      tier: 'blessed',
      color: '#f59e0b',
      powerMult: 1.22,
      hasteBonus: 0,
      staminaMult: 1.0,
      summary: '效能（傷/盾/療）+22%'
    },
    {
      id: 'chaos_efficient',
      name: '節能結晶',
      icon: '💎',
      tier: 'blessed',
      color: '#38bdf8',
      requiresStamina: true,
      powerMult: 1.0,
      hasteBonus: 0.08,
      staminaMult: 0.72,
      summary: '體力消耗 -28%，冷卻 +8%'
    },
    {
      id: 'chaos_star_resonance',
      name: '星辰共鳴',
      icon: '✨',
      tier: 'blessed',
      color: '#c084fc',
      powerMult: 1.08,
      hasteBonus: 0.08,
      staminaMult: 1.0,
      extraBuff: { id: 'haste', stacks: 1 },
      summary: '效能 +8%、冷卻 +8%，觸發附帶 +1【迅捷】'
    },
    {
      id: 'chaos_crimson_edge',
      name: '猩紅異變',
      icon: '🩸',
      tier: 'blessed',
      color: '#fb7185',
      powerMult: 1.12,
      hasteBonus: 0,
      staminaMult: 1.0,
      extraDebuff: { id: 'bleed', stacks: 2 },
      summary: '效能 +12%，觸發額外施加 2 層【流血】'
    },
    {
      id: 'chaos_void_mending',
      name: '虛空生機',
      icon: '🌿',
      tier: 'blessed',
      color: '#4ade80',
      powerMult: 1.06,
      hasteBonus: 0.06,
      staminaMult: 1.0,
      extraHeal: 6,
      summary: '效能 +6%、冷卻 +6%，觸發額外治療 6 HP'
    },

    // 高風險雙刃劍 (volatile)
    {
      id: 'chaos_overclock',
      name: '過載加速',
      icon: '⚡',
      tier: 'volatile',
      color: '#e879f9',
      powerMult: 1.0,
      hasteBonus: 0.22,
      staminaMult: 1.18,
      summary: '冷卻速度 +22%，但體力消耗 +18%'
    },
    {
      id: 'chaos_heavy_glass',
      name: '狂暴重鑄',
      icon: '🌀',
      tier: 'volatile',
      color: '#a855f7',
      powerMult: 1.32,
      hasteBonus: -0.16,
      staminaMult: 1.05,
      summary: '單次效能 +32%，但冷卻變慢 -16%'
    },
    {
      id: 'chaos_rapid_light',
      name: '急速輕量化',
      icon: '⚙️',
      tier: 'volatile',
      color: '#2dd4bf',
      powerMult: 0.84,
      hasteBonus: 0.26,
      staminaMult: 0.88,
      summary: '冷卻 +26%、減耗 12%，但單次效能 -16%'
    },
    {
      id: 'chaos_gambler_skew',
      name: '命運偏斜',
      icon: '🎲',
      tier: 'volatile',
      color: '#f43f5e',
      powerMult: 1.26,
      hasteBonus: 0,
      staminaMult: 1.25,
      extraDebuff: { id: 'vulnerable', stacks: 1 },
      summary: '效能 +26% 並附帶 +1【破甲】，但耗體 +25%'
    },

    // 負向衰變／翻車 (cursed)
    {
      id: 'chaos_dull',
      name: '混沌鈍化',
      icon: '🪨',
      tier: 'cursed',
      color: '#94a3b8',
      powerMult: 0.82,
      hasteBonus: 0,
      staminaMult: 1.0,
      summary: '突變翻車！效能下降 -18%（可再骰重洗）'
    },
    {
      id: 'chaos_sluggish',
      name: '時空滯緩',
      icon: '🐌',
      tier: 'cursed',
      color: '#64748b',
      powerMult: 1.0,
      hasteBonus: -0.20,
      staminaMult: 1.0,
      summary: '突變翻車！冷卻速度減慢 -20%'
    },
    {
      id: 'chaos_leak',
      name: '魔力滲漏',
      icon: '💧',
      tier: 'cursed',
      color: '#60a5fa',
      powerMult: 0.90,
      hasteBonus: -0.08,
      staminaMult: 1.24,
      summary: '突變翻車！效能 -10%、冷卻 -8%、耗體 +24%'
    }
  ];

  function rollChaosMutation(itemDef, rng = Math.random, prevMutationId = null) {
    const hasStamina = Boolean(itemDef && itemDef.staminaCost > 0);
    const hasCooldown = Boolean(itemDef && itemDef.cooldown > 0);
    let pool = CHAOS_MUTATIONS.filter((m) => {
      if (m.requiresStamina && !hasStamina) return false;
      if (!hasCooldown && m.powerMult === 1.0 && m.hasteBonus !== 0 && !m.extraBuff && !m.extraDebuff) return false;
      if (prevMutationId && m.id === prevMutationId) return false;
      return true;
    });
    if (pool.length === 0) pool = CHAOS_MUTATIONS;
    const picked = pool[Math.floor(rng() * pool.length)] || CHAOS_MUTATIONS[0];
    return {
      ...picked,
      powerMult: Math.max(0.80, Math.min(1.35, picked.powerMult)),
      hasteBonus: Math.max(-0.22, Math.min(0.28, picked.hasteBonus)),
      staminaMult: Math.max(0.70, Math.min(1.30, picked.staminaMult))
    };
  }

  /**
   * 命運大輪盤目標篩選：排除已鎖定保護（chaosLocked === true）的裝備
   */
  function pickChaosRouletteTarget(boardItems, rng = Math.random) {
    const list = Array.isArray(boardItems) ? boardItems : [];
    const eligible = list.filter((it) => it && !it.chaosLocked);
    const lockedCount = list.length - eligible.length;
    if (eligible.length === 0) {
      return { target: null, eligibleCount: 0, lockedCount };
    }
    const idx = Math.floor(rng() * eligible.length);
    return {
      target: eligible[Math.min(eligible.length - 1, Math.max(0, idx))],
      eligibleCount: eligible.length,
      lockedCount
    };
  }

  /**
   * 商店刷新合併：保留尚未購買且玩家已凍結（locked: true）的商品格
   */
  function mergeShopWithFrozenSlots(currentShop, freshShop) {
    const cur = Array.isArray(currentShop) ? currentShop : [];
    const fresh = Array.isArray(freshShop) ? freshShop : [];
    return fresh.map((slot, idx) => {
      const prev = cur[idx];
      if (prev && prev.locked && !prev.bought) {
        return { ...prev, locked: true };
      }
      return { ...slot, locked: false };
    });
  }

  // 隊友一鍵應援／吹捧反應白名單（輕量回饋、不洗聊天室）
  const CHEER_REACTIONS = {
    '666':   { id: '666',   icon: '👏', label: '666',     color: '#fde047' },
    fire:    { id: 'fire',  icon: '🔥', label: '太神啦',  color: '#fb923c' },
    heart:   { id: 'heart', icon: '💖', label: '感謝Carry', color: '#f472b6' },
    lul:     { id: 'lul',   icon: '😂', label: '笑死',    color: '#38bdf8' }
  };

  /**
   * 產生過關／團滅時的趣味 MVP 稱號列表（最多 3 個不重複焦點）
   */
  function buildStageMvpAwards(playerStatsList) {
    const list = Array.isArray(playerStatsList) ? playerStatsList.filter(Boolean) : [];
    if (list.length === 0) return [];
    const awards = [];

    const byDmg = [...list].sort((a, b) => (b.totalDamage || 0) - (a.totalDamage || 0));
    if (byDmg[0] && (byDmg[0].totalDamage || 0) > 0) {
      awards.push({
        badge: '👑 輸出王',
        playerName: byDmg[0].name,
        detail: `${Math.round(byDmg[0].totalDamage).toLocaleString()} 傷害${byDmg[0].sharePct ? ` (${byDmg[0].sharePct}%)` : ''}`,
        color: '#fb923c'
      });
    }

    const byShield = [...list].sort((a, b) => (b.totalShield || 0) - (a.totalShield || 0));
    if (byShield[0] && (byShield[0].totalShield || 0) >= 30) {
      awards.push({
        badge: '🛡️ 移動長城',
        playerName: byShield[0].name,
        detail: `提供 ${Math.round(byShield[0].totalShield).toLocaleString()} 護盾`,
        color: '#60a5fa'
      });
    }

    const byHeal = [...list].sort((a, b) => (b.totalHeal || 0) - (a.totalHeal || 0));
    if (byHeal[0] && (byHeal[0].totalHeal || 0) >= 30) {
      awards.push({
        badge: '💚 救命恩人',
        playerName: byHeal[0].name,
        detail: `治療 ${Math.round(byHeal[0].totalHeal).toLocaleString()} HP`,
        color: '#4ade80'
      });
    }

    return awards.slice(0, 3);
  }

  return {
    RARITY_ORDER,
    RARITY_DEFS,
    ITEM_TYPE_DEFS,
    ODDS_ANCHORS,
    SHOP_SOURCE_WEIGHTS,
    STAMINA_CONFIG,
    KEYWORD_STYLES,
    ANIME_TRIO_GUIDES,
    PERSONAL_GOLD_CONFIG,
    SHOP_AUTO_REFRESH_SEC,
    GOLD_UPGRADE_CONFIG,
    COMBAT_BALANCE_CONFIG,
    STAGE_TRANSITION_CONFIG,
    VFX_LEVELS,
    STATUS_STACK_CAPS,
    CHAOS_DUST_CONFIG,
    CHAOS_MUTATIONS,
    CHEER_REACTIONS,
    classifyItemRarity,
    getShopRarityOdds,
    pickRarityByOdds,
    rollShopWithClassWeights,
    rollShopWithOdds,
    computeWeaponBaseStaminaCost,
    computeWeaponOverloadMultiplier,
    evaluateBoardStaminaProfile,
    getStatusStackCap,
    applyStatusStackDelta,
    computeBloodErosionCorruptScale,
    computeBloodErosionDamage,
    computeShieldDetonationDamage,
    computeLowHpVignetteParams,
    summarizeItemPool,
    filterCompendiumItems,
    pickCompanionTip,
    getPersonalStartGold,
    computeDamagePerPersonalGold,
    getBossMilestonePersonalGold,
    getStageClearPersonalGold,
    getGoldUpgradeCost,
    getGoldUpgradeBonus,
    computeShieldDecay,
    computeBossShieldShredMultiplier,
    computeStageEntryProtection,
    normalizeVfxLevel,
    getVfxProfile,
    buildDamageFormulaBreakdown,
    clampChaosDust,
    rollChaosMutation,
    pickChaosRouletteTarget,
    mergeShopWithFrozenSlots,
    buildStageMvpAwards
  };
});
