import { Logger } from '../utils/logger';

/** Normalized Ollama host root, e.g. http://localhost:11434 (no trailing slash, no /v1). */
export function normalizeOllamaRoot(baseUrl: string): string {
	return baseUrl.trim().replace(/\/$/, '').replace(/\/v1$/i, '');
}

export interface OllamaListResult {
	names: string[];
	via: 'v1/models' | 'api/tags';
}

let listCache: { root: string; result: OllamaListResult; at: number } | undefined;
const LIST_TTL_MS = 20_000;

/**
 * Lists installed Ollama model names, matching the flow in llm_provider.py (GET …/v1/models, data[].id),
 * with fallback to native GET …/api/tags (models[].name) when the OpenAI-compat route is unavailable.
 */
export async function listOllamaModels(
	root: string,
	options?: { bypassCache?: boolean; signal?: AbortSignal },
): Promise<OllamaListResult> {
	const normalized = normalizeOllamaRoot(root);
	const now = Date.now();
	if (
		!options?.bypassCache &&
		listCache &&
		listCache.root === normalized &&
		now - listCache.at < LIST_TTL_MS
	) {
		return listCache.result;
	}

	const signal = options?.signal;
	const v1Url = `${normalized}/v1/models`;
	const tagsUrl = `${normalized}/api/tags`;

	let v1Status = 0;
	try {
		const v1Res = await fetch(v1Url, { method: 'GET', signal });
		v1Status = v1Res.status;
		if (v1Res.ok) {
			const json = (await v1Res.json()) as { data?: Array<{ id?: string }> };
			const ids =
				json.data
					?.map((d) => (typeof d.id === 'string' ? d.id.trim() : ''))
					.filter((s) => s.length > 0) ?? [];
			if (ids.length > 0) {
				const result: OllamaListResult = { names: [...new Set(ids)].sort(), via: 'v1/models' };
				listCache = { root: normalized, result, at: now };
				Logger.diag('ollama.models', { via: result.via, count: result.names.length });
				return result;
			}
		}
	} catch (e) {
		Logger.warn(`Ollama GET ${v1Url} failed: ${e instanceof Error ? e.message : String(e)}`);
	}

	let tagsStatus = 0;
	try {
		const tagsRes = await fetch(tagsUrl, { method: 'GET', signal });
		tagsStatus = tagsRes.status;
		if (tagsRes.ok) {
			const json = (await tagsRes.json()) as { models?: Array<{ name?: string }> };
			const names =
				json.models
					?.map((m) => (typeof m.name === 'string' ? m.name.trim() : ''))
					.filter((s) => s.length > 0) ?? [];
			if (names.length > 0) {
				const result: OllamaListResult = { names: [...new Set(names)].sort(), via: 'api/tags' };
				listCache = { root: normalized, result, at: now };
				Logger.diag('ollama.models', { via: result.via, count: result.names.length });
				return result;
			}
		}
	} catch (e) {
		Logger.warn(`Ollama GET ${tagsUrl} failed: ${e instanceof Error ? e.message : String(e)}`);
	}

	throw new Error(
		`Failed to connect to Ollama at ${normalized}. ` +
			`Tried GET /v1/models (HTTP ${v1Status || '—'}) and GET /api/tags (HTTP ${tagsStatus || '—'}). ` +
			`Is Ollama running and is **localCodeAI.ollama.url** the host root (e.g. http://localhost:11434)?`,
	);
}

export function assertModelInOllama(model: string, available: string[]): void {
	if (available.includes(model)) {
		return;
	}
	const sample = available.length ? available.join(', ') : '(none reported)';
	throw new Error(
		`Model '${model}' not found in this Ollama instance. Available models: ${sample}. ` +
			`Install with: ollama pull ${model} — or set **localCodeAI.ollama.model** to one of the names above.`,
	);
}

export function invalidateOllamaModelCache(): void {
	listCache = undefined;
}
