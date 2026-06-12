// Manual verification of the claude spawn pipeline (mirrors runProcess in extension.js)
const { spawn } = require('child_process');

const prompt = `Generate a Conventional Commit message ONLY.

Format:
1. First line: type(scope): brief description (max 70 chars, no period)
2. Empty line
3. Bullet points describing changes (start each with "- ")

Write the commit message in English.
CRITICAL: Output ONLY the commit message.

Based on this git diff:

diff --git a/utils.js b/utils.js
+// Проверка кириллицы: функция форматирования даты
+function formatDate(дата) {
+  return дата.toLocaleDateString('ru-RU');
+}
`;

const path = require('path');
const mcpConfig = path.join(__dirname, 'mcp-empty.json');
const args = ['-p', '--output-format', 'text', '--no-session-persistence', '--disable-slash-commands', '--system-prompt', '"You are a commit message generator. Output only the commit message, nothing else."', '--disallowed-tools', '"*"', '--strict-mcp-config', '--mcp-config', `"${mcpConfig}"`, '--model', 'haiku'];
const start = Date.now();
const child = spawn('claude', args, { shell: true, windowsHide: true });

const out = [], err = [];
child.stdout.on('data', c => out.push(c));
child.stderr.on('data', c => err.push(c));
child.on('close', code => {
  console.log('exit code:', code);
  console.log('elapsed:', ((Date.now() - start) / 1000).toFixed(1) + 's');
  console.log('--- stdout ---');
  console.log(Buffer.concat(out).toString('utf8'));
  if (err.length) {
    console.log('--- stderr ---');
    console.log(Buffer.concat(err).toString('utf8'));
  }
});
child.stdin.on('error', () => {});
child.stdin.write(prompt, 'utf8');
child.stdin.end();
