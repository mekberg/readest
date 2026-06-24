import { streamText } from 'ai';
import { getRecapProvider } from './providers';
import { buildRecapPrompt, type RecapContext } from './prompts';
import type { AISettings } from './types';
import { aiLogger } from './logger';

/**
 * Stream a "Catch me up" recap for the reader's current position.
 *
 * Yields the accumulated text after each chunk (same convention as the chat
 * adapter) so a UI can render progressively. Uses {@link getRecapProvider},
 * which prefers the user's Anthropic/Claude provider when configured.
 */
export async function* streamRecap(
  settings: AISettings,
  ctx: RecapContext,
  abortSignal?: AbortSignal,
): AsyncGenerator<string> {
  const provider = getRecapProvider(settings);
  const { system, prompt } = buildRecapPrompt(ctx);

  aiLogger.chat.send(prompt.length, false);

  const result = streamText({
    model: provider.getModel(),
    system,
    prompt,
    // A recap is a short refresher, not an essay — keep it bounded (and cheap).
    maxOutputTokens: 1500,
    abortSignal,
  });

  let text = '';
  try {
    for await (const chunk of result.textStream) {
      text += chunk;
      yield text;
    }
    aiLogger.chat.complete(text.length);
  } catch (error) {
    if ((error as Error).name !== 'AbortError') {
      aiLogger.chat.error((error as Error).message);
      throw error;
    }
  }
}
