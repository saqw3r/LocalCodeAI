import * as vscode from 'vscode';

export class Logger {
	private static channel: vscode.OutputChannel | undefined;

	/** Short-lived diagnostics you can paste when something fails (Output → LocalCodeAI). */
	static diag(scope: string, fields: Record<string, string | number | boolean | undefined | null>): void {
		const body = Object.entries(fields)
			.filter(([, v]) => v !== undefined && v !== null && v !== '')
			.map(([k, v]) => `${k}=${v}`)
			.join(' ');
		this.log(`[diag:${scope}] ${body}`);
	}

	static banner(title: string, lines: string[]): void {
		const ch = this.ensureChannel();
		const rule = '─'.repeat(42);
		ch.appendLine(`${rule} ${title} ${rule}`);
		for (const line of lines) {
			ch.appendLine(`  ${line}`);
		}
		ch.appendLine('─'.repeat(88));
	}

	static log(message: string): void {
		this.ensureChannel().appendLine(`[info] ${new Date().toISOString()} ${message}`);
	}

	static warn(message: string): void {
		this.ensureChannel().appendLine(`[warn] ${new Date().toISOString()} ${message}`);
	}

	static error(message: string, err?: unknown): void {
		const detail = err instanceof Error ? err.stack ?? err.message : err !== undefined ? String(err) : '';
		this.ensureChannel().appendLine(`[error] ${new Date().toISOString()} ${message}${detail ? ` ${detail}` : ''}`);
	}

	static show(): void {
		this.ensureChannel().show(true);
	}

	private static ensureChannel(): vscode.OutputChannel {
		if (!this.channel) {
			this.channel = vscode.window.createOutputChannel('LocalCodeAI');
		}
		return this.channel;
	}
}
