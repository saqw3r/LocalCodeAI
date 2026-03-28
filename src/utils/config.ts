import * as vscode from 'vscode';

export type ModelProvider =
	| 'ollama'
	| 'openai'
	| 'anthropic'
	| 'xai'
	| 'google'
	| 'openrouter'
	| 'ollama-cloud'
	| 'copilot';

export interface Config {
	model: ModelProvider;
	ollama: {
		url: string;
		model: string;
	};
	openai: {
		apiKey?: string;
		model: string;
	};
	anthropic: {
		apiKey?: string;
		model: string;
	};
	xai: {
		apiKey?: string;
		model: string;
		baseUrl: string;
	};
	google: {
		apiKey?: string;
		model: string;
	};
	openrouter: {
		apiKey?: string;
		model: string;
		baseUrl: string;
		httpReferer: string;
		xTitle: string;
	};
	'ollama-cloud': {
		apiKey?: string;
		model: string;
		baseUrl: string;
	};
	copilot: {
		vendor: string;
		family: string;
		id: string;
		version: string;
	};
	tools: {
		enabled: boolean;
		requireConfirmation: boolean;
	};
	inlineSuggestions: {
		enabled: boolean;
	};
	temperature: number;
	maxTokens: number;
}

const CONFIG_SECTION = 'localCodeAI';

export type ApiKeyProviderId = 'openai' | 'anthropic' | 'xai' | 'google' | 'openrouter' | 'ollama-cloud';

export class ConfigManager {
	private static readonly SECRET_KEYS = {
		openai: 'localCodeAI.secret.openaiApiKey',
		anthropic: 'localCodeAI.secret.anthropicApiKey',
		xai: 'localCodeAI.secret.xaiApiKey',
		google: 'localCodeAI.secret.googleApiKey',
		openrouter: 'localCodeAI.secret.openrouterApiKey',
		'ollama-cloud': 'localCodeAI.secret.ollamaCloudApiKey',
	};

	private context: vscode.ExtensionContext;
	private workspaceConfig: vscode.WorkspaceConfiguration;
	private onDidChangeConfigurationEmitter = new vscode.EventEmitter<void>();

	constructor(context: vscode.ExtensionContext) {
		this.context = context;
		this.workspaceConfig = vscode.workspace.getConfiguration(CONFIG_SECTION);

		vscode.workspace.onDidChangeConfiguration((event) => {
			if (event.affectsConfiguration(CONFIG_SECTION)) {
				this.workspaceConfig = vscode.workspace.getConfiguration(CONFIG_SECTION);
				this.onDidChangeConfigurationEmitter.fire();
			}
		});
	}

	get onDidChangeConfiguration(): vscode.Event<void> {
		return this.onDidChangeConfigurationEmitter.event;
	}

	get model(): ModelProvider {
		return this.workspaceConfig.get<ModelProvider>('model', 'ollama');
	}

	get ollamaUrl(): string {
		return this.workspaceConfig.get<string>('ollama.url', 'http://localhost:11434');
	}

	get ollamaModel(): string {
		return this.workspaceConfig.get<string>('ollama.model', 'gemma3:4b');
	}

	get openaiModel(): string {
		return this.workspaceConfig.get<string>('openai.model', 'gpt-4');
	}

	get anthropicModel(): string {
		return this.workspaceConfig.get<string>('anthropic.model', 'claude-3-opus-20240229');
	}

	get xaiModel(): string {
		return this.workspaceConfig.get<string>('xai.model', 'grok-2-latest');
	}

	get xaiBaseUrl(): string {
		return this.workspaceConfig.get<string>('xai.baseUrl', 'https://api.x.ai/v1');
	}

	get googleModel(): string {
		return this.workspaceConfig.get<string>('google.model', 'gemini-2.0-flash');
	}

	get openrouterModel(): string {
		return this.workspaceConfig.get<string>('openrouter.model', 'openai/gpt-4o');
	}

	get openrouterBaseUrl(): string {
		return this.workspaceConfig.get<string>('openrouter.baseUrl', 'https://openrouter.ai/api/v1');
	}

	get openrouterHttpReferer(): string {
		return this.workspaceConfig.get<string>('openrouter.httpReferer', 'https://github.com/localcodeai/vscode');
	}

	get openrouterXTitle(): string {
		return this.workspaceConfig.get<string>('openrouter.xTitle', 'LocalCodeAI');
	}

	get ollamaCloudModel(): string {
		return this.workspaceConfig.get<string>('ollama-cloud.model', 'llama3');
	}

	get ollamaCloudBaseUrl(): string {
		return this.workspaceConfig.get<string>('ollama-cloud.baseUrl', 'https://api.ollama.cloud/v1');
	}

	get copilotVendor(): string {
		return this.workspaceConfig.get<string>('copilot.vendor', 'copilot');
	}

	get copilotFamily(): string {
		return this.workspaceConfig.get<string>('copilot.family', '');
	}

	get copilotId(): string {
		return this.workspaceConfig.get<string>('copilot.id', '');
	}

	get copilotVersion(): string {
		return this.workspaceConfig.get<string>('copilot.version', '');
	}

	get toolsEnabled(): boolean {
		return this.workspaceConfig.get<boolean>('tools.enabled', true);
	}

	get toolsRequireConfirmation(): boolean {
		return this.workspaceConfig.get<boolean>('tools.requireConfirmation', true);
	}

	get inlineSuggestionsEnabled(): boolean {
		return this.workspaceConfig.get<boolean>('inlineSuggestions.enabled', true);
	}

	get temperature(): number {
		return this.workspaceConfig.get<number>('temperature', 0.2);
	}

	get maxTokens(): number {
		return this.workspaceConfig.get<number>('maxTokens', 4096);
	}

	async getOpenAIKey(): Promise<string | undefined> {
		return this.getKeyWithSettingFallback(
			ConfigManager.SECRET_KEYS.openai,
			'openai.apiKey',
		);
	}

	async setOpenAIKey(key: string): Promise<void> {
		await this.context.secrets.store(ConfigManager.SECRET_KEYS.openai, key);
	}

	async getAnthropicKey(): Promise<string | undefined> {
		return this.getKeyWithSettingFallback(
			ConfigManager.SECRET_KEYS.anthropic,
			'anthropic.apiKey',
		);
	}

	async setAnthropicKey(key: string): Promise<void> {
		await this.context.secrets.store(ConfigManager.SECRET_KEYS.anthropic, key);
	}

	async getXaiKey(): Promise<string | undefined> {
		return this.getKeyWithSettingFallback(ConfigManager.SECRET_KEYS.xai, 'xai.apiKey');
	}

	async setXaiKey(key: string): Promise<void> {
		await this.context.secrets.store(ConfigManager.SECRET_KEYS.xai, key);
	}

	async getGoogleKey(): Promise<string | undefined> {
		return this.getKeyWithSettingFallback(ConfigManager.SECRET_KEYS.google, 'google.apiKey');
	}

	async setGoogleKey(key: string): Promise<void> {
		await this.context.secrets.store(ConfigManager.SECRET_KEYS.google, key);
	}

	async getOpenrouterKey(): Promise<string | undefined> {
		return this.getKeyWithSettingFallback(
			ConfigManager.SECRET_KEYS.openrouter,
			'openrouter.apiKey',
		);
	}

	async setOpenrouterKey(key: string): Promise<void> {
		await this.context.secrets.store(ConfigManager.SECRET_KEYS.openrouter, key);
	}

	async getOllamaCloudKey(): Promise<string | undefined> {
		return this.getKeyWithSettingFallback(
			ConfigManager.SECRET_KEYS['ollama-cloud'],
			'ollama-cloud.apiKey',
		);
	}

	async setOllamaCloudKey(key: string): Promise<void> {
		await this.context.secrets.store(ConfigManager.SECRET_KEYS['ollama-cloud'], key);
	}

	private async getKeyWithSettingFallback(
		secretKey: string,
		settingSuffix: string,
	): Promise<string | undefined> {
		const fromSecret = await this.context.secrets.get(secretKey);
		if (fromSecret) {
			return fromSecret;
		}
		const fromSetting = this.workspaceConfig.get<string>(settingSuffix, '');
		return fromSetting || undefined;
	}

	async getAllConfig(): Promise<Config> {
		return {
			model: this.model,
			ollama: {
				url: this.ollamaUrl,
				model: this.ollamaModel,
			},
			openai: {
				apiKey: await this.getOpenAIKey(),
				model: this.openaiModel,
			},
			anthropic: {
				apiKey: await this.getAnthropicKey(),
				model: this.anthropicModel,
			},
			xai: {
				apiKey: await this.getXaiKey(),
				model: this.xaiModel,
				baseUrl: this.xaiBaseUrl,
			},
			google: {
				apiKey: await this.getGoogleKey(),
				model: this.googleModel,
			},
			openrouter: {
				apiKey: await this.getOpenrouterKey(),
				model: this.openrouterModel,
				baseUrl: this.openrouterBaseUrl,
				httpReferer: this.openrouterHttpReferer,
				xTitle: this.openrouterXTitle,
			},
			'ollama-cloud': {
				apiKey: await this.getOllamaCloudKey(),
				model: this.ollamaCloudModel,
				baseUrl: this.ollamaCloudBaseUrl,
			},
			copilot: {
				vendor: this.copilotVendor,
				family: this.copilotFamily,
				id: this.copilotId,
				version: this.copilotVersion,
			},
			tools: {
				enabled: this.toolsEnabled,
				requireConfirmation: this.toolsRequireConfirmation,
			},
			inlineSuggestions: {
				enabled: this.inlineSuggestionsEnabled,
			},
			temperature: this.temperature,
			maxTokens: this.maxTokens,
		};
	}

	async promptForAPIKey(provider: ApiKeyProviderId): Promise<boolean> {
		const current =
			provider === 'openai'
				? await this.getOpenAIKey()
				: provider === 'anthropic'
					? await this.getAnthropicKey()
					: provider === 'xai'
						? await this.getXaiKey()
						: provider === 'google'
							? await this.getGoogleKey()
							: provider === 'openrouter'
								? await this.getOpenrouterKey()
								: await this.getOllamaCloudKey();

		if (current) {
			return true;
		}

		const { label, setter } =
			provider === 'openai'
				? { label: 'OpenAI', setter: this.setOpenAIKey.bind(this) }
				: provider === 'anthropic'
					? { label: 'Anthropic', setter: this.setAnthropicKey.bind(this) }
					: provider === 'xai'
						? { label: 'xAI', setter: this.setXaiKey.bind(this) }
						: provider === 'google'
							? { label: 'Google AI (Gemini)', setter: this.setGoogleKey.bind(this) }
							: provider === 'openrouter'
								? { label: 'OpenRouter', setter: this.setOpenrouterKey.bind(this) }
								: { label: 'Ollama Cloud', setter: this.setOllamaCloudKey.bind(this) };

		const result = await vscode.window.showInputBox({
			title: `Enter your ${label} API key`,
			prompt: 'Stored securely in VS Code Secret Storage. Plain settings are also supported for compatibility.',
			password: true,
			ignoreFocusOut: true,
		});

		if (result) {
			await setter(result);
			return true;
		}
		return false;
	}
}
