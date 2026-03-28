import * as vscode from 'vscode';

const MAX_SNIPPET_LINES = 60;
const MAX_OPEN_FILES = 5;

export class WorkspaceContext {
	async gatherPromptContext(): Promise<string> {
		const parts: string[] = [];
		const editor = vscode.window.activeTextEditor;
		if (editor) {
			const doc = editor.document;
			const sel = editor.selection;
			const selectionText =
				sel && !sel.isEmpty ? doc.getText(sel).slice(0, 12000) : '';
			parts.push(`## Active file\n- Path: ${doc.uri.fsPath}`);
			parts.push(`- Language: ${doc.languageId}`);
			if (selectionText) {
				parts.push('### Selection\n```\n' + selectionText + '\n```');
			}
			const visible = editor.visibleRanges[0];
			if (visible) {
				const start = Math.max(0, visible.start.line - 20);
				const end = Math.min(doc.lineCount, visible.end.line + 20);
				const slice = doc.getText(new vscode.Range(start, 0, end, 0)).slice(0, 16000);
				parts.push(`### Visible region (lines ${start}-${end})\n\`\`\`\n${slice}\n\`\`\``);
			}
		}

		const open = vscode.workspace.textDocuments.filter((d) => !d.isClosed && !d.isUntitled);
		let count = 0;
		for (const d of open) {
			if (count >= MAX_OPEN_FILES) {
				break;
			}
			if (editor && d.uri.toString() === editor.document.uri.toString()) {
				continue;
			}
			const lines = Math.min(d.lineCount, MAX_SNIPPET_LINES);
			const text = d.getText(new vscode.Range(0, 0, lines, 0));
			parts.push(`## Open: ${d.uri.fsPath}\n\`\`\`\n${text}\n\`\`\``);
			count++;
		}

		const folder = vscode.workspace.workspaceFolders?.[0];
		if (folder) {
			parts.push(`## Workspace root\n${folder.uri.fsPath}`);
		}

		return parts.join('\n\n');
	}

	async documentSymbolsSummary(uri: vscode.Uri): Promise<string> {
		try {
			const syms = await vscode.commands.executeCommand<vscode.DocumentSymbol[]>(
				'vscode.executeDocumentSymbolProvider',
				uri,
			);
			if (!syms?.length) {
				return '';
			}
			const lines = this.flattenSymbols(syms).slice(0, 40);
			return '## Symbols\n' + lines.map((l) => `- ${l}`).join('\n');
		} catch {
			return '';
		}
	}

	private flattenSymbols(symbols: vscode.DocumentSymbol[], prefix = ''): string[] {
		const out: string[] = [];
		for (const s of symbols) {
			out.push(`${prefix}${s.name} (${vscode.SymbolKind[s.kind]})`);
			if (s.children?.length) {
				out.push(...this.flattenSymbols(s.children, `${prefix}  `));
			}
		}
		return out;
	}
}
