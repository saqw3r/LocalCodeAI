import * as vscode from 'vscode';

export class CodeActionProvider implements vscode.CodeActionProvider {
	static readonly providedCodeActionKinds = [
		vscode.CodeActionKind.RefactorRewrite,
		vscode.CodeActionKind.QuickFix,
	];

	provideCodeActions(
		document: vscode.TextDocument,
		range: vscode.Range | vscode.Selection,
		_context: vscode.CodeActionContext,
		_token: vscode.CancellationToken,
	): vscode.ProviderResult<(vscode.CodeAction | vscode.Command)[]> {
		if (range.isEmpty) {
			return undefined;
		}

		const code = document.getText(range);
		if (!code.trim()) {
			return undefined;
		}

		const mk = (title: string, command: string, instruction: string): vscode.CodeAction => {
			const action = new vscode.CodeAction(title, vscode.CodeActionKind.RefactorRewrite);
			action.command = {
				command,
				title,
				arguments: [instruction],
			};
			return action;
		};

		return [
			mk('LocalCodeAI: Explain selection', 'localCodeAI.explainCode', buildExplainPrompt(code)),
			mk(
				'LocalCodeAI: Add documentation',
				'localCodeAI.generateDocs',
				buildDocsPrompt(code, document.languageId),
			),
			mk('LocalCodeAI: Generate tests', 'localCodeAI.generateTests', buildTestsPrompt(code, document.languageId)),
			mk('LocalCodeAI: Find likely bugs', 'localCodeAI.findBugs', buildBugsPrompt(code, document.languageId)),
		];
	}
}

function buildExplainPrompt(code: string): string {
	return `Explain the following code (what it does, important edge cases, and how it fits typical usage).\n\n\`\`\`\n${code}\n\`\`\``;
}

function buildDocsPrompt(code: string, languageId: string): string {
	return `Write concise ${languageId} documentation (doc comments / docstrings as appropriate) for the following code. Only output the documentation comments plus brief notes if needed.\n\n\`\`\`${languageId}\n${code}\n\`\`\``;
}

function buildTestsPrompt(code: string, languageId: string): string {
	return `Propose focused automated tests for the following ${languageId} code. Prefer a mainstream test style for the language. Output test code only.\n\n\`\`\`${languageId}\n${code}\n\`\`\``;
}

function buildBugsPrompt(code: string, languageId: string): string {
	return `Review the following ${languageId} code for likely bugs, security issues, or surprising behavior. List issues with severity and suggested fixes.\n\n\`\`\`${languageId}\n${code}\n\`\`\``;
}
