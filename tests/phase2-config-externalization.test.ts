import fs from 'fs';
import path from 'path';
import { describe, it, expect, afterEach } from 'vitest';
import { V2ConfigLoader, getV2ModelTierConfig } from '../src/config/v2-config-loader.js';
import { DEFAULT_V2_SETTINGS } from '../src/types/v2-config.js';
import { GeminiCliExecutor } from '../src/llm/providers/gemini-cli.js';
import { reloadRAGConfig, resetRAGConfig } from '../src/config/rag-config-loader.js';

describe('Phase 2: Config externalization & single source of truth', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    V2ConfigLoader.getInstance().reloadConfig();
    resetRAGConfig();
  });

  describe('V2ConfigLoader environment variable overrides', () => {
    it('overrides modelTiers from v2-settings.json using V2_MODEL_TIER_* env vars', () => {
      process.env.V2_MODEL_TIER_MECHANICAL_PROVIDER = 'openai';
      process.env.V2_MODEL_TIER_MECHANICAL_MODEL = 'gpt-5.4-mini';
      process.env.V2_MODEL_TIER_MECHANICAL_MAX_TOKENS = '700';
      process.env.V2_MODEL_TIER_SUMMARY_PROVIDER = 'anthropic';
      process.env.V2_MODEL_TIER_SUMMARY_MODEL = 'claude-haiku-4-5-20251001';
      process.env.V2_MODEL_TIER_SUMMARY_MAX_TOKENS = '1200';

      V2ConfigLoader.getInstance().reloadConfig();

      expect(getV2ModelTierConfig('mechanical')).toEqual({
        provider: 'openai',
        model: 'gpt-5.4-mini',
        maxTokens: 700
      });
      expect(getV2ModelTierConfig('summary')).toEqual({
        provider: 'anthropic',
        model: 'claude-haiku-4-5-20251001',
        maxTokens: 1200
      });
    });

    it('disables a model tier when V2_MODEL_TIER_*_DISABLED=true', () => {
      process.env.V2_MODEL_TIER_MECHANICAL_DISABLED = 'true';
      V2ConfigLoader.getInstance().reloadConfig();

      expect(getV2ModelTierConfig('mechanical')).toBeUndefined();
      expect(getV2ModelTierConfig('summary')).toBeDefined();
    });

    it('ignores invalid MAX_TOKENS values and keeps the base value', () => {
      process.env.V2_MODEL_TIER_MECHANICAL_MAX_TOKENS = '-50';
      V2ConfigLoader.getInstance().reloadConfig();

      expect(getV2ModelTierConfig('mechanical')?.maxTokens).toBe(500);
    });

    it('keeps DEFAULT_V2_SETTINGS aligned with config/v2-settings.json', () => {
      const jsonPath = path.join(process.cwd(), 'config', 'v2-settings.json');
      const fileSettings = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));

      expect(DEFAULT_V2_SETTINGS.consensus.convergenceThreshold).toBe(fileSettings.consensus.convergenceThreshold);
      expect(DEFAULT_V2_SETTINGS.consensus.minSatisfactionLevel).toBe(fileSettings.consensus.minSatisfactionLevel);
      expect(DEFAULT_V2_SETTINGS.consensus.maxRounds).toBe(fileSettings.consensus.maxRounds);
      expect(DEFAULT_V2_SETTINGS.facilitator.actionPriority).toEqual(fileSettings.facilitator.actionPriority);
    });
  });

  describe('GeminiCliExecutor path resolution', () => {
    it('uses GEMINI_CLI_PATH env var and defaults to "gemini" without hardcoded Windows path', () => {
      delete process.env.GEMINI_CLI_PATH;
      const defaultExec = new GeminiCliExecutor({ agentId: 'test', provider: 'gemini-cli', model: 'gemini-3-flash-preview' });
      expect((defaultExec as any).path).toBe('gemini');

      process.env.GEMINI_CLI_PATH = '/usr/local/bin/gemini';
      const envExec = new GeminiCliExecutor({ agentId: 'test', provider: 'gemini-cli', model: 'gemini-3-flash-preview' });
      expect((envExec as any).path).toBe('/usr/local/bin/gemini');
    });
  });

  describe('RAG config environment overrides', () => {
    it('applies RAG_* environment overrides over config/rag-config.json', () => {
      resetRAGConfig();
      process.env.RAG_ENABLED = 'false';
      process.env.RAG_VECTOR_STORE_PATH = './custom-vector-store';
      process.env.RAG_EMBEDDING_PROVIDER = 'local';
      process.env.RAG_EMBEDDING_MODEL = 'custom-embed';

      const config = reloadRAGConfig();
      expect(config.enabled).toBe(false);
      expect(config.vectorStore.storePath).toBe('./custom-vector-store');
      expect(config.vectorStore.embeddingProvider).toBe('local');
      expect(config.vectorStore.embeddingModel).toBe('custom-embed');
    });
  });
});
