import Anthropic from '@anthropic-ai/sdk';
import type { MessageParam } from '@anthropic-ai/sdk/resources/messages';
import type { ChatMessage, LlmClient, StreamOptions } from './types';

export class AnthropicClient implements LlmClient {
	constructor(
		private readonly apiKey: string,
		private readonly model: string,
	) {}

	async completeChat(messages: ChatMessage[], options?: StreamOptions): Promise<string> {
		const systemParts: string[] = [];
		const amd: MessageParam[] = [];

		for (const m of messages) {
			if (m.role === 'system') {
				systemParts.push(m.content);
				continue;
			}
			if (m.role === 'user' || m.role === 'assistant') {
				amd.push({ role: m.role, content: m.content });
			}
		}

		const client = new Anthropic({ apiKey: this.apiKey });
		const stream = await client.messages.stream(
			{
				model: this.model,
				max_tokens: Math.min(options?.maxTokens ?? 4096, 8192),
				temperature: options?.temperature ?? 0.2,
				system: systemParts.length ? systemParts.join('\n\n') : undefined,
				messages: amd,
			},
			{ signal: options?.signal },
		);

		let out = '';
		for await (const event of stream) {
			if (
				event.type === 'content_block_delta' &&
				event.delta.type === 'text_delta' &&
				event.delta.text
			) {
				out += event.delta.text;
				options?.onToken?.(event.delta.text);
			}
		}
		return out;
	}
}
