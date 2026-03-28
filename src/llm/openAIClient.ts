import OpenAI from 'openai';
import type { ChatMessage, LlmClient, StreamOptions } from './types';

export interface OpenAICompatOptions {
	baseURL?: string;
	defaultHeaders?: Record<string, string>;
}

/**
 * OpenAI Chat Completions over the official API or any OpenAI-compatible HTTP endpoint (xAI, OpenRouter, local proxies, etc.).
 */
export class OpenAIClient implements LlmClient {
	constructor(
		private readonly apiKey: string,
		private readonly model: string,
		private readonly compat?: OpenAICompatOptions,
	) {}

	async completeChat(messages: ChatMessage[], options?: StreamOptions): Promise<string> {
		const openai = new OpenAI({
			apiKey: this.apiKey,
			baseURL: this.compat?.baseURL,
			defaultHeaders: this.compat?.defaultHeaders,
		});
		const stream = await openai.chat.completions.create(
			{
				model: this.model,
				messages: messages.map((m) => ({ role: m.role, content: m.content })),
				stream: true,
				temperature: options?.temperature ?? 0.2,
				max_tokens: options?.maxTokens ?? 4096,
			},
			{ signal: options?.signal as AbortSignal | undefined },
		);

		let out = '';
		for await (const chunk of stream) {
			const piece = chunk.choices[0]?.delta?.content ?? '';
			if (piece) {
				out += piece;
				options?.onToken?.(piece);
			}
		}
		return out;
	}
}
