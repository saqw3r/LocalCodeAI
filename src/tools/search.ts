import * as vscode from 'vscode';

export interface CodeSearchHit {
	uri: vscode.Uri;
	range: vscode.Range;
	preview: string;
}

export class CodeSearch {
	async findText(
		query: string,
		includeGlob = '**/*',
		maxResults = 80,
		token?: vscode.CancellationToken,
	): Promise<CodeSearchHit[]> {
		const folder = vscode.workspace.workspaceFolders?.[0];
		if (!folder || !query) {
			return [];
		}

		const hits: CodeSearchHit[] = [];
		const files = await vscode.workspace.findFiles(
			new vscode.RelativePattern(folder, includeGlob),
			'**/node_modules/**',
			300,
			token,
		);

		for (const uri of files) {
			if (token?.isCancellationRequested || hits.length >= maxResults) {
				break;
			}
			let doc: vscode.TextDocument;
			try {
				doc = await vscode.workspace.openTextDocument(uri);
			} catch {
				continue;
			}
			const text = doc.getText();
			let idx = 0;
			while (idx < text.length && hits.length < maxResults) {
				const found = text.indexOf(query, idx);
				if (found < 0) {
					break;
				}
				const pos = doc.positionAt(found);
				const line = doc.lineAt(pos.line);
				hits.push({
					uri,
					range: new vscode.Range(pos.line, 0, pos.line, Math.max(0, line.text.length)),
					preview: line.text.trim().slice(0, 240),
				});
				idx = found + query.length;
			}
		}

		return hits;
	}
}
