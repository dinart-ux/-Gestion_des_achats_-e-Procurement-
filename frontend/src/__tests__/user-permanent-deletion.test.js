import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

test('user deletion is offered only after eligibility check and requires typed confirmation', async () => {
  const source = await readFile(new URL('../Views/Utilisateurs.jsx', import.meta.url), 'utf8');

  assert.match(source, /typeof data\?\.autorisee !== 'boolean'/);
  assert.equal((source.match(/eligibilite\?\.autorisee === true/g) || []).length, 2);
  assert.equal((source.match(/users-deletion-feedback-error/g) || []).length, 2);
  assert.match(source, /eligibilite\.raison/);
  assert.match(source, /\/suppression-definitive/);
  assert.match(source, /const saisie = await prompt\(/);
  assert.match(source, /label: `Saisissez le matricule/);
  assert.match(source, /saisie !== matricule/);
  assert.match(source, /await confirm\(/);
  assert.doesNotMatch(source, /window\.(?:alert|confirm|prompt)\s*\(/);
  assert.match(source, /api\.delete\(/);
});

test('deactivate and reactivate actions remain in both desktop and mobile lists', async () => {
  const source = await readFile(new URL('../Views/Utilisateurs.jsx', import.meta.url), 'utf8');

  assert.equal((source.match(/onClick=\{\(\) => desactiver\(user\)\}/g) || []).length, 2);
  assert.equal((source.match(/onClick=\{\(\) => reactiver\(user\)\}/g) || []).length, 2);
});
