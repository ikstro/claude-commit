const vscode = require('vscode');
const { exec } = require('child_process');
const { promisify } = require('util');
const fs = require('fs').promises;
const os = require('os');
const path = require('path');
const execPromise = promisify(exec);

/**
 * @param {vscode.ExtensionContext} context
 */
function activate(context) {
  console.log('Claude Commit extension is now active');

  const disposable = vscode.commands.registerCommand('claudeCommit.generate', async () => {
    try {
      // Get the git repository
      const gitExtension = vscode.extensions.getExtension('vscode.git');
      if (!gitExtension) {
        vscode.window.showErrorMessage('Git extension not found');
        return;
      }

      const git = gitExtension.exports.getAPI(1);
      if (!git || git.repositories.length === 0) {
        vscode.window.showInformationMessage('No Git repository found');
        return;
      }

      const repo = git.repositories[0];

      // Show progress in Source Control panel
      await vscode.window.withProgress({
        location: vscode.ProgressLocation.SourceControl,
        title: "Generating commit message with Claude...",
        cancellable: false
      }, async (progress) => {

        // Try to get changes in priority order: staged -> unstaged -> all
        progress.report({ message: "Looking for changes..." });

        let diff = await runCommand('git diff --cached', repo.rootUri.fsPath);
        let changeType = 'staged';

        if (!diff.trim()) {
          // No staged changes, try unstaged
          progress.report({ message: "No staged changes, checking unstaged..." });
          diff = await runCommand('git diff', repo.rootUri.fsPath);
          changeType = 'unstaged';
        }

        if (!diff.trim()) {
          // No unstaged changes, try all changes including untracked
          progress.report({ message: "Checking all changes..." });
          diff = await runCommand('git diff HEAD', repo.rootUri.fsPath);
          changeType = 'all';
        }

        if (!diff.trim()) {
          vscode.window.showInformationMessage('No changes found in repository.');
          return;
        }

        // Show what we're analyzing
        const changeTypeMessage = changeType === 'staged' ? 'staged changes' :
                                  changeType === 'unstaged' ? 'unstaged changes' :
                                  'all changes';
        progress.report({ message: `Analyzing ${changeTypeMessage}...` });
        vscode.window.showInformationMessage(`Generating message using ${changeTypeMessage}`);

        // Generate commit message with Claude
        progress.report({ message: "Asking Claude..." });
        const commitMessage = await generateWithClaude(diff);

        if (commitMessage) {
          // Set the commit message in the input box
          repo.inputBox.value = commitMessage;
          vscode.window.showInformationMessage('Commit message generated!');
        }
      });

    } catch (error) {
      console.error('Claude Commit error:', error);
      vscode.window.showErrorMessage(`Claude Commit failed: ${error.message}`);
    }
  });

  context.subscriptions.push(disposable);
}

/**
 * Run a command in a specific directory
 */
async function runCommand(command, cwd) {
  try {
    const { stdout, stderr } = await execPromise(command, {
      cwd,
      maxBuffer: 10 * 1024 * 1024,
      timeout: 30000,
      shell: 'powershell.exe'
    });
    return stdout;
  } catch (error) {
    console.error(`Command failed: ${command}`, error);
    throw error;
  }
}

/**
 * Generate commit message using Claude CLI
 */
async function generateWithClaude(diff) {
  const prompt = `Generate a Conventional Commit message ONLY. Do not add any explanations, descriptions, or extra text after the bullet points.

Format:
1. First line: type(scope): brief description (max 70 chars, no period)
2. Empty line
3. Bullet points describing changes (start each with "- ")

Use these types: feat, fix, refactor, chore, docs, test, perf, style, build, ci.

CRITICAL: Output ONLY the commit message. Stop after the last bullet point. Do not add "What this does:", "This commit:", explanations, or any other text.

Example:
feat(auth): add user authentication system

- Implement JWT token validation
- Add login and registration endpoints
- Create user session management
- Update database schema for user credentials

Based on this git diff:

${diff}`;

  let tempFile = null;

  try {
    // Create a temporary file to store the prompt
    const tmpDir = os.tmpdir();
    tempFile = path.join(tmpDir, `claude-prompt-${Date.now()}.txt`);

    // Write prompt to temporary file
    await fs.writeFile(tempFile, prompt, 'utf8');

    // Use Get-Content to read file and pipe to claude -p
    const command = `powershell -Command "Get-Content -Path '${tempFile}' -Raw | claude -p"`;

    const { stdout } = await execPromise(command, {
      maxBuffer: 10 * 1024 * 1024,
      timeout: 60000
    });

    // Clean up the response
    let message = stdout.trim();

    // Remove quotes if present at start and end
    message = message.replace(/^["']|["']$/g, '');

    // Remove any markdown code block formatting
    message = message.replace(/^```[a-z]*\n?|\n?```$/g, '');

    // Remove single backticks at start/end but preserve multi-line structure
    message = message.replace(/^`|`$/g, '');

    // Split into lines to handle first line differently
    const lines = message.split('\n');

    // Remove trailing period only from the first line (title)
    if (lines.length > 0) {
      lines[0] = lines[0].replace(/\.+$/, '');
    }

    // Remove content after the last bullet point if Claude added extra text
    const cleanedLines = [];
    let lastBulletIndex = -1;

    for (let i = 0; i < lines.length; i++) {
      const trimmedLine = lines[i].trim();

      if (trimmedLine.startsWith('- ')) {
        // This is a bullet point
        lastBulletIndex = i;
        cleanedLines.push(lines[i]);
      } else if (lastBulletIndex === -1) {
        // Before any bullets (title section)
        cleanedLines.push(lines[i]);
      } else {
        // After bullets - check if it's empty line or explanation
        if (!trimmedLine) {
          // Empty line after bullets, keep it
          cleanedLines.push(lines[i]);
        } else if (trimmedLine.startsWith('**') ||
                   trimmedLine.toLowerCase().includes('what this') ||
                   trimmedLine.toLowerCase().includes('this commit')) {
          // Explanation text detected, stop here
          break;
        } else {
          // Might be continuation, keep it
          cleanedLines.push(lines[i]);
        }
      }
    }

    // Trim trailing empty lines
    while (cleanedLines.length > 0 && !cleanedLines[cleanedLines.length - 1].trim()) {
      cleanedLines.pop();
    }

    message = cleanedLines.join('\n');

    return message;

  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new Error('Claude CLI not found. Make sure Claude Code is installed and available in PATH.');
    }
    throw error;
  } finally {
    // Clean up temporary file
    if (tempFile) {
      try {
        await fs.unlink(tempFile);
      } catch (unlinkError) {
        console.error('Failed to delete temp file:', unlinkError);
      }
    }
  }
}

function deactivate() {}

module.exports = {
  activate,
  deactivate
};
