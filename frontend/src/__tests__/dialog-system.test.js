import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

test('shared dialogs expose information, confirmation and required text entry', async () => {
  const source = await readFile(new URL('../components/dialogs/DialogContext.jsx', import.meta.url), 'utf8');

  assert.match(source, /type: 'info'/);
  assert.match(source, /confirmLabel: options\.confirmLabel \|\| 'Compris'/);
  assert.match(source, /type: 'confirm'/);
  assert.match(source, /cancelLabel: options\.cancelLabel \|\| 'Annuler'/);
  assert.match(source, /type: 'prompt'/);
  assert.match(source, /disabled=\{dialog\.type === 'prompt' && !\(dialog\.value\?\.length\)\}/);
  assert.match(source, /role="dialog"/);
  assert.match(source, /aria-modal="true"/);
  assert.match(source, /event\.key === 'Escape'/);
  assert.match(source, /event\.key !== 'Tab'/);
});

test('frontend source contains no native browser alert, confirm or prompt calls', async () => {
  const { readdir } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const root = fileURLToPath(new URL('../', import.meta.url));
  const visit = async (directory) => {
    const entries = await readdir(directory, { withFileTypes: true });
    const files = await Promise.all(entries.map(async (entry) => {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) return visit(path);
      return /\.(jsx?|tsx?)$/.test(entry.name) ? [path] : [];
    }));
    return files.flat();
  };
  const paths = await visit(root);
  for (const path of paths) {
    const source = await readFile(path, 'utf8');
    assert.doesNotMatch(source, /\bwindow\.(?:alert|confirm|prompt)\s*\(/, path);
    assert.doesNotMatch(source, /\balert\s*\(/, path);
  }
});
