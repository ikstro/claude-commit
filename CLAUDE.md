# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is a VS Code extension that generates Git commit messages using Claude Code CLI. It adds a sparkle button to the Source Control input box that analyzes staged changes and generates Conventional Commit format messages.

## Architecture

### Core Components

**extension.js** - Main extension entry point with three key functions:
- `activate()` (extension.js:9) - Registers the command when extension activates
- `runCommand()` (extension.js:68) - Executes shell commands with PowerShell, handles 10MB buffer and 30s timeout
- `generateWithClaude()` (extension.js:86) - Calls Claude CLI with Base64-encoded prompt to avoid escaping issues

### Extension Flow

1. User clicks sparkle icon in SCM input box
2. Extension gets active Git repository via `vscode.git` API (extension.js:15-27)
3. Runs `git diff --cached` to get staged changes (extension.js:38)
4. Encodes prompt + diff as Base64 for PowerShell safety (extension.js:101)
5. Calls `claude -p` CLI with decoded prompt (extension.js:104)
6. Cleans response: strips quotes, markdown, periods, limits to 70 chars (extension.js:112-127)
7. Sets cleaned message to `repo.inputBox.value` (extension.js:51)

### Key Technical Details

**Windows/PowerShell Specific:**
- All commands use `shell: 'powershell.exe'` (extension.js:74)
- Prompts are Base64-encoded to avoid quote/escape issues with multi-line strings (extension.js:101-104)

**VS Code Integration:**
- Uses proposed API `contribSourceControlInputBoxMenu` (package.json:8) for SCM input box button
- Requires `enabledApiProposals` to be declared in package.json
- Command appears only when `scmProvider == git` (package.json:34)

**Conventional Commits:**
- Prompt enforces types: feat, fix, refactor, chore, docs, test, perf, style, build, ci (extension.js:89)
- Format: `type(scope): description` with 70 char max, no trailing period (extension.js:87-91)

## Development Commands

### Build and Package
```powershell
# Install dependencies
npm install

# Package extension as .vsix
npx vsce package
```

### Testing
- Press F5 in VS Code to launch Extension Development Host
- Open a Git repository in the new window
- Stage changes and test the sparkle button

### Installation
Install the generated .vsix file:
- `Ctrl+Shift+P` → "Extensions: Install from VSIX..."
- Select the `.vsix` file

## Important Constraints

**Buffer Limits:**
- Commands have 10MB maxBuffer (extension.js:72, 107)
- Timeouts: git commands 30s, Claude CLI 60s

**Error Handling:**
- Check for Git extension availability (extension.js:15)
- Verify repository exists (extension.js:22-24)
- Detect Claude CLI presence with ENOENT check (extension.js:132-134)

**Response Cleaning:**
Post-processes Claude output to ensure compliance:
1. Trim whitespace
2. Remove surrounding quotes
3. Strip markdown code blocks
4. Remove trailing periods
5. Truncate to 70 chars
(See extension.js:112-127)
