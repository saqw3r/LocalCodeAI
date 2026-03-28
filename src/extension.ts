import * as vscode from 'vscode';
import { ConfigManager } from './utils/config';
import { Logger } from './utils/logger';
import { ConversationHistory } from './context/conversationHistory';
import { WorkspaceContext } from './context/workspaceContext';
import { LlmManager } from './llm/llmManager';
import { FileEditor } from './tools/fileEditor';
import { TerminalExecutor } from './tools/terminalExecutor';
import { DiagnosticsReader } from './tools/diagnosticsReader';
import { CodeSearch } from './tools/search';
import { ToolExecutor } from './tools/toolExecutor';
import { ChatViewProvider } from './providers/chatViewProvider';
import { InlineCompletionProvider } from './providers/inlineCompletionProvider';
import { CodeActionProvider } from './providers/codeActionProvider';
import { invalidateOllamaModelCache } from './llm/ollamaModels';

export function activate(context: vscode.ExtensionContext): void {
	const t0 = Date.now();
	Logger.banner('LocalCodeAI activate', [
		`extensionId=${context.extension.id}`,
		`extensionPath=${context.extensionPath}`,
		`vscodeVersion=${vscode.version}`,
		`mainEntry=${context.extension.packageJSON?.main ?? '(unknown)'}`,
		`chatViewId=${ChatViewProvider.viewType} (must equal package contributes.views[].id and use type: webview)`,
	]);
	Logger.diag('activate', { phase: 'start', pid: process.pid });

	const configManager = new ConfigManager(context);
	const history = new ConversationHistory();
	const workspaceContext = new WorkspaceContext();
	const llm = new LlmManager(configManager);

	const fileEditor = new FileEditor();
	const terminalExecutor = new TerminalExecutor();
	const diagnosticsReader = new DiagnosticsReader();
	const codeSearch = new CodeSearch();
	const tools = new ToolExecutor(
		fileEditor,
		terminalExecutor,
		diagnosticsReader,
		codeSearch,
		() => configManager.getAllConfig(),
	);

	const chatProvider = new ChatViewProvider(context, llm, history, workspaceContext, tools, configManager);
	chatProvider.refreshSystemPrompt();

	try {
		const reg = vscode.window.registerWebviewViewProvider(ChatViewProvider.viewType, chatProvider, {
			webviewOptions: { retainContextWhenHidden: true },
		});
		context.subscriptions.push(reg);
		Logger.diag('activate', {
			phase: 'registerWebviewViewProvider',
			viewType: ChatViewProvider.viewType,
			ok: true,
		});
	} catch (e) {
		Logger.error('registerWebviewViewProvider failed', e);
		Logger.banner('Fix checklist: sidebar “no data provider”', [
			'In package.json → contributes.views → your view object must include \"type\": \"webview\".',
			'views[].id must match the string passed to registerWebviewViewProvider (e.g. localCodeAIChatView).',
			'Reload the Extension Development Host after changing contributes.',
		]);
		throw e;
	}

	Logger.diag('activate', { phase: 'complete', ms: Date.now() - t0 });

	const inlineProvider = new InlineCompletionProvider(llm, () => configManager.inlineSuggestionsEnabled);
	context.subscriptions.push(
		vscode.languages.registerInlineCompletionItemProvider({ pattern: '**' }, inlineProvider),
	);

	const codeActionProvider = new CodeActionProvider();
	context.subscriptions.push(
		vscode.languages.registerCodeActionsProvider({ pattern: '**' }, codeActionProvider, {
			providedCodeActionKinds: CodeActionProvider.providedCodeActionKinds,
		}),
	);

	context.subscriptions.push(
		vscode.commands.registerCommand('localCodeAI.openChat', async () => {
			try {
				await vscode.commands.executeCommand('workbench.view.extension.localCodeAI');
			} catch {
				vscode.window.showInformationMessage('Open the LocalCodeAI side bar view to chat.');
			}
		}),
	);

	context.subscriptions.push(
		vscode.commands.registerCommand('localCodeAI.clearConversation', () => {
			history.clear();
			chatProvider.refreshSystemPrompt();
			chatProvider.clearView();
			vscode.commands.executeCommand('localCodeAIChatView.focus').then(undefined, () => undefined);
		}),
	);

	const runPrompt = async (text: string) => {
		await chatProvider.postUserPrompt(text);
	};

	context.subscriptions.push(
		vscode.commands.registerCommand('localCodeAI.explainCode', async (instruction?: string) => {
			await runPrompt(typeof instruction === 'string' ? instruction : buildFallbackExplain());
		}),
	);

	context.subscriptions.push(
		vscode.commands.registerCommand('localCodeAI.generateDocs', async (instruction?: string) => {
			await runPrompt(typeof instruction === 'string' ? instruction : buildFallbackDocs());
		}),
	);

	context.subscriptions.push(
		vscode.commands.registerCommand('localCodeAI.generateTests', async (instruction?: string) => {
			await runPrompt(typeof instruction === 'string' ? instruction : buildFallbackTests());
		}),
	);

	context.subscriptions.push(
		vscode.commands.registerCommand('localCodeAI.findBugs', async (instruction?: string) => {
			await runPrompt(typeof instruction === 'string' ? instruction : buildFallbackBugs());
		}),
	);

	configManager.onDidChangeConfiguration(() => {
		invalidateOllamaModelCache();
		chatProvider.refreshSystemPrompt();
	});
}

function buildFallbackExplain(): string {
	const ed = vscode.window.activeTextEditor;
	const code = ed ? ed.document.getText(ed.selection) : '';
	return code
		? `Explain the following code (what it does, important edge cases).\n\n\`\`\`\n${code}\n\`\`\``
		: 'Explain the current file (attach context manually).';
}

function buildFallbackDocs(): string {
	const ed = vscode.window.activeTextEditor;
	const code = ed ? ed.document.getText(ed.selection) : '';
	const lang = ed?.document.languageId ?? 'text';
	return code
		? `Write concise ${lang} documentation for:\n\n\`\`\`${lang}\n${code}\n\`\`\``
		: 'Generate documentation for the current selection.';
}

function buildFallbackTests(): string {
	const ed = vscode.window.activeTextEditor;
	const code = ed ? ed.document.getText(ed.selection) : '';
	const lang = ed?.document.languageId ?? 'text';
	return code
		? `Generate automated tests for:\n\n\`\`\`${lang}\n${code}\n\`\`\``
		: 'Generate tests for the current selection.';
}

function buildFallbackBugs(): string {
	const ed = vscode.window.activeTextEditor;
	const code = ed ? ed.document.getText(ed.selection) : '';
	const lang = ed?.document.languageId ?? 'text';
	return code
		? `Find likely bugs in:\n\n\`\`\`${lang}\n${code}\n\`\`\``
		: 'Review the current selection for bugs.';
}

export function deactivate(): void {}
