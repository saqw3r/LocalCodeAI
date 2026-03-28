import { GoogleGenerativeAI } from '@google/generative-ai';
import type { ChatMessage, LlmClient, StreamOptions } from './types';

export class GeminiClient implements LlmClient {
	constructor(
		private readonly apiKey: string,
		private readonly model: string,
	) {}

	async completeChat(messages: ChatMessage[], options?: StreamOptions): Promise<string> {
		const genAI = new GoogleGenerativeAI(this.apiKey);
		const systemInstruction = messages
			.filter((m) => m.role === 'system')
			.map((m) => m.content)
			.join('\n\n');

		const model = genAI.getGenerativeModel({
			model: this.model,
			systemInstruction: systemInstruction || undefined,
		});

		const conv = messages.filter((m) => m.role !== 'system');
		if (conv.length === 0) {
			return '';
		}

		const last = conv[conv.length - 1];
		if (last.role !== 'user') {
			throw new Error('Gemini chat expects the final message to be from the user.');
		}

		type Part = { text: string };
		type Turn = { role: 'user' | 'model'; parts: Part[] };
		const history: Turn[] = [];
		for (let i = 0; i < conv.length - 1; i += 2) {
			const u = conv[i];
			const a = conv[i + 1];
			if (u?.role === 'user' && a?.role === 'assistant') {
				history.push({ role: 'user', parts: [{ text: u.content }] });
				history.push({ role: 'model', parts: [{ text: a.content }] });
			}
		}

		const chat = model.startChat({
			history,
			generationConfig: {
				temperature: options?.temperature ?? 0.2,
				maxOutputTokens: options?.maxTokens ?? 4096,
			},
		});

		const stream = await chat.sendMessageStream(last.content);
		let out = '';
		const ac = options?.signal;
		for await (const chunk of stream.stream) {
			if (ac?.aborted) {
				break;
			}
			const piece = chunk.text();
			if (piece) {
				out += piece;
				options?.onToken?.(piece);
			}
		}
		return out;
	}
}
