export type ChatRole = 'system' | 'user' | 'assistant';

export interface ChatMessage {
	role: ChatRole;
	content: string;
}

export interface StreamOptions {
	signal?: AbortSignal | undefined;
	onToken?: (delta: string) => void;
	temperature?: number;
	maxTokens?: number;
}

export interface LlmClient {
	completeChat(messages: ChatMessage[], options?: StreamOptions): Promise<string>;
}
