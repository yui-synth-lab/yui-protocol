import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { StageSummarizer } from '../src/kernel/stage-summarizer.js';
import { InteractionLogger } from '../src/kernel/interaction-logger.js';
import { GeminiExecutor } from '../src/llm/providers/gemini.js';
import { ConvergenceJudge } from '../src/dialogue/convergence-judge.js';
import type { Agent, Message } from '../src/types/index.js';
import type { ConsensusIndicator } from '../src/types/consensus.js';

describe('Phase 1: Silent failure elimination & observability', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  describe('StageSummarizer env configuration and mock detection', () => {
    it('reads STAGE_SUMMARIZER_PROVIDER and STAGE_SUMMARIZER_MODEL from env with options override', () => {
      process.env.STAGE_SUMMARIZER_PROVIDER = 'openai';
      process.env.STAGE_SUMMARIZER_MODEL = 'gpt-5.4-mini';

      const fromEnv = new StageSummarizer();
      expect((fromEnv as any).options.provider).toBe('openai');
      expect((fromEnv as any).options.model).toBe('gpt-5.4-mini');

      const overridden = new StageSummarizer({ provider: 'anthropic', model: 'claude-haiku-4-5' });
      expect((overridden as any).options.provider).toBe('anthropic');
      expect((overridden as any).options.model).toBe('claude-haiku-4-5');
    });

    it('records mock summary response as error + fallback instead of success', async () => {
      const mockFs = {
        access: vi.fn().mockResolvedValue(undefined),
        mkdir: vi.fn().mockResolvedValue(undefined),
        readFile: vi.fn().mockRejectedValue({ code: 'ENOENT' }),
        writeFile: vi.fn().mockResolvedValue(undefined),
        readdir: vi.fn().mockResolvedValue([])
      };
      const logger = new InteractionLogger('./test-logs', mockFs as any);
      const summarizer = new StageSummarizer({ interactionLogger: logger, language: 'ja' });

      // Inject mock executor returning Mock response with success: true
      (summarizer as any).aiExecutor = {
        execute: vi.fn().mockResolvedValue({
          content: '[StageSummarizer] Mock response: Please configure your AI implementation.',
          model: 'mock-model',
          duration: 10,
          success: true
        })
      };

      const agents: Agent[] = [{
        id: 'yui-000',
        name: '結心',
        furigana: 'ユイ',
        style: 'emotive',
        priority: 'breadth',
        memoryScope: 'session',
        personality: 'test',
        preferences: [],
        tone: 'warm',
        communicationStyle: 'creative'
      }];
      const messages: Message[] = [{
        id: 'm1',
        agentId: 'yui-000',
        content: 'テスト発言',
        timestamp: new Date(),
        role: 'agent',
        stage: 'individual-thought'
      }];

      await summarizer.summarizeStage('individual-thought', messages, agents, 'sess-mock', 'ja');

      const stats = logger.getSessionTokenStats('sess-mock');
      expect(stats).toBeDefined();
      expect(stats!.totalCalls).toBe(1);
      expect(stats!.failedCalls).toBe(1);
      expect(stats!.fallbackCalls).toBe(1);
    });
  });

  describe('GeminiExecutor API key pre-check', () => {
    it('returns structured AUTH_ERROR without throwing when GEMINI_API_KEY is missing', async () => {
      delete process.env.GEMINI_API_KEY;
      const executor = new GeminiExecutor({
        agentId: 'hekito-001',
        provider: 'gemini',
        model: 'gemini-3-flash-preview'
      });

      const result = await executor.execute('Hello', '');
      expect(result.success).toBe(false);
      expect(result.error).toBe('Gemini API key not configured');
      expect(result.errorDetails?.type).toBe('AUTH_ERROR');
    });
  });

  describe('ConvergenceJudge fallback/error exclusion', () => {
    it('excludes fallback and error consensus indicators from satisfaction average', () => {
      const judge = new ConvergenceJudge({
        convergenceThreshold: 7.0,
        minRoundsForConvergence: 3,
        highSatisfactionThreshold: 8.0,
        minRoundsForSatisfactionConvergence: 2
      });

      const consensusData: ConsensusIndicator[] = [
        {
          agentId: 'a1',
          satisfactionLevel: 9,
          hasAdditionalPoints: false,
          questionsForOthers: [],
          readyToMove: true,
          reasoning: 'solid',
          parseStatus: 'parsed',
          isFallback: false
        },
        {
          agentId: 'a2',
          satisfactionLevel: 8,
          hasAdditionalPoints: false,
          questionsForOthers: [],
          readyToMove: true,
          reasoning: 'recovered',
          parseStatus: 'recovered',
          isFallback: false
        },
        {
          agentId: 'a3',
          satisfactionLevel: 5,
          hasAdditionalPoints: false,
          questionsForOthers: [],
          readyToMove: false,
          reasoning: '',
          parseStatus: 'fallback',
          isFallback: true
        }
      ];

      const decision = judge.judge(consensusData, { shouldContinue: true, overallConsensus: 8.5 }, 3);
      expect(decision.totalAgentsChecked).toBe(2);
      expect(decision.averageSatisfaction).toBe(8.5);
      expect(decision.converged).toBe(true);
    });

    it('does not converge when all consensus indicators are fallback or error', () => {
      const judge = new ConvergenceJudge();
      const consensusData: ConsensusIndicator[] = [
        {
          agentId: 'a1',
          satisfactionLevel: 5,
          hasAdditionalPoints: false,
          questionsForOthers: [],
          readyToMove: false,
          reasoning: 'Error occurred',
          parseStatus: 'error',
          isFallback: true
        }
      ];

      const decision = judge.judge(consensusData, { shouldContinue: false, overallConsensus: 0 }, 5);
      expect(decision.totalAgentsChecked).toBe(0);
      expect(decision.converged).toBe(false);
    });
  });
});
