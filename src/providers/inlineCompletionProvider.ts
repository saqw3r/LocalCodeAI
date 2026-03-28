import * as vscode from 'vscode';
import { LlmManager } from '../llm/llmManager';
import type { ChatMessage } from '../llm/types';
import { Logger } from '../utils/logger';

export class InlineCompletionProvider implements vscode.InlineCompletionItemProvider {
	constructor(
		private readonly llm: LlmManager,
		private readonly enabled: () => boolean,
	) {}

	async provideInlineCompletionItems(
		document: vscode.TextDocument,
		position: vscode.Position,
		_context: vscode.InlineCompletionContext,
		token: vscode.CancellationToken,
	): Promise<vscode.InlineCompletionItem[] | vscode.InlineCompletionList> {
		if (!this.enabled()) {
			return [];
		}
		await new Promise<void>((resolve) => {
			const handle = setTimeout(() => {
				disposeToken();
				resolve();
			}, 320);
			const sub = token.onCancellationRequested(() => {
				clearTimeout(handle);
				disposeToken();
				resolve();
			});
			function disposeToken(): void {
				sub.dispose();
			}
		});

		if (token.isCancellationRequested) {
			return [];
		}

		const startLine = Math.max(0, position.line - 40);
		const prefixRange = new vscode.Range(startLine, 0, position.line, position.character);
		const prefix = document.getText(prefixRange);
		if (prefix.trim().length < 8) {
			return [];
		}

		const prompt =
			`You are an inline completion engine for ${document.languageId}. Continue from the cursor. ` +
			`Reply with ONLY the raw code to insert at the cursor—no markdown, no explanation, no quotes.\n\n` +
			prefix;

		const messages: ChatMessage[] = [{ role: 'user', content: prompt }];
		const ac = new AbortController();
		const sub = token.onCancellationRequested(() => ac.abort());
		try {
			const text = await this.llm.completeChat(messages, {
				maxTokens: 192,
				temperature: 0.15,
				signal: ac.signal,
			});
			if (token.isCancellationRequested) {
				return [];
			}
			const suggestion = sanitizeSuggestion(text);
			if (!suggestion) {
				return [];
			}
			return [new vscode.InlineCompletionItem(suggestion, new vscode.Range(position, position))];
		} catch (e) {
			if (token.isCancellationRequested || (e instanceof Error && e.name === 'AbortError')) {
				return [];
			}
			Logger.warn(`Inline completion failed: ${e instanceof Error ? e.message : String(e)}`);
			return [];
		} finally {
			sub.dispose();
		}
	}
}

function sanitizeSuggestion(raw: string): string {
	let s = raw.trim();
	s = s.replace(/^```[a-zA-Z0-9]*\s*/m, '').replace(/```\s*$/m, '');
	const idx = s.search(/\n\n/);
	if (idx > 0) {
		s = s.slice(0, idx);
	}
	return s.trimEnd();
}
