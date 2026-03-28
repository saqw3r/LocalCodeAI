import * as vscode from 'vscode';
import { LlmManager } from '../llm/llmManager';
import { ConversationHistory } from '../context/conversationHistory';
import { WorkspaceContext } from '../context/workspaceContext';
import { ToolExecutor } from '../tools/toolExecutor';
import { ConfigManager } from '../utils/config';
import { Logger } from '../utils/logger';
import { listOllamaModels } from '../llm/ollamaModels';
import type { ChatMessage } from '../llm/types';

function buildSystemPrompt(toolsEnabled: boolean): string {
	const base =
		'You are LocalCodeAI, a coding assistant running inside VS Code. Be concise, accurate, and format answers in GitHub-flavored markdown.';
	if (!toolsEnabled) {
		return base;
	}
	return (
		base +
		`

When you need to read or change the workspace, emit one or more fenced blocks using the code fence label **tool** whose body is a single JSON object:
\`\`\`tool
{"name":"read_file","arguments":{"path":"src/example.ts"}}
\`\`\`

Supported tools (name + arguments):
- read_file: { "path": string }
- write_file: { "path": string, "content": string }
- edit_file: { "path": string, "oldText": string, "newText": string } (first match)
- run_terminal: { "command": string, "cwd"?: string }
- search_code: { "query": string, "glob"?: string }
- get_diagnostics: { "path"?: string }

The user must approve each tool invocation. Prefer small, safe steps.`
	);
}

export class ChatViewProvider implements vscode.WebviewViewProvider {
	public static readonly viewType = 'localCodeAIChatView';

	private view?: vscode.WebviewView;

	constructor(
		private readonly context: vscode.ExtensionContext,
		private readonly llm: LlmManager,
		private readonly history: ConversationHistory,
		private readonly workspaceContext: WorkspaceContext,
		private readonly tools: ToolExecutor,
		private readonly configManager: ConfigManager,
	) {
		this.configManager.onDidChangeConfiguration(() => {
			this.sendModelInfo();
		});
	}

	refreshSystemPrompt(): void {
		const toolsEnabled = this.configManager.toolsEnabled;
		this.history.setSystemPrompt(buildSystemPrompt(toolsEnabled));
	}

	clearView(): void {
		this.view?.webview.postMessage({ type: 'reset' });
	}

	private async sendModelInfo(): Promise<void> {
		if (!this.view) {
			return;
		}
		const cfg = await this.configManager.getAllConfig();
		let modelName = 'Unknown';
		let icon = '🧠';
		
		switch (cfg.model) {
			case 'ollama': modelName = `Ollama (${cfg.ollama.model})`; icon = '🦙'; break;
			case 'openai': modelName = `OpenAI (${cfg.openai.model})`; icon = '🟢'; break;
			case 'anthropic': modelName = `Anthropic (${cfg.anthropic.model})`; icon = '🟠'; break;
			case 'xai': modelName = `xAI (${cfg.xai.model})`; icon = '✖️'; break;
			case 'google': modelName = `Google (${cfg.google.model})`; icon = '🔵'; break;
			case 'openrouter': modelName = `OpenRouter (${cfg.openrouter.model})`; icon = '🌐'; break;
			case 'ollama-cloud': modelName = `Ollama Cloud (${cfg['ollama-cloud'].model})`; icon = '☁️'; break;
			case 'copilot': modelName = `Copilot (${cfg.copilot.family || cfg.copilot.vendor})`; icon = '🤖'; break;
		}

		this.view.webview.postMessage({
			type: 'updateModelInfo',
			provider: cfg.model,
			name: modelName,
			icon,
		});
	}

	async postUserPrompt(text: string): Promise<void> {
		try {
			await vscode.commands.executeCommand('workbench.view.extension.localCodeAI');
		} catch {
			// view container id may vary; ignore
		}
		this.view?.webview.postMessage({ type: 'prefill', text });
		await this.handleUserMessage(text);
	}

	resolveWebviewView(
		webviewView: vscode.WebviewView,
		context: vscode.WebviewViewResolveContext,
		_token: vscode.CancellationToken,
	): void {
		Logger.diag('ChatView.resolveWebviewView', {
			viewType: ChatViewProvider.viewType,
			state: String(context.state),
		});
		this.view = webviewView;
		webviewView.webview.options = {
			enableScripts: true,
			localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'dist')],
		};
		webviewView.webview.html = this.getHtml(webviewView.webview);
		Logger.log('Chat webview HTML assigned (scripts from dist/chatMain.js).');

		this.sendModelInfo();

		webviewView.webview.onDidReceiveMessage(async (msg) => {
			try {
				if (msg?.type === 'send' && typeof msg.text === 'string') {
					await this.handleUserMessage(msg.text);
				} else if (msg?.type === 'clear') {
					this.history.clear();
					this.refreshSystemPrompt();
					this.view?.webview.postMessage({ type: 'reset' });
				} else if (msg?.type === 'export') {
					const doc = await vscode.workspace.openTextDocument({
						content: this.history.exportJson(),
						language: 'json',
					});
					await vscode.window.showTextDocument(doc, { preview: true });
				} else if (msg?.type === 'insert' && typeof msg.code === 'string') {
					const editor = vscode.window.activeTextEditor;
					if (!editor) {
						vscode.window.showWarningMessage('No active editor.');
						return;
					}
					await editor.edit((eb) => eb.insert(editor.selection.active, msg.code));
				} else if (msg?.type === 'replace' && typeof msg.code === 'string') {
					const editor = vscode.window.activeTextEditor;
					if (!editor) {
						vscode.window.showWarningMessage('No active editor.');
						return;
					}
					await editor.edit((eb) => {
						if (editor.selection.isEmpty) {
							return;
						}
						eb.replace(editor.selection, msg.code);
					});
				} else if (msg?.type === 'changeModel') {
					await this.handleChangeModel();
				} else if (msg?.type === 'ready') {
					this.sendModelInfo();
				}
			} catch (e) {
				Logger.error('Chat webview message failed', e);
				this.view?.webview.postMessage({
					type: 'error',
					message: e instanceof Error ? e.message : String(e),
				});
			}
		});
	}

	private async handleChangeModel(): Promise<void> {
		const providers = [
			{ label: '$(server) Ollama Local', value: 'ollama' },
			{ label: '$(cloud) Ollama Cloud', value: 'ollama-cloud' },
			{ label: '$(globe) OpenAI', value: 'openai' },
			{ label: '$(globe) Anthropic', value: 'anthropic' },
			{ label: '$(globe) Google Gemini', value: 'google' },
			{ label: '$(globe) xAI', value: 'xai' },
			{ label: '$(globe) OpenRouter', value: 'openrouter' },
			{ label: '$(hubot) GitHub Copilot', value: 'copilot' }
		];

		const providerSelection = await vscode.window.showQuickPick(providers, {
			placeHolder: 'Select LLM Provider'
		});

		if (!providerSelection) { return; }

		const provider = providerSelection.value;
		let modelSelection: string | undefined;

		const config = vscode.workspace.getConfiguration('localCodeAI');
		await config.update('model', provider, vscode.ConfigurationTarget.Global);

		if (provider === 'ollama') {
			try {
				const currentUrl = await this.configManager.ollamaUrl;
				const models = await listOllamaModels(currentUrl);
				if (models.names.length > 0) {
					modelSelection = await vscode.window.showQuickPick(models.names, {
						placeHolder: 'Select Ollama Model'
					});
					if (modelSelection) {
						await config.update('ollama.model', modelSelection, vscode.ConfigurationTarget.Global);
					}
				} else {
					vscode.window.showInformationMessage('No local Ollama models found.');
				}
			} catch (e) {
				vscode.window.showErrorMessage('Failed to list Ollama models. Is Ollama running?');
			}
		} else {
			const needsKey = provider === 'openai' ? 'openai'
				: provider === 'anthropic' ? 'anthropic'
				: provider === 'xai' ? 'xai'
				: provider === 'google' ? 'google'
				: provider === 'openrouter' ? 'openrouter'
				: provider === 'ollama-cloud' ? 'ollama-cloud' : null;

			if (needsKey) {
				const ok = await this.configManager.promptForAPIKey(needsKey as any);
				if (ok) {
					modelSelection = await vscode.window.showInputBox({
						prompt: `Enter ${providerSelection.label} model name`,
						value: (await this.configManager.getAllConfig() as any)[needsKey]?.model as string
					});
					if (modelSelection) {
						await config.update(`${provider}.model`, modelSelection, vscode.ConfigurationTarget.Global);
					}
				}
			} else if (provider === 'copilot') {
				// No need to configure models manually for now, just switch provider.
			}
		}
	}

	private async handleUserMessage(userText: string): Promise<void> {
		const cfg = await this.configManager.getAllConfig();

		const needsKey =
			cfg.model === 'openai'
				? 'openai'
				: cfg.model === 'anthropic'
					? 'anthropic'
					: cfg.model === 'xai'
						? 'xai'
						: cfg.model === 'google'
							? 'google'
							: cfg.model === 'openrouter'
								? 'openrouter'
								: null;

		if (needsKey) {
			const ok = await this.configManager.promptForAPIKey(needsKey);
			if (!ok) {
				this.view?.webview.postMessage({
					type: 'error',
					message: `${needsKey} API key required.`,
				});
				return;
			}
		}

		this.refreshSystemPrompt();

		const ctx = await this.workspaceContext.gatherPromptContext();
		const symbols =
			vscode.window.activeTextEditor &&
			(await this.workspaceContext.documentSymbolsSummary(
				vscode.window.activeTextEditor.document.uri,
			));
		const augmented =
			(userText.trim() ? userText : '') +
			(ctx ? `\n\n---\n### Workspace context (auto-attached)\n${ctx}` : '') +
			(symbols ? `\n${symbols}` : '');

		this.history.append({ role: 'user', content: augmented });
		this.view?.webview.postMessage({ type: 'user', text: userText });

		this.view?.webview.postMessage({ type: 'assistantStart' });

		let full = '';
		const ac = new AbortController();
		const messages: ChatMessage[] = this.history.getAll();

		try {
			full = await this.llm.completeChat(messages, {
				signal: ac.signal,
				onToken: (delta) => {
					this.view?.webview.postMessage({ type: 'assistantDelta', text: delta });
				},
			});
		} catch (e) {
			const message = e instanceof Error ? e.message : String(e);
			Logger.error('LLM chat failed', e);
			this.view?.webview.postMessage({ type: 'error', message });
			this.view?.webview.postMessage({ type: 'assistantEnd' });
			return;
		}

		this.history.append({ role: 'assistant', content: full });
		this.view?.webview.postMessage({ type: 'assistantEnd', text: full });

		if (cfg.tools.enabled) {
			const invocations = this.tools.extractInvocations(full);
			for (const inv of invocations) {
				this.view?.webview.postMessage({
					type: 'toolStatus',
					text: `Running tool ${inv.name}…`,
				});
				const result = await this.tools.execute(inv);
				this.history.append({
					role: 'user',
					content: `Tool ${inv.name} result:\n${result}`,
				});
				this.view?.webview.postMessage({
					type: 'toolResult',
					name: inv.name,
					text: result,
				});

				this.view?.webview.postMessage({ type: 'assistantStart' });
				const followUp = await this.llm.completeChat(this.history.getAll(), {
					onToken: (delta) => {
						this.view?.webview.postMessage({ type: 'assistantDelta', text: delta });
					},
				});
				this.history.append({ role: 'assistant', content: followUp });
				this.view?.webview.postMessage({ type: 'assistantEnd', text: followUp });
			}
		}
	}

	private getHtml(webview: vscode.Webview): string {
		const scriptUri = webview.asWebviewUri(
			vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'chatMain.js'),
		);
		const nonce = String(Date.now());

		return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} vscode-file: https: 'unsafe-inline'; script-src 'nonce-${nonce}' ${webview.cspSource} vscode-file: https:; img-src ${webview.cspSource} data: https: vscode-file:;">
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>LocalCodeAI</title>
<style>
  body { font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); color: var(--vscode-foreground); margin: 0; padding: 8px; display: flex; flex-direction: column; height: 100vh; box-sizing: border-box; }
  #log { flex: 1; overflow: auto; padding-bottom: 8px; gap: 12px; display: flex; flex-direction: column; }
  .bubble { padding: 10px 12px; border-radius: 8px; max-width: 100%; box-sizing: border-box; }
  .user { align-self: flex-end; background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border); }
  .assistant { align-self: stretch; background: var(--vscode-sideBar-background); border: 1px solid var(--vscode-sideBar-border); }
  .tool { font-size: 0.9em; opacity: 0.9; white-space: pre-wrap; }
  #composer { display: flex; gap: 8px; align-items: flex-end; }
  #input { flex: 1; min-height: 64px; resize: vertical; font-family: inherit; padding: 8px; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border); border-radius: 6px; }
  button { cursor: pointer; border-radius: 6px; border: 1px solid var(--vscode-button-border, transparent); background: var(--vscode-button-background); color: var(--vscode-button-foreground); padding: 6px 10px; }
  button.secondary { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
  pre { overflow-x: auto; padding: 8px; border-radius: 6px; background: var(--vscode-textCodeBlock-background); }
  code { font-family: var(--vscode-editor-font-family); }
  #model-selector { cursor: pointer; display: flex; align-items: center; gap: 8px; font-weight: bold; font-size: 0.9em; padding-bottom: 8px; border-bottom: 1px solid var(--vscode-panel-border); margin-bottom: 8px; opacity: 0.8; transition: opacity 0.2s; }
  #model-selector:hover { opacity: 1; }
</style>
</head>
<body>
  <div id="model-selector">
    <span id="model-icon">🧠</span>
    <span id="model-name">Loading Provider...</span>
  </div>
  <div id="log"></div>
  <div id="composer">
    <textarea id="input" placeholder="Message (Shift+Enter for newline). /explain pastes context."></textarea>
    <div style="display:flex;flex-direction:column;gap:6px;">
      <button id="send">Send</button>
      <button class="secondary" id="clear">Clear</button>
      <button class="secondary" id="export">Export</button>
    </div>
  </div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
	}
}
