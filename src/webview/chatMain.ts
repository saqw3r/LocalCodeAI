import { marked } from 'marked';
import DOMPurify from 'dompurify';

declare function acquireVsCodeApi(): {
	postMessage: (msg: unknown) => void;
};

const vscode = acquireVsCodeApi();
const log = document.getElementById('log')!;
const input = document.getElementById('input') as HTMLTextAreaElement;

let assistantDiv: HTMLDivElement | undefined;
let assistantBuffer = '';

function appendUser(text: string): void {
	const wrap = document.createElement('div');
	wrap.className = 'bubble user';
	wrap.textContent = text;
	log.appendChild(wrap);
	log.scrollTop = log.scrollHeight;
}

function startAssistant(): void {
	assistantBuffer = '';
	assistantDiv = document.createElement('div');
	assistantDiv.className = 'bubble assistant';
	log.appendChild(assistantDiv);
	log.scrollTop = log.scrollHeight;
}

function appendAssistantDelta(delta: string): void {
	assistantBuffer += delta;
	if (assistantDiv) {
		assistantDiv.textContent = assistantBuffer;
	}
	log.scrollTop = log.scrollHeight;
}

function finalizeAssistant(full: string): void {
	assistantBuffer = full ?? assistantBuffer;
	if (assistantDiv) {
		const raw = marked.parse(assistantBuffer, { async: false });
		const html = DOMPurify.sanitize(raw);
		assistantDiv.innerHTML = html;
		attachCodeActions(assistantDiv);
	}
	assistantDiv = undefined;
	log.scrollTop = log.scrollHeight;
}

function attachCodeActions(root: HTMLElement): void {
	const blocks = root.querySelectorAll('pre > code');
	blocks.forEach((code) => {
		const pre = code.parentElement as HTMLElement;
		if (pre.dataset.lcai === '1') {
			return;
		}
		pre.dataset.lcai = '1';
		const toolbar = document.createElement('div');
		toolbar.style.display = 'flex';
		toolbar.style.gap = '6px';
		toolbar.style.marginBottom = '6px';

		const copyBtn = document.createElement('button');
		copyBtn.className = 'secondary';
		copyBtn.textContent = 'Copy';
		copyBtn.addEventListener('click', () => {
			const text = code.textContent ?? '';
			void navigator.clipboard.writeText(text);
		});

		const insertBtn = document.createElement('button');
		insertBtn.className = 'secondary';
		insertBtn.textContent = 'Insert';
		insertBtn.addEventListener('click', () => {
			vscode.postMessage({ type: 'insert', code: code.textContent ?? '' });
		});

		const replaceBtn = document.createElement('button');
		replaceBtn.className = 'secondary';
		replaceBtn.textContent = 'Replace';
		replaceBtn.addEventListener('click', () => {
			vscode.postMessage({ type: 'replace', code: code.textContent ?? '' });
		});

		toolbar.appendChild(copyBtn);
		toolbar.appendChild(insertBtn);
		toolbar.appendChild(replaceBtn);
		pre.parentElement?.insertBefore(toolbar, pre);
	});
}

function reset(): void {
	log.innerHTML = '';
	assistantDiv = undefined;
	assistantBuffer = '';
}

function toolLine(text: string): void {
	const el = document.createElement('div');
	el.className = 'bubble tool';
	el.textContent = text;
	log.appendChild(el);
	log.scrollTop = log.scrollHeight;
}

window.addEventListener('message', (event) => {
	const data = event.data;
	if (!data || typeof data !== 'object') {
		return;
	}
	switch (data.type) {
		case 'reset':
			reset();
			break;
		case 'prefill':
			if (typeof data.text === 'string') {
				input.value = data.text;
			}
			break;
		case 'user':
			if (typeof data.text === 'string') {
				appendUser(data.text);
			}
			break;
		case 'assistantStart':
			startAssistant();
			break;
		case 'assistantDelta':
			if (typeof data.text === 'string') {
				appendAssistantDelta(data.text);
			}
			break;
		case 'assistantEnd':
			if (typeof data.text === 'string') {
				finalizeAssistant(data.text);
			} else {
				finalizeAssistant(assistantBuffer);
			}
			break;
		case 'toolStatus':
		case 'toolResult':
			if (typeof data.text === 'string') {
				toolLine(data.text);
			}
			break;
		case 'error':
			if (typeof data.message === 'string') {
				const err = document.createElement('div');
				err.className = 'bubble assistant';
				err.textContent = `Error: ${data.message}`;
				log.appendChild(err);
				log.scrollTop = log.scrollHeight;
			}
			break;
		case 'updateModelInfo':
			if (typeof data.name === 'string' && typeof data.icon === 'string') {
				const nameEl = document.getElementById('model-name');
				const iconEl = document.getElementById('model-icon');
				if (nameEl) { nameEl.textContent = data.name; }
				if (iconEl) { iconEl.textContent = data.icon; }
			}
			break;
		default:
			break;
	}
});

function send(): void {
	let text = input.value.trim();
	if (!text) {
		return;
	}
	if (text.startsWith('/explain')) {
		text = 'Explain the following code clearly, including intent and edge cases.\n\n```\nPLACEHOLDER\n```'.replace(
			'PLACEHOLDER',
			'(paste or select code in the editor — context is attached automatically)',
		);
	}
	input.value = '';
	vscode.postMessage({ type: 'send', text });
}

document.getElementById('send')?.addEventListener('click', send);
document.getElementById('clear')?.addEventListener('click', () => vscode.postMessage({ type: 'clear' }));
document.getElementById('export')?.addEventListener('click', () => vscode.postMessage({ type: 'export' }));

input.addEventListener('keydown', (e) => {
	if (e.key === 'Enter' && !e.shiftKey) {
		e.preventDefault();
		send();
	}
});

document.getElementById('model-selector')?.addEventListener('click', () => vscode.postMessage({ type: 'changeModel' }));

// Signal that the webview is ready to receive messages
vscode.postMessage({ type: 'ready' });
