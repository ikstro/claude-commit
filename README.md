# Claude Commit Message Generator

[![Release](https://img.shields.io/github/v/release/ikstro/claude-commit?logo=github)](https://github.com/ikstro/claude-commit/releases/latest)
[![License](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![VS Code](https://img.shields.io/badge/VS%20Code-%E2%89%A51.85-007acc.svg)](https://code.visualstudio.com/)

Generate Git commit messages using Claude Code CLI directly from VS Code's Source Control panel.

## Features

- ✨ **One-click generation**: Button in the Source Control title bar
- 🤖 **Uses Claude Code CLI**: No API keys needed, uses your existing Claude subscription
- 📝 **Conventional Commits**: Title + bullet points (feat, fix, refactor, etc.)
- ⚡ **Fast**: Haiku model by default, Claude CLI runs in a stripped-down mode (no MCP servers, no tools)
- 🔍 **Smart change detection**: Staged changes → unstaged → all changes → new files
- 🛑 **Cancellable**: Stop generation from the progress notification
- 🪟 **Windows friendly**: Direct process spawning, UTF-8 safe (Cyrillic and other non-ASCII text survives)

## Requirements

- VS Code 1.85.0 or higher
- Claude Code CLI installed and authenticated
- Git repository

## Installation

### Method 1: From VSIX (Recommended)

1. Download the `.vsix` from the [latest release](https://github.com/ikstro/claude-commit/releases/latest)
2. Install it:

   ```bash
   code --install-extension claude-commit-1.0.0.vsix
   ```

   …or in VS Code: `Ctrl+Shift+P` → "Extensions: Install from VSIX..." → select the file

### Method 2: Development Mode

1. Open the `claude-commit` folder in VS Code
2. Press `F5` to launch Extension Development Host
3. Open your Git repository in the new window

## Usage

There are three ways to generate a commit message:

### Method 1: SCM Title Bar Button (Recommended)
1. **Stage your changes** in Source Control (Git panel)
2. **Click the sparkle ✨ icon** in the Source Control title bar (top of the panel)
3. **Wait** for Claude to analyze and generate the message
4. **Review and edit** the generated message if needed
5. **Commit** as usual

### Method 2: Keyboard Shortcut (Fastest)
1. **Stage your changes** in Source Control (Git panel)
2. **Press `Ctrl+Shift+M`** (Windows/Linux) or **`Cmd+Shift+M`** (Mac)
3. **Wait** for Claude to analyze and generate the message
4. **Review and commit**

### Method 3: Command Palette
1. **Stage your changes** in Source Control (Git panel)
2. **Press `Ctrl+Shift+P`** → Type "**Git: Generate Commit Message with Claude**"
3. **Wait** for Claude to analyze and generate the message
4. **Review and commit**

## How It Works

1. Finds changes in priority order: staged → unstaged → all vs HEAD → untracked files
2. Truncates oversized diffs, prefixing them with a `git diff --stat` summary
3. Sends the diff to Claude Code CLI (prompt via stdin, MCP servers and tools disabled for fast startup)
4. Cleans the response and puts it into the Source Control input box

## Configuration

| Setting | Default | Description |
|---|---|---|
| `claudeCommit.model` | `haiku` | Model for generation: `haiku` (fastest), `sonnet`, `opus`, or `default` (CLI's own model) |
| `claudeCommit.maxDiffChars` | `40000` | Maximum diff size sent to Claude; larger diffs are truncated with a file summary |

## Troubleshooting

**"Claude CLI not found"**
- Ensure Claude Code is installed: `claude --version`
- Check that `claude` is in your PATH

**"No changes found in repository"**
- The repository has no modified, staged, or new files to describe

**Extension not appearing**
- Reload VS Code: `Ctrl+Shift+P` → "Developer: Reload Window"
- Check Output panel → "Claude Commit" for error logs

## Building from Source

```powershell
# Install dependencies
npm install

# Package extension
npx vsce package

# Install the generated .vsix file
```

## License

[MIT](./LICENSE) © [ikstro](https://github.com/ikstro)

## Credits

Built with Claude Code assistance.
More tools by the author: [Chameleon](https://github.com/ikstro/chameleon) (Figma color-tokens plugin) · [Follow the Path](https://github.com/ikstro/follow-the-path) (Figma plugin) · [Wind2Ride](https://github.com/ikstro/wind2ride-app) (cycling route planner).
