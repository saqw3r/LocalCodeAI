import * as vscode from 'vscode';

export class DiagnosticsReader {
	async getForUri(uri: vscode.Uri): Promise<string> {
		const diags = vscode.languages.getDiagnostics(uri);
		if (!diags.length) {
			return 'No diagnostics for this file.';
		}
		return diags
			.slice(0, 80)
			.map(
				(d) =>
					`- [${d.severity === vscode.DiagnosticSeverity.Error ? 'error' : 'warn'}] ` +
					`(L${d.range.start.line + 1}) ${d.message}`,
			)
			.join('\n');
	}

	async getWorkspaceSummary(): Promise<string> {
		const uris = await vscode.workspace.findFiles('**/*', '**/node_modules/**', 200);
		const lines: string[] = [];
		for (const uri of uris) {
			const diags = vscode.languages.getDiagnostics(uri);
			const errors = diags.filter((d) => d.severity === vscode.DiagnosticSeverity.Error);
			const warns = diags.filter((d) => d.severity === vscode.DiagnosticSeverity.Warning);
			if (errors.length || warns.length) {
				lines.push(`${uri.fsPath}: ${errors.length} errors, ${warns.length} warnings`);
			}
			if (lines.length >= 40) {
				break;
			}
		}
		return lines.length ? lines.join('\n') : 'No problems reported in sampled files.';
	}
}
