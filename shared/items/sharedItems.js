(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ItemPools = root.ItemPools || {};
    root.ItemPools.shared = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  // 全職業共用道具池：共 40 件（普通 10 / 稀有 10 / 史詩 10 / 傳說 10）
  // 每品質僅 1~2 把純攻擊武器，其餘皆為防具、飾品、藥水、魔導器與食物
  return [
    // ==================== 普通 Common (10件：2 武器 + 8 非武器，純數值裝備) ====================
    { key: 'sh_c01', cls: 'shared', rarity: 'common', type: 'weapon', name: '蒼音大蔥', cost: 5, shape: [1, 5, 9], cd: 2.0, stam: 5, dmg: 13, desc: '通用二次元武器：蔥色雙馬尾歌姬揮舞翠綠大蔥，穩定造成 13 點音律傷害（棋盤可同時擺多把欣賞合奏，小心體力喘氣！）。' },
    { key: 'sh_c02', cls: 'shared', rarity: 'common', type: 'weapon', name: '緋瞳賭牌刃', cost: 5, shape: [1, 2], cd: 1.5, stam: 4, dmg: 9, desc: '通用輕型二次元武器：黑長直緋瞳少女高速飛擲利牌，每 1.5 秒造成 9 點傷害。' },
    { key: 'sh_c03', cls: 'shared', rarity: 'common', type: 'armor', name: '行軍鐵圓盾', cost: 5, shape: [1, 2, 5, 6], cd: 2.7, stam: 0, shield: 16, desc: '通用純數值防具：每 2.7 秒提供 16 護盾。' },
    { key: 'sh_c04', cls: 'shared', rarity: 'common', type: 'armor', name: '鎖子護胸甲', cost: 6, shape: [1, 2, 5], cd: 2.8, stam: 0, shield: 15, desc: '通用防具：每 2.8 秒提供 15 護盾。' },
    { key: 'sh_c05', cls: 'shared', rarity: 'common', type: 'accessory', name: '旅人懷錶', cost: 6, shape: [1], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'haste', value: 0.09 }, desc: '【鄰近星號】佔 1 格，周圍道具冷卻速度 +9%。' },
    { key: 'sh_c06', cls: 'shared', rarity: 'common', type: 'accessory', name: '皮革減壓帶', cost: 5, shape: [1, 2], cd: 0, stam: 0, star: { pattern: 'sides', target: 'weapon', mode: 'others', stat: 'staminaReduce', value: 0, staminaReduce: 0.16 }, desc: '【鄰近星號】左右緊貼武器體力消耗【減耗】16%。' },
    { key: 'sh_c07', cls: 'shared', rarity: 'common', type: 'potion', name: '基礎治療藥水', cost: 5, shape: [1, 5], cd: 3.0, stam: 0, heal: 12, desc: '通用純數值藥水：每 3.0 秒治療全隊 12 生命。' },
    { key: 'sh_c08', cls: 'shared', rarity: 'common', type: 'potion', name: '基礎體力藥水', cost: 5, shape: [1, 5], cd: 2.9, stam: 0, stamGain: 16, staminaRegenBonus: 0.7, desc: '通用藥水：提供 16 【體力回復】（常駐+0.7/s）。' },
    { key: 'sh_c09', cls: 'shared', rarity: 'common', type: 'food', name: '旅人黑麥麵包', cost: 5, shape: [1, 2], cd: 2.9, stam: 0, heal: 7, stamGain: 12, staminaRegenBonus: 0.5, desc: '通用食物：治療 7 生命與 12 【體力回復】（常駐+0.5/s）。' },
    { key: 'sh_c10', cls: 'shared', rarity: 'common', type: 'food', name: '鹽烤魚乾', cost: 5, shape: [1], cd: 2.7, stam: 0, stamGain: 12, desc: '佔 1 格食物：每 2.7 秒提供 12 【體力回復】。' },

    // ==================== 稀有 Rare (10件：2 武器 + 8 非武器，純數值為主、少數特效) ====================
    { key: 'sh_r01', cls: 'shared', rarity: 'rare', type: 'weapon', name: '蒼音蔥律雙刃', cost: 9, shape: [1, 2, 5, 6], cd: 2.3, stam: 7, dmg: 22, desc: '初音主題精良武器：蒼音歌姬雙手持蔥高速連奏，每 2.3 秒造成 22 點清脆音律傷害！' },
    { key: 'sh_r02', cls: 'shared', rarity: 'rare', type: 'weapon', name: '破陣重戰鎚', cost: 10, shape: [2, 5, 6, 7], cd: 2.7, stam: 8, dmg: 24, addDebuff: { id: 'vulnerable', stacks: 2 }, desc: '重擊造成 24 傷害並施加 2 層【破甲】。' },
    { key: 'sh_r03', cls: 'shared', rarity: 'rare', type: 'armor', name: '秘銀騎士盾', cost: 9, shape: [1, 2, 5, 6], cd: 2.8, stam: 0, shield: 24, desc: '通用精良防具：每 2.8 秒提供 24 護盾。' },
    { key: 'sh_r04', cls: 'shared', rarity: 'rare', type: 'armor', name: '鋼板全身甲', cost: 10, shape: [1, 2, 3, 5, 6], cd: 3.1, stam: 0, shield: 28, addBuff: { id: 'fortify', stacks: 1 }, desc: '提供 28 護盾與 1 層【堅壁】。' },
    { key: 'sh_r05', cls: 'shared', rarity: 'rare', type: 'accessory', name: '精密齒輪懷錶', cost: 9, shape: [1, 2], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'haste', value: 0.13 }, desc: '【鄰近星號】周圍所有道具冷卻速度 +13%。' },
    { key: 'sh_r06', cls: 'shared', rarity: 'rare', type: 'accessory', name: '耐力護符', cost: 9, shape: [1], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'weapon', mode: 'others', stat: 'staminaReduce', value: 0, staminaReduce: 0.24 }, desc: '【鄰近星號】佔 1 格，周圍武器【減耗】24%。' },
    { key: 'sh_r07', cls: 'shared', rarity: 'rare', type: 'potion', name: '高濃縮體力劑', cost: 9, shape: [1, 5], cd: 2.9, stam: 0, stamGain: 24, staminaRegenBonus: 1.1, desc: '【體力回復】24 點並常駐全隊回體 +1.1/s。' },
    { key: 'sh_r08', cls: 'shared', rarity: 'rare', type: 'potion', name: '紅魔館紅月紅茶', cost: 9, shape: [1, 2], cd: 3.1, stam: 0, heal: 14, addBuff: { id: 'revive', stacks: 2 }, desc: '蕾米主題特調紅茶：紅魔大小姐親賜的緋紅紅茶，治療 14 生命並賦予全隊 2 層【回生】！' },
    { key: 'sh_r09', cls: 'shared', rarity: 'rare', type: 'food', name: '公會烤乳豬', cost: 9, shape: [1, 2, 5, 6], cd: 3.1, stam: 0, heal: 14, stamGain: 22, staminaRegenBonus: 1.0, desc: '治療 14 生命與 22 【體力回復】（常駐+1.0/s）。' },
    { key: 'sh_r10', cls: 'shared', rarity: 'rare', type: 'relic', name: '緋瞳狂賭籌碼', cost: 10, shape: [1, 2], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'allPower', value: 4 }, desc: '【鄰近星號】夢子珍藏的赤金命運籌碼，周圍所有道具傷害、護盾、治療均 +4！' },

    // ==================== 史詩 Epic (10件：2 武器 + 8 非武器，強力特殊效果，含 1 團隊連攜) ====================
    { key: 'sh_e01', cls: 'shared', rarity: 'epic', type: 'weapon', name: '緋瞳同花順王牌', cost: 12, shape: [1, 2, 3, 4], cd: 2.6, stam: 9, dmg: 32, star: { pattern: 'orthogonal', target: 'all', mode: 'self', stat: 'haste', value: 0.14 }, desc: '【鄰近星號】夢子甩出燃燒紅光的同花順王牌！每緊貼 1 件道具，自身冷卻速度 +14%！' },
    { key: 'sh_e02', cls: 'shared', rarity: 'epic', type: 'weapon', name: '紅魔神槍・岡格尼爾', cost: 12, shape: [1, 5, 9], cd: 2.4, stam: 8, dmg: 24, combo: { ifDebuffAtLeast: { id: 'vulnerable', stacks: 4, bonusDmg: 24, addBuff: { id: 'focus', stacks: 2 } } }, desc: '蕾米展開緋紅蝙蝠羽翼投擲命運紅槍！若 Boss【破甲】≥ 4 層，額外 +24 傷害並獲得 2 層【專注】！' },
    { key: 'sh_e03', cls: 'shared', rarity: 'epic', type: 'armor', name: '龍骨重型壁壘', cost: 12, shape: [2, 5, 6, 7, 8, 10], cd: 3.1, stam: 0, shield: 32, addBuff: { id: 'fortify', stacks: 2 }, addBuff2: { id: 'thorns', stacks: 2 }, desc: '提供 32 護盾、2 層【堅壁】與 2 層【尖刺】。' },
    { key: 'sh_e04', cls: 'shared', rarity: 'epic', type: 'accessory', name: '時光沙漏懷錶', cost: 12, shape: [1, 2], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'haste', value: 0.17, staminaReduce: 0.16 }, desc: '【鄰近星號】周圍道具冷卻 +17%、【減耗】16%。' },
    { key: 'sh_e05', cls: 'shared', rarity: 'epic', type: 'accessory', name: '龍心減耗護佩', cost: 12, shape: [1], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'weapon', mode: 'others', stat: 'staminaReduce', value: 0, staminaReduce: 0.30 }, desc: '【鄰近星號】佔 1 格，周圍武器大幅【減耗】30%！' },
    { key: 'sh_e06', cls: 'shared', rarity: 'epic', type: 'potion', name: '王室萬靈藥劑', cost: 12, shape: [1, 2, 5], cd: 3.2, stam: 0, heal: 18, shield: 14, stamGain: 22, staminaRegenBonus: 1.2, desc: '治療 18、14 護盾與 22 【體力回復】（常駐+1.2/s）。' },
    { key: 'sh_e07', cls: 'shared', rarity: 'epic', type: 'food', name: '龍肉大餐盤', cost: 12, shape: [1, 2, 5, 6], cd: 3.2, stam: 0, heal: 20, stamGain: 28, staminaRegenBonus: 1.4, addBuff: { id: 'might', stacks: 2 }, desc: '治療 20、【體力回復】28（常駐+1.4/s）與 2 層【戰意】。' },
    { key: 'sh_e08', cls: 'shared', rarity: 'epic', type: 'relic', name: '同盟共鳴戰旗', cost: 13, shape: [1, 5, 9], cd: 3.3, stam: 0, addBuff: { id: 'might', stacks: 2 }, addBuff2: { id: 'haste', stacks: 2 }, coopSynergy: { id: 'alliance_war_banner', label: '同盟戰歌', trigger: 'multi_class_ally', dmgPerClass: 36, teamShieldPerClass: 10, summary: '依背包內不同職業道具數發動全隊同盟衝擊並追加團隊護盾' }, desc: '賦予 2【戰意】與 2【迅捷】。連攜：場上每存在 1 種不同職業裝備，造成 36 點同盟衝擊並賦予全隊 10 護盾！' },
    { key: 'sh_e09', cls: 'shared', rarity: 'epic', type: 'relic', name: '全能增幅方尖碑', cost: 13, shape: [2, 5, 6, 7], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'allPower', value: 6 }, desc: '【鄰近星號】周圍所有道具傷害、護盾、治療均 +6。' },
    { key: 'sh_e10', cls: 'shared', rarity: 'epic', type: 'potion', name: '蒼音蔥律湧泉', cost: 12, shape: [1, 5], cd: 2.9, stam: 0, stamGain: 30, staminaRegenBonus: 1.5, addBuff: { id: 'focus', stacks: 2 }, desc: '初音主題應援湧泉：【體力灌注】30（常駐+1.5/s）與 2 層【專注】！' },

    // ==================== 傳說 Legendary (10件：2 武器 + 8 非武器，強力特殊效果，含 1 團隊連攜) ====================
    { key: 'sh_l01', cls: 'shared', rarity: 'legendary', type: 'weapon', name: '王者誓約聖劍', cost: 16, shape: [1, 2, 3, 4, 6], cd: 2.9, stam: 11, dmg: 42, addBuff: { id: 'might', stacks: 2 }, addBuff2: { id: 'focus', stacks: 2 }, combo: { critDoubleStrike: { ratio: 0.75 } }, desc: '42 傷害＋2【戰意】＋2【專注】；【暴擊連擊】追加 75% 聖光連斬！' },
    { key: 'sh_l02', cls: 'shared', rarity: 'legendary', type: 'weapon', name: '紅魔真槍・緋紅岡格尼爾', cost: 15, shape: [1, 2, 3, 4], cd: 2.9, stam: 11, dmg: 38, addDebuff: { id: 'vulnerable', stacks: 3 }, combo: { scaleDmgByDebuff: { id: 'vulnerable', perStack: 4 } }, desc: '蕾米終極神槍貫穿命運！38 傷害＋3【破甲】，Boss 每層【破甲】額外 +4 貫穿傷害！' },
    { key: 'sh_l03', cls: 'shared', rarity: 'legendary', type: 'armor', name: '不滅神鐵聖盾', cost: 15, shape: [1, 2, 5, 6, 9, 10], cd: 3.0, stam: 0, shield: 40, addBuff: { id: 'fortify', stacks: 3 }, addBuff2: { id: 'revive', stacks: 2 }, desc: '提供 40 巨額護盾、3 層【堅壁】與 2 層【回生】！' },
    { key: 'sh_l04', cls: 'shared', rarity: 'legendary', type: 'accessory', name: '永恆時光之輪', cost: 15, shape: [2, 5, 6, 7], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'haste', value: 0.24, staminaReduce: 0.24 }, desc: '【鄰近星號】周圍所有道具冷卻 +24%、【減耗】24%！' },
    { key: 'sh_l05', cls: 'shared', rarity: 'legendary', type: 'accessory', name: '王者冠冕', cost: 15, shape: [1, 2], cd: 0, stam: 0, star: { pattern: 'orthogonal', target: 'all', mode: 'others', stat: 'allPower', value: 8 }, desc: '【鄰近星號】周圍所有道具傷害、護盾、治療均 +8！' },
    { key: 'sh_l06', cls: 'shared', rarity: 'legendary', type: 'potion', name: '不老不死仙泉', cost: 14, shape: [1, 2, 5], cd: 3.2, stam: 0, heal: 26, stamGain: 34, staminaRegenBonus: 1.8, addBuff: { id: 'revive', stacks: 3 }, desc: '治療 26、【體力灌注】34（常駐+1.8/s）與 3 層【回生】！' },
    { key: 'sh_l07', cls: 'shared', rarity: 'legendary', type: 'food', name: '神界黃金全席', cost: 14, shape: [1, 2, 5, 6], cd: 3.3, stam: 0, heal: 24, shield: 20, stamGain: 32, staminaRegenBonus: 1.6, addBuff: { id: 'might', stacks: 2 }, addBuff2: { id: 'haste', stacks: 2 }, desc: '24 治療＋20 護盾＋32【體力回復】（常駐+1.6/s）＋2【戰意】＋2【迅捷】！' },
    { key: 'sh_l08', cls: 'shared', rarity: 'legendary', type: 'relic', name: '紅魔命運懷錶・紅月', cost: 16, shape: [1, 2, 5, 6], cd: 3.1, stam: 0, heal: 16, shield: 18, stamGain: 20, staminaRegenBonus: 1.2, coopSynergy: { id: 'destiny_nexus_crystal', label: '命運生命連結', trigger: 'team_synergy_nexus', dmgPerBuffType: 42, teamHealRatio: 0.25, summary: '蕾米操縱命運紅線，全隊每種正面增益皆觸發紅月光束轟擊並以生命連結治癒全隊' }, desc: '蕾米主題終極連攜：16 治療＋18 護盾＋20【體力回復】。連攜：全隊每有 1 種正面增益觸發 42 點紅月轟擊，並將 25% 轉為【生命連結】治療！' },
    { key: 'sh_l09', cls: 'shared', rarity: 'legendary', type: 'relic', name: '無限耐力引擎', cost: 15, shape: [1, 5], cd: 2.9, stam: 0, stamGain: 36, staminaRegenBonus: 2.1, star: { pattern: 'orthogonal', target: 'weapon', mode: 'others', stat: 'staminaReduce', value: 0, staminaReduce: 0.28 }, desc: '【體力灌注】36（常駐+2.1/s）；【鄰近星號】周圍武器【減耗】28%！' },
    { key: 'sh_l10', cls: 'shared', rarity: 'legendary', type: 'armor', name: '星辰全能披風', cost: 15, shape: [1, 2, 5, 6], cd: 3.0, stam: 0, shield: 34, addBuff: { id: 'haste', stacks: 2 }, addBuff2: { id: 'focus', stacks: 2 }, desc: '提供 34 護盾、2 層【迅捷】與 2 層【專注】。' }
  ];
});
