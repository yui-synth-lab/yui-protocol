import { describe, it, expect, afterEach } from 'vitest';
import { ConsensusCollector } from '../src/orchestration/v2/consensus-collector.js';
import { resolveLLMExecutorConfig } from '../src/llm/factory.js';
import { V2ConfigLoader, getV2ModelTierConfig } from '../src/config/v2-config-loader.js';

describe('W-118 review regressions', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    V2ConfigLoader.getInstance().reloadConfig();
  });

  describe('ConsensusCollector strict JSON validation', () => {
    const collector = new ConsensusCollector();

    it('rejects string "false" for readyToConclude instead of coercing with Boolean()', () => {
      const res = collector.parseConsensusResponse(
        '{"readyToConclude":"false","satisfaction":9}',
        'eiro-001'
      );
      expect(res.readyToMove).toBe(false);
      expect(res.parseStatus).toBe('fallback');
      expect(res.isFallback).toBe(true);
    });

    it('rejects blank satisfaction string instead of producing NaN', () => {
      const res = collector.parseConsensusResponse(
        '{"satisfaction":" ","readyToConclude":false}',
        'eiro-001'
      );
      expect(Number.isFinite(res.satisfactionLevel)).toBe(true);
      expect(res.parseStatus).toBe('fallback');
      expect(res.isFallback).toBe(true);
    });

    it('rejects JSON missing both satisfaction and readyToConclude/readyToMove', () => {
      const res = collector.parseConsensusResponse(
        '{"reasoning":"missing vote"}',
        'eiro-001'
      );
      expect(res.parseStatus).toBe('fallback');
      expect(res.isFallback).toBe(true);
      expect(res.readyToMove).toBe(false);
    });

    it('accepts valid strict JSON votes as parsed', () => {
      const res = collector.parseConsensusResponse(
        '{"satisfaction":8,"readyToConclude":true,"additionalPoints":false,"reasoning":"agreed"}',
        'eiro-001'
      );
      expect(res.parseStatus).toBe('parsed');
      expect(res.isFallback).toBe(false);
      expect(res.satisfactionLevel).toBe(8);
      expect(res.readyToMove).toBe(true);
    });
  });

  describe('resolveLLMExecutorConfig DEFAULT_LLM_MODEL precedence', () => {
    it('honors DEFAULT_LLM_MODEL even for known providers when model is omitted', () => {
      delete process.env.DEFAULT_LLM_PROVIDER;
      process.env.DEFAULT_LLM_MODEL = 'w118-custom-model';

      const cfg = resolveLLMExecutorConfig('eiro-001');
      expect(cfg.provider).toBe('openai');
      expect(cfg.model).toBe('w118-custom-model');
    });

    it('uses provider-specific default when an explicit different provider is passed', () => {
      process.env.DEFAULT_LLM_PROVIDER = 'openai';
      process.env.DEFAULT_LLM_MODEL = 'w118-custom-model';

      const cfg = resolveLLMExecutorConfig('eiro-001', { provider: 'gemini' });
      expect(cfg.provider).toBe('gemini');
      expect(cfg.model).toBe('gemini-3-flash-preview');
    });
  });

  describe('V2ConfigLoader MAX_TOKENS integer >= 1 validation', () => {
    it('ignores fractional MAX_TOKENS like 0.5 instead of flooring to 0', () => {
      process.env.V2_MODEL_TIER_MECHANICAL_PROVIDER = 'openai';
      process.env.V2_MODEL_TIER_MECHANICAL_MODEL = 'gpt-5.4-mini';
      process.env.V2_MODEL_TIER_MECHANICAL_MAX_TOKENS = '0.5';

      V2ConfigLoader.getInstance().reloadConfig();
      expect(getV2ModelTierConfig('mechanical')?.maxTokens).toBe(500);
    });
  });
});
