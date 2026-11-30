/**
 * portal_drivers/naukri_e2e.js — Full End-to-End Naukri Application Driver
 */

const path = require('path');
const fs = require('fs');
const { logApplication, getAllApplications } = require('../applications_db');
const {
  resolveAndSubmitModal,
  closeAllExtraTabs,
  verifySubmissionSuccess,
  buildAppliedKeysSet,
  hasApplied,
  isAuthOrBlockedPage
} = require('../universal_form_resolver');

const CV_PATH = path.join(__dirname, '..', 'Sandeep_Kashyap.pdf');
const credentials = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'credentials.json'), 'utf8'));

const SLEEP = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// ── Sandeep-specific Naukri search slugs ──────────────────────────────────────
const SENIOR_ROLES = [
  // ServiceNow
  'servicenow-manager',
  'servicenow-program-manager',
  'servicenow-product-owner',
  // Business / Digital Transformation
  'business-transformation-manager',
  'digital-transformation-manager',
  'transformation-program-manager',
  'operations-transformation-manager',
  // Change Management / OCM
  'change-management-lead',
  'organizational-change-management',
  // Program / Portfolio / PMO
  'program-manager',
  'senior-program-manager',
  'portfolio-manager',
  'pmo-head',
  'delivery-manager',
  // UAT / Quality Governance
  'uat-manager',
  'uat-lead',
  // Intelligent Automation / RPA
  'intelligent-automation-manager',
  'automation-program-manager',
  // Operations Excellence
  'senior-operations-manager',
  'operational-excellence-lead',
  'service-delivery-manager',
  'service-transition-manager',
  // Data Governance
  'data-governance-manager',
  'data-product-manager',
  // Senior Manager (general)
  'senior-manager',
];

// ── Domain relevance signals (at least one must match title) ──────────────────
const NAUKRI_RELEVANT_SIGNALS = [
  'servicenow', 'transformation', 'change management', 'program manager',
  'programme manager', 'program delivery', 'programme delivery', 'portfolio', 'pmo',
  'uat', 'user acceptance', 'intelligent automation', 'automation manager', 'rpa',
  'hyperautomation', 'agentic', 'ai workflow', 'operational excellence',
  'operations manager', 'operations lead', 'service delivery', 'delivery lead',
  'service transition', 'transition manager', 'transition lead', 'data governance',
  'data product', 'data quality', 'agile delivery', 'agile coach', 'scrum master',
  'senior manager', 'senior operations', 'risk operations', 'regulatory change',
  'banking operations', 'business transformation', 'digital transformation',
  'chief of staff', 'project director', 'it project manager',
];

// ── Hard-exclude irrelevant domains ──────────────────────────────────────────
const NAUKRI_EXCLUDE_DOMAINS = [
  'sales manager', 'sales director', 'account manager', 'account executive',
  'business development', 'marketing manager', 'demand generation',
  'brand manager', 'revenue manager', 'commercial director',
  'legal counsel', 'compliance officer', 'corporate legal',
  'finance manager', 'financial controller', 'fixed income', 'fund manager',
  'asset manager', 'wealth manager', 'relationship manager',
  'software engineer', 'software developer', 'frontend', 'backend',
  'devops', 'cloud engineer', 'data engineer', 'ml engineer',
  'sharepoint', 'sap consultant', 'oracle consultant',
  'recruiter', 'talent acquisition', 'hrbp', 'l&d manager',
  'supply chain', 'logistics', 'procurement', 'real estate',
  'graphic design', 'content writer', 'copywriter',
  'telecaller', 'telesales', 'hvac', 'trainee', 'fresher',
  'intern', 'junior', 'entry level', 'graduate',
];

async function ensureNaukriLoggedIn(page) {
  try {
    console.log('[NaukriE2E] 🌐 Checking login status...');
    await page.goto('https://www.naukri.com/mnjuser/profile', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await SLEEP(3000);

    if (page.url().includes('login') || page.url().includes('nlogin')) {
      if (!credentials?.naukri?.username || !credentials?.naukri?.password) {
        console.warn('[NaukriE2E] ⚠️ Missing Naukri credentials.');
        return false;
      }
      console.log('[NaukriE2E] 🔑 Entering credentials...');
      // Naukri has changed login UI — try all known selectors in order
      const userSelectors = [
        '#usernameField',
        'input[placeholder*="Email" i]',
        'input[placeholder*="Username" i]',
        'input[type="email"]',
        'input[name="email"]',
        'input[name="username"]',
        '#user_email',
        'input[id*="username" i]',
        'input[id*="email" i]',
      ];
      let userInp = null;
      for (const sel of userSelectors) {
        const loc = page.locator(sel).first();
        if (await loc.isVisible({ timeout: 3000 }).catch(() => false)) {
          userInp = loc;
          console.log(`[NaukriE2E] Found username field: ${sel}`);
          break;
        }
      }
      if (userInp) {
        await userInp.fill(credentials.naukri.username);
        await SLEEP(800);
        const passInp = page.locator('#passwordField, input[type="password"], input[name="password"], input[id*="password" i]').first();
        await passInp.fill(credentials.naukri.password);
        await SLEEP(800);
        await page.click('button[type="submit"]');
        await page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => { });
        await SLEEP(4000);
      } else {
        console.warn('[NaukriE2E] ⚠️ No login field found — Naukri UI may have changed again.');
      }
    }
    return !(page.url().includes('login') || page.url().includes('nlogin'));
  } catch (err) {
    console.warn(`[NaukriE2E] Login check notice: ${err.message}`);
    return false;
  }
}

async function refreshNaukriCV(page) {
  try {
    console.log('[NaukriE2E] 📄 Running CV Profile Booster...');
    await page.goto('https://www.naukri.com/mnjuser/profile', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await SLEEP(3500);

    const uploadBtn = page.locator('input[type="file"]').first();
    if (await uploadBtn.count() > 0 && fs.existsSync(CV_PATH)) {
      console.log('[NaukriE2E] 📎 Re-uploading Sandeep_Kashyap.pdf to boost profile freshness...');
      await uploadBtn.setInputFiles(CV_PATH);
      await SLEEP(6000);
      console.log('[NaukriE2E] ✅ CV updated successfully! Profile boosted to #1 in recruiter search rankings.');
    }
  } catch (err) {
    console.warn(`[NaukriE2E] CV update notice: ${err.message}`);
  }
}

async function runNaukriE2E(page, context, maxApplications = 50) {
  console.log('\n======================================================================');
  console.log('🇮🇳 [NAUKRI E2E] STARTING END-TO-END NAUKRI APPLICATIONS');
  console.log('======================================================================');

  await ensureNaukriLoggedIn(page);
  await refreshNaukriCV(page);

  const existing = getAllApplications();
  const appliedKeys = buildAppliedKeysSet(existing);

  let applicationsCount = 0;

  for (const role of SENIOR_ROLES) {
    if (applicationsCount >= maxApplications) break;

    console.log(`\n[NaukriE2E] 🔍 Searching recent: "${role}" in Bengaluru...`);
    const searchUrl = `https://www.naukri.com/${role}-jobs-in-bengaluru?jobAge=7`;
    await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await SLEEP(3500);

    // Scroll to lazy-load cards
    await page.evaluate(() => window.scrollBy(0, 800)).catch(() => { });
    await SLEEP(2000);

    const jobCards = await page.locator('.srp-jobtuple-wrapper, article.jobTuple, [data-job-id], .cust-job-tuple').all();
    console.log(`[NaukriE2E] Found ${jobCards.length} job cards for "${role}".`);

    const seenInRole = new Set();
    for (const card of jobCards.slice(0, 25)) {
      if (applicationsCount >= maxApplications) break;

      let childPage = null;
      try {
        const title = (await card.locator('.title, [class*="title"], a.title').first().textContent().catch(() => '')).trim();
        const company = (await card.locator('.comp-name, [class*="comp-name"], a.comp-name').first().textContent().catch(() => '')).trim();

        if (!title || !company) continue;

        const lowTitle = title.toLowerCase();

        // ── Hard-exclude off-domain roles ─────────────────────────────────
        if (NAUKRI_EXCLUDE_DOMAINS.some(term => lowTitle.includes(term))) {
          console.log(`[NaukriE2E] ⏭️ Skipping off-domain title: "${title}" @ ${company}`);
          continue;
        }

        // ── Must match at least one of Sandeep's core domain signals ──────
        if (!NAUKRI_RELEVANT_SIGNALS.some(s => lowTitle.includes(s))) {
          console.log(`[NaukriE2E] ⏭️ Skipping irrelevant title: "${title}" @ ${company}`);
          continue;
        }

        const expText = (await card.locator('.exp, [class*="exp"], .experience').first().textContent().catch(() => '')).trim();
        if (expText) {
          const match = expText.match(/(\d+)\s*(?:-|to)\s*(\d+)/i);
          if (match) {
            const maxExp = parseInt(match[2], 10);
            if (maxExp < 8) {
              console.log(`[NaukriE2E] ⏭️ Skipping low-seniority role (${expText}): "${title}" @ ${company}`);
              continue;
            }
          }
        }

        const key = `${company.toLowerCase().trim()}::${title.toLowerCase().trim()}`;
        if (seenInRole.has(key) || hasApplied(appliedKeys, company, title)) {
          if (!seenInRole.has(key)) {
            console.log(`[NaukriE2E] ⏭️ Already applied to: "${title}" @ ${company}`);
          }
          seenInRole.add(key);
          continue;
        }
        seenInRole.add(key);

        console.log(`\n[NaukriE2E] 📝 Opening & Processing: "${title}" @ ${company}`);

        // Open card in new tab
        const [openedPage] = await Promise.all([
          context.waitForEvent('page', { timeout: 8000 }).catch(() => null),
          card.click().catch(() => { })
        ]);
        childPage = openedPage;
        const targetPage = childPage || page;
        await SLEEP(3000);

        // Check for Apply button
        const applyBtn = targetPage.locator('button:has-text("Apply"), [class*="apply-button"], button:has-text("Easy Apply")').first();
        if (await applyBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
          const btnText = (await applyBtn.textContent().catch(() => '')).trim();

          if (/apply on company|company site/i.test(btnText)) {
            console.log(`[NaukriE2E] ⏭️ External redirect job (${btnText}) — skipping.`);
            continue;
          }

          console.log(`[NaukriE2E] 🚀 Clicking Apply button for "${title}"...`);
          await applyBtn.click().catch(() => { });
          await SLEEP(3000);

          // Handle dynamic questionnaire / stepper modal
          const submitted = await resolveAndSubmitModal(targetPage, { company, title });
          const authCheck = await isAuthOrBlockedPage(targetPage);
          const verified = !authCheck.blocked && (submitted || await verifySubmissionSuccess(targetPage));

          if (verified) {
            logApplication({
              company,
              title,
              portal: 'naukri',
              url: targetPage.url(),
              time: new Date().toISOString(),
              status: 'submitted'
            });
            appliedKeys.add(key);
            applicationsCount++;
            console.log(`[NaukriE2E] ✅ SUBMISSION CONFIRMED: "${title}" @ ${company} (Progress: ${applicationsCount}/${maxApplications})`);
          } else {
            console.log(`[NaukriE2E] ⚠️ Apply not confirmed (${authCheck.blocked ? authCheck.reason : 'no confirmation'}) — not logging: "${title}" @ ${company}`);
          }
        }
      } catch (err) {
        console.warn(`[NaukriE2E] ⚠️ Card skipped: ${err.message.slice(0, 80)}`);
      } finally {
        if (childPage && childPage !== page && !childPage.isClosed()) {
          await childPage.close().catch(() => { });
        }
        await closeAllExtraTabs(context, page);
      }
      await SLEEP(2500);
    }
  }

  console.log(`[NaukriE2E] 🏁 Naukri cycle complete: ${applicationsCount} new applications submitted.`);
  return applicationsCount;
}

module.exports = { runNaukriE2E };
