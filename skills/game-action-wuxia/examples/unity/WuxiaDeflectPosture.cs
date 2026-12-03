// WuxiaDeflectPosture.cs —— 武侠瞬发弹反/连按衰减 + 太极卸势 + 白蓝红克制 + 气血联动架势
// 按 Unity 6 / C# 官方 API 编写，未在本地 Unity 编辑器实机运行，接入前请先在空场景验证。
using System;
using System.Collections.Generic;
using UnityEngine;

public enum WuxiaMoveType { WhiteLight, BlueArmorCharge, RedDisarmParry }

public struct DeflectResult
{
    public string Outcome; // "seethrough" | "perfect_deflect" | "block" | "hit" | "guard_break"
    public int HitstopFrames;
    public float PitchCents;
    public float EnemyPostureDmg;
    public float Trauma;
}

public struct TaijiResult
{
    public Vector2 RedirectVec;
    public float SelfPostureDamage;
    public float CounterImpulse;
    public int HitstopFrames;
}

public struct TriangleResult
{
    public string Outcome;
    public int HitstopFrames;
    public bool Disarm;
}

public class WuxiaDeflectPosture : MonoBehaviour
{
    public const float Fps = 60f;
    public const float SpamDecayWindowSec = 0.40f;
    public const float SeethroughWindowSec = 8f / 60f;      // 切手「识破」前 8f
    public const float InputBufferSec = 0.12f;              // 120ms 真实时间缓冲
    public const float HitstopBudgetSecPerSec = 0.30f;      // 1s 顿帧预算 <= 300ms
    public const float PitchStepCents = 40f;
    public const float PitchMaxCents = 240f;

    private static readonly int[] DecayLadderFrames = { 12, 6, 3 }; // 0.4s 空按衰减

    [Range(0f, 1f)] public float hpRatio = 1f;
    public float posture = 0f;
    public float maxPosture = 100f;
    public float basePostureRecoverRate = 12f;
    public bool isGuarding = false;
    public int deflectChain = 0;

    public event Action<DeflectResult> OnDeflectResolved;
    public event Action OnGuardBroken;

    private float _realClock = 0f;
    private readonly List<float> _emptyPressTimes = new();
    private float _deflectActiveUntil = -1f;
    private bool _deflectConsumed = false;
    private float _seethroughUntil = -1f;
    private string _bufferedAction = string.Empty;
    private float _bufferedUntil = -1f;
    private readonly List<(float t, float dur)> _hitstopHistory = new();

    private void Update()
    {
        TickRealtime(Time.unscaledDeltaTime);
    }

    public void TickRealtime(float unscaledDt)
    {
        _realClock += Mathf.Max(0f, unscaledDt);
        PruneWindows();
        if (posture > 0f && posture < maxPosture)
        {
            float mult = PostureRecoveryMult(hpRatio) * (isGuarding ? 1.8f : 1f);
            posture = Mathf.Max(0f, posture - basePostureRecoverRate * mult * unscaledDt);
        }
    }

    /// <summary>气血-真气架势恢复倍率：半血（<=50%）恢复减半。</summary>
    public static float PostureRecoveryMult(float curHpRatio)
    {
        float r = Mathf.Clamp01(curHpRatio);
        if (r > 0.75f) return 1.00f;
        if (r > 0.50f) return 0.75f;
        if (r > 0.25f) return 0.50f;
        return 0.25f;
    }

    /// <summary>1f 瞬发弹反按键：0.4s 内空按按 12f -> 6f -> 3f 衰减。</summary>
    public int PressDeflect()
    {
        PruneWindows();
        int idx = Mathf.Min(_emptyPressTimes.Count, DecayLadderFrames.Length - 1);
        int winFrames = DecayLadderFrames[idx];
        _deflectActiveUntil = _realClock + winFrames / Fps;
        _deflectConsumed = false;
        _emptyPressTimes.Add(_realClock);
        isGuarding = true;
        return winFrames;
    }

    /// <summary>轻连段取消窗内触发切手「识破」（前 8f 生效）。</summary>
    public void TriggerSeethrough()
    {
        _seethroughUntil = _realClock + SeethroughWindowSec;
    }

    public void BufferAction(string actionName)
    {
        _bufferedAction = actionName ?? string.Empty;
        _bufferedUntil = _realClock + InputBufferSec;
    }

    public string ConsumeBufferedAction()
    {
        if (string.IsNullOrEmpty(_bufferedAction) || _realClock > _bufferedUntil)
        {
            _bufferedAction = string.Empty;
            return string.Empty;
        }
        string outAction = _bufferedAction;
        _bufferedAction = string.Empty;
        return outAction;
    }

    public DeflectResult ResolveIncomingHit(float postureDmg, bool isHeavyBreak = false)
    {
        if (_realClock <= _seethroughUntil)
        {
            _seethroughUntil = -1f;
            var res = new DeflectResult
            {
                Outcome = "seethrough",
                HitstopFrames = GrantHitstopFrames(8),
                PitchCents = 120f,
                EnemyPostureDmg = postureDmg * 1.8f,
                Trauma = 0.75f,
            };
            OnDeflectResolved?.Invoke(res);
            return res;
        }

        if (_realClock <= _deflectActiveUntil && !_deflectConsumed)
        {
            _deflectConsumed = true;
            if (_emptyPressTimes.Count > 0) _emptyPressTimes.RemoveAt(_emptyPressTimes.Count - 1);
            deflectChain += 1;
            float pitch = Mathf.Min(PitchMaxCents, (deflectChain - 1) * PitchStepCents);
            posture = Mathf.Min(maxPosture * 0.95f, posture + postureDmg * 0.25f);
            var res = new DeflectResult
            {
                Outcome = "perfect_deflect",
                HitstopFrames = GrantHitstopFrames(isHeavyBreak ? 9 : 2),
                PitchCents = pitch,
                EnemyPostureDmg = postureDmg * 1.15f,
                Trauma = isHeavyBreak ? 0.85f : 0.25f,
            };
            OnDeflectResolved?.Invoke(res);
            return res;
        }

        deflectChain = 0;
        posture += postureDmg * (isGuarding ? 0.75f : 1.25f);
        bool broken = posture >= maxPosture;
        if (broken) OnGuardBroken?.Invoke();
        var fallback = new DeflectResult
        {
            Outcome = broken ? "guard_break" : (isGuarding ? "block" : "hit"),
            HitstopFrames = GrantHitstopFrames(broken ? 8 : 3),
            PitchCents = 0f,
            Trauma = broken ? 0.75f : 0.35f,
        };
        OnDeflectResolved?.Invoke(fallback);
        return fallback;
    }

    /// <summary>太极卸势化劲：切向偏转重击冲量，自损架势为 0 并返还借力反震。</summary>
    public static TaijiResult TaijiRedirectImpulse(Vector2 inVec, float angleDeg = 75f, float transfer = 0.65f)
    {
        float rad = angleDeg * Mathf.Deg2Rad;
        float cos = Mathf.Cos(rad);
        float sin = Mathf.Sin(rad);
        Vector2 redirect = new(inVec.x * cos - inVec.y * sin, inVec.x * sin + inVec.y * cos);
        return new TaijiResult
        {
            RedirectVec = redirect,
            SelfPostureDamage = 0f,
            CounterImpulse = inVec.magnitude * transfer,
            HitstopFrames = 4,
        };
    }

    /// <summary>白光普攻 > 红光振刀 > 蓝霸体蓄力 > 白光普攻。</summary>
    public static TriangleResult ResolveCounterTriangle(WuxiaMoveType playerMove, WuxiaMoveType enemyMove)
    {
        if (playerMove == enemyMove)
            return new TriangleResult { Outcome = "clash_draw", HitstopFrames = 2, Disarm = false };
        if (playerMove == WuxiaMoveType.WhiteLight && enemyMove == WuxiaMoveType.RedDisarmParry)
            return new TriangleResult { Outcome = "win_interrupt_parry", HitstopFrames = 3, Disarm = false };
        if (playerMove == WuxiaMoveType.BlueArmorCharge && enemyMove == WuxiaMoveType.WhiteLight)
            return new TriangleResult { Outcome = "win_armor_crush", HitstopFrames = 5, Disarm = false };
        if (playerMove == WuxiaMoveType.RedDisarmParry && enemyMove == WuxiaMoveType.BlueArmorCharge)
            return new TriangleResult { Outcome = "win_disarm_riposte", HitstopFrames = 9, Disarm = true };
        return new TriangleResult
        {
            Outcome = "lose",
            HitstopFrames = 4,
            Disarm = (playerMove == WuxiaMoveType.BlueArmorCharge && enemyMove == WuxiaMoveType.RedDisarmParry),
        };
    }

    public int GrantHitstopFrames(int requestedFrames)
    {
        PruneWindows();
        float usedSec = 0f;
        foreach (var item in _hitstopHistory) usedSec += item.dur;
        float remainSec = Mathf.Max(0f, HitstopBudgetSecPerSec - usedSec);
        float reqSec = Mathf.Max(0, requestedFrames) / Fps;
        int grantedFrames = Mathf.FloorToInt(Mathf.Min(reqSec, remainSec) * Fps + 1e-4f);
        if (grantedFrames > 0)
            _hitstopHistory.Add((_realClock, grantedFrames / Fps));
        return grantedFrames;
    }

    private void PruneWindows()
    {
        _emptyPressTimes.RemoveAll(t => _realClock - t > SpamDecayWindowSec);
        _hitstopHistory.RemoveAll(it => _realClock - it.t >= 1f);
    }
}
