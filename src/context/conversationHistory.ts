import type { ChatMessage } from '../llm/types';

const DEFAULT_MAX = 80;

export class ConversationHistory {
	private messages: ChatMessage[] = [];
	private maxMessages: number;

	constructor(maxMessages: number = DEFAULT_MAX) {
		this.maxMessages = maxMessages;
	}

	getAll(): ChatMessage[] {
		return [...this.messages];
	}

	append(message: ChatMessage): void {
		this.messages.push(message);
		this.trim();
	}

	clear(): void {
		this.messages = [];
	}

	setSystemPrompt(content: string): void {
		const withoutSystem = this.messages.filter((m) => m.role !== 'system');
		this.messages = [{ role: 'system', content }, ...withoutSystem];
		this.trim();
	}

	exportJson(): string {
		return JSON.stringify(this.messages, null, 2);
	}

	private trim(): void {
		if (this.messages.length <= this.maxMessages) {
			return;
		}
		const system = this.messages.filter((m) => m.role === 'system');
		const rest = this.messages.filter((m) => m.role !== 'system');
		const slice = rest.slice(rest.length - (this.maxMessages - system.length));
		this.messages = [...system, ...slice];
	}
}
