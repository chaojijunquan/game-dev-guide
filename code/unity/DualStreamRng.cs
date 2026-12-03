// DualStreamRng - Unity (C#) Reference Implementation
// Strictly isolates battle rule randomness (rng_rule) from visual/VFX randomness (rng_fx).
// Uses deterministic 32-bit xorshift identical across Godot / Phaser / Unity / Python.
using System;

namespace GameDevGuide.Combat
{
    public struct RuleRngSnapshot
    {
        public uint State;
        public int Draws;
    }

    public sealed class DualStreamRng
    {
        private const uint FallbackSeed = 0x6D2B79F5u;
        private const uint FxSalt = 0x9E3779B9u;

        private uint _ruleState;
        private uint _fxState;

        public int RuleDrawCount { get; private set; }
        public int FxDrawCount { get; private set; }

        public DualStreamRng(uint battleSeed, uint? fxSeed = null)
        {
            Reset(battleSeed, fxSeed);
        }

        public void Reset(uint battleSeed, uint? fxSeed = null)
        {
            _ruleState = SanitizeSeed(battleSeed);
            _fxState = SanitizeSeed(fxSeed ?? (battleSeed ^ FxSalt));
            RuleDrawCount = 0;
            FxDrawCount = 0;
        }

        private static uint SanitizeSeed(uint seedVal) => seedVal == 0u ? FallbackSeed : seedVal;

        private static uint Xorshift32(uint state)
        {
            uint x = state;
            x ^= x << 13;
            x ^= x >> 17;
            x ^= x << 5;
            return x == 0u ? FallbackSeed : x;
        }

        // --- Rule Stream (ONLY for combat logic, initiative, hit/crit, AI, loot) ---

        public uint RuleNextU32()
        {
            _ruleState = Xorshift32(_ruleState);
            RuleDrawCount++;
            return _ruleState;
        }

        public double RuleNextFloat() => RuleNextU32() / 4294967296.0;

        public int RuleInt(int minVal, int maxVal)
        {
            if (maxVal <= minVal) return minVal;
            uint span = (uint)(maxVal - minVal + 1);
            return minVal + (int)(RuleNextU32() % span);
        }

        public int RuleRollDie(int sides) => RuleInt(1, Math.Max(1, sides));

        public int RuleRollDice(int count, int sides)
        {
            int total = 0;
            for (int i = 0; i < Math.Max(0, count); i++)
            {
                total += RuleRollDie(sides);
            }
            return total;
        }

        // --- FX Stream (ONLY for particles, blood decals, shake noise, lightning jitter) ---

        public uint FxNextU32()
        {
            _fxState = Xorshift32(_fxState);
            FxDrawCount++;
            return _fxState;
        }

        public double FxNextFloat() => FxNextU32() / 4294967296.0;

        public double FxRange(double minVal, double maxVal) => minVal + (maxVal - minVal) * FxNextFloat();

        public int FxInt(int minVal, int maxVal)
        {
            if (maxVal <= minVal) return minVal;
            uint span = (uint)(maxVal - minVal + 1);
            return minVal + (int)(FxNextU32() % span);
        }

        public RuleRngSnapshot SnapshotRuleState() => new RuleRngSnapshot
        {
            State = _ruleState,
            Draws = RuleDrawCount
        };

        public void RestoreRuleState(RuleRngSnapshot snap)
        {
            _ruleState = SanitizeSeed(snap.State);
            RuleDrawCount = snap.Draws;
        }
    }
}
