// economy-ledger.js —— 生存经济总账（防套利定价 / 三段耐久 / FIFO 腐坏 / 低现金赊账缓冲）
// 本模块为纯 ES Module 逻辑层，可在浏览器与 Node.js 环境直接运行验证。

export const ECONOMY_CONSTANTS = Object.freeze({
  MAX_SELL_TO_BUY_RATIO: 0.90,
  RELATION_PRICE_SLOPE: 0.001, // 1/1000，杜绝 1/400 高好感同地倒卖
  RECRUITED_STARTER_SELL_MULT: 0.10,
  DEBT_DEFER_FLOOR: 100.0,
  BUYBACK_MAX_ITEMS: 12,
  ENCHANT_UPKEEP: Object.freeze({ 1: 1.0, 2: 3.0, 3: 8.0 }),
  SEASON_SPOILAGE: Object.freeze({ spring: 0.01, summer: 0.02, autumn: 0.01, winter: 0.005 }),
});

/** 耐久三段价值曲线：100% 原价；90-99% 每少 1% 降 0.5%；<90% 每少 21% 减半，保底 5%。 */
export function durabilityValueMult(durabilityPct) {
  const d = Math.max(0, Math.min(100, Number(durabilityPct) || 0));
  if (d >= 100) return 1.0;
  if (d >= 90) return 1.0 - (100 - d) * 0.005;
  return Math.max(0.05, 0.95 * Math.pow(0.5, (90 - d) / 21));
}

/** 库存平方根弹性 + 关系修正 + 卖价硬上限（<= 买价 90%），防同地套利与 NaN 漏洞。 */
export function quotePrices({
  basePrice,
  stock = 30,
  refStock = 30,
  relation = 0,
  durabilityPct = 100,
  isRecruitedStarter = false,
}) {
  if (!Number.isFinite(basePrice) || basePrice <= 0) {
    return { valid: false, buy: 0, sell: 0, error: 'invalid_base_price' };
  }
  const stockMult = Math.max(0.55, Math.min(1.90, Math.sqrt(Math.max(1, refStock) / Math.max(1, stock))));
  const mid = basePrice * stockMult;
  const relAdj = Math.max(-100, Math.min(100, relation)) * ECONOMY_CONSTANTS.RELATION_PRICE_SLOPE;
  const buyPrice = mid * Math.max(0.20, 1.05 - relAdj);
  const rawSell = mid * (0.90 + relAdj);
  const cappedSell = Math.min(rawSell, buyPrice * ECONOMY_CONSTANTS.MAX_SELL_TO_BUY_RATIO);
  let finalSell = cappedSell * durabilityValueMult(durabilityPct);
  if (isRecruitedStarter) {
    finalSell = Math.min(finalSell, basePrice * ECONOMY_CONSTANTS.RECRUITED_STARTER_SELL_MULT);
  }
  return {
    valid: true,
    buy: Math.round(buyPrice * 100) / 100,
    sell: Math.round(finalSell * 100) / 100,
    stockMult: Math.round(stockMult * 1000) / 1000,
  };
}

export class EconomyLedger {
  constructor({ gold = 1200, rationBatches = [] } = {}) {
    this.gold = Number(gold) || 0;
    this.debtBalance = 0;
    this.rationBatches = rationBatches.map((b) => ({
      qty: Number(b.qty) || 0,
      daysLeft: Number(b.daysLeft ?? 14),
      perishable: b.perishable !== false,
    }));
    this.buybackQueue = [];
  }

  recordSaleForBuyback(itemId, soldPrice, shopPrice) {
    this.buybackQueue.push({ itemId, soldPrice, shopPrice, leftShop: false });
    while (this.buybackQueue.length > ECONOMY_CONSTANTS.BUYBACK_MAX_ITEMS) {
      this.buybackQueue.shift();
    }
  }

  markLeftShop() {
    for (const entry of this.buybackQueue) entry.leftShop = true;
  }

  getBuybackPrice(index) {
    const entry = this.buybackQueue[index];
    if (!entry) return -1;
    return entry.leftShop ? entry.shopPrice : entry.soldPrice;
  }

  /** FIFO 先消耗最快过期口粮；返回 true 表示当日发生断粮。 */
  consumeRationsFifo(amount) {
    this.rationBatches.sort((a, b) => a.daysLeft - b.daysLeft);
    let remain = Math.max(0, Number(amount) || 0);
    const kept = [];
    for (const batch of this.rationBatches) {
      let qty = batch.qty;
      if (remain > 0 && qty > 0) {
        const used = Math.min(qty, remain);
        qty -= used;
        remain -= used;
      }
      if (qty > 0.001) kept.push({ ...batch, qty });
    }
    this.rationBatches = kept;
    return remain > 0.001;
  }

  applyDailySpoilage(season = 'spring', { indoor = true, coldCellar = false } = {}) {
    let rate = ECONOMY_CONSTANTS.SEASON_SPOILAGE[season] ?? 0.01;
    if (indoor) rate *= 0.5;
    if (coldCellar) rate *= 0.5;
    const kept = [];
    for (const batch of this.rationBatches) {
      if (!batch.perishable) {
        kept.push(batch);
        continue;
      }
      const daysLeft = batch.daysLeft - 1;
      const qty = batch.qty * (1 - rate);
      if (daysLeft > 0 && qty > 0.001) {
        kept.push({ ...batch, daysLeft, qty });
      }
    }
    this.rationBatches = kept;
  }

  /** 每日结算：仅主角免薪；资金 <100 金转入赊账账本，回升至 >100 金自动补交。 */
  settleDay({
    party = [],
    facilityUpkeep = 0,
    enchantTiers = [],
    season = 'spring',
    indoor = true,
    coldCellar = false,
  }) {
    this.applyDailySpoilage(season, { indoor, coldCellar });
    let wages = 0;
    let rationNeed = 0;
    for (const m of party) {
      rationNeed += Number(m.dailyRation ?? 1.2);
      if (m.isProtagonist) continue;
      const lv = Math.max(1, Number(m.level ?? 1));
      const baseWage = Number(m.baseWage ?? 8);
      const tierMult = Number(m.tierMult ?? 1);
      wages += baseWage * (1 + 0.10 * (lv - 1)) * tierMult;
    }

    let enchantCost = 0;
    for (const t of enchantTiers) {
      enchantCost += ECONOMY_CONSTANTS.ENCHANT_UPKEEP[t] ?? 0;
    }

    const totalDue = wages + facilityUpkeep + enchantCost;
    let deferred = 0;
    if (this.gold < ECONOMY_CONSTANTS.DEBT_DEFER_FLOOR) {
      this.debtBalance += totalDue;
      deferred = totalDue;
    } else {
      this.gold -= totalDue;
      if (this.gold < 0) {
        this.debtBalance += -this.gold;
        deferred = -this.gold;
        this.gold = 0;
      }
    }

    let repaid = 0;
    if (this.debtBalance > 0 && this.gold > ECONOMY_CONSTANTS.DEBT_DEFER_FLOOR) {
      repaid = Math.min(this.debtBalance, this.gold - ECONOMY_CONSTANTS.DEBT_DEFER_FLOOR);
      this.gold -= repaid;
      this.debtBalance -= repaid;
    }

    const starving = this.consumeRationsFifo(rationNeed);
    const rationsLeft = this.rationBatches.reduce((acc, b) => acc + b.qty, 0);
    const alerts = {
      starving,
      lowRations: rationsLeft < rationNeed * 1.5,
      inDebt: this.debtBalance > 0.01,
    };
    return {
      gold: Math.round(this.gold * 100) / 100,
      debtBalance: Math.round(this.debtBalance * 100) / 100,
      wages: Math.round(wages * 100) / 100,
      upkeep: Math.round((facilityUpkeep + enchantCost) * 100) / 100,
      deferred: Math.round(deferred * 100) / 100,
      repaid: Math.round(repaid * 100) / 100,
      rationsLeft: Math.round(rationsLeft * 100) / 100,
      alerts,
    };
  }
}
