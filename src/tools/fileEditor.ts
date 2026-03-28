import * as vscode from 'vscode';
import * as path from 'node:path';

export class FileEditor {
	async readFile(relativeOrAbsolute: string): Promise<string> {
		const uri = await this.resolveUri(relativeOrAbsolute);
		const bytes = await vscode.workspace.fs.readFile(uri);
		return Buffer.from(bytes).toString('utf8');
	}

	async writeFile(relativeOrAbsolute: string, content: string): Promise<void> {
		const uri = await this.resolveUri(relativeOrAbsolute);
		await vscode.workspace.fs.writeFile(uri, Buffer.from(content, 'utf8'));
	}

	async applySearchReplace(relativeOrAbsolute: string, oldText: string, newText: string): Promise<void> {
		if (!oldText) {
			throw new Error('edit_file requires non-empty oldText to locate the replace target.');
		}
		const uri = await this.resolveUri(relativeOrAbsolute);
		const doc = await vscode.workspace.openTextDocument(uri);
		const full = doc.getText();
		const idx = full.indexOf(oldText);
		if (idx < 0) {
			throw new Error('oldText was not found in the file.');
		}
		const start = doc.positionAt(idx);
		const end = doc.positionAt(idx + oldText.length);
		const edit = new vscode.WorkspaceEdit();
		edit.replace(uri, new vscode.Range(start, end), newText);
		const ok = await vscode.workspace.applyEdit(edit);
		if (!ok) {
			throw new Error('applyEdit failed.');
		}
	}

	private async resolveUri(input: string): Promise<vscode.Uri> {
		const trimmed = input.trim();
		if (path.isAbsolute(trimmed)) {
			return vscode.Uri.file(trimmed);
		}
		const root = vscode.workspace.workspaceFolders?.[0]?.uri;
		if (!root) {
			throw new Error('No workspace folder; use an absolute file path.');
		}
		return vscode.Uri.joinPath(root, trimmed.replace(/\\/g, '/'));
	}
}
