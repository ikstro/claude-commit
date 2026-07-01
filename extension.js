const vscode = require('vscode');
const { spawn } = require('child_process');
const fs = require('fs').promises;
const path = require('path');

const GIT_TIMEOUT = 15000;
const CLAUDE_TIMEOUT = 60000;
const MAX_UNTRACKED_FILES = 10;
const MAX_UNTRACKED_FILE_BYTES = 512 * 1024;
const MAX_UNTRACKED_CONTENT_CHARS = 20000;

/**
 * @param {vscode.ExtensionContext} context
 */
function activate(context) {
  console.log('Claude Commit extension is now active');

  const disposable = vscode.commands.registerCommand('claudeCommit.generate', async (sourceControl) => {
    try {
      const repo = await getRepository(sourceControl);
      if (!repo) {
        vscode.window.showInformationMessage('No Git repository found');
        return;
      }

      // Dismissible announcement (has a close X, non-blocking); the real progress
      // is shown by the Source Control progress bar above the input box below.
      vscode.window.showInformationMessage('Claude Commit: Generating commit message…');

      await vscode.window.withProgress({
        location: vscode.ProgressLocation.SourceControl
      }, async (progress, token) => {

        progress.report({ message: "Collecting changes..." });
        const rootPath = repo.rootUri.fsPath;
        const { diff, changeType, statArgs } = await collectDiff(rootPath);

        if (token.isCancellationRequested) return;

        if (!diff.trim()) {
          vscode.window.showInformationMessage('No changes found in repository.');
          return;
        }

        // Truncate oversized diffs, prefixed with a full --stat summary
        const config = vscode.workspace.getConfiguration('claudeCommit');
        const maxDiffChars = config.get('maxDiffChars', 40000);
        let finalDiff = diff;
        if (diff.length > maxDiffChars) {
          let stat = '';
          if (statArgs) {
            try {
              stat = await runGit(statArgs, rootPath);
            } catch (e) {
              console.error('Failed to get diff --stat:', e);
            }
          }
          finalDiff = `${stat.trim()}\n\n${diff.slice(0, maxDiffChars)}\n\n[... diff truncated, see file summary above for full scope ...]`;
        }

        const changeTypeMessage = changeType === 'staged' ? 'staged changes' :
                                  changeType === 'unstaged' ? 'unstaged changes' :
                                  changeType === 'untracked' ? 'new files' :
                                  'all changes';
        progress.report({ message: `Generating from ${changeTypeMessage}...` });

        const commitMessage = await generateWithClaude(finalDiff, token);

        if (token.isCancellationRequested) return;

        if (commitMessage) {
          repo.inputBox.value = commitMessage;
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
 * Resolve the target repository: SCM button argument -> active editor -> first repo
 */
async function getRepository(sourceControl) {
  const gitExtension = vscode.extensions.getExtension('vscode.git');
  if (!gitExtension) {
    throw new Error('Git extension not found');
  }
  const exports = gitExtension.isActive ? gitExtension.exports : await gitExtension.activate();
  const git = exports.getAPI(1);
  if (!git || git.repositories.length === 0) {
    return null;
  }

  // The scm/title button passes the SourceControl it belongs to
  if (sourceControl && sourceControl.rootUri) {
    const match = git.repositories.find(r => r.rootUri.toString() === sourceControl.rootUri.toString());
    if (match) return match;
  }

  // Fall back to the repository containing the active file
  const activeUri = vscode.window.activeTextEditor?.document?.uri;
  if (activeUri && typeof git.getRepository === 'function') {
    const repo = git.getRepository(activeUri);
    if (repo) return repo;
  }

  return git.repositories[0];
}

/**
 * Find changes in priority order: staged -> unstaged -> all vs HEAD -> untracked
 */
async function collectDiff(rootPath) {
  const attempts = [
    { args: ['diff', '--cached'], stat: ['diff', '--cached', '--stat'], type: 'staged' },
    { args: ['diff'], stat: ['diff', '--stat'], type: 'unstaged' },
    { args: ['diff', 'HEAD'], stat: ['diff', 'HEAD', '--stat'], type: 'all' },
  ];

  for (const attempt of attempts) {
    let diff = '';
    try {
      diff = await runGit(['-c', 'core.quotepath=false', ...attempt.args], rootPath);
    } catch (e) {
      // e.g. `git diff HEAD` fails in a repo with no commits yet
      console.error(`git ${attempt.args.join(' ')} failed:`, e);
    }
    if (diff.trim()) {
      return { diff, changeType: attempt.type, statArgs: ['-c', 'core.quotepath=false', ...attempt.stat] };
    }
  }

  const diff = await getUntrackedFilesDiff(rootPath);
  return { diff, changeType: 'untracked', statArgs: null };
}

/**
 * Build a pseudo-diff for untracked (new) files by reading them directly,
 * instead of spawning `git diff --no-index` per file
 */
async function getUntrackedFilesDiff(rootPath) {
  let fileList = '';
  try {
    fileList = await runGit(['-c', 'core.quotepath=false', 'ls-files', '--others', '--exclude-standard'], rootPath);
  } catch (e) {
    console.error('Failed to list untracked files:', e);
    return '';
  }

  const files = fileList.split('\n').map(f => f.trim()).filter(Boolean);
  if (files.length === 0) return '';

  const parts = [];
  for (const file of files.slice(0, MAX_UNTRACKED_FILES)) {
    const fullPath = path.join(rootPath, file);
    try {
      const stat = await fs.stat(fullPath);
      if (stat.size > MAX_UNTRACKED_FILE_BYTES) {
        parts.push(`+++ b/${file} (new file, ${stat.size} bytes, too large to inline)`);
        continue;
      }
      const buf = await fs.readFile(fullPath);
      if (buf.includes(0)) {
        parts.push(`+++ b/${file} (new binary file, ${buf.length} bytes)`);
        continue;
      }
      let content = buf.toString('utf8');
      let truncated = false;
      if (content.length > MAX_UNTRACKED_CONTENT_CHARS) {
        content = content.slice(0, MAX_UNTRACKED_CONTENT_CHARS);
        truncated = true;
      }
      const body = content.split('\n').map(line => '+' + line).join('\n');
      parts.push(`+++ b/${file} (new file)\n${body}${truncated ? '\n+[... truncated ...]' : ''}`);
    } catch (e) {
      parts.push(`+++ b/${file} (new file, could not read)`);
    }
  }

  if (files.length > MAX_UNTRACKED_FILES) {
    parts.push(`... and ${files.length - MAX_UNTRACKED_FILES} more new files`);
  }

  return parts.join('\n\n');
}

/**
 * Run git directly (no shell) so output stays UTF-8 and startup is fast
 */
function runGit(args, cwd) {
  return runProcess('git', args, { cwd, timeout: GIT_TIMEOUT });
}

/**
 * Spawn a process, collect stdout as UTF-8, with timeout and cancellation support
 */
function runProcess(command, args, { cwd, timeout, shell = false, stdinData, token } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, shell, windowsHide: true });

    const stdoutChunks = [];
    const stderrChunks = [];
    let settled = false;

    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (cancelSub) cancelSub.dispose();
      fn(value);
    };

    const timer = setTimeout(() => {
      killTree(child);
      finish(reject, new Error(`${command} timed out after ${Math.round(timeout / 1000)}s`));
    }, timeout);

    const cancelSub = token ? token.onCancellationRequested(() => {
      killTree(child);
      finish(resolve, '');
    }) : null;

    child.stdout.on('data', chunk => stdoutChunks.push(chunk));
    child.stderr.on('data', chunk => stderrChunks.push(chunk));

    child.on('error', err => finish(reject, err));

    child.on('close', code => {
      const stdout = Buffer.concat(stdoutChunks).toString('utf8');
      const stderr = Buffer.concat(stderrChunks).toString('utf8');
      if (code === 0) {
        finish(resolve, stdout);
      } else {
        const error = new Error(stderr.trim() || `${command} exited with code ${code}`);
        error.code = code;
        error.stdout = stdout;
        error.stderr = stderr;
        finish(reject, error);
      }
    });

    if (stdinData !== undefined) {
      child.stdin.on('error', () => {}); // EPIPE if the process dies early
      child.stdin.write(stdinData, 'utf8');
      child.stdin.end();
    }
  });
}

/**
 * Kill a process and its children (claude.cmd spawns node, plain kill leaves orphans on Windows)
 */
function killTree(child) {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
  } else {
    child.kill('SIGTERM');
  }
}

/**
 * Generate commit message using Claude CLI: prompt via stdin, MCP servers disabled for fast startup
 */
async function generateWithClaude(diff, token) {
  const prompt = `Generate a Conventional Commit message ONLY. Do not add any explanations, descriptions, or extra text after the bullet points.

Format:
1. First line: type(scope): brief description (max 70 chars, no period)
2. Empty line
3. Bullet points describing changes (start each with "- ")

Use these types: feat, fix, refactor, chore, docs, test, perf, style, build, ci.
Write the commit message in English.

CRITICAL: Output ONLY the commit message. Stop after the last bullet point. Do not add "What this does:", "This commit:", explanations, or any other text.

Example:
feat(auth): add user authentication system

- Implement JWT token validation
- Add login and registration endpoints
- Create user session management
- Update database schema for user credentials

Based on this git diff:

${diff}`;

  const config = vscode.workspace.getConfiguration('claudeCommit');
  const model = config.get('model', 'haiku');

  // Minimal system prompt + no tools + no MCP/skills cuts generation time roughly in half.
  // Args with spaces or quotes are wrapped manually because shell:true does not escape them.
  const mcpConfigPath = path.join(__dirname, 'mcp-empty.json');
  const args = [
    '-p',
    '--output-format', 'text',
    '--no-session-persistence',
    '--disable-slash-commands',
    '--system-prompt', '"You are a commit message generator. Output only the commit message, nothing else."',
    '--disallowed-tools', '"*"',
    '--strict-mcp-config',
    '--mcp-config', `"${mcpConfigPath}"`
  ];
  if (model !== 'default') {
    args.push('--model', model);
  }

  let stdout;
  try {
    // shell:true is required to resolve claude.cmd on Windows
    stdout = await runProcess('claude', args, {
      timeout: CLAUDE_TIMEOUT,
      shell: true,
      stdinData: prompt,
      token
    });
  } catch (error) {
    const text = `${error.message} ${error.stderr || ''}`;
    if (error.code === 'ENOENT' || /not recognized|command not found|cannot find/i.test(text)) {
      throw new Error('Claude CLI not found. Make sure Claude Code is installed and available in PATH.');
    }
    throw error;
  }

  return cleanResponse(stdout);
}

/**
 * Clean Claude's response: strip quotes/markdown, drop trailing explanations
 */
function cleanResponse(raw) {
  let message = raw.trim();

  // Remove quotes if present at start and end
  message = message.replace(/^["']|["']$/g, '');

  // Remove any markdown code block formatting
  message = message.replace(/^```[a-z]*\n?|\n?```$/g, '');

  // Remove single backticks at start/end but preserve multi-line structure
  message = message.replace(/^`|`$/g, '');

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
      lastBulletIndex = i;
      cleanedLines.push(lines[i]);
    } else if (lastBulletIndex === -1) {
      // Before any bullets (title section)
      cleanedLines.push(lines[i]);
    } else {
      if (!trimmedLine) {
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

  return cleanedLines.join('\n');
}

function deactivate() {}

module.exports = {
  activate,
  deactivate
};
