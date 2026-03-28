import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import * as vscode from 'vscode';

const execFileAsync = promisify(execFile);

export class TerminalExecutor {
	async runInWorkspaceShell(
		command: string,
		options?: { cwd?: string; timeoutMs?: number },
	): Promise<{ stdout: string; stderr: string }> {
		const cwd =
			options?.cwd ??
			vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ??
			process.cwd();
		const shell = process.platform === 'win32' ? process.env.ComSpec || 'cmd.exe' : '/bin/bash';
		const shellArgs =
			process.platform === 'win32' ? ['/d', '/s', '/c', command] : ['-lc', command];

		const result = await execFileAsync(shell, shellArgs, {
			cwd,
			timeout: options?.timeoutMs ?? 120_000,
			windowsHide: true,
			maxBuffer: 8 * 1024 * 1024,
		});
		return { stdout: result.stdout, stderr: result.stderr };
	}

	revealTerminal(command: string, name = 'LocalCodeAI'): void {
		const t = vscode.window.createTerminal({ name });
		t.show();
		t.sendText(command);
	}
}
