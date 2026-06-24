import { createAnthropic } from '@ai-sdk/anthropic';
import type { LanguageModel, EmbeddingModel } from 'ai';
import type { AIProvider, AISettings, AIProviderName } from '../types';
import { aiLogger } from '../logger';
import { AI_TIMEOUTS } from '../utils/retry';
import { getAIFetch } from '../utils/httpFetch';

const DEFAULT_BASE_URL = 'https://api.anthropic.com/v1';
const DEFAULT_MODEL = 'claude-opus-4-8';

/**
 * Provider for Anthropic's Claude models via the official Messages API.
 *
 * Unlike {@link OpenRouterProvider} (which speaks the OpenAI REST schema and
 * needs an OpenRouter/Together/Groq key), this talks directly to Anthropic
 * with the user's own Claude API key — the intended path for personal use.
 *
 * Transport: routed through {@link getAIFetch} so that in the Tauri app the
 * call goes via the Rust `@tauri-apps/plugin-http` transport (no CORS
 * preflight, no Android cleartext block). For a pure web build it falls back
 * to `window.fetch`; the `anthropic-dangerous-direct-browser-access` header
 * tells Anthropic to allow that origin-bearing request (harmless via Tauri).
 *
 * Anthropic exposes no embedding model, so {@link getEmbeddingModel} throws —
 * RAG indexing must use another provider. The Catch-me-up recap is one-shot
 * text generation and never needs embeddings.
 */
export class AnthropicProvider implements AIProvider {
  id: AIProviderName = 'anthropic';
  name = 'Anthropic (Claude)';
  requiresAuth = true;

  private settings: AISettings;
  private client: ReturnType<typeof createAnthropic>;
  private baseUrl: string;
  private apiKey: string;
  private httpFetch: typeof fetch;

  constructor(settings: AISettings) {
    this.settings = settings;
    if (!settings.anthropicApiKey) {
      throw new Error('Anthropic API key required');
    }
    this.apiKey = settings.anthropicApiKey;
    this.baseUrl = (settings.anthropicBaseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.httpFetch = getAIFetch();
    this.client = createAnthropic({
      apiKey: this.apiKey,
      baseURL: this.baseUrl,
      headers: {
        // Allow the request from a browser/webview origin. No effect when the
        // call goes through the Tauri (reqwest) transport, which sends no Origin.
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      fetch: this.httpFetch,
    });
    aiLogger.provider.init('anthropic', settings.anthropicModel || DEFAULT_MODEL);
  }

  getModel(): LanguageModel {
    const modelId = this.settings.anthropicModel || DEFAULT_MODEL;
    return this.client.languageModel(modelId);
  }

  getEmbeddingModel(): EmbeddingModel {
    throw new Error(
      'Anthropic does not provide embedding models. ' +
        'Choose OpenRouter, AI Gateway, or Ollama for book indexing.',
    );
  }

  async isAvailable(): Promise<boolean> {
    return !!this.apiKey;
  }

  async healthCheck(): Promise<boolean> {
    if (!this.apiKey) return false;
    try {
      // GET /v1/models is a cheap, no-token-spend auth check.
      const response = await this.httpFetch(`${this.baseUrl}/models`, {
        method: 'GET',
        headers: {
          'x-api-key': this.apiKey,
          'anthropic-version': '2023-06-01',
        },
        signal: AbortSignal.timeout(AI_TIMEOUTS.HEALTH_CHECK),
      });
      if (!response.ok) {
        throw new Error(`Health check failed: ${response.status}`);
      }
      aiLogger.provider.init('anthropic', 'healthCheck success');
      return true;
    } catch (e) {
      aiLogger.provider.error('anthropic', `healthCheck failed: ${(e as Error).message}`);
      return false;
    }
  }
}
