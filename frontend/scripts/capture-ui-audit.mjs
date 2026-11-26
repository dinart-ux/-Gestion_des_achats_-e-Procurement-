import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(scriptDir, '..');
const projectDir = path.resolve(frontendDir, '..');
const host = '127.0.0.1';
const port = 4173;
const origin = `http://${host}:${port}`;
const runId = new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-');
const outputDir = path.join(frontendDir, 'artifacts', `ui-audit-${runId}`);
const viteCli = path.join(frontendDir, 'node_modules', 'vite', 'bin', 'vite.js');

const viewports = [
  { name: '1920x1080', width: 1920, height: 1080, mobile: false },
  { name: '1366x768', width: 1366, height: 768, mobile: false },
  { name: '768x1024', width: 768, height: 1024, mobile: true },
  { name: '390x844', width: 390, height: 844, mobile: true },
];

const roles = [
  { code: 'DEMANDEUR', label: 'Demandeur' },
  { code: 'MANAGER', label: 'Manager' },
  { code: 'SERVICE_ACHATS', label: 'Service achats' },
  { code: 'ADMIN', label: 'Administrateur' },
];

const pages = [
  { name: 'login', route: '/login', public: true },
  { name: 'forgot-password', route: '/forgot-password', public: true },
  { name: 'reset-password', route: '/reset-password?token=visual-audit-invalid', public: true },
  { name: 'dashboard', route: '/menu', role: 'ADMIN' },
  { name: 'password', route: '/menu/password', role: 'ADMIN' },
  { name: 'demandes', route: '/menu/demandes', role: 'ADMIN' },
  { name: 'validations', route: '/menu/validations', role: 'ADMIN' },
  { name: 'fournisseurs', route: '/menu/fournisseurs', role: 'ADMIN' },
  { name: 'offres', route: '/menu/offres', role: 'ADMIN' },
  { name: 'commandes', route: '/menu/commandes', role: 'ADMIN' },
  { name: 'categories', route: '/menu/categories', role: 'ADMIN' },
  { name: 'parametres', route: '/menu/parametres', role: 'ADMIN' },
  { name: 'utilisateurs', route: '/menu/utilisateurs', role: 'ADMIN' },
  { name: 'rapports', route: '/menu/rapports', role: 'ADMIN' },
];

const dropdownModules = [
  { name: 'demandes', route: '/menu/demandes', open: /nouvelle demande/i },
  { name: 'offres', route: '/menu/offres' },
  { name: 'parametres', route: '/menu/parametres', open: /créer un budget/i },
  { name: 'validations', route: '/menu/validations' },
  { name: 'utilisateurs', route: '/menu/utilisateurs', open: /ajouter|nouvel|créer/i },
];

const mock = {
  services: [
    { id: 11, nom: 'Informatique', code: 'INFO' },
    { id: 12, nom: 'Comptabilité', code: 'COMPTA' },
    { id: 13, nom: 'Ressources humaines', code: 'RH' },
  ],
  categories: [
    { id: 21, nom: 'Fournitures de bureau', libelle: 'Fournitures de bureau', actif: true },
    { id: 22, nom: 'Équipement informatique', libelle: 'Équipement informatique', actif: true },
  ],
  centres: [
    { id: 31, code: 'INFO-ACH', libelle: 'Achats informatiques', nom: 'Achats informatiques', service_id: 11, service: 'Informatique', actif: true },
    { id: 32, code: 'COM-OPS', libelle: 'Opérations comptables', nom: 'Opérations comptables', service_id: 12, service: 'Comptabilité', actif: true },
  ],
  roles: roles.map((role, index) => ({ id: index + 1, code: role.code, libelle: role.label, nom: role.label })),
  managers: [
    { id: 41, matricule: 'DEMO-MGR-01', nom: 'Ravel', prenom: 'Camille', service: 'Informatique', service_id: 11, actif: true },
    { id: 42, matricule: 'DEMO-MGR-02', nom: 'Morel', prenom: 'Noa', service: 'Comptabilité', service_id: 12, actif: true },
  ],
  suppliers: [
    { id: 51, raisonSociale: 'Papeterie des Îles', nom: 'Papeterie des Îles', email: 'contact@example.test', telephone: '0200000000', actif: true },
    { id: 52, raisonSociale: 'Atelier Numérique', nom: 'Atelier Numérique', email: 'ventes@example.test', telephone: '0200000001', actif: true },
  ],
};

const fixtureFor = (url, method) => {
  const parsed = new URL(url);
  const pathname = parsed.pathname.replace(/^\/api(?:\/v\d+)?/, '') || '/';
  if (method !== 'GET') return { id: 900, message: 'Réponse fictive de l’audit visuel' };
  if (pathname.includes('/auth/password/validate')) return { valid: false };
  if (pathname.includes('/notifications')) return [];
  if (/\/utilisateurs\/managers(?:\/|$)/.test(pathname)) return mock.managers;
  if (/\/utilisateurs(?:\/|$)/.test(pathname)) return [];
  if (/\/roles(?:\/|$)/.test(pathname)) return mock.roles;
  if (/\/services(?:\/|$)/.test(pathname)) return mock.services;
  if (/\/centres-cout(?:\/|$)/.test(pathname)) return mock.centres;
  if (/\/categories(?:\/|$)/.test(pathname)) return mock.categories;
  if (/\/fournisseurs(?:\/|$)/.test(pathname)) return mock.suppliers;
  if (/\/budgets(?:\/|$)/.test(pathname)) return [];
  if (/\/rapports(?:\/|$)/.test(pathname)) return { content: [], data: [], indicateurs: {} };
  return [];
};

const sleep = (ms) => delay(ms);
const screenshots = [];
const runtimeErrors = [];
const apiPaths = new Set();

const userFor = (roleCode) => ({
  id: `audit-${roleCode.toLowerCase()}`,
  matricule: `VISUEL-${roleCode}`,
  prenom: 'Camille',
  nom: 'Martin',
  email: 'camille.martin@example.test',
  role: roleCode,
  service: { id: 11, nom: 'Informatique' },
});

async function startFrontend() {
  const server = spawn(process.execPath, [viteCli, '--host', host, '--port', String(port), '--strictPort'], {
    cwd: frontendDir,
    stdio: 'ignore',
    windowsHide: true,
  });
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`Vite s’est arrêté avec le code ${server.exitCode}`);
    try {
      const response = await fetch(origin);
      if (response.ok) return server;
    } catch {
      // Le serveur démarre encore.
    }
    await sleep(300);
  }
  server.kill();
  throw new Error(`Vite n’a pas répondu sur ${origin} dans les 30 secondes`);
}

async function newPage(browser, viewport, roleCode = null) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: 1,
    isMobile: viewport.mobile,
    hasTouch: viewport.mobile,
    reducedMotion: 'reduce',
  });
  if (roleCode) {
    await context.addInitScript((user) => {
      localStorage.setItem('token', 'visual-audit-mock-token');
      localStorage.setItem('user', JSON.stringify(user));
    }, userFor(roleCode));
  }
  await context.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort('blockedbyclient');
    if (url.pathname.startsWith('/api/')) {
      apiPaths.add(`${request.method()} ${url.pathname}`);
      return route.fulfill({
        status: 200,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify(fixtureFor(request.url(), request.method())),
      });
    }
    return route.continue();
  });
  if (typeof context.routeWebSocket === 'function') {
    await context.routeWebSocket('ws://localhost:8080/ws', (socket) => socket.close({ code: 1000, reason: 'simulation visuelle' }));
  }
  const page = await context.newPage();
  page.on('pageerror', (error) => runtimeErrors.push(error.message));
  return { context, page };
}

async function capture(page, filePath, metadata) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await page.screenshot({ path: filePath, animations: 'disabled', caret: 'hide' });
  screenshots.push({ ...metadata, file: path.relative(frontendDir, filePath).replaceAll('\\', '/') });
}

async function openView(page, route) {
  await page.goto(`${origin}${route}`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
  await page.locator('#root').waitFor({ state: 'visible', timeout: 15_000 });
  await sleep(450);
}

async function getFirstVisibleDropdown(page) {
  const custom = page.locator('.custom-select__trigger:visible').first();
  if (await custom.count()) return { locator: custom, kind: 'custom' };
  const native = page.locator('select:visible').first();
  if (await native.count()) return { locator: native, kind: 'native' };
  return null;
}

async function prepareDropdown(page, module) {
  let control = await getFirstVisibleDropdown(page);
  if (control) return control;
  if (module.open) {
    const button = page.getByRole('button', { name: module.open }).first();
    if (await button.count() && await button.isVisible().catch(() => false)) {
      await button.click().catch(() => {});
      await sleep(250);
    }
  }
  control = await getFirstVisibleDropdown(page);
  return control;
}

async function captureDropdownStates(browser, viewport, module) {
  const { context, page } = await newPage(browser, viewport, 'ADMIN');
  const result = { module: module.name, viewport: viewport.name, states: [], note: '' };
  try {
    await openView(page, module.route);
    const control = await prepareDropdown(page, module);
    if (!control) {
      result.note = 'Aucune liste déroulante visible après ouverture de la vue et du formulaire prévu.';
      return result;
    }
    const stateDir = path.join(outputDir, 'selecteurs', module.name, viewport.name);
    const selectorName = `${module.name}-${control.kind}`;
    await capture(page, path.join(stateDir, 'normal.png'), { type: 'select-state', module: module.name, state: 'normal', viewport: viewport.name, selector: selectorName });
    result.states.push('normal');

    await control.locator.hover().catch(() => {});
    await capture(page, path.join(stateDir, 'survole.png'), { type: 'select-state', module: module.name, state: 'survole', viewport: viewport.name, selector: selectorName });
    result.states.push('survole');

    if (control.kind === 'native') {
      const options = await control.locator.locator('option').count();
      if (options > 1) await control.locator.selectOption({ index: 1 }).catch(() => {});
    } else {
      await control.locator.click().catch(() => {});
      const option = page.locator('.custom-select__option').filter({ hasNot: page.locator('.custom-select__check') }).first();
      if (await option.count()) {
        await option.click().catch(() => {});
      } else {
        await page.keyboard.press('Escape').catch(() => {});
      }
    }
    await sleep(180);
    await capture(page, path.join(stateDir, 'selectionnee.png'), { type: 'select-state', module: module.name, state: 'selectionnee', viewport: viewport.name, selector: selectorName });
    result.states.push('selectionnee');

    await control.locator.evaluate((element) => {
      element.dataset.auditWasDisabled = String(element.disabled);
      element.disabled = true;
      element.closest('.custom-select')?.classList.add('is-disabled');
    }).catch(() => {});
    await capture(page, path.join(stateDir, 'desactivee.png'), { type: 'select-state', module: module.name, state: 'desactivee', viewport: viewport.name, selector: selectorName });
    result.states.push('desactivee');
    await control.locator.evaluate((element) => {
      element.disabled = element.dataset.auditWasDisabled === 'true';
      delete element.dataset.auditWasDisabled;
      element.closest('.custom-select')?.classList.remove('is-disabled');
    }).catch(() => {});

    await control.locator.focus().catch(() => {});
    await capture(page, path.join(stateDir, 'focus.png'), { type: 'select-state', module: module.name, state: 'focus', viewport: viewport.name, selector: selectorName });
    result.states.push('focus');

    if (control.kind === 'custom') {
      await control.locator.click().catch(() => {});
      const option = page.locator('.custom-select__option').first();
      if (await option.count()) {
        await option.hover().catch(() => {});
        await capture(page, path.join(stateDir, 'option-survolee.png'), { type: 'select-state', module: module.name, state: 'option-survolee', viewport: viewport.name, selector: selectorName });
        result.states.push('option-survolee');
      }
    }
  } catch (error) {
    result.note = error.message;
  } finally {
    await context.close();
  }
  return result;
}

const vite = await startFrontend();
let browser;
const dropdownResults = [];
try {
  await mkdir(outputDir, { recursive: true });
  browser = await chromium.launch({ channel: 'msedge', headless: true });

  for (const viewport of viewports) {
    for (const pageSpec of pages) {
      const { context, page } = await newPage(browser, viewport, pageSpec.role ?? null);
      try {
        await openView(page, pageSpec.route);
        const routeSlug = pageSpec.name;
        await capture(
          page,
          path.join(outputDir, 'pages', routeSlug, viewport.name, 'page.png'),
          { type: 'page', page: routeSlug, route: pageSpec.route, role: pageSpec.role ?? null, viewport: viewport.name },
        );
      } catch (error) {
        runtimeErrors.push(`${pageSpec.name} ${viewport.name}: ${error.message}`);
      } finally {
        await context.close();
      }
    }

    for (const role of roles.filter((item) => item.code !== 'ADMIN')) {
      const { context, page } = await newPage(browser, viewport, role.code);
      try {
        await openView(page, '/menu');
        await capture(
          page,
          path.join(outputDir, 'roles', role.code.toLowerCase(), viewport.name, 'navigation.png'),
          { type: 'role-navigation', role: role.code, viewport: viewport.name },
        );
      } catch (error) {
        runtimeErrors.push(`navigation ${role.code} ${viewport.name}: ${error.message}`);
      } finally {
        await context.close();
      }
    }

    for (const module of dropdownModules) {
      dropdownResults.push(await captureDropdownStates(browser, viewport, module));
    }
  }
} finally {
  if (browser) await browser.close();
  vite.kill();
  await sleep(300);
}

const reportLines = [
  '# Rapport de captures UI — e-Procurement',
  '',
  `- Exécution : ${new Date().toLocaleString('fr-FR')}`,
  '- Sources : frontend actif uniquement ; API REST et WebSocket simulés dans le navigateur.',
  '- Comptes, mots de passe et JWT réels : aucun utilisé.',
  `- Captures de pages : ${screenshots.filter((item) => item.type === 'page').length}/56 attendues.`,
  `- Captures de navigation par rôle : ${screenshots.filter((item) => item.type === 'role-navigation').length}/12 attendues.`,
  `- Captures d’états de sélecteurs : ${screenshots.filter((item) => item.type === 'select-state').length}.`,
  `- Erreurs React navigateur : ${runtimeErrors.length}.`,
  '',
  '## Couverture des pages',
  '',
  ...pages.map((page) => `- ${page.route} — ${viewports.map((viewport) => screenshots.some((shot) => shot.type === 'page' && shot.page === page.name && shot.viewport === viewport.name) ? '✓' : '✗').join(' ')}`),
  '',
  '## États des sélecteurs',
  '',
  ...dropdownResults.map((item) => `- ${item.module} (${item.viewport}) : ${item.states.join(', ') || 'aucun'}${item.note ? ` — ${item.note}` : ''}`),
  '',
  '## Problèmes visuels observés',
  '',
  '_À compléter après revue des captures. Aucune correction UI n’a été appliquée._',
  '',
  '## Limites',
  '',
  '- Les sélecteurs natifs affichent parfois leur menu via le système d’exploitation ; le survol d’une option native n’est pas reproductible de façon fiable en capture headless.',
  '- Les données métier sont fictives et les API sont interceptées ; ces images servent à l’audit visuel, pas à vérifier les permissions ou les réponses backend.',
  '- Les états « désactivé » sont appliqués temporairement au DOM du navigateur pour la capture, sans modifier les fichiers de l’application.',
  '',
  '## Erreurs runtime',
  '',
  ...(runtimeErrors.length ? runtimeErrors.map((error) => `- ${error}`) : ['- Aucune erreur React capturée']),
  '',
  '## Appels API simulés',
  '',
  ...[...apiPaths].sort().map((apiPath) => `- ${apiPath}`),
  '',
  '## Fichiers capturés',
  '',
  ...screenshots.map((shot) => `- ${shot.file}`),
].join('\n');

await writeFile(path.join(outputDir, 'rapport-visuel.md'), reportLines, 'utf8');
await writeFile(path.join(outputDir, 'captures.json'), JSON.stringify({ screenshots, dropdownResults, runtimeErrors, apiPaths: [...apiPaths].sort() }, null, 2), 'utf8');

console.log(`Captures et rapport : ${path.relative(projectDir, outputDir)}`);
console.log(`Pages: ${screenshots.filter((item) => item.type === 'page').length}/56; navigation rôles: ${screenshots.filter((item) => item.type === 'role-navigation').length}/12; états sélecteurs: ${screenshots.filter((item) => item.type === 'select-state').length}; erreurs runtime: ${runtimeErrors.length}`);
