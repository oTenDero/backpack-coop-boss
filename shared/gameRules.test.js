const test = require('node:test');
const assert = require('node:assert/strict');

const GameRules = require('./gameRules');
const GameData = require('./classesAndItems');
const StatPipeline = require('./statPipeline');

test('shop rarity odds always sum to 100 and increase epic/legendary as Boss HP drops', () => {
  const samplePcts = [100, 90, 75, 60, 50, 35, 25, 10, 0];
  let prevEpic = -1;
  let prevLeg = -1;

  for (const pct of samplePcts) {
    const odds = GameRules.getShopRarityOdds(pct);
    const total = odds.common + odds.rare + odds.epic + odds.legendary;
    assert.equal(total, 100, `odds at ${pct}% must sum to 100`);
    assert.ok(odds.epic >= prevEpic, `epic odds should not decrease as HP drops (${pct}%)`);
    assert.ok(odds.legendary >= prevLeg, `legendary odds should not decrease as HP drops (${pct}%)`);
    prevEpic = odds.epic;
    prevLeg = odds.legendary;
  }

  const at75 = GameRules.getShopRarityOdds(75);
  assert.deepEqual(
    { common: at75.common, rare: at75.rare, epic: at75.epic, legendary: at75.legendary },
    { common: 50, rare: 30, epic: 15, legendary: 5 }
  );

  const at100 = GameRules.getShopRarityOdds(100);
  const at15 = GameRules.getShopRarityOdds(15);
  assert.ok(at15.legendary > at100.legendary * 5);
  assert.ok(at15.epic > at100.epic * 3);
});

test('all 150 items are classified across all 4 rarities for every class', () => {
  const classIds = Object.keys(GameData.CLASSES);
  assert.equal(classIds.length, 5);
  assert.equal(Object.keys(GameData.ITEM_DEFS).length, 150);

  for (const cid of classIds) {
    const buckets = GameData.CLASS_ITEMS_BY_RARITY[cid];
    let total = 0;
    for (const r of GameRules.RARITY_ORDER) {
      assert.ok(Array.isArray(buckets[r]) && buckets[r].length >= 2, `${cid} must have >=2 ${r} items`);
      total += buckets[r].length;
    }
    assert.equal(total, 30, `${cid} must have 30 total items`);
  }
});

test('rollShopWithOdds produces significantly more epic/legendary items at low Boss HP', () => {
  let seed = 1337;
  const seededRng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };

  const countHighRarity = (bossHpPct) => {
    let high = 0;
    for (let i = 0; i < 400; i++) {
      const { shop } = GameRules.rollShopWithOdds(
        GameData.CLASS_ITEMS_BY_RARITY.berserker,
        GameData.CLASS_ITEMS.berserker,
        4,
        bossHpPct,
        seededRng
      );
      assert.equal(shop.length, 4);
      for (const s of shop) {
        const rarity = GameData.ITEM_DEFS[s.key].rarity;
        if (rarity === 'epic' || rarity === 'legendary') high += 1;
      }
    }
    return high;
  };

  const highAtFull = countHighRarity(100);
  const highAtLow = countHighRarity(10);
  assert.ok(highAtLow > highAtFull * 3, `Expected >3x more epic/legendary at 10% Boss HP (got ${highAtLow} vs ${highAtFull})`);
});

test('tiered weapon stamina scaling and overload multiplier enforce 3-4 core weapons + support build', () => {
  // Higher rarity weapons cost significantly more stamina than common weapons
  const commonWeapon = GameData.ITEM_DEFS.bz_01;
  const epicWeapon = GameData.ITEM_DEFS.bz_04;
  const legWeapon = GameData.ITEM_DEFS.bz_30;
  assert.ok(legWeapon.staminaCost > epicWeapon.staminaCost);
  assert.ok(epicWeapon.staminaCost > commonWeapon.staminaCost);

  // Overload multiplier stays 1.0x up to 3 weapons, then escalates sharply
  assert.equal(GameRules.computeWeaponOverloadMultiplier(0), 1.0);
  assert.equal(GameRules.computeWeaponOverloadMultiplier(3), 1.0);
  assert.equal(GameRules.computeWeaponOverloadMultiplier(4), 1.28);
  assert.equal(GameRules.computeWeaponOverloadMultiplier(5), 1.68);
  assert.ok(GameRules.computeWeaponOverloadMultiplier(6) > 2.0);

  // Build A: 5 unassisted Berserker weapons -> severe stamina deficit
  const unassistedBoard = ['bz_01', 'bz_03', 'bz_05', 'bz_09', 'bz_30'].map((key, idx) => ({
    id: `w_${idx}`,
    key,
    ownerClassId: 'berserker',
    adjMods: []
  }));

  const evalBuild = (boardItems) => {
    const pipeline = new StatPipeline();
    pipeline.registerProvider('adj', (ctx) => ctx.item.adjMods || []);
    pipeline.registerProvider('overload', (ctx) => {
      if (ctx.def.type === 'weapon' && ctx.def.staminaCost > 0 && ctx.overloadMult > 1) {
        return [{ stat: 'staminaCost', op: 'mul', value: ctx.overloadMult }];
      }
      return [];
    });
    return GameRules.evaluateBoardStaminaProfile(boardItems, GameData.ITEM_DEFS, (item, def, overloadMult) => {
      const ctx = { item, def, overloadMult };
      const staminaCost = def.staminaCost > 0
        ? Math.max(def.staminaCost * GameRules.STAMINA_CONFIG.minCostMultiplier, pipeline.evaluate('staminaCost', def.staminaCost, ctx))
        : 0;
      return {
        effectiveCooldown: def.cooldown,
        staminaCost,
        staminaGain: def.staminaGain || 0
      };
    });
  };

  const profileOverload = evalBuild(unassistedBoard);
  assert.equal(profileOverload.activeWeaponCount, 5);
  assert.equal(profileOverload.loadStatus, 'overload');
  assert.ok(profileOverload.netPerSec < -10, `5 unassisted weapons should suffer severe deficit, got ${profileOverload.netPerSec}`);

  // Build B: 3 core weapons + 2 stamina recovery potions + 2 stamina-reduction passives -> sustainable
  const balancedBoard = [
    { id: 'w1', key: 'bz_01', ownerClassId: 'berserker', adjMods: [{ stat: 'staminaCost', op: 'pctAdd', value: -0.38 }] },
    { id: 'w2', key: 'bz_03', ownerClassId: 'berserker', adjMods: [{ stat: 'staminaCost', op: 'pctAdd', value: -0.38 }] },
    { id: 'w3', key: 'bz_09', ownerClassId: 'berserker', adjMods: [{ stat: 'staminaCost', op: 'pctAdd', value: -0.20 }] },
    { id: 's1', key: 'bz_08', ownerClassId: 'berserker', adjMods: [] },
    { id: 's2', key: 'bz_19', ownerClassId: 'berserker', adjMods: [] }
  ];
  const profileBalanced = evalBuild(balancedBoard);
  assert.equal(profileBalanced.activeWeaponCount, 3);
  assert.equal(profileBalanced.overloadMultiplier, 1.0);
  assert.ok(profileBalanced.netPerSec >= 0, `3 weapons + stamina supports should sustain cleanly, got ${profileBalanced.netPerSec}`);
});

test('low-HP vignette activates strictly below 30% HP and intensifies in pulse frequency and opacity as HP drops', () => {
  const full = GameRules.computeLowHpVignetteParams(320, 320);
  assert.equal(full.active, false);

  const at30 = GameRules.computeLowHpVignetteParams(96, 320);
  assert.equal(at30.active, false);

  const dead = GameRules.computeLowHpVignetteParams(0, 320);
  assert.equal(dead.active, false);

  const at28 = GameRules.computeLowHpVignetteParams(90, 320);
  const at15 = GameRules.computeLowHpVignetteParams(48, 320);
  const at5 = GameRules.computeLowHpVignetteParams(16, 320);

  assert.equal(at28.active, true);
  assert.equal(at15.active, true);
  assert.equal(at5.active, true);

  assert.ok(at15.pulseHz > at28.pulseHz);
  assert.ok(at5.pulseHz > at15.pulseHz);
  assert.ok(at15.maxOpacity > at28.maxOpacity);
  assert.ok(at5.maxOpacity > at15.maxOpacity);
  assert.ok(at15.veinOpacity > at28.veinOpacity);
  assert.ok(at5.veinOpacity > at15.veinOpacity);
});
