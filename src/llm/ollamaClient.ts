import type { ChatMessage, LlmClient, StreamOptions } from './types';
import { Logger } from '../utils/logger';
import { assertModelInOllama, listOllamaModels, normalizeOllamaRoot } from './ollamaModels';

export class OllamaClient implements LlmClient {
	private readonly root: string;

	constructor(
		baseUrl: string,
		private readonly model: string,
	) {
		this.root = normalizeOllamaRoot(baseUrl);
	}

	async completeChat(messages: ChatMessage[], options?: StreamOptions): Promise<string> {
		const { names } = await listOllamaModels(this.root, { signal: options?.signal });
		assertModelInOllama(this.model, names);

		const url = `${this.root}/api/chat`;
		const body = {
			model: this.model,
			messages: messages.map((m) => ({ role: m.role, content: m.content })),
			stream: true,
			options: {
				temperature: options?.temperature ?? 0.2,
				num_predict: options?.maxTokens ?? 4096,
			},
		};

		let accumulated = '';
		const res = await fetch(url, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body),
			signal: options?.signal,
		});

		if (!res.ok || !res.body) {
			const text = await res.text().catch(() => '');
			let detail = text || res.statusText;
			try {
				const parsed = JSON.parse(text) as { error?: string; message?: string };
				if (typeof parsed.error === 'string') {
					detail = parsed.error;
				} else if (typeof parsed.message === 'string') {
					detail = parsed.message;
				}
			} catch {
				// keep raw body
			}

			let extra = '';
			if (res.status === 404 || /not found/i.test(detail)) {
				try {
					const { names: fresh } = await listOllamaModels(this.root, {
						bypassCache: true,
						signal: options?.signal,
					});
					extra = ` Currently installed: ${fresh.length ? fresh.join(', ') : '(none)'}. Try: ollama pull ${this.model}`;
				} catch {
					extra = ` Try: ollama pull ${this.model} — or check **localCodeAI.ollama.url**.`;
				}
			}

			throw new Error(`Ollama request failed (${res.status}): ${detail}.${extra}`);
		}

		const reader = res.body.getReader();
		const decoder = new TextDecoder();
		let buffer = '';

		try {
			while (true) {
				const { done, value } = await reader.read();
				if (done) {
					break;
				}
				buffer += decoder.decode(value, { stream: true });
				const lines = buffer.split('\n');
				buffer = lines.pop() ?? '';
				for (const line of lines) {
					const trimmed = line.trim();
					if (!trimmed) {
						continue;
					}
					try {
						const json = JSON.parse(trimmed) as { message?: { content?: string }; done?: boolean };
						const piece = json.message?.content ?? '';
						if (piece) {
							accumulated += piece;
							options?.onToken?.(piece);
						}
					} catch {
						Logger.warn(`Ollama parse line: ${trimmed.slice(0, 120)}`);
					}
				}
			}
		} finally {
			reader.releaseLock();
		}

		return accumulated;
	}
}
