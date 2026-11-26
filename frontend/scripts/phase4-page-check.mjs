import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const host = '127.0.0.1';
const port = 4197;
const origin = `http://${host}:${port}`;
const target = process.argv[2];
const sizes = [
  ['1920x1080', 1920, 1080],
  ['1366x768', 1366, 768],
  ['768x1024', 768, 1024],
  ['390x844', 390, 844],
];
const budgets = [
  { budget_id: 101, centre_cout_id: 31, service_id: 11, service: 'Informatique', libelle: 'Équipements numériques', code: 'INFO-EQ', montant_alloue: 48000000, montant_engage: 33500000, seuil_alerte_pct: 80 },
  { budget_id: 102, centre_cout_id: 32, service_id: 11, service: 'Informatique', libelle: 'Licences et services', code: 'INFO-LIC', montant_alloue: 22000000, montant_engage: 19800000, seuil_alerte_pct: 80, alerte_seuil: true },
  { budget_id: 103, centre_cout_id: 33, service_id: 12, service: 'Finances', libelle: 'Fournitures comptables', code: 'FIN-FOU', montant_alloue: 12500000, montant_engage: 6900000, seuil_alerte_pct: 80 },
  { budget_id: 104, centre_cout_id: 34, service_id: 13, service: 'Ressources humaines', libelle: 'Formation', code: 'RH-FOR', montant_alloue: 18000000, montant_engage: 18700000, seuil_alerte_pct: 85 },
];
const users = [
  { id: 11, matricule: 'EMP-1042', prenom: 'Camille', nom: 'Ravel', email: 'camille.ravel@example.test', telephone: '020 11 22 33', roleCode: 'ADMIN', roleLibelle: 'Administrateur', service: '11', serviceNom: 'Informatique', actif: true },
  { id: 12, matricule: 'EMP-1088', prenom: 'Noa', nom: 'Morel', email: 'noa.morel@example.test', telephone: '020 22 33 44', roleCode: 'MANAGER', roleLibelle: 'Manager', service: '12', serviceNom: 'Finances', actif: true },
  { id: 13, matricule: 'EMP-1120', prenom: 'Inès', nom: 'Rami', email: 'ines.rami@example.test', telephone: '020 33 44 55', roleCode: 'DEMANDEUR', roleLibelle: 'Demandeur', service: '13', serviceNom: 'Ressources humaines', actif: false },
  { id: 14, matricule: 'EMP-1164', prenom: 'Sami', nom: 'Andri', email: 'sami.andri@example.test', telephone: '020 44 55 66', roleCode: 'SERVICE_ACHATS', roleLibelle: 'Service achats', service: '11', serviceNom: 'Informatique', actif: true },
  { id: 15, matricule: 'EMP-1191', prenom: 'Lina', nom: 'Fara', email: 'lina.fara@example.test', telephone: '020 55 66 77', roleCode: 'DEMANDEUR', roleLibelle: 'Demandeur', service: '12', serviceNom: 'Finances', actif: true },
];
const report = {
  indicateurs: { nombre_demandes: 148, demandes_rejetees: 9, taux_rejet_pct: 6.1, delai_moyen_traitement_jours: 3.4, depenses: 82940000 },
  parStatut: [{ statut: 'Réceptionnée', nombre: 74 }, { statut: 'Commandée', nombre: 31 }, { statut: 'Validée', nombre: 27 }, { statut: 'Rejetée', nombre: 9 }, { statut: 'Soumise', nombre: 7 }],
  parService: [{ service: 'Informatique', montant: 36200000 }, { service: 'Finances', montant: 21800000 }, { service: 'Ressources humaines', montant: 14600000 }, { service: 'Opérations', montant: 8400000 }],
  parFournisseur: [{ fournisseur: 'Atelier Numérique', montant: 22600000 }, { fournisseur: 'Papeterie des Îles', montant: 14300000 }, { fournisseur: 'Bureau Central', montant: 11800000 }],
  parCategorie: [{ categorie: 'Équipement', montant: 31100000 }, { categorie: 'Services', montant: 26800000 }, { categorie: 'Fournitures', montant: 23040000 }],
};
const services = [{ id: 11, nom: 'Informatique' }, { id: 12, nom: 'Finances' }, { id: 13, nom: 'Ressources humaines' }];
const roles = ['ADMIN', 'MANAGER', 'DEMANDEUR', 'SERVICE_ACHATS'].map((code, index) => ({ id: index + 1, code, libelle: code }));
const errors = [];
const viewportMetrics = [];

if (!['dashboard', 'utilisateurs', 'rapports'].includes(target)) throw new Error('Usage: node phase4-page-check.mjs dashboard|utilisateurs|rapports');
const routeByPage = { dashboard: '/menu', utilisateurs: '/menu/utilisateurs', rapports: '/menu/rapports' };
const vite = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), '--host', host, '--port', String(port), '--strictPort'], { cwd: root, stdio: 'ignore', windowsHide: true });
let browser;
try {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    try { if ((await fetch(origin)).ok) break; } catch { /* Vite démarrage */ }
    if (vite.exitCode !== null) throw new Error(`Vite arrêté: ${vite.exitCode}`);
    await delay(300);
  }
  browser = await chromium.launch({ headless: true });
  for (const [name, width, height] of sizes) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, isMobile: width < 850, hasTouch: width < 850, reducedMotion: 'reduce' });
    await context.addInitScript(() => {
      localStorage.setItem('token', 'phase4-visual-simulation');
      localStorage.setItem('user', JSON.stringify({ id: 'audit-admin', prenom: 'Camille', nom: 'Martin', role: 'ADMIN', service: { id: 11, nom: 'Informatique' } }));
    });
    await context.route('**/*', async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin !== origin) return route.abort('blockedbyclient');
      if (!url.pathname.startsWith('/api/')) return route.continue();
      const pathName = url.pathname.replace(/^\/api(?:\/v\d+)?/, '');
      let body = [];
      if (pathName.includes('/budgets')) body = budgets;
      else if (pathName.endsWith('/utilisateurs/managers')) body = [];
      else if (pathName.endsWith('/utilisateurs')) body = users;
      else if (pathName.endsWith('/roles')) body = roles;
      else if (pathName.endsWith('/services')) body = services;
      else if (pathName.endsWith('/rapports')) body = report;
      else if (pathName.includes('/notifications')) body = [];
      else if (req.method() !== 'GET') body = { message: 'Simulation visuelle' };
      await route.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify(body) });
    });
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(`${name}: ${error.message}`));
    await page.goto(`${origin}${routeByPage[target]}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.locator('#root').waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(700);
    if (target === 'dashboard') {
      await page.getByRole('button', { name: 'Centres', exact: true }).click();
      await page.getByRole('button', { name: 'Services', exact: true }).click();
      const details = page.getByRole('button', { name: /Détails des budgets/ });
      await details.click();
      await details.click();
    }
    if (target === 'utilisateurs') {
      await page.getByPlaceholder(/Nom, matricule/).fill('Camille');
      if (await page.locator('.users-mobile-card:visible').count() + await page.locator('.table-responsive:visible tbody tr').count() !== 1) throw new Error('La recherche ne filtre pas à un résultat');
      await page.getByPlaceholder(/Nom, matricule/).fill('');
      await page.locator('#users-role-filter').click();
      await page.getByRole('option', { name: 'ADMIN', exact: true }).click();
      if (await page.locator('.users-mobile-card:visible').count() + await page.locator('.table-responsive:visible tbody tr').count() !== 1) throw new Error('Le filtre de rôle ne fonctionne pas');
      await page.locator('#users-role-filter').click();
      await page.getByRole('option', { name: 'Tous les rôles', exact: true }).click();
      await page.locator('#users-status-filter').click();
      await page.getByRole('option', { name: 'Inactifs', exact: true }).click();
      if (await page.locator('.users-mobile-card:visible').count() + await page.locator('.table-responsive:visible tbody tr').count() !== 1) throw new Error('Le filtre de statut ne fonctionne pas');
      await page.locator('#users-status-filter').click();
      await page.getByRole('option', { name: 'Tous les statuts', exact: true }).click();
      if (width < 600 && await page.locator('.users-mobile-card').count() !== users.length) throw new Error('Nombre de fiches mobile inattendu');
      await page.getByRole('button', { name: "Modifier l'utilisateur Camille Ravel" }).click();
      await page.getByRole('heading', { name: 'Modifier un utilisateur' }).waitFor({ state: 'visible' });
      await page.getByRole('button', { name: 'Annuler' }).click();
    }
    if (target === 'rapports') {
      await page.locator('#reports-date-from').fill('2026-06-01');
      await page.locator('#reports-date-to').fill('2026-10-31');
      await page.getByRole('button', { name: 'Actualiser' }).click();
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Exporter CSV' }).click(),
      ]);
      if (!download.suggestedFilename().startsWith('rapport-e-procurement-')) throw new Error('Nom de fichier CSV inattendu');
    }
    const out = path.join(root, 'artifacts', 'phase4', target, 'after', name, 'page.png');
    await mkdir(path.dirname(out), { recursive: true });
    await page.screenshot({ path: out, fullPage: true, animations: 'disabled', caret: 'hide' });
    const metrics = await page.evaluate(() => ({
      viewport: innerWidth,
      document: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
      kpiGrid: document.querySelector('.dashboard-report-kpis') ? getComputedStyle(document.querySelector('.dashboard-report-kpis')).gridTemplateColumns : undefined,
      kpiWidths: [...document.querySelectorAll('.dashboard-report-kpis .dashboard-kpi-card')].map((card) => Math.round(card.getBoundingClientRect().width)),
    }));
    viewportMetrics.push({ viewport: name, ...metrics });
    if (metrics.document > width) errors.push(`${name}: débordement horizontal ${JSON.stringify(metrics)}`);
    console.log(`${target} ${name}: ${out} ${JSON.stringify(metrics)}`);
    await context.close();
  }
  if (errors.length) throw new Error(errors.join('\n'));
  await writeFile(path.join(root, 'artifacts', 'phase4', target, 'after', 'result.json'), JSON.stringify({ page: target, viewports: sizes.map(([name]) => name), viewportMetrics, runtimeErrors: errors, fixture: 'simulated only' }, null, 2), 'utf8');
} finally {
  if (browser) await browser.close();
  vite.kill();
}
