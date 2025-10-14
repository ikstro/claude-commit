# Claude Commit Message Generator

Generate Git commit messages using Claude Code CLI directly from VS Code's Source Control panel.

## Features

- ✨ **One-click generation**: Button in Source Control input box
- 🤖 **Uses Claude Code CLI**: No API keys needed, uses your existing Claude subscription
- 📝 **Conventional Commits**: Follows best practices (feat, fix, refactor, etc.)
- ⚡ **Fast**: Analyzes staged changes and generates appropriate messages
- 🪟 **Windows compatible**: Properly handles PowerShell and Windows paths

## Requirements

- VS Code 1.85.0 or higher
- Claude Code CLI installed and authenticated
- Git repository

## Installation

### Method 1: From VSIX (Recommended)

1. Download the `.vsix` file
2. Open VS Code
3. Press `Ctrl+Shift+P` → "Extensions: Install from VSIX..."
4. Select the downloaded `.vsix` file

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

1. Extracts `git diff --cached` for staged changes
2. Sends diff to Claude Code CLI with a specialized prompt
3. Claude analyzes changes and generates a Conventional Commit message
4. Message appears in the Source Control input box

## Configuration

No configuration needed! The extension automatically finds and uses your Claude Code CLI installation.

## Troubleshooting

**"Claude CLI not found"**
- Ensure Claude Code is installed: `claude --version`
- Check that `claude` is in your PATH

**"No staged changes found"**
- Stage some files first using Git panel or `git add`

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

MIT

## Credits

Generated with Claude Code assistance.
