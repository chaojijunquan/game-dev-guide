// EconomyLedger.cs —— 生存经济总账（防套利定价 / 三段耐久 / FIFO 腐坏 / 低现金赊账缓冲）
// 按 Unity 6 / C# 官方 API 编写，未在本地 Unity 编辑器实机运行，接入前请先在空场景验证。
using System;
using System.Collections.Generic;
using UnityEngine;

[Serializable]
public class RationBatch
{
    public float qty;
    public int daysLeft = 14;
    public bool perishable = true;
}

[Serializable]
public class PartyMemberEconomy
{
    public bool isProtagonist;
    public int level = 1;
    public float baseWage = 8f;
    public float tierMult = 1f;
    public float dailyRation = 1.2f;
}

public struct PriceQuote
{
    public bool Valid;
    public float BuyPrice;
    public float SellPrice;
    public float StockMult;
}

public struct DaySettlementSnapshot
{
    public float Gold;
    public float DebtBalance;
    public float Wages;
    public float Upkeep;
    public float Deferred;
    public float Repaid;
    public float RationsLeft;
    public bool Starving;
    public bool LowRations;
    public bool InDebt;
}

public class EconomyLedger : MonoBehaviour
{
    public const float MaxSellToBuyRatio = 0.90f;
    public const float RelationPriceSlope = 0.001f; // 1/1000，杜绝 1/400 同地倒卖
    public const float RecruitedStarterSellMult = 0.10f;
    public const float DebtDeferFloor = 100f;
    public const int BuybackMaxItems = 12;

    private struct BuybackEntry
    {
        public string ItemId;
        public float SoldPrice;
        public float ShopPrice;
        public bool LeftShop;
    }

    public float gold = 1200f;
    public float debtBalance = 0f;
    public List<RationBatch> rationBatches = new();

    private readonly List<BuybackEntry> _buybackQueue = new();

    public event Action<DaySettlementSnapshot> OnLedgerUpdated;

    /// <summary>耐久三段折损曲线：100% 原价；90-99% 每少 1% 降 0.5%；90% 以下每少 21% 减半，保底 5%。</summary>
    public static float DurabilityValueMult(float durabilityPct)
    {
        float d = Mathf.Clamp(durabilityPct, 0f, 100f);
        if (d >= 100f) return 1f;
        if (d >= 90f) return 1f - (100f - d) * 0.005f;
        return Mathf.Max(0.05f, 0.95f * Mathf.Pow(0.5f, (90f - d) / 21f));
    }

    /// <summary>库存平方根弹性 + 关系修正 + 卖价硬上限（<= 买价 90%），杜绝同地套利与 NaN。</summary>
    public static PriceQuote QuotePrices(
        float basePrice,
        int stock = 30,
        int refStock = 30,
        float relation = 0f,
        float durabilityPct = 100f,
        bool isRecruitedStarter = false)
    {
        if (float.IsNaN(basePrice) || float.IsInfinity(basePrice) || basePrice <= 0f)
            return new PriceQuote { Valid = false };

        float stockMult = Mathf.Clamp(Mathf.Sqrt(Mathf.Max(1, refStock) / (float)Mathf.Max(1, stock)), 0.55f, 1.90f);
        float mid = basePrice * stockMult;
        float relAdj = Mathf.Clamp(relation, -100f, 100f) * RelationPriceSlope;
        float buyPrice = mid * Mathf.Max(0.20f, 1.05f - relAdj);
        float rawSell = mid * (0.90f + relAdj);
        float cappedSell = Mathf.Min(rawSell, buyPrice * MaxSellToBuyRatio);
        float finalSell = cappedSell * DurabilityValueMult(durabilityPct);
        if (isRecruitedStarter)
            finalSell = Mathf.Min(finalSell, basePrice * RecruitedStarterSellMult);

        return new PriceQuote
        {
            Valid = true,
            BuyPrice = Mathf.Round(buyPrice * 100f) / 100f,
            SellPrice = Mathf.Round(finalSell * 100f) / 100f,
            StockMult = Mathf.Round(stockMult * 1000f) / 1000f,
        };
    }

    public void RecordSaleForBuyback(string itemId, float soldPrice, float shopPrice)
    {
        _buybackQueue.Add(new BuybackEntry
        {
            ItemId = itemId,
            SoldPrice = soldPrice,
            ShopPrice = shopPrice,
            LeftShop = false,
        });
        while (_buybackQueue.Count > BuybackMaxItems)
            _buybackQueue.RemoveAt(0);
    }

    public void MarkLeftShop()
    {
        for (int i = 0; i < _buybackQueue.Count; i++)
        {
            var e = _buybackQueue[i];
            e.LeftShop = true;
            _buybackQueue[i] = e;
        }
    }

    public float GetBuybackPrice(int index)
    {
        if (index < 0 || index >= _buybackQueue.Count) return -1f;
        var e = _buybackQueue[index];
        return e.LeftShop ? e.ShopPrice : e.SoldPrice;
    }

    public bool ConsumeRationsFifo(float amount)
    {
        rationBatches.Sort((a, b) => a.daysLeft.CompareTo(b.daysLeft));
        float remain = Mathf.Max(0f, amount);
        for (int i = 0; i < rationBatches.Count && remain > 0f; i++)
        {
            float used = Mathf.Min(rationBatches[i].qty, remain);
            rationBatches[i].qty -= used;
            remain -= used;
        }
        rationBatches.RemoveAll(b => b.qty <= 0.001f);
        return remain > 0.001f;
    }

    public void ApplyDailySpoilage(string season = "spring", bool indoor = true, bool coldCellar = false)
    {
        float rate = season switch
        {
            "summer" => 0.02f,
            "winter" => 0.005f,
            _ => 0.01f,
        };
        if (indoor) rate *= 0.5f;
        if (coldCellar) rate *= 0.5f;

        for (int i = rationBatches.Count - 1; i >= 0; i--)
        {
            var b = rationBatches[i];
            if (!b.perishable) continue;
            b.daysLeft -= 1;
            b.qty *= (1f - rate);
            if (b.daysLeft <= 0 || b.qty <= 0.001f)
                rationBatches.RemoveAt(i);
        }
    }

    public DaySettlementSnapshot SettleDay(
        IReadOnlyList<PartyMemberEconomy> party,
        float facilityUpkeep,
        IReadOnlyList<int> enchantTiers,
        string season = "spring",
        bool indoor = true,
        bool coldCellar = false)
    {
        ApplyDailySpoilage(season, indoor, coldCellar);
        float wages = 0f;
        float rationNeed = 0f;
        if (party != null)
        {
            foreach (var m in party)
            {
                rationNeed += m.dailyRation;
                if (m.isProtagonist) continue;
                int lv = Mathf.Max(1, m.level);
                wages += m.baseWage * (1f + 0.10f * (lv - 1)) * m.tierMult;
            }
        }

        float enchantCost = 0f;
        if (enchantTiers != null)
        {
            foreach (int tier in enchantTiers)
            {
                enchantCost += tier switch { 1 => 1f, 2 => 3f, 3 => 8f, _ => 0f };
            }
        }

        float totalDue = wages + facilityUpkeep + enchantCost;
        float deferred = 0f;
        if (gold < DebtDeferFloor)
        {
            debtBalance += totalDue;
            deferred = totalDue;
        }
        else
        {
            gold -= totalDue;
            if (gold < 0f)
            {
                debtBalance += -gold;
                deferred = -gold;
                gold = 0f;
            }
        }

        float repaid = 0f;
        if (debtBalance > 0f && gold > DebtDeferFloor)
        {
            repaid = Mathf.Min(debtBalance, gold - DebtDeferFloor);
            gold -= repaid;
            debtBalance -= repaid;
        }

        bool starving = ConsumeRationsFifo(rationNeed);
        float rationsLeft = 0f;
        foreach (var b in rationBatches) rationsLeft += b.qty;

        var snapshot = new DaySettlementSnapshot
        {
            Gold = Mathf.Round(gold * 100f) / 100f,
            DebtBalance = Mathf.Round(debtBalance * 100f) / 100f,
            Wages = Mathf.Round(wages * 100f) / 100f,
            Upkeep = Mathf.Round((facilityUpkeep + enchantCost) * 100f) / 100f,
            Deferred = Mathf.Round(deferred * 100f) / 100f,
            Repaid = Mathf.Round(repaid * 100f) / 100f,
            RationsLeft = Mathf.Round(rationsLeft * 100f) / 100f,
            Starving = starving,
            LowRations = rationsLeft < rationNeed * 1.5f,
            InDebt = debtBalance > 0.01f,
        };
        OnLedgerUpdated?.Invoke(snapshot);
        return snapshot;
    }
}
