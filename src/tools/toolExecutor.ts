import * as vscode from 'vscode';
import { FileEditor } from './fileEditor';
import { TerminalExecutor } from './terminalExecutor';
import { DiagnosticsReader } from './diagnosticsReader';
import { CodeSearch } from './search';
import type { Config } from '../utils/config';

type ToolName =
	| 'read_file'
	| 'write_file'
	| 'edit_file'
	| 'run_terminal'
	| 'search_code'
	| 'get_diagnostics';

export interface ToolInvocation {
	name: ToolName;
	arguments: Record<string, unknown>;
}

export class ToolExecutor {
	constructor(
		private readonly fileEditor: FileEditor,
		private readonly terminal: TerminalExecutor,
		private readonly diagnostics: DiagnosticsReader,
		private readonly search: CodeSearch,
		private readonly getConfig: () => Promise<Config>,
	) {}

	extractInvocations(assistantText: string): ToolInvocation[] {
		const regex = /```tool\s*\n([\s\S]*?)\n```/gi;
		const out: ToolInvocation[] = [];
		let m: RegExpExecArray | null;
		while ((m = regex.exec(assistantText)) !== null) {
			const raw = m[1]?.trim();
			if (!raw) {
				continue;
			}
			try {
				const parsed = JSON.parse(raw) as { name?: string; arguments?: Record<string, unknown> };
				if (!parsed.name || typeof parsed.name !== 'string') {
					continue;
				}
				const name = parsed.name as ToolName;
				if (!this.isToolName(name)) {
					continue;
				}
				out.push({ name, arguments: parsed.arguments ?? {} });
			} catch {
				// ignore malformed blocks
			}
		}
		return out;
	}

	async execute(invocation: ToolInvocation): Promise<string> {
		const cfg = await this.getConfig();
		const needConfirm = cfg.tools.requireConfirmation;
		const describe = `${invocation.name} ${JSON.stringify(invocation.arguments)}`;
		if (needConfirm) {
			const pick = await vscode.window.showInformationMessage(
				`LocalCodeAI tool: ${describe}`,
				{ modal: true },
				'Run',
				'Cancel',
			);
			if (pick !== 'Run') {
				return 'Tool cancelled by user.';
			}
		}

		try {
			switch (invocation.name) {
				case 'read_file': {
					const path = String(invocation.arguments.path ?? '');
					const text = await this.fileEditor.readFile(path);
					return text.slice(0, 120_000);
				}
				case 'write_file': {
					const path = String(invocation.arguments.path ?? '');
					const content = String(invocation.arguments.content ?? '');
					await this.fileEditor.writeFile(path, content);
					return `Wrote ${content.length} characters to ${path}.`;
				}
				case 'edit_file': {
					const path = String(invocation.arguments.path ?? '');
					const oldText = String(invocation.arguments.oldText ?? '');
					const newText = String(invocation.arguments.newText ?? '');
					await this.fileEditor.applySearchReplace(path, oldText, newText);
					return `Applied edit in ${path}.`;
				}
				case 'run_terminal': {
					const command = String(invocation.arguments.command ?? '');
					const cwd = invocation.arguments.cwd ? String(invocation.arguments.cwd) : undefined;
					const { stdout, stderr } = await this.terminal.runInWorkspaceShell(command, { cwd });
					return `stdout:\n${stdout}\nstderr:\n${stderr}`.slice(0, 120_000);
				}
				case 'search_code': {
					const q = String(invocation.arguments.query ?? '');
					const glob = invocation.arguments.glob ? String(invocation.arguments.glob) : '**/*';
					if (!vscode.workspace.workspaceFolders?.length) {
						return 'No workspace folder open.';
					}
					const hits = await this.search.findText(q, glob, 60);
					return hits
						.map((h) => `${h.uri.fsPath}:${h.range.start.line + 1} ${h.preview}`)
						.join('\n')
						.slice(0, 120_000);
				}
				case 'get_diagnostics': {
					const p = invocation.arguments.path ? String(invocation.arguments.path) : undefined;
					const root = vscode.workspace.workspaceFolders?.[0]?.uri;
					if (p && root) {
						const uri = vscode.Uri.joinPath(root, p.replace(/\\/g, '/'));
						return await this.diagnostics.getForUri(uri);
					}
					if (vscode.window.activeTextEditor) {
						return await this.diagnostics.getForUri(vscode.window.activeTextEditor.document.uri);
					}
					return await this.diagnostics.getWorkspaceSummary();
				}
				default:
					return `Unknown tool: ${invocation.name}`;
			}
		} catch (e) {
			const msg = e instanceof Error ? e.message : String(e);
			return `Tool error: ${msg}`;
		}
	}

	private isToolName(s: string): s is ToolName {
		return (
			s === 'read_file' ||
			s === 'write_file' ||
			s === 'edit_file' ||
			s === 'run_terminal' ||
			s === 'search_code' ||
			s === 'get_diagnostics'
		);
	}
}
