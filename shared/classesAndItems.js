(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./gameRules'));
  } else {
    root.GameData = factory(root.GameRules);
  }
})(typeof self !== 'undefined' ? self : this, function (GameRules) {
  const {
    RARITY_ORDER,
    RARITY_DEFS,
    classifyItemRarity,
    computeWeaponBaseStaminaCost
  } = GameRules;

  // 正面與負面狀態圖鑑
  const STATUS_DEFS = {
    // 團隊正面 (Buff)
    might:   { id: 'might',   side: 'team', name: '戰意', icon: '🔥', color: '#f97316', desc: '每層使所有直接傷害 +2' },
    fortify: { id: 'fortify', side: 'team', name: '堅壁', icon: '🛡️', color: '#38bdf8', desc: '每層使所有護盾獲得 +2' },
    haste:   { id: 'haste',   side: 'team', name: '迅捷', icon: '💨', color: '#4ade80', desc: '每層使全隊冷卻速度 +2%' },
    regen:   { id: 'regen',   side: 'team', name: '再生', icon: '🌿', color: '#22c55e', desc: '每 2 秒恢復 層數×2 全隊生命' },
    focus:   { id: 'focus',   side: 'team', name: '專注', icon: '🎯', color: '#facc15', desc: '每層使暴擊率 +3%（暴擊 1.6 倍傷害）' },
    // Boss 負面 (Debuff)
    bleed:      { id: 'bleed',      side: 'boss', name: '流血', icon: '🩸', color: '#ef4444', desc: '每秒造成 層數×3 無視護甲物理傷害' },
    poison:     { id: 'poison',     side: 'boss', name: '中毒', icon: '☠️', color: '#84cc16', desc: '每秒造成 層數×3 毒素傷害，並使 Boss 再生減半' },
    burn:       { id: 'burn',       side: 'boss', name: '燃燒', icon: '🔥', color: '#fb923c', desc: '每秒造成 層數×4 烈焰傷害' },
    vulnerable: { id: 'vulnerable', side: 'boss', name: '破甲', icon: '💔', color: '#f43f5e', desc: '每層使 Boss 受到的直接傷害 +2%（上限50層）' },
    weaken:     { id: 'weaken',     side: 'boss', name: '虛弱', icon: '⛓️', color: '#a855f7', desc: '每層使 Boss 攻擊力降低 1.5%（上限35層）' },
    shock:      { id: 'shock',      side: 'boss', name: '感電', icon: '⚡', color: '#38bdf8', desc: 'Boss 每次受擊額外承受 層數×2 雷電傷害' }
  };

  // 4 大關卡設定（含淨化週期）
  const STAGES = {
    1: {
      stage: 1, name: '熔岩鍛造巨像', title: '重裝鋼鐵守衛', themeColor: '#f97316',
      startGold: 36, clearBonusGold: 28,
      hp: 6500, attackDamage: 24, attackInterval: 3.2, phaseInterval: 25, phaseAtkStep: 14,
      armorFlat: 2, regenPer3s: 0, staminaDrainInterval: 0, staminaDrainAmount: 0,
      cleanseInterval: 20.0, cleanseRatio: 0.5,
      chargeInterval: 20.0, chargeDuration: 6.0, chargeBaseNeeded: 140, chargePhaseStep: 50, chargeBigDamage: 65,
      traitDesc: '【重裝熔甲】減傷 2 點；每 20 秒施放「覇體淨化」清除 50% 負面層數。'
    },
    2: {
      stage: 2, name: '蒼雷暴風獅王', title: '疾電荒野霸主', themeColor: '#38bdf8',
      startGold: 75, clearBonusGold: 45,
      hp: 17500, attackDamage: 36, attackInterval: 2.6, phaseInterval: 25, phaseAtkStep: 18,
      armorFlat: 3, regenPer3s: 0, staminaDrainInterval: 12.0, staminaDrainAmount: 18,
      cleanseInterval: 18.0, cleanseRatio: 0.6,
      chargeInterval: 18.0, chargeDuration: 5.5, chargeBaseNeeded: 280, chargePhaseStep: 75, chargeBigDamage: 95,
      traitDesc: '【雷霆威壓】減傷 3 點；每 12 秒抽 18 體力；每 18 秒淨化 60% 負面層數。'
    },
    3: {
      stage: 3, name: '熾焰太陽鳳凰', title: '永燃烈陽神鳥', themeColor: '#ef4444',
      startGold: 130, clearBonusGold: 65,
      hp: 40000, attackDamage: 52, attackInterval: 2.3, phaseInterval: 25, phaseAtkStep: 24,
      armorFlat: 4, regenPer3s: 65, staminaDrainInterval: 0, staminaDrainAmount: 0,
      cleanseInterval: 16.0, cleanseRatio: 0.65,
      chargeInterval: 17.0, chargeDuration: 5.5, chargeBaseNeeded: 520, chargePhaseStep: 120, chargeBigDamage: 145,
      traitDesc: '【不滅日冕】減傷 4 點；每 3 秒回血 65（中毒可減半）；每 16 秒淨化 65% 負面。'
    },
    4: {
      stage: 4, name: '星穹終焉龍皇', title: '滅世機械古龍', themeColor: '#a855f7',
      startGold: 190, clearBonusGold: 100,
      hp: 95000, attackDamage: 78, attackInterval: 2.0, phaseInterval: 25, phaseAtkStep: 32,
      armorFlat: 6, regenPer3s: 110, staminaDrainInterval: 10.0, staminaDrainAmount: 25,
      cleanseInterval: 15.0, cleanseRatio: 0.7,
      chargeInterval: 15.0, chargeDuration: 5.0, chargeBaseNeeded: 950, chargePhaseStep: 200, chargeBigDamage: 220,
      traitDesc: '【覇皇領域】減傷 6 點＋每 3 秒回血 110＋每 10 秒抽 25 體力＋每 15 秒淨化 70% 負面！'
    }
  };

  // 5 大職業（皆具備獨立回血與狀態互動被動）
  const CLASSES = {
    berserker: {
      id: 'berserker', name: '狂戰士', icon: '🪓', color: '#ef4444',
      passiveDesc: '武器傷害 +10%；武器造成傷害時吸取 15% 生命，並有 35% 機率疊加 1 層【戰意】',
      passiveMods: (ctx) => ctx.def && ctx.def.type === 'weapon' ? [{ stat: 'damage', op: 'pctAdd', value: 0.10 }] : [],
      onTrigger: ({ dmg }) => {
        if (dmg > 0) {
          return {
            heal: Math.max(1, Math.round(dmg * 0.15)),
            addBuff: Math.random() < 0.35 ? { id: 'might', stacks: 1 } : null
          };
        }
        return null;
      }
    },
    paladin: {
      id: 'paladin', name: '聖騎士', icon: '🛡️', color: '#3b82f6',
      passiveDesc: '護盾獲得 +15%；每次獲得護盾時治療 4 生命，並賦予 1 層【堅壁】',
      passiveMods: () => [{ stat: 'shield', op: 'pctAdd', value: 0.15 }],
      onTrigger: ({ shield }) => {
        if (shield > 0) return { heal: 4, addBuff: { id: 'fortify', stacks: 1 } };
        return null;
      }
    },
    ranger: {
      id: 'ranger', name: '遊俠', icon: '🏹', color: '#22c55e',
      passiveDesc: '冷卻速度 +10%；你的道具每觸發 3 次，治療 10 生命並疊加 1 層【迅捷】與【專注】',
      passiveMods: () => [{ stat: 'cooldownSpeed', op: 'pctAdd', value: 0.10 }],
      onTrigger: ({ ownerPlayer }) => {
        if (!ownerPlayer) return null;
        ownerPlayer.triggerCounter = (ownerPlayer.triggerCounter || 0) + 1;
        if (ownerPlayer.triggerCounter % 3 === 0) {
          return { heal: 10, stamGain: 6, addBuff: { id: 'haste', stacks: 1 }, addBuff2: { id: 'focus', stacks: 1 } };
        }
        return null;
      }
    },
    arcanist: {
      id: 'arcanist', name: '秘術師', icon: '🔮', color: '#a855f7',
      passiveDesc: '體力消耗 -20%；觸發道具時若體力 ≥ 60，治療 6 生命並對 Boss 施加 1 層【感電】',
      passiveMods: () => [{ stat: 'staminaCost', op: 'pctAdd', value: -0.20 }],
      onTrigger: ({ teamStaminaBefore }) => {
        if (teamStaminaBefore >= 60) {
          return { heal: 6, addDebuff: { id: 'shock', stacks: 1 } };
        }
        return null;
      }
    },
    alchemist: {
      id: 'alchemist', name: '鍊金術士', icon: '⚗️', color: '#eab308',
      passiveDesc: '治療與體力恢復 +20%；觸發藥水或治療時，對 Boss 施加 2 層【中毒】',
      passiveMods: () => [
        { stat: 'heal', op: 'pctAdd', value: 0.20 },
        { stat: 'staminaGain', op: 'pctAdd', value: 0.20 }
      ],
      onTrigger: ({ def, heal }) => {
        if (def.type === 'potion' || heal > 0) {
          return { addDebuff: { id: 'poison', stacks: 2 } };
        }
        return null;
      }
    }
  };

  // =========================================================================
  // 150 種道具定義（5 職業 × 30 種），具備豐富的狀態疊加、共鳴增幅與引爆連動
  // =========================================================================
  const RAW_ITEMS = [
    // ==================== 1. 狂戰士 BERSERKER (30種：流血 / 戰意 / 破甲 / 賣血狂怒) ====================
    { key: 'bz_01', cls: 'berserker', name: '伐木短斧', type: 'weapon', cost: 5, shape: [1, 2], cd: 1.9, stam: 5, dmg: 11, addDebuff: { id: 'bleed', stacks: 1 }, desc: '造成 11 傷害並施加 1 層【流血】。' },
    { key: 'bz_02', cls: 'berserker', name: '鋸齒撕裂刃', type: 'weapon', cost: 7, shape: [1, 5], cd: 1.7, stam: 4, dmg: 9, addDebuff: { id: 'bleed', stacks: 2 }, desc: '快速切割，造成 9 傷害並疊加 2 層【流血】。' },
    { key: 'bz_03', cls: 'berserker', name: '嗜血雙刃', type: 'weapon', cost: 9, shape: [1, 2, 5], cd: 2.1, stam: 6, dmg: 14, combo: { scaleDmgByDebuff: { id: 'bleed', perStack: 2 } }, desc: 'Boss 每有 1 層【流血】，此武器額外 +2 傷害。' },
    { key: 'bz_04', cls: 'berserker', name: '血爆處決斧', type: 'weapon', cost: 13, shape: [1, 2, 5, 6], cd: 3.2, stam: 10, dmg: 22, combo: { consumeDebuff: { id: 'bleed', max: 12, dmgPerStack: 9 } }, desc: '【引爆】消耗 Boss 最多 12 層【流血】，每層引爆 9 點巨額傷害！' },
    { key: 'bz_05', cls: 'berserker', name: '碎甲重鎚', type: 'weapon', cost: 10, shape: [2, 5, 6, 7], cd: 2.8, stam: 9, dmg: 20, addDebuff: { id: 'vulnerable', stacks: 2 }, desc: '重擊造成 20 傷害並施加 2 層【破甲】。' },
    { key: 'bz_06', cls: 'berserker', name: '狂怒巨劍', type: 'weapon', cost: 15, shape: [3, 5, 6, 7, 8, 11], cd: 2.8, stam: 12, dmg: 38, star: { pattern: 'orthogonal', target: 'weapon', mode: 'self', stat: 'haste', value: 0.15 }, desc: '上下左右每緊貼 1 把武器，自身冷卻速度 +15%。' },
    { key: 'bz_07', cls: 'berserker', name: '戰意戰旗', type: 'passive', cost: 8, shape: [1, 5, 9], cd: 0, stam: 0, star: { pattern: 'sides', target: 'weapon', mode: 'others', stat: 'damage', value: 5 }, desc: '純被動：左右緊貼的武器基礎傷害 +5。' },
    { key: 'bz_08', cls: 'berserker', name: '戰吼號角', type: 'potion', cost: 8, shape: [1, 2], cd: 3.6, stam: 0, stamGain: 18, staminaRegenBonus: 0.9, addBuff: { id: 'might', stacks: 2 }, desc: '恢復 18 體力、賦予 2 層【戰意】，並常駐全隊體力回復 +0.9/s。' },
    { key: 'bz_09', cls: 'berserker', name: '怒火燃燒劍', type: 'weapon', cost: 11, shape: [1, 2, 3], cd: 2.3, stam: 7, dmg: 18, combo: { scaleDmgByBuff: { id: 'might', perStack: 3 } }, desc: '全隊每有 1 層【戰意】，額外追加 3 點傷害。' },
    { key: 'bz_10', cls: 'berserker', name: '焚怒裂地斬', type: 'weapon', cost: 14, shape: [2, 5, 6, 7, 10], cd: 3.5, stam: 11, dmg: 26, combo: { consumeBuff: { id: 'might', max: 10, dmgPerStack: 11 } }, desc: '【引爆】消耗全隊最多 10 層【戰意】，每層爆發 11 點傷害！' },
    { key: 'bz_11', cls: 'berserker', name: '粗礪磨刀石', type: 'passive', cost: 6, shape: [1, 5], cd: 0, stam: 0, star: { pattern: 'sides', target: 'weapon', mode: 'others', stat: 'damage', value: 4 }, desc: '純被動：左右緊貼的武器基礎傷害 +4。' },
    { key: 'bz_12', cls: 'berserker', name: '鮮血聖盃', type: 'potion', cost: 10, shape: [2, 5, 6, 7], cd: 3.4, stam: 0, heal: 10, combo: { ifDebuffAtLeast: { id: 'bleed', stacks: 5, bonusHeal: 16, addBuff: { id: 'regen', stacks: 2 } } }, desc: '治療 10 生命；若 Boss【流血】≥ 5 層，額外回 16 血並獲得 2 層【再生】。' },
    { key: 'bz_13', cls: 'berserker', name: '尖刺塔盾', type: 'shield', cost: 9, shape: [1, 2, 5, 6], cd: 2.9, stam: 2, shield: 16, addDebuff: { id: 'bleed', stacks: 2 }, desc: '獲得 16 護盾，並用盾刺造成 2 層【流血】。' },
    { key: 'bz_14', cls: 'berserker', name: '狂暴圖騰', type: 'passive', cost: 11, shape: [2, 5, 6, 7], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'haste', value: 0.12 }, desc: '純被動：周圍所有道具冷卻速度 +12%。' },
    { key: 'bz_15', cls: 'berserker', name: '恐嚇戰鼓', type: 'potion', cost: 9, shape: [1, 2, 5, 6], cd: 3.6, stam: 0, addDebuff: { id: 'weaken', stacks: 2 }, addBuff: { id: 'might', stacks: 1 }, desc: '震懾 Boss 施加 2 層【虛弱】，並賦予全隊 1 層【戰意】。' },
    { key: 'bz_16', cls: 'berserker', name: '雙持狂斧', type: 'weapon', cost: 11, shape: [1, 3, 5, 7], cd: 2.2, stam: 8, dmg: 16, combo: { ifBuffAtLeast: { id: 'might', stacks: 4, bonusDmg: 18 } }, desc: '造成 16 傷害；若全隊【戰意】≥ 4 層，額外追加 18 點傷害。' },
    { key: 'bz_17', cls: 'berserker', name: '處刑者長刀', type: 'weapon', cost: 12, shape: [1, 2, 3, 4], cd: 2.6, stam: 8, dmg: 20, combo: { ifDebuffAtLeast: { id: 'vulnerable', stacks: 5, bonusDmg: 24, addBuff: { id: 'focus', stacks: 2 } } }, desc: '若 Boss【破甲】≥ 5 層，額外 +24 傷害並獲得 2 層【專注】。' },
    { key: 'bz_18', cls: 'berserker', name: '血怒護腕', type: 'passive', cost: 7, shape: [1], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'weapon', mode: 'others', stat: 'haste', value: 0.14, staminaReduce: 0.18 }, desc: '純被動：僅佔 1 格，周圍武器冷卻速度 +14%、體力消耗 -18%。' },
    { key: 'bz_19', cls: 'berserker', name: '燃血藥劑', type: 'potion', cost: 7, shape: [1, 5], cd: 3.0, stam: 0, stamGain: 16, staminaRegenBonus: 0.7, addBuff: { id: 'might', stacks: 2 }, addBuff2: { id: 'haste', stacks: 1 }, desc: '恢復 16 體力，賦予 2 層【戰意】與 1 層【迅捷】，常駐回體 +0.7/s。' },
    { key: 'bz_20', cls: 'berserker', name: '裂骨飛斧', type: 'weapon', cost: 8, shape: [1, 2], cd: 1.6, stam: 4, dmg: 10, addDebuff: { id: 'vulnerable', stacks: 1 }, desc: '1.6 秒快速投擲，造成 10 傷害與 1 層【破甲】。' },
    { key: 'bz_21', cls: 'berserker', name: '霸王凱旋盾', type: 'shield', cost: 11, shape: [2, 5, 6, 7, 8, 10], cd: 3.2, stam: 0, shield: 22, combo: { ifBuffAtLeast: { id: 'might', stacks: 3, bonusShield: 16 } }, desc: '提供 22 護盾；若全隊【戰意】≥ 3 層，額外 +16 護盾。' },
    { key: 'bz_22', cls: 'berserker', name: '嗜血鐮刀', type: 'weapon', cost: 12, shape: [1, 2, 3, 5], cd: 2.5, stam: 7, dmg: 17, heal: 6, addDebuff: { id: 'bleed', stacks: 2 }, desc: '造成 17 傷害、治療 6 生命並施加 2 層【流血】。' },
    { key: 'bz_23', cls: 'berserker', name: '先祖戰魂石', type: 'passive', cost: 10, shape: [1, 2], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'allPower', value: 4 }, desc: '純被動：周圍所有道具的傷害、護盾、治療均 +4。' },
    { key: 'bz_24', cls: 'berserker', name: '破陣衝鋒槍', type: 'weapon', cost: 11, shape: [1, 5, 9], cd: 2.2, stam: 6, dmg: 16, addDebuff: { id: 'vulnerable', stacks: 1 }, addBuff: { id: 'haste', stacks: 1 }, desc: '造成 16 傷害，施加 1 層【破甲】並賦予 1 層【迅捷】。' },
    { key: 'bz_25', cls: 'berserker', name: '鮮血沸騰爐', type: 'potion', cost: 12, shape: [1, 2, 5, 6], cd: 4.0, stam: 0, addDebuff: { id: 'bleed', stacks: 4 }, addBuff: { id: 'regen', stacks: 2 }, desc: '每 4 秒對 Boss 施加 4 層【流血】，並賦予全隊 2 層【再生】。' },
    { key: 'bz_26', cls: 'berserker', name: '熔岩戰斧', type: 'weapon', cost: 11, shape: [1, 2, 6], cd: 2.4, stam: 7, dmg: 18, addDebuff: { id: 'burn', stacks: 2 }, desc: '熾熱戰斧，造成 18 傷害並點燃 2 層【燃燒】。' },
    { key: 'bz_27', cls: 'berserker', name: '不屈戰吼', type: 'potion', cost: 9, shape: [1, 2, 3], cd: 3.8, stam: 0, heal: 12, addBuff: { id: 'fortify', stacks: 2 }, addBuff2: { id: 'might', stacks: 1 }, desc: '治療 12 生命，賦予 2 層【堅壁】與 1 層【戰意】。' },
    { key: 'bz_28', cls: 'berserker', name: '修羅鬼面', type: 'passive', cost: 9, shape: [1, 2], cd: 0, stam: 0, star: { pattern: 'sides', target: 'weapon', mode: 'others', stat: 'haste', value: 0.16, staminaReduce: 0.20 }, desc: '純被動：左右緊貼的武器冷卻速度 +16%、體力消耗 -20%。' },
    { key: 'bz_29', cls: 'berserker', name: '千刃風暴劍', type: 'weapon', cost: 13, shape: [2, 5, 6, 7, 10], cd: 2.0, stam: 8, dmg: 15, combo: { ifBuffAtLeast: { id: 'haste', stacks: 5, bonusDmg: 20, addDebuff: { id: 'bleed', stacks: 2 } } }, desc: '若全隊【迅捷】≥ 5 層，額外 +20 傷害與 2 層【流血】。' },
    { key: 'bz_30', cls: 'berserker', name: '滅世戰神戟', type: 'weapon', cost: 16, shape: [1, 2, 3, 4, 6, 10], cd: 3.4, stam: 13, dmg: 42, addDebuff: { id: 'vulnerable', stacks: 3 }, addBuff: { id: 'might', stacks: 2 }, desc: '終極神兵：造成 42 傷害，施加 3 層【破甲】並賦予 2 層【戰意】。' },

    // ==================== 2. 聖騎士 PALADIN (30種：堅壁 / 再生 / 虛弱 / 盾擊爆發) ====================
    { key: 'pa_01', cls: 'paladin', name: '聖紋小圓盾', type: 'shield', cost: 5, shape: [1, 5], cd: 2.1, stam: 0, shield: 12, addBuff: { id: 'fortify', stacks: 1 }, desc: '快速提供 12 護盾與 1 層【堅壁】。' },
    { key: 'pa_02', cls: 'paladin', name: '晨星懲戒錘', type: 'weapon', cost: 6, shape: [1, 2], cd: 2.1, stam: 5, dmg: 11, addDebuff: { id: 'weaken', stacks: 1 }, desc: '造成 11 傷害並削弱 Boss 1 層【虛弱】。' },
    { key: 'pa_03', cls: 'paladin', name: '堡壘大塔盾', type: 'shield', cost: 11, shape: [2, 5, 6, 7, 8, 10], cd: 3.0, stam: 0, shield: 26, addBuff: { id: 'fortify', stacks: 2 }, desc: '提供 26 護盾並疊加 2 層【堅壁】。' },
    { key: 'pa_04', cls: 'paladin', name: '神聖盾擊槌', type: 'weapon', cost: 11, shape: [1, 2, 5, 6], cd: 2.5, stam: 7, dmg: 14, combo: { scaleDmgByBuff: { id: 'fortify', perStack: 3 } }, desc: '全隊每有 1 層【堅壁】，此武器額外 +3 傷害。' },
    { key: 'pa_05', cls: 'paladin', name: '壁壘天罰劍', type: 'weapon', cost: 14, shape: [1, 2, 3, 6], cd: 3.2, stam: 9, dmg: 20, combo: { consumeBuff: { id: 'fortify', max: 12, dmgPerStack: 10 } }, desc: '【引爆】消耗最多 12 層【堅壁】，每層引爆 10 點神聖傷害！' },
    { key: 'pa_06', cls: 'paladin', name: '生命之泉聖杯', type: 'potion', cost: 9, shape: [2, 5, 6, 7], cd: 3.6, stam: 0, heal: 12, addBuff: { id: 'regen', stacks: 2 }, desc: '治療 12 生命並賦予全隊 2 層【再生】。' },
    { key: 'pa_07', cls: 'paladin', name: '信仰守護旗', type: 'passive', cost: 9, shape: [1, 5, 9], cd: 0, stam: 0, star: { pattern: 'sides', target: 'shield', mode: 'others', stat: 'shield', value: 8 }, desc: '純被動：左右緊貼的盾牌額外 +8 護盾。' },
    { key: 'pa_08', cls: 'paladin', name: '太陽神寶石', type: 'passive', cost: 8, shape: [1], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'haste', value: 0.11, staminaReduce: 0.18 }, desc: '純被動：佔 1 格，周圍道具冷卻速度 +11%、體力消耗 -18%。' },
    { key: 'pa_09', cls: 'paladin', name: '聖光審判槍', type: 'weapon', cost: 13, shape: [1, 2, 3, 4], cd: 2.8, stam: 9, dmg: 30, star: { pattern: 'orthogonal', target: 'shield', mode: 'self', stat: 'haste', value: 0.18 }, desc: '每緊貼 1 面盾牌，自身冷卻速度 +18%。' },
    { key: 'pa_10', cls: 'paladin', name: '懺悔鎖鏈', type: 'potion', cost: 8, shape: [1, 2], cd: 3.2, stam: 0, addDebuff: { id: 'weaken', stacks: 2 }, addDebuff2: { id: 'vulnerable', stacks: 1 }, desc: '束縛 Boss，施加 2 層【虛弱】與 1 層【破甲】。' },
    { key: 'pa_11', cls: 'paladin', name: '聖療祈禱書', type: 'potion', cost: 10, shape: [1, 2, 5, 6], cd: 3.5, stam: 0, heal: 14, shield: 12, combo: { ifBuffAtLeast: { id: 'regen', stacks: 4, bonusHeal: 14 } }, desc: '治療 14 並加 12 盾；若【再生】≥ 4 層，額外治療 14 生命。' },
    { key: 'pa_12', cls: 'paladin', name: '守護神盾', type: 'shield', cost: 15, shape: [1, 2, 5, 6, 9, 10], cd: 3.5, stam: 0, shield: 34, star: { pattern: 'orthogonal', target: 'shield', mode: 'others', stat: 'shield', value: 7 }, desc: '提供 34 護盾，並使相鄰盾牌額外 +7 護盾。' },
    { key: 'pa_13', cls: 'paladin', name: '耀光戰刃', type: 'weapon', cost: 9, shape: [1, 2, 3], cd: 2.2, stam: 6, dmg: 17, addDebuff: { id: 'burn', stacks: 1 }, addBuff: { id: 'regen', stacks: 1 }, desc: '造成 17 傷害，施加 1 層【燃燒】與 1 層【再生】。' },
    { key: 'pa_14', cls: 'paladin', name: '聖盾徽章', type: 'passive', cost: 7, shape: [1, 2], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'shield', mode: 'others', stat: 'haste', value: 0.15 }, desc: '純被動：周圍緊貼的盾牌冷卻速度 +15%。' },
    { key: 'pa_15', cls: 'paladin', name: '正義裁決鎚', type: 'weapon', cost: 12, shape: [2, 5, 6, 7, 10], cd: 2.9, stam: 8, dmg: 22, combo: { ifDebuffAtLeast: { id: 'weaken', stacks: 4, bonusDmg: 22, addBuff: { id: 'fortify', stacks: 2 } } }, desc: '若 Boss【虛弱】≥ 4 層，額外 +22 傷害並獲得 2 層【堅壁】。' },
    { key: 'pa_16', cls: 'paladin', name: '天使羽翼', type: 'passive', cost: 10, shape: [1, 3, 5, 7], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'haste', value: 0.13, staminaReduce: 0.22 }, desc: '純被動：周圍所有道具冷卻速度 +13%、體力消耗 -22%。' },
    { key: 'pa_17', cls: 'paladin', name: '聖水淨瓶', type: 'potion', cost: 7, shape: [1, 5], cd: 3.0, stam: 0, heal: 10, stamGain: 18, staminaRegenBonus: 1.0, addBuff: { id: 'regen', stacks: 1 }, desc: '治療 10 生命、恢復 18 體力、1 層【再生】，常駐回體 +1.0/s。' },
    { key: 'pa_18', cls: 'paladin', name: '榮耀壁壘', type: 'shield', cost: 10, shape: [1, 2, 3, 5], cd: 2.8, stam: 0, shield: 20, addBuff: { id: 'fortify', stacks: 1 }, addBuff2: { id: 'regen', stacks: 1 }, desc: '提供 20 護盾，賦予 1 層【堅壁】與 1 層【再生】。' },
    { key: 'pa_19', cls: 'paladin', name: '破邪銀劍', type: 'weapon', cost: 8, shape: [1, 5], cd: 1.8, stam: 4, dmg: 12, addDebuff: { id: 'vulnerable', stacks: 1 }, desc: '快速斬擊，造成 12 傷害與 1 層【破甲】。' },
    { key: 'pa_20', cls: 'paladin', name: '希望燈塔', type: 'passive', cost: 11, shape: [2, 5, 6, 7], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'allPower', value: 5 }, desc: '純被動：周圍所有道具的傷害、護盾、治療均 +5。' },
    { key: 'pa_21', cls: 'paladin', name: '天啟聖鐘', type: 'potion', cost: 12, shape: [2, 5, 6, 7, 10], cd: 4.2, stam: 0, shield: 18, heal: 14, addDebuff: { id: 'weaken', stacks: 2 }, desc: '全場鐘聲：賦予 18 護盾、治療 14 生命並施加 2 層【虛弱】。' },
    { key: 'pa_22', cls: 'paladin', name: '烈陽聖盾', type: 'shield', cost: 11, shape: [1, 2, 5, 6], cd: 2.7, stam: 0, shield: 19, addDebuff: { id: 'burn', stacks: 2 }, desc: '反傷盾牌，提供 19 護盾並灼燒 Boss 2 層【燃燒】。' },
    { key: 'pa_23', cls: 'paladin', name: '聖殿戰戟', type: 'weapon', cost: 11, shape: [1, 5, 9], cd: 2.4, stam: 7, dmg: 21, combo: { ifBuffAtLeast: { id: 'fortify', stacks: 5, bonusDmg: 19 } }, desc: '若全隊【堅壁】≥ 5 層，額外追加 19 點傷害。' },
    { key: 'pa_24', cls: 'paladin', name: '慈悲修女杖', type: 'potion', cost: 8, shape: [1, 2], cd: 3.2, stam: 0, addBuff: { id: 'regen', stacks: 3 }, desc: '純淨祝福，賦予全隊 3 層【再生】。' },
    { key: 'pa_25', cls: 'paladin', name: '黃金聖鎧甲', type: 'shield', cost: 13, shape: [1, 2, 3, 5, 6, 7], cd: 3.6, stam: 0, shield: 30, addBuff: { id: 'fortify', stacks: 2 }, addBuff2: { id: 'regen', stacks: 1 }, desc: '重型聖鎧，提供 30 護盾、2 層【堅壁】與 1 層【再生】。' },
    { key: 'pa_26', cls: 'paladin', name: '神罰光束', type: 'weapon', cost: 13, shape: [1, 2, 3], cd: 2.9, stam: 8, dmg: 24, combo: { scaleDmgByBuff: { id: 'regen', perStack: 4 } }, desc: '全隊每有 1 層【再生】，額外造成 4 點神聖傷害。' },
    { key: 'pa_27', cls: 'paladin', name: '誓約戒指', type: 'passive', cost: 6, shape: [1], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'shield', mode: 'others', stat: 'shield', value: 5 }, desc: '純被動：佔 1 格，周圍盾牌額外 +5 護盾。' },
    { key: 'pa_28', cls: 'paladin', name: '聖光衝擊波', type: 'weapon', cost: 10, shape: [2, 5, 6, 7], cd: 2.4, stam: 6, dmg: 16, shield: 10, addBuff: { id: 'focus', stacks: 1 }, desc: '造成 16 傷害、獲得 10 護盾並賦予 1 層【專注】。' },
    { key: 'pa_29', cls: 'paladin', name: '不朽守護碑', type: 'shield', cost: 12, shape: [1, 5, 9], cd: 3.3, stam: 0, shield: 24, combo: { ifDebuffAtLeast: { id: 'weaken', stacks: 5, bonusShield: 20 } }, desc: '若 Boss【虛弱】≥ 5 層，額外獲得 20 護盾。' },
    { key: 'pa_30', cls: 'paladin', name: '大天使聖劍', type: 'weapon', cost: 16, shape: [2, 5, 6, 7, 8, 10, 11], cd: 3.3, stam: 11, dmg: 38, heal: 15, addBuff: { id: 'fortify', stacks: 2 }, addBuff2: { id: 'regen', stacks: 2 }, desc: '終極聖器：造成 38 傷害、治療 15 生命，並賦予 2 層【堅壁】與【再生】。' },

    // ==================== 3. 遊俠 RANGER (30種：迅捷 / 專注暴擊 / 感電連擊) ====================
    { key: 'ra_01', cls: 'ranger', name: '獵人短弓', type: 'weapon', cost: 5, shape: [1, 5, 9], cd: 1.7, stam: 4, dmg: 11, addBuff: { id: 'focus', stacks: 1 }, desc: '快速射擊並疊加 1 層【專注】。' },
    { key: 'ra_02', cls: 'ranger', name: '風行短刃', type: 'weapon', cost: 6, shape: [1, 2], cd: 1.1, stam: 3, dmg: 7, addBuff: { id: 'haste', stacks: 1 }, desc: '1.1 秒極速揮擊並賦予 1 層【迅捷】。' },
    { key: 'ra_03', cls: 'ranger', name: '雷鳴連弩', type: 'weapon', cost: 10, shape: [2, 5, 6, 7], cd: 1.6, stam: 5, dmg: 13, addDebuff: { id: 'shock', stacks: 2 }, desc: '連發雷矢，造成 13 傷害並疊加 2 層【感電】。' },
    { key: 'ra_04', cls: 'ranger', name: '疾風箭袋', type: 'passive', cost: 8, shape: [1, 5], cd: 0, stam: 0, star: { pattern: 'sides', target: 'weapon', mode: 'others', stat: 'haste', value: 0.16, staminaReduce: 0.22 }, desc: '純被動：左右緊貼的武器冷卻速度 +16%、體力消耗 -22%。' },
    { key: 'ra_05', cls: 'ranger', name: '精靈長弓', type: 'weapon', cost: 12, shape: [2, 5, 6, 9, 10], cd: 2.2, stam: 6, dmg: 24, star: { pattern: 'sides', target: 'weapon', mode: 'others', stat: 'haste', value: 0.14 }, desc: '輸出同時使左右武器冷卻速度 +14%。' },
    { key: 'ra_06', cls: 'ranger', name: '鷹眼狙擊弓', type: 'weapon', cost: 13, shape: [1, 2, 3, 4], cd: 2.8, stam: 8, dmg: 26, combo: { scaleDmgByBuff: { id: 'focus', perStack: 3 } }, desc: '全隊每有 1 層【專注】，額外追加 3 點精準傷害。' },
    { key: 'ra_07', cls: 'ranger', name: '聚能穿雲箭', type: 'weapon', cost: 14, shape: [1, 2, 3, 4, 6], cd: 3.3, stam: 10, dmg: 25, combo: { consumeBuff: { id: 'focus', max: 12, dmgPerStack: 11 } }, desc: '【引爆】消耗最多 12 層【專注】，每層爆發 11 點穿透傷害！' },
    { key: 'ra_08', cls: 'ranger', name: '風靈羽毛', type: 'passive', cost: 8, shape: [1], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'haste', value: 0.13, staminaReduce: 0.18 }, desc: '純被動：佔 1 格，周圍道具冷卻速度 +13%、體力消耗 -18%。' },
    { key: 'ra_09', cls: 'ranger', name: '森林漿果袋', type: 'potion', cost: 6, shape: [1, 2], cd: 2.8, stam: 0, stamGain: 18, staminaRegenBonus: 0.9, heal: 8, desc: '恢復 18 體力與 8 生命，並常駐全隊體力回復 +0.9/s。' },
    { key: 'ra_10', cls: 'ranger', name: '閃電風暴弓', type: 'weapon', cost: 12, shape: [1, 2, 5, 6], cd: 2.3, stam: 7, dmg: 18, combo: { scaleDmgByDebuff: { id: 'shock', perStack: 2 } }, desc: 'Boss 每有 1 層【感電】，額外追加 2 點雷電傷害。' },
    { key: 'ra_11', cls: 'ranger', name: '遊俠披風', type: 'shield', cost: 9, shape: [1, 2, 5, 9], cd: 3.0, stam: 0, shield: 17, addBuff: { id: 'haste', stacks: 1 }, desc: '提供 17 護盾並賦予 1 層【迅捷】。' },
    { key: 'ra_12', cls: 'ranger', name: '捕獸鐵夾', type: 'weapon', cost: 8, shape: [1, 2, 5, 6], cd: 2.8, stam: 0, dmg: 16, addDebuff: { id: 'bleed', stacks: 2 }, addDebuff2: { id: 'vulnerable', stacks: 1 }, desc: '免體力陷阱，造成 16 傷害、2 層【流血】與 1 層【破甲】。' },
    { key: 'ra_13', cls: 'ranger', name: '劇毒吹箭筒', type: 'weapon', cost: 7, shape: [1, 5], cd: 1.5, stam: 3, dmg: 8, addDebuff: { id: 'poison', stacks: 2 }, desc: '極速吹箭，造成 8 傷害與 2 層【中毒】。' },
    { key: 'ra_14', cls: 'ranger', name: '精靈哨兵笛', type: 'potion', cost: 9, shape: [1, 2, 3], cd: 3.5, stam: 0, addBuff: { id: 'haste', stacks: 2 }, addBuff2: { id: 'focus', stacks: 2 }, desc: '吹響號笛，賦予全隊 2 層【迅捷】與 2 層【專注】。' },
    { key: 'ra_15', cls: 'ranger', name: '疾風雙刀', type: 'weapon', cost: 10, shape: [1, 3, 5, 7], cd: 1.8, stam: 5, dmg: 14, combo: { ifBuffAtLeast: { id: 'haste', stacks: 5, bonusDmg: 16, addBuff: { id: 'focus', stacks: 1 } } }, desc: '若【迅捷】≥ 5 層，額外 +16 傷害並疊加 1 層【專注】。' },
    { key: 'ra_16', cls: 'ranger', name: '精準瞄準鏡', type: 'passive', cost: 7, shape: [1], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'weapon', mode: 'others', stat: 'damage', value: 5 }, desc: '純被動：佔 1 格，周圍武器基礎傷害 +5。' },
    { key: 'ra_17', cls: 'ranger', name: '引雷避雷針', type: 'weapon', cost: 13, shape: [1, 5, 9], cd: 3.1, stam: 7, dmg: 18, combo: { consumeDebuff: { id: 'shock', max: 12, dmgPerStack: 10 } }, desc: '【引爆】消耗 Boss 最多 12 層【感電】，每層落雷 10 點傷害！' },
    { key: 'ra_18', cls: 'ranger', name: '自然治癒草', type: 'potion', cost: 7, shape: [1, 2], cd: 3.1, stam: 0, heal: 9, addBuff: { id: 'regen', stacks: 2 }, desc: '治療 9 生命並賦予 2 層【再生】。' },
    { key: 'ra_19', cls: 'ranger', name: '風暴戰靴', type: 'passive', cost: 9, shape: [1, 2, 5, 6], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'haste', value: 0.15 }, desc: '純被動：周圍所有道具冷卻速度 +15%。' },
    { key: 'ra_20', cls: 'ranger', name: '多重齊射弓', type: 'weapon', cost: 11, shape: [2, 5, 6, 7, 10], cd: 2.4, stam: 7, dmg: 20, combo: { ifBuffAtLeast: { id: 'focus', stacks: 5, bonusDmg: 20 } }, desc: '若全隊【專注】≥ 5 層，發動齊射額外 +20 傷害。' },
    { key: 'ra_21', cls: 'ranger', name: '叢林藤蔓盾', type: 'shield', cost: 8, shape: [1, 2, 5], cd: 2.7, stam: 0, shield: 15, addDebuff: { id: 'weaken', stacks: 1 }, addBuff: { id: 'regen', stacks: 1 }, desc: '提供 15 護盾，施加 1 層【虛弱】與 1 層【再生】。' },
    { key: 'ra_22', cls: 'ranger', name: '獵鷹馴獸哨', type: 'weapon', cost: 9, shape: [1, 2], cd: 2.0, stam: 4, dmg: 13, addDebuff: { id: 'vulnerable', stacks: 1 }, addBuff: { id: 'focus', stacks: 1 }, desc: '獵鷹俯衝造成 13 傷害、1 層【破甲】與 1 層【專注】。' },
    { key: 'ra_23', cls: 'ranger', name: '雷電淬毒矢', type: 'passive', cost: 10, shape: [1, 5, 9], cd: 0, stam: 0, star: { pattern: 'sides', target: 'weapon', mode: 'others', stat: 'damage', value: 6 }, desc: '純被動：左右緊貼的武器基礎傷害 +6。' },
    { key: 'ra_24', cls: 'ranger', name: '活力能量飲', type: 'potion', cost: 8, shape: [1, 5], cd: 3.0, stam: 0, stamGain: 24, staminaRegenBonus: 1.1, addBuff: { id: 'haste', stacks: 2 }, desc: '恢復 24 體力、賦予 2 層【迅捷】，常駐全隊回體 +1.1/s。' },
    { key: 'ra_25', cls: 'ranger', name: '影舞迴旋鏢', type: 'weapon', cost: 10, shape: [1, 2, 6], cd: 1.7, stam: 5, dmg: 14, combo: { ifDebuffAtLeast: { id: 'shock', stacks: 4, bonusDmg: 14, addBuff: { id: 'haste', stacks: 1 } } }, desc: '若 Boss【感電】≥ 4 層，額外 +14 傷害並獲得 1 層【迅捷】。' },
    { key: 'ra_26', cls: 'ranger', name: '世界樹嫩枝', type: 'passive', cost: 11, shape: [2, 5, 6, 7], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'allPower', value: 4 }, desc: '純被動：周圍所有道具的傷害、護盾、治療均 +4。' },
    { key: 'ra_27', cls: 'ranger', name: '破風巨弩砲', type: 'weapon', cost: 13, shape: [1, 2, 3, 5, 6, 7], cd: 3.1, stam: 9, dmg: 34, addDebuff: { id: 'vulnerable', stacks: 2 }, desc: '重型弩砲，造成 34 傷害與 2 層【破甲】。' },
    { key: 'ra_28', cls: 'ranger', name: '星光箭雨', type: 'weapon', cost: 12, shape: [2, 5, 7, 10], cd: 2.3, stam: 7, dmg: 19, addDebuff: { id: 'shock', stacks: 1 }, addBuff: { id: 'focus', stacks: 2 }, desc: '造成 19 傷害，施加 1 層【感電】並賦予 2 層【專注】。' },
    { key: 'ra_29', cls: 'ranger', name: '幻影分身鏡', type: 'shield', cost: 11, shape: [1, 2, 5, 6], cd: 3.0, stam: 0, shield: 20, addBuff: { id: 'focus', stacks: 2 }, desc: '提供 20 護盾並賦予 2 層【專注】。' },
    { key: 'ra_30', cls: 'ranger', name: '風神天穹弓', type: 'weapon', cost: 16, shape: [2, 5, 6, 7, 9, 11], cd: 2.6, stam: 10, dmg: 36, addDebuff: { id: 'shock', stacks: 3 }, addBuff: { id: 'haste', stacks: 2 }, addBuff2: { id: 'focus', stacks: 2 }, desc: '終極神弓：造成 36 傷害，施加 3 層【感電】，賦予 2 層【迅捷】與【專注】。' },

    // ==================== 4. 秘術師 ARCANIST (30種：燃燒 / 感電 / 元素雙重引爆) ====================
    { key: 'ar_01', cls: 'arcanist', name: '火花魔杖', type: 'weapon', cost: 5, shape: [1, 2], cd: 1.8, stam: 2, dmg: 10, addDebuff: { id: 'burn', stacks: 1 }, desc: '低耗體火焰射線，造成 10 傷害與 1 層【燃燒】。' },
    { key: 'ar_02', cls: 'arcanist', name: '電弧法杖', type: 'weapon', cost: 7, shape: [1, 5, 9], cd: 2.0, stam: 3, dmg: 13, addDebuff: { id: 'shock', stacks: 2 }, desc: '釋放連鎖閃電，造成 13 傷害與 2 層【感電】。' },
    { key: 'ar_03', cls: 'arcanist', name: '烈焰爆發杖', type: 'weapon', cost: 12, shape: [1, 2, 3, 4], cd: 2.7, stam: 5, dmg: 22, combo: { scaleDmgByDebuff: { id: 'burn', perStack: 3 } }, desc: 'Boss 每有 1 層【燃燒】，額外追加 3 點烈焰傷害。' },
    { key: 'ar_04', cls: 'arcanist', name: '超載炎爆術', type: 'weapon', cost: 14, shape: [1, 2, 5, 6], cd: 3.3, stam: 7, dmg: 24, combo: { consumeDebuff: { id: 'burn', max: 12, dmgPerStack: 11 } }, desc: '【引爆】消耗 Boss 最多 12 層【燃燒】，每層引爆 11 點毀滅火傷！' },
    { key: 'ar_05', cls: 'arcanist', name: '寒冰護盾珠', type: 'shield', cost: 9, shape: [1, 2, 5, 6], cd: 2.7, stam: 0, shield: 18, addDebuff: { id: 'weaken', stacks: 1 }, desc: '提供 18 護盾並凍結 Boss 1 層【虛弱】。' },
    { key: 'ar_06', cls: 'arcanist', name: '魔力增幅水晶', type: 'passive', cost: 8, shape: [1], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'weapon', mode: 'others', stat: 'damage', value: 6 }, desc: '純被動：佔 1 格，周圍武器基礎傷害 +6。' },
    { key: 'ar_07', cls: 'arcanist', name: '秘術魔導書', type: 'passive', cost: 11, shape: [1, 2, 5, 6], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'haste', value: 0.16 }, desc: '純被動：周圍所有道具冷卻速度 +16%。' },
    { key: 'ar_08', cls: 'arcanist', name: '魔力湧泉', type: 'potion', cost: 7, shape: [1, 5], cd: 3.1, stam: 0, stamGain: 24, staminaRegenBonus: 1.2, addBuff: { id: 'focus', stacks: 1 }, desc: '恢復 24 全隊體力、1 層【專注】，並常駐全隊回體 +1.2/s。' },
    { key: 'ar_09', cls: 'arcanist', name: '元素共鳴球', type: 'weapon', cost: 12, shape: [2, 5, 6, 7], cd: 2.4, stam: 5, dmg: 18, combo: { ifDebuffAtLeast: { id: 'burn', stacks: 4, bonusDmg: 22, addDebuff: { id: 'shock', stacks: 2 } } }, desc: '若 Boss【燃燒】≥ 4 層，額外 +22 傷害並施加 2 層【感電】。' },
    { key: 'ar_10', cls: 'arcanist', name: '雷火交加卷軸', type: 'potion', cost: 10, shape: [1, 2, 3], cd: 3.4, stam: 0, addDebuff: { id: 'burn', stacks: 2 }, addDebuff2: { id: 'shock', stacks: 2 }, desc: '同時對 Boss 施加 2 層【燃燒】與 2 層【感電】。' },
    { key: 'ar_11', cls: 'arcanist', name: '奧術屏障', type: 'shield', cost: 9, shape: [2, 5, 6, 7], cd: 3.0, stam: 0, shield: 23, addBuff: { id: 'fortify', stacks: 1 }, desc: '純淨奧術護盾，提供 23 護盾與 1 層【堅壁】。' },
    { key: 'ar_12', cls: 'arcanist', name: '星界聚焦鏡', type: 'passive', cost: 10, shape: [2, 5, 7, 10], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'weapon', mode: 'others', stat: 'damage', value: 8 }, desc: '純被動：周圍武器基礎傷害 +8。' },
    { key: 'ar_13', cls: 'arcanist', name: '靈魂虹吸杖', type: 'weapon', cost: 10, shape: [1, 2, 5], cd: 2.4, stam: 4, dmg: 15, heal: 9, addDebuff: { id: 'weaken', stacks: 1 }, desc: '吸取生命，造成 15 傷害、治療 9 生命與 1 層【虛弱】。' },
    { key: 'ar_14', cls: 'arcanist', name: '雷神之怒法珠', type: 'weapon', cost: 11, shape: [1, 2], cd: 2.1, stam: 4, dmg: 14, combo: { scaleDmgByDebuff: { id: 'shock', perStack: 3 } }, desc: 'Boss 每有 1 層【感電】，額外追加 3 點雷擊傷害。' },
    { key: 'ar_15', cls: 'arcanist', name: '秘法冥想沙漏', type: 'potion', cost: 8, shape: [1, 5], cd: 3.2, stam: 0, stamGain: 18, staminaRegenBonus: 0.9, addBuff: { id: 'haste', stacks: 2 }, desc: '恢復 18 體力、賦予 2 層【迅捷】，並常駐全隊回體 +0.9/s。' },
    { key: 'ar_16', cls: 'arcanist', name: '熔火隕石書', type: 'weapon', cost: 15, shape: [1, 2, 3, 5, 6, 7], cd: 3.8, stam: 7, dmg: 45, addDebuff: { id: 'burn', stacks: 3 }, desc: '召喚隕石造成 45 傷害並點燃 3 層【燃燒】。' },
    { key: 'ar_17', cls: 'arcanist', name: '虛空裂隙儀', type: 'weapon', cost: 11, shape: [1, 3, 5, 7], cd: 2.5, stam: 5, dmg: 17, addDebuff: { id: 'vulnerable', stacks: 2 }, desc: '撕裂空間，造成 17 傷害與 2 層【破甲】。' },
    { key: 'ar_18', cls: 'arcanist', name: '奧術飛彈匣', type: 'weapon', cost: 8, shape: [1, 2, 6], cd: 1.5, stam: 2, dmg: 9, addBuff: { id: 'focus', stacks: 1 }, desc: '1.5 秒連射奧術飛彈並疊加 1 層【專注】。' },
    { key: 'ar_19', cls: 'arcanist', name: '冰霜新星杖', type: 'shield', cost: 10, shape: [1, 2, 3, 5], cd: 3.1, stam: 0, shield: 16, addDebuff: { id: 'weaken', stacks: 2 }, desc: '提供 16 護盾並施加 2 層【虛弱】。' },
    { key: 'ar_20', cls: 'arcanist', name: '元素過載核心', type: 'passive', cost: 12, shape: [2, 5, 6, 7], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'allPower', value: 5 }, desc: '純被動：周圍所有道具的傷害、護盾、治療均 +5。' },
    { key: 'ar_21', cls: 'arcanist', name: '烈焰鳳凰羽', type: 'potion', cost: 10, shape: [1, 2], cd: 3.5, stam: 0, heal: 11, addBuff: { id: 'regen', stacks: 2 }, addDebuff: { id: 'burn', stacks: 2 }, desc: '治療 11 生命、賦予 2 層【再生】並點燃 2 層【燃燒】。' },
    { key: 'ar_22', cls: 'arcanist', name: '磁暴線圈', type: 'weapon', cost: 10, shape: [1, 5, 9], cd: 2.2, stam: 4, dmg: 15, combo: { ifDebuffAtLeast: { id: 'shock', stacks: 5, bonusDmg: 20, addDebuff: { id: 'vulnerable', stacks: 2 } } }, desc: '若 Boss【感電】≥ 5 層，額外 +20 傷害與 2 層【破甲】。' },
    { key: 'ar_23', cls: 'arcanist', name: '知識古卷', type: 'passive', cost: 7, shape: [1, 2], cd: 0, stam: 0, star: { pattern: 'sides', target: 'all', mode: 'others', stat: 'haste', value: 0.14, staminaReduce: 0.22 }, desc: '純被動：左右緊貼的道具冷卻速度 +14%、體力消耗 -22%。' },
    { key: 'ar_24', cls: 'arcanist', name: '星辰治癒陣', type: 'potion', cost: 11, shape: [2, 5, 6, 7, 10], cd: 3.8, stam: 0, heal: 16, stamGain: 14, addBuff: { id: 'regen', stacks: 2 }, desc: '群體法陣：治療 16 生命、恢復 14 體力並賦予 2 層【再生】。' },
    { key: 'ar_25', cls: 'arcanist', name: '混沌魔方', type: 'weapon', cost: 12, shape: [1, 2, 5, 6], cd: 2.5, stam: 4, dmg: 18, addDebuff: { id: 'burn', stacks: 1 }, addDebuff2: { id: 'poison', stacks: 1 }, addBuff: { id: 'might', stacks: 1 }, desc: '造成 18 傷害，施加【燃燒】【中毒】與【戰意】各 1 層。' },
    { key: 'ar_26', cls: 'arcanist', name: '雷光護體環', type: 'shield', cost: 11, shape: [1, 2, 5, 9], cd: 2.9, stam: 0, shield: 20, addDebuff: { id: 'shock', stacks: 2 }, desc: '提供 20 護盾並電擊 Boss 2 層【感電】。' },
    { key: 'ar_27', cls: 'arcanist', name: '烈陽聖典', type: 'weapon', cost: 13, shape: [1, 2, 3, 6], cd: 2.7, stam: 5, dmg: 23, combo: { ifDebuffAtLeast: { id: 'burn', stacks: 6, bonusDmg: 26 } }, desc: '若 Boss【燃燒】≥ 6 層，額外造成 26 點烈陽傷害。' },
    { key: 'ar_28', cls: 'arcanist', name: '秘法藍寶石', type: 'passive', cost: 6, shape: [1], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'haste', value: 0.10, staminaReduce: 0.18 }, desc: '純被動：佔 1 格，周圍道具冷卻速度 +10%、體力消耗 -18%。' },
    { key: 'ar_29', cls: 'arcanist', name: '審判天雷陣', type: 'weapon', cost: 14, shape: [2, 5, 6, 7, 10], cd: 3.1, stam: 6, dmg: 28, addDebuff: { id: 'shock', stacks: 3 }, addDebuff2: { id: 'vulnerable', stacks: 1 }, desc: '召喚天雷造成 28 傷害、3 層【感電】與 1 層【破甲】。' },
    { key: 'ar_30', cls: 'arcanist', name: '大法師滅世杖', type: 'weapon', cost: 16, shape: [1, 2, 3, 4, 6, 10], cd: 3.4, stam: 8, dmg: 40, addDebuff: { id: 'burn', stacks: 3 }, addDebuff2: { id: 'shock', stacks: 3 }, addBuff: { id: 'focus', stacks: 2 }, desc: '終極法杖：40 傷害，施加【燃燒】【感電】各 3 層並賦予 2 層【專注】。' },

    // ==================== 5. 鍊金術士 ALCHEMIST (30種：中毒 / 再生 / 混合引爆 / 全能藥劑) ====================
    { key: 'al_01', cls: 'alchemist', name: '腐蝕酸液瓶', type: 'weapon', cost: 5, shape: [1, 5], cd: 1.9, stam: 2, dmg: 10, addDebuff: { id: 'poison', stacks: 2 }, desc: '投擲酸液造成 10 傷害與 2 層【中毒】。' },
    { key: 'al_02', cls: 'alchemist', name: '再生治療藥', type: 'potion', cost: 6, shape: [1, 2], cd: 2.9, stam: 0, heal: 12, addBuff: { id: 'regen', stacks: 2 }, desc: '治療 12 生命並賦予全隊 2 層【再生】。' },
    { key: 'al_03', cls: 'alchemist', name: '劇毒擴散瓶', type: 'weapon', cost: 10, shape: [2, 5, 6, 7], cd: 2.3, stam: 3, dmg: 15, combo: { scaleDmgByDebuff: { id: 'poison', perStack: 3 } }, desc: 'Boss 每有 1 層【中毒】，額外追加 3 點劇毒傷害。' },
    { key: 'al_04', cls: 'alchemist', name: '瘟疫引爆彈', type: 'weapon', cost: 14, shape: [1, 2, 5, 6], cd: 3.3, stam: 5, dmg: 22, combo: { consumeDebuff: { id: 'poison', max: 14, dmgPerStack: 10 } }, desc: '【引爆】消耗 Boss 最多 14 層【中毒】，每層引爆 10 點劇毒傷害！' },
    { key: 'al_05', cls: 'alchemist', name: '精力活力劑', type: 'potion', cost: 7, shape: [1, 2], cd: 2.8, stam: 0, stamGain: 25, staminaRegenBonus: 1.2, addBuff: { id: 'haste', stacks: 1 }, desc: '恢復 25 體力、賦予 1 層【迅捷】，常駐全隊回體 +1.2/s。' },
    { key: 'al_06', cls: 'alchemist', name: '鋼鐵硬化劑', type: 'shield', cost: 7, shape: [1, 5], cd: 2.5, stam: 0, shield: 15, addBuff: { id: 'fortify', stacks: 1 }, desc: '提供 15 護盾並賦予 1 層【堅壁】。' },
    { key: 'al_07', cls: 'alchemist', name: '萬能催化劑', type: 'passive', cost: 9, shape: [1], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'haste', value: 0.14, staminaReduce: 0.20 }, desc: '純被動：佔 1 格，周圍道具冷卻速度 +14%、體力消耗 -20%。' },
    { key: 'al_08', cls: 'alchemist', name: '鍊金大坩堝', type: 'passive', cost: 13, shape: [1, 2, 3, 5, 6, 7], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'allPower', value: 6 }, desc: '純被動：周圍所有道具的傷害、護盾、治療均 +6。' },
    { key: 'al_09', cls: 'alchemist', name: '鋁熱燃燒彈', type: 'weapon', cost: 9, shape: [1, 2, 5], cd: 2.4, stam: 3, dmg: 16, addDebuff: { id: 'burn', stacks: 2 }, addDebuff2: { id: 'vulnerable', stacks: 1 }, desc: '造成 16 傷害，施加 2 層【燃燒】與 1 層【破甲】。' },
    { key: 'al_10', cls: 'alchemist', name: '生命煉成陣', type: 'potion', cost: 11, shape: [2, 5, 6, 7, 10], cd: 3.6, stam: 0, heal: 14, combo: { ifDebuffAtLeast: { id: 'poison', stacks: 6, bonusHeal: 18, addBuff: { id: 'regen', stacks: 2 } } }, desc: '若 Boss【中毒】≥ 6 層，額外治療 18 生命並賦予 2 層【再生】。' },
    { key: 'al_11', cls: 'alchemist', name: '衰弱毒霧瓶', type: 'potion', cost: 8, shape: [1, 2], cd: 3.1, stam: 0, addDebuff: { id: 'poison', stacks: 2 }, addDebuff2: { id: 'weaken', stacks: 2 }, desc: '釋放毒霧，施加 2 層【中毒】與 2 層【虛弱】。' },
    { key: 'al_12', cls: 'alchemist', name: '狂戰興奮劑', type: 'potion', cost: 8, shape: [1, 5], cd: 3.2, stam: 0, addBuff: { id: 'might', stacks: 2 }, addBuff2: { id: 'focus', stacks: 1 }, desc: '賦予全隊 2 層【戰意】與 1 層【專注】。' },
    { key: 'al_13', cls: 'alchemist', name: '強酸腐蝕砲', type: 'weapon', cost: 11, shape: [1, 2, 3, 4], cd: 2.6, stam: 4, dmg: 20, addDebuff: { id: 'vulnerable', stacks: 2 }, addDebuff2: { id: 'poison', stacks: 1 }, desc: '造成 20 傷害，施加 2 層【破甲】與 1 層【中毒】。' },
    { key: 'al_14', cls: 'alchemist', name: '玻璃蒸餾器', type: 'passive', cost: 8, shape: [1, 5, 9], cd: 0, stam: 0, star: { pattern: 'sides', target: 'all', mode: 'others', stat: 'haste', value: 0.15, staminaReduce: 0.22 }, desc: '純被動：左右緊貼的道具冷卻速度 +15%、體力消耗 -22%。' },
    { key: 'al_15', cls: 'alchemist', name: '毒焰混合劑', type: 'weapon', cost: 12, shape: [1, 2, 5, 6], cd: 2.5, stam: 4, dmg: 18, combo: { ifDebuffAtLeast: { id: 'poison', stacks: 5, bonusDmg: 24, addDebuff: { id: 'burn', stacks: 2 } } }, desc: '若 Boss【中毒】≥ 5 層，引燃毒氣額外 +24 傷害與 2 層【燃燒】。' },
    { key: 'al_16', cls: 'alchemist', name: '黏液緩衝盾', type: 'shield', cost: 9, shape: [1, 2, 5, 6], cd: 2.8, stam: 0, shield: 19, addBuff: { id: 'regen', stacks: 1 }, desc: '提供 19 護盾並賦予 1 層【再生】。' },
    { key: 'al_17', cls: 'alchemist', name: '濃縮毒針筒', type: 'weapon', cost: 7, shape: [1, 2], cd: 1.4, stam: 2, dmg: 8, addDebuff: { id: 'poison', stacks: 2 }, desc: '1.4 秒快速注射，疊加 2 層【中毒】。' },
    { key: 'al_18', cls: 'alchemist', name: '龍血長生藥', type: 'potion', cost: 12, shape: [2, 5, 6, 7], cd: 3.8, stam: 0, heal: 18, shield: 14, addBuff: { id: 'regen', stacks: 2 }, desc: '治療 18 生命、提供 14 護盾並賦予 2 層【再生】。' },
    { key: 'al_19', cls: 'alchemist', name: '電漿試管組', type: 'weapon', cost: 10, shape: [1, 2, 3], cd: 2.2, stam: 3, dmg: 15, addDebuff: { id: 'shock', stacks: 2 }, addDebuff2: { id: 'poison', stacks: 1 }, desc: '造成 15 傷害，施加 2 層【感電】與 1 層【中毒】。' },
    { key: 'al_20', cls: 'alchemist', name: '黃金轉化石', type: 'passive', cost: 10, shape: [1, 2], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'damage', value: 5 }, desc: '純被動：周圍緊貼的道具基礎傷害 +5。' },
    { key: 'al_21', cls: 'alchemist', name: '神經麻痺劑', type: 'weapon', cost: 10, shape: [1, 5, 9], cd: 2.4, stam: 3, dmg: 14, addDebuff: { id: 'weaken', stacks: 2 }, addDebuff2: { id: 'shock', stacks: 1 }, desc: '造成 14 傷害，施加 2 層【虛弱】與 1 層【感電】。' },
    { key: 'al_22', cls: 'alchemist', name: '超級營養液', type: 'potion', cost: 9, shape: [1, 2, 5], cd: 3.1, stam: 0, heal: 12, stamGain: 20, staminaRegenBonus: 0.9, addBuff: { id: 'fortify', stacks: 1 }, desc: '治療 12 生命、恢復 20 體力、1 層【堅壁】，常駐回體 +0.9/s。' },
    { key: 'al_23', cls: 'alchemist', name: '劇毒花苞', type: 'passive', cost: 8, shape: [1], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'haste', value: 0.12 }, desc: '純被動：佔 1 格，周圍道具冷卻速度 +12%。' },
    { key: 'al_24', cls: 'alchemist', name: '黑死病大鍋', type: 'weapon', cost: 13, shape: [2, 5, 6, 7, 10], cd: 2.8, stam: 4, dmg: 20, addDebuff: { id: 'poison', stacks: 4 }, desc: '每 2.8 秒對 Boss 傾倒 4 層【中毒】並造成 20 傷害。' },
    { key: 'al_25', cls: 'alchemist', name: '全能複合藥', type: 'potion', cost: 11, shape: [1, 2, 5, 6], cd: 3.5, stam: 0, heal: 10, shield: 10, stamGain: 12, addBuff: { id: 'might', stacks: 1 }, addBuff2: { id: 'regen', stacks: 1 }, desc: '同時提供治療、護盾、體力，並賦予【戰意】與【再生】。' },
    { key: 'al_26', cls: 'alchemist', name: '腐蝕煙霧彈', type: 'weapon', cost: 9, shape: [1, 2, 6], cd: 2.3, stam: 3, dmg: 14, combo: { ifDebuffAtLeast: { id: 'poison', stacks: 4, bonusDmg: 16, addDebuff: { id: 'vulnerable', stacks: 2 } } }, desc: '若 Boss【中毒】≥ 4 層，額外 +16 傷害與 2 層【破甲】。' },
    { key: 'al_27', cls: 'alchemist', name: '水晶防護罩', type: 'shield', cost: 11, shape: [2, 5, 6, 7, 8, 10], cd: 3.2, stam: 0, shield: 24, addBuff: { id: 'fortify', stacks: 1 }, addBuff2: { id: 'focus', stacks: 1 }, desc: '提供 24 護盾，賦予【堅壁】與【專注】各 1 層。' },
    { key: 'al_28', cls: 'alchemist', name: '秘銀研缽', type: 'passive', cost: 9, shape: [1, 2], cd: 0, stam: 0, star: { pattern: 'sides', target: 'all', mode: 'others', stat: 'allPower', value: 4 }, desc: '純被動：左右緊貼的道具傷害、護盾、治療均 +4。' },
    { key: 'al_29', cls: 'alchemist', name: '太陽靈藥', type: 'potion', cost: 12, shape: [1, 2, 3], cd: 3.6, stam: 0, heal: 16, addBuff: { id: 'regen', stacks: 2 }, addBuff2: { id: 'haste', stacks: 2 }, desc: '治療 16 生命，賦予全隊 2 層【再生】與 2 層【迅捷】。' },
    { key: 'al_30', cls: 'alchemist', name: '賢者之石', type: 'potion', cost: 16, shape: [1, 2, 5, 6], cd: 3.8, stam: 0, dmg: 22, heal: 16, shield: 16, stamGain: 16, addDebuff: { id: 'poison', stacks: 3 }, addBuff: { id: 'regen', stacks: 2 }, desc: '鍊金奇蹟：全方位輸出、治療、護盾、回體，並疊加 3 層【中毒】與 2 層【再生】。' }
  ];

  const ITEM_DEFS = {};
  const CLASS_ITEMS = {};
  const CLASS_ITEMS_BY_RARITY = {};
  for (const cid of Object.keys(CLASSES)) {
    CLASS_ITEMS[cid] = [];
    CLASS_ITEMS_BY_RARITY[cid] = { common: [], rare: [], epic: [], legendary: [] };
  }

  for (const it of RAW_ITEMS) {
    const rarity = classifyItemRarity(it);
    const scaledStam = computeWeaponBaseStaminaCost(it.stam || 0, it.type, rarity);
    ITEM_DEFS[it.key] = {
      key: it.key,
      cls: it.cls,
      name: it.name,
      type: it.type,
      rarity,
      rarityDef: RARITY_DEFS[rarity],
      cost: it.cost,
      shape: it.shape,
      cooldown: it.cd || 0,
      rawStaminaCost: it.stam || 0,
      staminaCost: scaledStam,
      staminaRegenBonus: it.staminaRegenBonus || 0,
      damage: it.dmg || 0,
      shield: it.shield || 0,
      heal: it.heal || 0,
      staminaGain: it.stamGain || 0,
      addBuff: it.addBuff || null,
      addBuff2: it.addBuff2 || null,
      addDebuff: it.addDebuff || null,
      addDebuff2: it.addDebuff2 || null,
      combo: it.combo || null,
      star: it.star || null,
      color: it.color || CLASSES[it.cls].color,
      desc: it.desc
    };
    CLASS_ITEMS[it.cls].push(it.key);
    CLASS_ITEMS_BY_RARITY[it.cls][rarity].push(it.key);
  }

  function shapeIdsToCoords(ids) {
    return ids.map((id) => ({
      x: (id - 1) % 4,
      y: Math.floor((id - 1) / 4)
    }));
  }

  function getBaseStarCoords(def) {
    if (!def || !def.star) return [];
    const cells = shapeIdsToCoords(def.shape);
    const cellSet = new Set(cells.map((c) => `${c.x},${c.y}`));
    const starMap = new Map();

    const dirs =
      def.star.pattern === 'sides'
        ? [[-1, 0], [1, 0]]
        : [[1, 0], [-1, 0], [0, 1], [0, -1]];

    for (const c of cells) {
      for (const [dx, dy] of dirs) {
        const nx = c.x + dx;
        const ny = c.y + dy;
        const k = `${nx},${ny}`;
        if (!cellSet.has(k)) starMap.set(k, { x: nx, y: ny });
      }
    }
    return Array.from(starMap.values());
  }

  function getRotatedGeometry(itemKey, rotation) {
    const def = ITEM_DEFS[itemKey];
    if (!def) return { cells: [], stars: [] };
    const rot = ((rotation % 4) + 4) % 4;
    let cells = shapeIdsToCoords(def.shape);
    let stars = getBaseStarCoords(def);

    for (let i = 0; i < rot; i++) {
      cells = cells.map((c) => ({ x: -c.y, y: c.x }));
      stars = stars.map((s) => ({ x: -s.y, y: s.x }));
    }

    const minX = Math.min(...cells.map((c) => c.x));
    const minY = Math.min(...cells.map((c) => c.y));

    return {
      cells: cells.map((c) => ({ x: c.x - minX, y: c.y - minY })),
      stars: stars.map((s) => ({ x: s.x - minX, y: s.y - minY }))
    };
  }

  return {
    STATUS_DEFS,
    STAGES,
    CLASSES,
    RARITY_ORDER,
    RARITY_DEFS,
    ITEM_DEFS,
    CLASS_ITEMS,
    CLASS_ITEMS_BY_RARITY,
    shapeIdsToCoords,
    getBaseStarCoords,
    getRotatedGeometry
  };
});
