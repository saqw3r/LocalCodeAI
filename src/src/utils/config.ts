import * as vscode from 'vscode';

export type ModelProvider = 'ollama' | 'openai' | 'anthropic';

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
  tools: {
    enabled: boolean;
    requireConfirmation: boolean;
  };
  inlineSuggestions: {
    enabled: boolean;
  };
}

export class ConfigManager {
  private static readonly SECRET_KEYS = {
    openai: 'codingAssistant.openai.apiKey',
    anthropic: 'codingAssistant.anthropic.apiKey',
  };

  private context: vscode.ExtensionContext;
  private config: vscode.WorkspaceConfiguration;
  private onDidChangeConfigurationEmitter = new vscode.EventEmitter<void>();

  constructor(context: vscode.ExtensionContext) {
    this.context = context;
    this.config = vscode.workspace.getConfiguration('codingAssistant');
    
    // Listen for configuration changes
    vscode.workspace.onDidChangeConfiguration(event => {
      if (event.affectsConfiguration('codingAssistant')) {
        this.config = vscode.workspace.getConfiguration('codingAssistant');
        this.onDidChangeConfigurationEmitter.fire();
      }
    });
  }

  get onDidChangeConfiguration(): vscode.Event<void> {
    return this.onDidChangeConfigurationEmitter.event;
  }

  // Synchronous getters for non-secret settings
  get model(): ModelProvider {
    return this.config.get<ModelProvider>('model', 'ollama');
  }

  get ollamaUrl(): string {
    return this.config.get<string>('ollama.url', 'http://localhost:11434');
  }

  get ollamaModel(): string {
    return this.config.get<string>('ollama.model', 'codellama');
  }

  get openaiModel(): string {
    return this.config.get<string>('openai.model', 'gpt-4');
  }

  get anthropicModel(): string {
    return this.config.get<string>('anthropic.model', 'claude-3-opus-20240229');
  }

  get toolsEnabled(): boolean {
    return this.config.get<boolean>('tools.enabled', true);
  }

  get toolsRequireConfirmation(): boolean {
    return this.config.get<boolean>('tools.requireConfirmation', true);
  }

  get inlineSuggestionsEnabled(): boolean {
    return this.config.get<boolean>('inlineSuggestions.enabled', true);
  }

  // Async methods for API keys (stored in secret storage)
  async getOpenAIKey(): Promise<string | undefined> {
    return await this.context.secrets.get(ConfigManager.SECRET_KEYS.openai);
  }

  async setOpenAIKey(key: string): Promise<void> {
    await this.context.secrets.store(ConfigManager.SECRET_KEYS.openai, key);
  }

  async getAnthropicKey(): Promise<string | undefined> {
    return await this.context.secrets.get(ConfigManager.SECRET_KEYS.anthropic);
  }

  async setAnthropicKey(key: string): Promise<void> {
    await this.context.secrets.store(ConfigManager.SECRET_KEYS.anthropic, key);
  }

  // Convenience method to get all config (including API keys)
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
      tools: {
        enabled: this.toolsEnabled,
        requireConfirmation: this.toolsRequireConfirmation,
      },
      inlineSuggestions: {
        enabled: this.inlineSuggestionsEnabled,
      },
    };
  }

  // Method to prompt user for API key if not set
  async promptForAPIKey(provider: 'openai' | 'anthropic'): Promise<boolean> {
    let currentKey: string | undefined;
    let setter: (key: string) => Promise<void>;

    if (provider === 'openai') {
      currentKey = await this.getOpenAIKey();
      setter = this.setOpenAIKey.bind(this);
    } else {
      currentKey = await this.getAnthropicKey();
      setter = this.setAnthropicKey.bind(this);
    }

    if (currentKey) {
      return true; // Already set
    }

    const result = await vscode.window.showInputBox({
      title: `Enter your ${provider.charAt(0).toUpperCase() + provider.slice(1)} API Key`,
      prompt: 'Your API key will be stored securely',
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