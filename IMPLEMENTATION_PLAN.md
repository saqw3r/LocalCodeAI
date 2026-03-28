# LocalCodeAI

Plan for Building a VS Code AI Coding Assistant Extension with Local LLM Support
1. Overview
This extension aims to provide a Copilot-like experience within VS Code, leveraging local large language models via Ollama as the default backend, with the ability to switch to commercial APIs (OpenAI, Anthropic, etc.) when explicitly requested. It will feature a chat interface, inline code suggestions, code actions, and agentic capabilities such as file editing, terminal commands, and diagnostics integration—mirroring the tooling found in Cursor, Gemini in AntiGravity, and Claude Code.

2. Core Requirements
Local-first: Use Ollama for inference, ensuring privacy and offline capability.

Optional hosted APIs: Provide a settings toggle to use OpenAI, Anthropic, **xAI (Grok)**, **Google Gemini**, **OpenRouter** (many models behind one key), or **GitHub Copilot** via VS Code’s Language Model API when better models or routing are needed.

Rich VS Code integration: Utilize VS Code’s APIs for:

Text editor interactions (insertions, replacements, selections)

Terminal access

Diagnostics (problems panel)

File system operations

Workspace management

Conversational UI: A dedicated side panel with chat history, markdown rendering, code blocks with copy/insert/apply actions.

Agentic tools: Allow the model to execute commands, edit files, run tests, etc., with user confirmation.

Inline suggestions: Real-time completions as you type (similar to Copilot).

Code actions: Right-click menu options for refactoring, explaining, documenting, etc.

Customizability: Configurable model parameters (temperature, context length), API endpoints, and tool permissions.

3. High-Level Architecture

3.1 Extension Structure (TypeScript)

extension/
├── src/
│   ├── extension.ts                 # Activation entry point
│   ├── providers/
│   │   ├── chatViewProvider.ts      # Webview for chat UI
│   │   ├── inlineCompletionProvider.ts # Inline suggestions (vscode.InlineCompletionItemProvider)
│   │   └── codeActionProvider.ts    # Code actions
│   ├── llm/
│   │   ├── llmManager.ts            # Abstraction over backends (Ollama, OpenAI-compatible, Gemini, Copilot LM API, etc.)
│   │   ├── ollamaClient.ts
│   │   ├── ollamaModels.ts          # GET /v1/models (OpenAI-compat) + /api/tags fallback; validates model before chat
│   │   ├── openAIClient.ts          # OpenAI + any OpenAI-compatible HTTP API (xAI, OpenRouter, …)
│   │   ├── anthropicClient.ts
│   │   ├── geminiClient.ts          # Google Generative AI (Gemini)
│   │   └── copilotClient.ts         # vscode.lm (GitHub Copilot chat models when available)
│   ├── tools/
│   │   ├── toolExecutor.ts          # Executes tools based on model responses
│   │   ├── fileEditor.ts            # Read/write files, apply diffs
│   │   ├── terminalExecutor.ts      # Run commands in terminal
│   │   ├── diagnosticsReader.ts     # Get problems from workspace
│   │   └── search.ts                # Code search (ripgrep or VS Code find)
│   ├── context/
│   │   ├── workspaceContext.ts      # Gathers relevant context (open files, selection, symbols)
│   │   └── conversationHistory.ts   # Manages chat history
│   └── utils/
│       ├── config.ts                # Settings management
│       └── logger.ts                # Logging
├── media/                           # Webview assets (CSS, JS, icons)
├── package.json
├── tsconfig.json
└── README.md

3.2 Key Components
3.2.1 LLM Manager (llmManager.ts)

Responsible for routing requests to the active backend.

Implements a common interface: sendMessage(messages: Message[], tools?: Tool[]) -> Promise<Response>.

Supports:

Ollama: Uses @ollama/api or REST calls to local server (default http://localhost:11434). Handles streaming for chat.

OpenAI: Uses OpenAI SDK with user-provided API key.

Anthropic: Uses Anthropic SDK.

**xAI:** OpenAI-compatible Chat Completions at `https://api.x.ai/v1` (same request shape as OpenAI); API key via settings or Secret Storage.

**Google (Gemini):** Uses the `@google/generative-ai` SDK with a user API key; model id configurable (e.g., `gemini-2.0-flash`).

**OpenRouter:** OpenAI-compatible base URL `https://openrouter.ai/api/v1` with `HTTP-Referer` and `X-Title` headers as per OpenRouter docs; one key can route to many provider models (slugs like `openai/gpt-4o`).

**GitHub Copilot:** Does not use a LocalCodeAI API key. Uses `vscode.lm.selectChatModels` with configurable vendor/family/id/version; requires the GitHub Copilot extension, sign-in, and editor support. Requests include a short **justification** string as required by the Language Model API.

Allows dynamic switching via `localCodeAI.model` and related settings.

3.2.2 Chat View Provider (chatViewProvider.ts)

Creates a webview panel (or tree view) for chat interaction.

Uses WebviewView for a sidebar view.

Communicates with extension host via postMessage.

Renders Markdown with syntax highlighting (using highlight.js or VS Code’s built-in).

Buttons for each code block: Insert at Cursor, Replace Selection, Copy, Apply Diff.

Supports streaming responses from LLM (chunk by chunk).

Keeps conversation history and allows clearing/exporting.

3.2.3 Inline Completion Provider (inlineCompletionProvider.ts)

Implements vscode.InlineCompletionItemProvider.

Triggers on typing (debounced) and requests completions from LLM with context (current file, cursor position, surrounding lines).

Uses a lightweight prompt to generate single-line or multi-line suggestions.

Displays suggestions as ghost text (like Copilot).

3.2.4 Code Action Provider (codeActionProvider.ts)

Provides quick fixes/refactors via vscode.CodeActionProvider.

Actions: Explain code, Generate documentation, Write tests, Find bugs, etc.

When selected, sends selected code and prompt to LLM and shows result in chat or as a diff.

3.2.5 Tool Executor (toolExecutor.ts)

Parses model responses for tool calls (e.g., <tool>edit_file</tool> or structured JSON).

Implements a set of tools:

read_file: Read content of a file.

write_file: Write new content to a file (with user confirmation).

edit_file: Apply a patch (using unified diff or search/replace).

run_terminal: Execute a shell command in VS Code terminal.

search_code: Use vscode.workspace.findFiles or ripgrep to find symbols/definitions.

get_diagnostics: Retrieve problems for current file or workspace.

All tool executions require user confirmation (via quick pick or inline buttons) to prevent unwanted actions.

3.2.6 Workspace Context (workspaceContext.ts)

Gathers context to include in prompts:

Open editors and their visible ranges.

Current selection.

Symbols in current file (using VS Code’s document symbols).

Relevant files based on user activity or references.

Optionally, the entire workspace structure (for global tasks).

3.2.7 Configuration (config.ts / package.json)

Settings are contributed under **`localCodeAI.*`** (not `codingAssistant.*`). Highlights:

- **localCodeAI.model:** `"ollama" | "openai" | "anthropic" | "xai" | "google" | "openrouter" | "copilot"`
- **localCodeAI.ollama.*** — url, model
- **localCodeAI.openai.*** — apiKey (settings or Secret Storage), model
- **localCodeAI.anthropic.*** — apiKey, model
- **localCodeAI.xai.*** — apiKey, baseUrl (default `https://api.x.ai/v1`), model
- **localCodeAI.google.*** — apiKey, model (Gemini id)
- **localCodeAI.openrouter.*** — apiKey, baseUrl, model slug, httpReferer, xTitle
- **localCodeAI.copilot.*** — vendor (default `copilot`), optional family / id / version for `vscode.lm` selection
- **localCodeAI.tools.*** — enabled, requireConfirmation
- **localCodeAI.inlineSuggestions.enabled**
- **localCodeAI.temperature**, **localCodeAI.maxTokens**

4. Development Steps
Phase 1: Foundation & Basic Chat
Setup Extension Project

Use yo code to scaffold a TypeScript extension.

Configure package.json with activation events (onView:..., onLanguage).

Set up build scripts (webpack for webview assets).

Implement Ollama Client

Create ollamaClient.ts that sends POST requests to /api/chat with streaming.

Handle chunked responses and parse them into a unified format.

Test with a local Ollama model.

Build Chat Webview

Create chatViewProvider that registers a WebviewView.

Implement basic HTML/CSS for chat interface (input box, message list).

Add message sending logic: user input -> LLM manager -> response displayed.

Add Markdown Rendering

Use marked + highlight.js or VS Code’s MarkdownString to render messages.

Add copy/insert buttons to code blocks (via DOM manipulation or custom webview messaging).

Configuration & Switching

Add settings for model selection and API keys.

Make LLM manager pick the right client based on settings.

Phase 2: Inline Suggestions & Code Actions
Inline Completion Provider

Implement vscode.InlineCompletionItemProvider.

On typing, gather context (current line, preceding lines, selection).

Send prompt to LLM (e.g., "Complete the following code: ...").

Render suggestion as ghost text.

Code Actions

Implement vscode.CodeActionProvider for specific commands.

Register commands like codingAssistant.explainCode, codingAssistant.generateTest.

When triggered, send selected code with appropriate prompt and display result in chat or as diff.

Phase 3: Agentic Tools (Cursor/Claude-like)
Define Tool Calling Format

Choose a schema for tool calls (e.g., XML-like tags or JSON function calling).

For Ollama, use a prompt that instructs the model to output structured tool calls. For OpenAI/Anthropic, use their native function calling.

Implement Tool Executor

Create toolExecutor.ts that parses model output and executes corresponding functions.

Implement basic tools: read_file, write_file, edit_file, run_terminal, search_code, get_diagnostics.

Use vscode.window.showQuickPick for confirmation dialogs.

Integrate Tools with Chat

When a model response contains a tool call, instead of displaying the raw response, execute the tool and feed the result back to the LLM.

Show tool execution progress in chat (e.g., "Running ls -la...").

Allow user to cancel or approve tool actions.

File Editing

For edit_file, implement a diff viewer to show changes before applying (using vscode.diff or custom webview).

Apply edits via WorkspaceEdit.

Terminal Integration

Use vscode.window.createTerminal to run commands.

Capture output and send back to LLM for further actions (if needed).

Phase 4: Context Enhancement & Performance
Workspace Context Gathering

Implement workspaceContext.ts to collect relevant code context.

Use vscode.workspace.textDocuments and vscode.window.activeTextEditor to get open files.

For symbol search, use vscode.executeDocumentSymbolProvider.

Cache results to avoid repeated expensive operations.

Token Management

Estimate token count (using gpt-tokenizer or similar) to fit context window.

Implement truncation strategies (e.g., keep recent messages, drop old ones).

Allow user to set max context length.

Streaming in Chat

Enhance chat to display streaming responses as they arrive.

Use vscode.Webview's postMessage to send incremental updates.

Phase 5: Testing, Polish, and Release
Unit & Integration Tests

Write tests for LLM clients (mock servers), tool executor, and context gathering.

Use VS Code extension testing framework.

Error Handling & Logging

Gracefully handle network failures, model errors, and API key issues.

Provide user-friendly error messages.

Add logging for debugging.

User Experience Enhancements

Add keyboard shortcuts for common actions (Ctrl+Shift+I for inline suggestion, Ctrl+Shift+C for chat).

Support slash commands (e.g., /explain, /fix) in chat input.

Allow exporting conversation history.

Documentation & Packaging

Write comprehensive README with setup instructions, configuration, and usage examples.

Package extension as .vsix and optionally publish to VS Code Marketplace.

5. Considerations & Challenges
Performance: Local models (Ollama) may be slower; consider streaming and background processing to avoid UI blocking.

Context Window: Local models have limited context; must intelligently summarize or truncate.

Tool Safety: Allowing model to execute terminal commands or edit files is powerful but risky. Always require user confirmation and clearly display what will be executed.

Model Compatibility: Ensure prompts work across different models; use a neutral system message and function-calling emulation for models without native support.

Privacy: Ollama keeps code on-machine. Using OpenAI, Anthropic, xAI, Google, OpenRouter, or any model they route to sends prompts to those vendors (and possibly sub-processors). **GitHub Copilot** uses Microsoft/GitHub’s Copilot backends subject to Copilot terms. Surface in UI or docs when a non-local backend is active.

VS Code API Limitations: Some APIs (like inline completions) may have restrictions; keep up with VS Code updates.

6. Potential Extensions
Voice input: Integrate with VS Code’s speech-to-text.

Multi-file editing: Allow model to propose edits across multiple files with a unified diff.

Workspace-wide indexing: Use ripgrep or language server to provide smarter context.

Custom tools: Allow users to define their own tools via settings.

7. Resources & References
VS Code Extension API: https://code.visualstudio.com/api

VS Code Language Model API (GitHub Copilot / `vscode.lm`): https://code.visualstudio.com/api/extension-guides/language-model

Ollama API: https://github.com/ollama/ollama/blob/main/docs/api.md

OpenAI API: https://platform.openai.com/docs

xAI API (OpenAI-compatible): https://docs.x.ai/docs

Google AI (Gemini) API: https://ai.google.dev/docs

OpenRouter API: https://openrouter.ai/docs

OpenAI Function Calling: https://platform.openai.com/docs/guides/function-calling

Anthropic Tool Use: https://docs.anthropic.com/claude/docs/tool-use

Example extensions: Continue, CodeGPT, etc.

This plan provides a roadmap for building a feature-rich AI coding assistant within VS Code, balancing local-first principles with optional commercial integrations. The modular architecture ensures maintainability and extensibility for future enhancements.
