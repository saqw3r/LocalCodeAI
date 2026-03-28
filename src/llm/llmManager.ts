import * as vscode from 'vscode';
import type { Config } from '../utils/config';
import type { ChatMessage, LlmClient, StreamOptions } from './types';
import { OllamaClient } from './ollamaClient';
import { OpenAIClient } from './openAIClient';
import { AnthropicClient } from './anthropicClient';
import { GeminiClient } from './geminiClient';
import { CopilotLanguageModelClient } from './copilotClient';
import { ConfigManager } from '../utils/config';
import { Logger } from '../utils/logger';

export class LlmManager {
	constructor(private readonly configManager: ConfigManager) {}

	private createClient(cfg: Config): LlmClient {
		switch (cfg.model) {
			case 'ollama':
				return new OllamaClient(cfg.ollama.url, cfg.ollama.model);
			case 'openai': {
				const key = cfg.openai.apiKey;
				if (!key) {
					throw new Error('OpenAI API key is not configured.');
				}
				return new OpenAIClient(key, cfg.openai.model);
			}
			case 'anthropic': {
				const key = cfg.anthropic.apiKey;
				if (!key) {
					throw new Error('Anthropic API key is not configured.');
				}
				return new AnthropicClient(key, cfg.anthropic.model);
			}
			case 'xai': {
				const key = cfg.xai.apiKey;
				if (!key) {
					throw new Error('xAI API key is not configured.');
				}
				const base = cfg.xai.baseUrl.replace(/\/$/, '');
				return new OpenAIClient(key, cfg.xai.model, {
					baseURL: `${base}`,
				});
			}
			case 'openrouter': {
				const key = cfg.openrouter.apiKey;
				if (!key) {
					throw new Error('OpenRouter API key is not configured.');
				}
				const base = cfg.openrouter.baseUrl.replace(/\/$/, '');
				return new OpenAIClient(key, cfg.openrouter.model, {
					baseURL: `${base}`,
					defaultHeaders: {
						'HTTP-Referer': cfg.openrouter.httpReferer,
						'X-Title': cfg.openrouter.xTitle,
					},
				});
			}
			case 'google': {
				const key = cfg.google.apiKey;
				if (!key) {
					throw new Error('Google Gemini API key is not configured.');
				}
				return new GeminiClient(key, cfg.google.model);
			}
			case 'ollama-cloud': {
				const key = cfg['ollama-cloud'].apiKey;
				if (!key) {
					throw new Error('Ollama Cloud API key is not configured.');
				}
				const base = cfg['ollama-cloud'].baseUrl.replace(/\/$/, '');
				return new OpenAIClient(key, cfg['ollama-cloud'].model, {
					baseURL: `${base}`,
				});
			}
			case 'copilot': {
				const sel: vscode.LanguageModelChatSelector = {};
				if (cfg.copilot.vendor) {
					sel.vendor = cfg.copilot.vendor;
				}
				if (cfg.copilot.family) {
					sel.family = cfg.copilot.family;
				}
				if (cfg.copilot.id) {
					sel.id = cfg.copilot.id;
				}
				if (cfg.copilot.version) {
					sel.version = cfg.copilot.version;
				}
				if (!sel.vendor && !sel.family && !sel.id && !sel.version) {
					sel.vendor = 'copilot';
				}
				return new CopilotLanguageModelClient(sel, cfg.copilot.id, cfg.copilot.family);
			}
			default:
				return new OllamaClient(cfg.ollama.url, cfg.ollama.model);
		}
	}

	async completeChat(messages: ChatMessage[], options?: StreamOptions): Promise<string> {
		const cfg = await this.configManager.getAllConfig();
		const client = this.createClient(cfg);
		Logger.log(`LLM request using ${cfg.model}`);
		return client.completeChat(messages, {
			...options,
			temperature: options?.temperature ?? cfg.temperature,
			maxTokens: options?.maxTokens ?? cfg.maxTokens,
		});
	}
}
