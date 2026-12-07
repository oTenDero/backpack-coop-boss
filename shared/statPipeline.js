(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.StatPipeline = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  /**
   * 統一數值計算管線 (Modifier Pipeline)
   * 所有系統（職業被動、鄰接加成、未來的天賦1、天賦2、聖物...）
   * 只要透過 registerProvider 註冊，戰鬥核心永遠不用修改公式。
   *
   * Modifier 格式：
   * {
   *   stat: 'damage' | 'heal' | 'shield' | 'staminaGain' | 'staminaCost' | 'cooldownSpeed',
   *   op: 'add' | 'pctAdd' | 'mul',
   *   value: number
   * }
   * 結算公式：(base + sum(add)) * Math.max(0.1, 1 + sum(pctAdd)) * product(mul)
   */
  class StatPipeline {
    constructor() {
      this.providers = new Map();
    }

    registerProvider(name, fn) {
      this.providers.set(name, fn);
    }

    unregisterProvider(name) {
      this.providers.delete(name);
    }

    evaluate(statName, baseValue, ctx = {}) {
      let flatAdd = 0;
      let pctAdd = 0;
      let mul = 1;

      for (const providerFn of this.providers.values()) {
        const mods = providerFn(ctx);
        if (!Array.isArray(mods)) continue;
        for (const m of mods) {
          if (!m || m.stat !== statName) continue;
          if (m.op === 'add') flatAdd += m.value;
          else if (m.op === 'pctAdd') pctAdd += m.value;
          else if (m.op === 'mul') mul *= m.value;
        }
      }

      const result = (baseValue + flatAdd) * Math.max(0.1, 1 + pctAdd) * mul;
      return Math.max(0, result);
    }
  }

  return StatPipeline;
});
