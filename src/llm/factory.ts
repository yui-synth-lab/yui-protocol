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

export function resolveLLMExecutorConfig(
  agentId: string,
  options?: Partial<AIExecutorOptions>
): AIExecutorOptions {
  const defaultProvider = process.env.DEFAULT_LLM_PROVIDER?.trim() || 'openai';
  const envDefaultModel = process.env.DEFAULT_LLM_MODEL?.trim();
  const provider = options?.provider || defaultProvider;
  const useEnvModel = Boolean(envDefaultModel && (!options?.provider || options.provider === defaultProvider));
  const resolvedModel =
    options?.model ||
    (useEnvModel ? envDefaultModel : undefined) ||
    DEFAULT_PROVIDER_MODELS[provider];

  if (!resolvedModel) {
    throw new Error(
      `No default model configured for provider "${provider}". Specify options.model explicitly.`
    );
  }

  return {
    agentId,
    ...options,
    provider,
    model: resolvedModel
  };
}

// Factory function implementation
export function createAIExecutor(agentId: string, options?: Partial<AIExecutorOptions>): AIExecutor {
  // During tests, always throw an error to trigger mock executor usage
  if (process.env.NODE_ENV === 'test' || process.env.VITEST === 'true' || typeof (globalThis as any).it !== 'undefined') {
    throw new Error('AIExecutor implementation not available, using mock executor');
  }

  const config = resolveLLMExecutorConfig(agentId, options);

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
