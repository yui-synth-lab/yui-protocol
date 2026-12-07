import { describe, it, expect, afterEach, vi } from 'vitest';
import { ConsensusCollector } from '../src/orchestration/v2/consensus-collector.js';
import { FacilitatorAgent } from '../src/agents/facilitator-agent.js';
import type { DialogueAgent } from '../src/dialogue/contracts.js';
import { ConvergenceJudge } from '../src/dialogue/convergence-judge.js';
import { resolveLLMExecutorConfig } from '../src/llm/factory.js';
import { V2ConfigLoader, getV2ModelTierConfig } from '../src/config/v2-config-loader.js';
import type { ConsensusIndicator } from '../src/types/consensus.js';

describe('W-118 review regressions', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    V2ConfigLoader.getInstance().reloadConfig();
  });

  describe('ConsensusCollector strict validation across JSON, truncated JSON, and text', () => {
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

    it('rejects out-of-range satisfaction (999) instead of clamping to 10', () => {
      const res = collector.parseConsensusResponse(
        '{"satisfaction":999,"readyToConclude":true}',
        'eiro-001'
      );
      expect(res.parseStatus).toBe('fallback');
      expect(res.isFallback).toBe(true);
      expect(res.readyToMove).toBe(false);
    });

    it('rejects contradictory readyToConclude / readyToMove aliases', () => {
      const res = collector.parseConsensusResponse(
        '{"satisfaction":9,"readyToConclude":true,"readyToMove":false}',
        'eiro-001'
      );
      expect(res.parseStatus).toBe('fallback');
      expect(res.isFallback).toBe(true);
    });

    it('rejects truncated JSON with invalid typed field or non-boolean prefix token', () => {
      const resStringBool = collector.parseConsensusResponse(
        '{"satisfaction":9,"readyToConclude":true,"additionalPoints":"true",',
        'eiro-001'
      );
      expect(resStringBool.parseStatus).toBe('fallback');
      expect(resStringBool.isFallback).toBe(true);

      const resTrueish = collector.parseConsensusResponse(
        '{"satisfaction":9,"readyToConclude":trueish',
        'eiro-001'
      );
      expect(resTrueish.parseStatus).toBe('fallback');
      expect(resTrueish.isFallback).toBe(true);

      const resNested = collector.parseConsensusResponse(
        '{"reasoning":{"satisfaction":9,"readyToConclude":true',
        'eiro-001'
      );
      expect(resNested.parseStatus).toBe('fallback');
      expect(resNested.isFallback).toBe(true);

      const resDuplicate = collector.parseConsensusResponse(
        '{"satisfaction":9,"readyToConclude":true,"readyToConclude":false,',
        'eiro-001'
      );
      expect(resDuplicate.parseStatus).toBe('fallback');
      expect(resDuplicate.isFallback).toBe(true);

      const resMissingVal = collector.parseConsensusResponse(
        '{"satisfaction":9,"readyToConclude":true,"additionalPoints":,',
        'eiro-001'
      );
      expect(resMissingVal.parseStatus).toBe('fallback');
      expect(resMissingVal.isFallback).toBe(true);
    });

    it('rejects text satisfaction with non-10 denominator like 9/100', () => {
      const res = collector.parseConsensusResponse(
        'Satisfaction: 9/100\nReady to conclude: Yes',
        'eiro-001'
      );
      expect(res.parseStatus).toBe('fallback');
      expect(res.isFallback).toBe(true);
    });

    it('parses text "Ready to conclude: No, not yes" as false instead of substring matching "yes"', () => {
      const res = collector.parseConsensusResponse(
        'Satisfaction: 9\nReady to conclude: No, not yes',
        'eiro-001'
      );
      expect(res.parseStatus).toBe('parsed');
      expect(res.readyToMove).toBe(false);
    });

    it.each([
      '{"satisfaction":9 "readyToConclude":true',
      '{"satisfaction":9,"readyToConclude":false,"readyToConclude":true}',
      '{"satisfaction":9,"readyToConclude":true,"readyTo\\u0043onclude":false}',
      '{"satisfaction":9,"readyToConclude":true,"additionalPoints":',
      '{"satisfaction":9,"readyToConclude":true,}',
      'Satisfaction: 9 /100\nReady to conclude: Yes',
      '[1, {"satisfaction":9,"readyToConclude":true}',
      '{garbage, {"satisfaction":9,"readyToConclude":true}',
      'Satisfaction: 10\nReady to conclude: No\nReady to conclude: Yes',
      'Satisfaction: 1\nSatisfaction: 10\nReady to conclude: Yes'
    ])('rejects invalid JSON syntax or satisfaction format: %s', (input) => {
      expect(collector.parseConsensusResponse(input, 'a')).toMatchObject({
        parseStatus: 'fallback', isFallback: true, readyToMove: false
      });
    });

    it('keeps legitimate fenced EOF recovery and decodes escaped reasoning', () => {
      const input = '```json\n{"satisfaction":9,"readyToConclude":true,"additionalPoints":false,"reasoning":"\\u9759';
      expect(collector.parseConsensusResponse(input, 'a')).toMatchObject({
        parseStatus: 'recovered', readyToMove: true, reasoning: '静'
      });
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

  describe('ConvergenceJudge quorum enforcement', () => {
    it('does NOT converge when only 1 of 5 participants has a valid vote (3 fallback + 1 estimated)', () => {
      const judge = new ConvergenceJudge();
      const votes: ConsensusIndicator[] = [
        {
          agentId: 'a1',
          satisfactionLevel: 10,
          hasAdditionalPoints: false,
          questionsForOthers: [],
          readyToMove: true,
          reasoning: 'valid yes',
          parseStatus: 'parsed',
          isFallback: false
        },
        ...['a2', 'a3', 'a4'].map((agentId) => ({
          agentId,
          satisfactionLevel: 5,
          hasAdditionalPoints: false,
          questionsForOthers: [],
          readyToMove: false,
          reasoning: 'invalid',
          parseStatus: 'fallback' as const,
          isFallback: true
        })),
        {
          agentId: 'a5',
          satisfactionLevel: 10,
          hasAdditionalPoints: false,
          questionsForOthers: [],
          readyToMove: false,
          reasoning: 'Early exit estimated',
          parseStatus: 'estimated',
          isFallback: true
        }
      ];

      const decision = judge.judge(votes, { shouldContinue: false, overallConsensus: 10 }, 5);
      expect(decision.converged).toBe(false);
    });

    it('does not converge with the same continuing majority in either collection order', async () => {
      const collector = new ConsensusCollector();
      const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
      try {
        for (const order of [[false, false, false, true, true], [true, true, false, false, false]]) {
          const agents = order.map((_, i) => ({ getAgent: () => ({ id: String(i), name: String(i) }) })) as unknown as DialogueAgent[];
          const votes = await collector.gather(agents, [], 'en', 3, async agent => {
            const ready = order[Number(agent.getAgent().id)];
            return collector.parseConsensusResponse(JSON.stringify({ satisfaction: 9, readyToConclude: ready, additionalPoints: !ready }), agent.getAgent().id);
          });
          const overall = FacilitatorAgent.prototype.calculateOverallConsensus(votes);
          expect(new ConvergenceJudge().judge(votes, { shouldContinue: true, overallConsensus: overall }, 3).converged).toBe(false);
        }
        const agents = Array.from({ length: 5 }, (_, i) => ({ getAgent: () => ({ id: String(i), name: String(i) }) })) as unknown as DialogueAgent[];
        const malformed = await collector.gather(agents, [], 'en', 3, async agent =>
          collector.parseConsensusResponse('{"satisfaction":9 "readyToConclude":true', agent.getAgent().id)
        );
        expect(malformed.every(v => v.isFallback)).toBe(true);
        expect(new ConvergenceJudge().judge(malformed, { shouldContinue: true, overallConsensus: 0 }, 3).converged).toBe(false);
      } finally {
        random.mockRestore();
      }
    });

    it('requires strict majority (>50%) for even participant counts (2/4 does NOT converge)', () => {
      const judge = new ConvergenceJudge();
      const votes: ConsensusIndicator[] = [
        { agentId: 'a1', satisfactionLevel: 9, hasAdditionalPoints: false, questionsForOthers: [], readyToMove: true, reasoning: 'ok', parseStatus: 'parsed', isFallback: false },
        { agentId: 'a2', satisfactionLevel: 9, hasAdditionalPoints: false, questionsForOthers: [], readyToMove: true, reasoning: 'ok', parseStatus: 'parsed', isFallback: false },
        { agentId: 'a3', satisfactionLevel: 5, hasAdditionalPoints: false, questionsForOthers: [], readyToMove: false, reasoning: 'err', parseStatus: 'fallback', isFallback: true },
        { agentId: 'a4', satisfactionLevel: 5, hasAdditionalPoints: false, questionsForOthers: [], readyToMove: false, reasoning: 'err', parseStatus: 'fallback', isFallback: true }
      ];

      const decision = judge.judge(votes, { shouldContinue: true, overallConsensus: 8.5 }, 3);
      expect(decision.converged).toBe(false);
    });

    it('does NOT converge on high_satisfaction when early exit estimation occurred due to continuing majority', () => {
      const judge = new ConvergenceJudge();
      const votes: ConsensusIndicator[] = [
        ...['a1', 'a2', 'a3'].map((agentId) => ({
          agentId,
          satisfactionLevel: 9,
          hasAdditionalPoints: true,
          questionsForOthers: [],
          readyToMove: false,
          reasoning: 'continue',
          parseStatus: 'parsed' as const,
          isFallback: false
        })),
        ...['a4', 'a5'].map((agentId) => ({
          agentId,
          satisfactionLevel: 9,
          hasAdditionalPoints: true,
          questionsForOthers: [],
          readyToMove: false,
          reasoning: 'Early exit estimated',
          parseStatus: 'estimated' as const,
          isFallback: true
        }))
      ];

      const decision = judge.judge(votes, { shouldContinue: true, overallConsensus: 7.2 }, 3);
      expect(decision.converged).toBe(false);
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

    it('does NOT leak DEFAULT_LLM_MODEL to an explicit provider without a built-in default', () => {
      process.env.DEFAULT_LLM_PROVIDER = 'openai';
      process.env.DEFAULT_LLM_MODEL = 'cloud-only-model';

      expect(() => resolveLLMExecutorConfig('eiro-001', { provider: 'ollama' })).toThrow(
        /No default model configured for provider "ollama"/
      );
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
