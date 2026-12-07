import { AIExecutor, AIExecutorOptions } from '../kernel/ai-executor.js';
import { GeminiCliExecutor } from './providers/gemini-cli.js';
import { GeminiExecutor } from './providers/gemini.js';
import { OpenAIExecutor } from './providers/openai.js';
import { AnthropicExecutor } from './providers/anthropic.js';
import { LlamaCppExecutor, LlamaCppLocalExecutor } from './providers/llama-cpp.js';
import { OllamaExecutor } from './providers/ollama.js';
import { MockExecutor } from './providers/mock.js';

const DEFAULT_PROVIDER_MODELS: Record<string, string> = {
  openai: 'gpt-5.4-mini',
  gemini: 'gemini-3-flash-preview',
  anthropic: 'claude-haiku-4-5-20251001'
};

// Factory function implementation
export function createAIExecutor(agentId: string, options?: Partial<AIExecutorOptions>): AIExecutor {
  // During tests, always throw an error to trigger mock executor usage
  if (process.env.NODE_ENV === 'test' || process.env.VITEST === 'true' || typeof (globalThis as any).it !== 'undefined') {
    throw new Error('AIExecutor implementation not available, using mock executor');
  }

  const defaultProvider = process.env.DEFAULT_LLM_PROVIDER || 'openai';
  const defaultModel = process.env.DEFAULT_LLM_MODEL || DEFAULT_PROVIDER_MODELS[defaultProvider] || DEFAULT_PROVIDER_MODELS.openai;

  const config = {
    agentId,
    provider: defaultProvider,
    ...options
  };

  // If model config is not provided in options, use default
  if (!config.provider || !config.model) {
    config.provider = config.provider || defaultProvider;
    config.model = config.model || DEFAULT_PROVIDER_MODELS[config.provider] || defaultModel;
  }

  console.log(JSON.stringify(config));

  // Configure API keys from environment variables
  switch (config.provider) {
    case 'gemini':
      if (!config.model) {
        config.model = DEFAULT_PROVIDER_MODELS.gemini;
      }
      config.customConfig = {
        apiKey: process.env.GEMINI_API_KEY,
        ...config.customConfig
      };
      return new GeminiExecutor(config);
    case 'openai':
      if (!config.model) {
        config.model = DEFAULT_PROVIDER_MODELS.openai;
      }
      config.customConfig = {
        apiKey: process.env.OPENAI_API_KEY,
        ...config.customConfig
      }
      return new OpenAIExecutor(config);
    case 'anthropic':
      config.customConfig = {
        apiKey: process.env.ANTHROPIC_API_KEY,
        ...config.customConfig
      }
      return new AnthropicExecutor(config);
    case 'ollama':
      if (!config.customConfig) {
        config.customConfig = {};
      }
      if (process.env.OLLAMA_BASE_URL) {
        config.customConfig.baseUrl = process.env.OLLAMA_BASE_URL;
      }
      return new OllamaExecutor(config);
    case 'llamacpp':
      if (!config.customConfig) {
        config.customConfig = {};
      }
      if (process.env.LLAMACPP_BASE_URL) {
        config.customConfig.baseUrl = process.env.LLAMACPP_BASE_URL;
      }
      return new LlamaCppExecutor(config);
    case 'llamacpp-local':
      if (!config.customConfig) {
        config.customConfig = {};
      }
      if (process.env.LLAMACPP_MODEL_PATH) {
        config.customConfig.modelPath = process.env.LLAMACPP_MODEL_PATH;
      }
      if (process.env.LLAMACPP_CONTEXT_SIZE) {
        config.customConfig.contextSize = parseInt(process.env.LLAMACPP_CONTEXT_SIZE, 10);
      }
      if (process.env.LLAMACPP_GPU_LAYERS) {
        config.customConfig.gpuLayers = parseInt(process.env.LLAMACPP_GPU_LAYERS, 10);
      }
      return new LlamaCppLocalExecutor(config);
    case 'gemini-cli':
      return new GeminiCliExecutor(config);
    case 'custom':
    default:
      return new MockExecutor(config);
  }
}
