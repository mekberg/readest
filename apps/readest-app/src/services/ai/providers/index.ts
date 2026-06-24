import { OllamaProvider } from './OllamaProvider';
import { AIGatewayProvider } from './AIGatewayProvider';
import { OpenRouterProvider } from './OpenRouterProvider';
import { AnthropicProvider } from './AnthropicProvider';
import type { AIProvider, AISettings, AIProviderName } from '../types';

export { OllamaProvider, AIGatewayProvider, OpenRouterProvider, AnthropicProvider };

export function getAIProvider(settings: AISettings): AIProvider {
  return getAIProviderByName(settings, settings.provider);
}

/**
 * Resolve a provider by an explicit name rather than `settings.provider`.
 * Used by the Catch-me-up recap, which prefers Anthropic regardless of the
 * provider configured for the grounded chat/RAG assistant.
 */
export function getAIProviderByName(settings: AISettings, name: AIProviderName): AIProvider {
  switch (name) {
    case 'ollama':
      return new OllamaProvider(settings);
    case 'ai-gateway':
      if (!settings.aiGatewayApiKey) {
        throw new Error('API key required for AI Gateway');
      }
      return new AIGatewayProvider(settings);
    case 'openrouter':
      if (!settings.openrouterApiKey) {
        throw new Error('API key required for OpenRouter');
      }
      return new OpenRouterProvider(settings);
    case 'anthropic':
      if (!settings.anthropicApiKey) {
        throw new Error('API key required for Anthropic');
      }
      return new AnthropicProvider(settings);
    default:
      throw new Error(`Unknown provider: ${name}`);
  }
}

/**
 * Pick the provider for the Catch-me-up recap. Prefers an explicit
 * `recapProvider`, then Anthropic if a Claude key is configured, then the
 * provider used for the main assistant.
 */
export function getRecapProvider(settings: AISettings): AIProvider {
  const name: AIProviderName =
    settings.recapProvider ?? (settings.anthropicApiKey ? 'anthropic' : settings.provider);
  return getAIProviderByName(settings, name);
}
