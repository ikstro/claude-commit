# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is a VS Code extension that generates Git commit messages using Claude Code CLI. It adds a sparkle button to the Source Control title bar that analyzes repository changes and generates Conventional Commit format messages (title + bullet points).

## Architecture

### Core Components

**extension.js** - Main extension entry point:
- `activate()` - Registers the `claudeCommit.generate` command
- `getRepository()` - Resolves the target repo: SCM button argument → repo of active file → first repo (multi-root safe)
- `collectDiff()` - Finds changes in priority order: staged → unstaged → `git diff HEAD` → untracked files
- `getUntrackedFilesDiff()` - Builds a pseudo-diff for new files by reading them with `fs.readFile` (no extra git processes); skips binaries, limits file size
- `runProcess()` - Spawns processes via `child_process.spawn`, collects stdout as UTF-8 Buffer, supports timeout and cancellation via `killTree()` (taskkill /T on Windows to kill the whole tree)
- `generateWithClaude()` - Calls Claude CLI, passing the prompt via stdin
- `cleanResponse()` - Strips quotes/markdown, removes trailing explanations after bullets

### Extension Flow

1. User clicks sparkle icon in SCM title bar (or Ctrl+Shift+M)
2. Extension resolves the Git repository via `vscode.git` API
3. Collects diff (staged → unstaged → HEAD → untracked)
4. Truncates diff to `claudeCommit.maxDiffChars` (default 40000), prefixing with `git diff --stat` summary when truncated
5. Spawns `claude -p --output-format text --strict-mcp-config --mcp-config {} --model <model>`, writes prompt to stdin as UTF-8
6. Cleans response and sets it to `repo.inputBox.value`

### Key Technical Details

**Windows specifics (important — do not regress):**
- Git is spawned directly (`spawn('git', args)`, no shell) — going through PowerShell re-encodes piped output and breaks Cyrillic/UTF-8 in diffs, and adds ~0.5s startup per call
- Claude CLI is spawned with `shell: true` (needed to resolve `claude.cmd`), prompt is passed via **stdin** (no temp files, no escaping issues)
- `--strict-mcp-config --mcp-config {}` disables MCP server loading for fast CLI startup
- Cancellation/timeout kills the whole process tree via `taskkill /pid <pid> /T /F` (plain `child.kill()` leaves orphaned node processes behind cmd.exe)
- `-c core.quotepath=false` keeps non-ASCII filenames readable in diffs

**Settings (contributes.configuration):**
- `claudeCommit.model` — haiku (default) / sonnet / opus / default (CLI's own model)
- `claudeCommit.maxDiffChars` — diff truncation limit, default 40000

**Conventional Commits:**
- Prompt enforces types: feat, fix, refactor, chore, docs, test, perf, style, build, ci
- Format: `type(scope): description` (max 70 chars, no trailing period) + blank line + bullet points, in English

## Development Commands

### Build and Package
```powershell
npm install
npx vsce package
```

### Testing
- Press F5 in VS Code to launch Extension Development Host
- Open a Git repository in the new window
- Stage changes and test the sparkle button
- Test cancellation: start generation, press cancel on the notification — no orphaned claude/node processes should remain

### Installation
Install the generated .vsix file:
- `Ctrl+Shift+P` → "Extensions: Install from VSIX..."
- Select the `.vsix` file

## Important Constraints

**Timeouts:** git commands 15s, Claude CLI 60s (enforced by manual timer in `runProcess`)

**Error Handling:**
- Claude CLI absence is detected via ENOENT and "not recognized"/"command not found" in stderr (with `shell: true` a missing command exits with code 1, not ENOENT)
- `git diff HEAD` failure (repo with no commits) is caught and treated as empty
