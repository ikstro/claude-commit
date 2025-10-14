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

      // Show progress
      await vscode.window.withProgress({
        location: vscode.ProgressLocation.Notification,
        title: "Generating commit message with Claude...",
        cancellable: false
      }, async (progress) => {

        // Get staged diff
        progress.report({ message: "Analyzing staged changes..." });
        const diff = await runCommand('git diff --cached', repo.rootUri.fsPath);

        if (!diff.trim()) {
          vscode.window.showInformationMessage('No staged changes found. Stage some files first.');
          return;
        }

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
  const prompt = `Generate a concise Conventional Commit message (max 70 chars, no period at end).

Use these types: feat, fix, refactor, chore, docs, test, perf, style, build, ci.

Format: type(scope): description

Return ONLY the commit message title, nothing else.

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

    // Remove quotes if present
    message = message.replace(/^["']|["']$/g, '');

    // Remove any markdown formatting
    message = message.replace(/^```.*\n?|\n?```$/g, '');
    message = message.replace(/^`|`$/g, '');

    // Ensure no period at the end
    message = message.replace(/\.+$/, '');

    // Limit to 70 characters
    if (message.length > 70) {
      message = message.substring(0, 70).trim();
    }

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
