import * as vscode from 'vscode';
import type { ChatMessage, LlmClient, StreamOptions } from './types';

function toLanguageModelMessages(messages: ChatMessage[]): vscode.LanguageModelChatMessage[] {
	const out: vscode.LanguageModelChatMessage[] = [];
	let systemBuf = '';
	const flushSystemOntoUser = (userContent: string): string => {
		if (!systemBuf) {
			return userContent;
		}
		const combined = `${systemBuf.trim()}\n\n${userContent}`;
		systemBuf = '';
		return combined;
	};

	for (const m of messages) {
		if (m.role === 'system') {
			systemBuf += (systemBuf ? '\n\n' : '') + m.content;
			continue;
		}
		if (m.role === 'user') {
			out.push(vscode.LanguageModelChatMessage.User(flushSystemOntoUser(m.content)));
		} else if (m.role === 'assistant') {
			out.push(vscode.LanguageModelChatMessage.Assistant(m.content));
		}
	}
	return out;
}

export class CopilotLanguageModelClient implements LlmClient {
	constructor(
		private readonly baseSelector: vscode.LanguageModelChatSelector,
		private readonly preferredId: string,
		private readonly preferredFamily: string,
	) {}

	async completeChat(messages: ChatMessage[], options?: StreamOptions): Promise<string> {
		let models = await vscode.lm.selectChatModels(this.baseSelector);
		if (this.preferredId) {
			const filtered = models.filter((m) => m.id === this.preferredId);
			if (filtered.length) {
				models = filtered;
			}
		} else if (this.preferredFamily) {
			const filtered = models.filter((m) => m.family === this.preferredFamily);
			if (filtered.length) {
				models = filtered;
			}
		}
		if (!models.length) {
			throw new Error(
				'No GitHub Copilot chat model matched your selector. Install and sign in to the GitHub Copilot extension, then check localCodeAI.copilot settings (vendor / family / id).',
			);
		}

		const model = models[0];
		const vsMessages = toLanguageModelMessages(messages);
		const cts = new vscode.CancellationTokenSource();
		const onAbort = () => cts.cancel();
		if (options?.signal) {
			if (options.signal.aborted) {
				cts.cancel();
			} else {
				options.signal.addEventListener('abort', onAbort, { once: true });
			}
		}

		let response: vscode.LanguageModelChatResponse;
		try {
			response = await model.sendRequest(
				vsMessages,
				{
					justification:
						'LocalCodeAI uses this chat model to answer questions and help edit code in the side panel.',
					modelOptions: {
						temperature: options?.temperature,
						max_tokens: options?.maxTokens,
					},
				},
				cts.token,
			);
		} finally {
			options?.signal?.removeEventListener('abort', onAbort);
		}

		let out = '';
		try {
			for await (const chunk of response.stream) {
				if (chunk instanceof vscode.LanguageModelTextPart) {
					out += chunk.value;
					options?.onToken?.(chunk.value);
				}
			}
		} catch (e) {
			if (cts.token.isCancellationRequested) {
				return out;
			}
			throw e;
		} finally {
			cts.dispose();
		}

		return out;
	}
}
