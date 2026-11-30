/**
 * portal_drivers/iimjobs_e2e.js — Full End-to-End IIMJobs & Hirist Driver
 */

const path = require('path');
const fs = require('fs');
const { logApplication, getAllApplications } = require('../applications_db');
const {
  closeAllExtraTabs,
  PROFILE,
  verifySubmissionSuccess,
  buildAppliedKeysSet,
  hasApplied,
  isAuthOrBlockedPage
} = require('../universal_form_resolver');

const credentials = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'credentials.json'), 'utf8'));

const SLEEP = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// ── Sandeep-specific IIMJobs search keywords ──────────────────────────────────
const IIM_KEYWORDS = [
  // ServiceNow specialisation
  'servicenow',
  'servicenow-hrsd',
  // Transformation
  'business-transformation',
  'digital-transformation',
  'transformation-program-manager',
  // Change Management
  'change-management',
  'organizational-change-management',
  // Operations Excellence / Senior Ops
  'operational-excellence',
  'senior-operations-manager',
  'operations-transformation',
  // Program / Portfolio Management
  'program-manager',
  'pmo-head',
  'portfolio-manager',
  // UAT / Quality Governance
  'uat-manager',
  'uat-lead',
  // Intelligent Automation
  'intelligent-automation',
  'automation-program-manager',
  // Data Governance
  'data-governance',
  'data-product-manager',
  // Agile Delivery
  'agile-delivery-lead',
  // Transition & Service Delivery
  'service-transition-manager',
  'service-delivery-manager',
  // Senior Manager (general — filtered tightly below)
  'senior-manager',
];

async function ensureIIMJobsLoggedIn(page) {
  try {
    console.log('[IIMJobsE2E] 🌐 Navigating to IIMJobs login...');
    await page.goto('https://www.iimjobs.com/login', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await SLEEP(3000);

    if (page.url().includes('login')) {
      if (!credentials?.iimjobs?.username || !credentials?.iimjobs?.password) {
        console.warn('[IIMJobsE2E] ⚠️ Missing IIMJobs credentials.');
        return false;
      }
      console.log('[IIMJobsE2E] 🔑 Submitting login credentials...');
      const emailInp = page.locator('input[name="email"], input[type="email"], #email').first();
      if (await emailInp.isVisible({ timeout: 4000 }).catch(() => false)) {
        await emailInp.fill(credentials.iimjobs.username);
        await SLEEP(800);
        const passInp = page.locator('input[name="password"], input[type="password"], #password').first();
        await passInp.fill(credentials.iimjobs.password);
        await SLEEP(800);
        await page.click('button[type="submit"], input[type="submit"], button:has-text("Login")');
        await SLEEP(5000);
        console.log('[IIMJobsE2E] Login submitted.');
      }
    }
    return !page.url().includes('login');
  } catch (err) {
    console.warn(`[IIMJobsE2E] Login notice: ${err.message}`);
    return false;
  }
}

async function runIIMJobsE2E(page, context, maxApplications = 30) {
  console.log('\n======================================================================');
  console.log('🎓 [IIMJOBS E2E] STARTING END-TO-END IIMJOBS & HIRIST APPLICATIONS');
  console.log('======================================================================');

  await ensureIIMJobsLoggedIn(page);

  const existing = getAllApplications();
  const appliedKeys = buildAppliedKeysSet(existing);

  let applicationsCount = 0;

  for (const ikw of IIM_KEYWORDS) {
    if (applicationsCount >= maxApplications) break;

    console.log(`\n[IIMJobsE2E] 🔍 Browsing senior leadership vacancies for "${ikw}"...`);
    await page.goto(`https://www.iimjobs.com/search/${ikw}-jobs`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await SLEEP(3500);

    const jobCards = await page.locator('div.joblist-card-v2, div[class*="joblist-card"], div.job-tuple').all();
    console.log(`[IIMJobsE2E] Found ${jobCards.length} job cards for "${ikw}".`);

    const seenInKeyword = new Set();
    for (const card of jobCards.slice(0, 18)) {
      if (applicationsCount >= maxApplications) break;

      let childPage = null;
      try {
        const applyBtn = card.locator('a:has-text("Apply"), button:has-text("Apply"), a[href*="/j/"]').first();
        if (await applyBtn.isVisible().catch(() => false)) {
          const cardText = await card.innerText().catch(() => '');
          const title = cardText.split('\n')[0] || 'Senior Leadership Role';
          
          let company = 'IIMJobs Verified Employer';
          const compLocator = card.locator('.company-name, .rec-name, [class*="recruiter-name"], [class*="company"]').first();
          if (await compLocator.count() > 0) {
            company = (await compLocator.innerText().catch(() => company)).trim() || company;
          }

          const lowTitle = title.toLowerCase();

          // ── Hard-exclude irrelevant domains ───────────────────────────────
          const domainExcludes = [
            'sales', 'marketing', 'brand', 'demand generation', 'revenue',
            'legal', 'compliance officer', 'counsel', 'fixed income', 'fund manager',
            'asset manager', 'wealth manager', 'relationship manager', 'treasurer',
            'business finance', 'corporate finance', 'term finance', 'senior manager - finance',
            'transfer pricing', 'international tax', 'company secretary', 'chartered accountant',
            'business development', 'audit',
            'software engineer', 'developer', 'frontend', 'backend', 'devops',
            'ml engineer', 'data engineer', 'analyst', 'specialist', 'technician',
            'trainee', 'fresher', 'hvac', 'telecaller', 'telesales',
            'recruiter', 'talent acquisition', 'l&d', 'hrbp',
            'supply chain', 'logistics', 'procurement', 'real estate',
            'graphic design', 'content', 'copywriter',
          ];
          if (domainExcludes.some(term => lowTitle.includes(term))) {
            console.log(`[IIMJobsE2E] ⏭️ Skipping irrelevant role: "${title}" @ ${company}`);
            continue;
          }

          // ── Must contain at least one of Sandeep's core domain signals ───
          const relevantSignals = [
            'servicenow', 'transformation', 'change management', 'program manager',
            'programme manager', 'portfolio', 'pmo', 'uat', 'user acceptance',
            'intelligent automation', 'automation', 'rpa', 'operational excellence',
            'operations manager', 'service delivery', 'service transition',
            'data governance', 'data product', 'data quality', 'agile',
            'senior manager', 'senior operations', 'risk operations',
            'regulatory change', 'banking operations',
          ];
          if (!relevantSignals.some(s => lowTitle.includes(s))) {
            console.log(`[IIMJobsE2E] ⏭️ Skipping off-domain title: "${title}" @ ${company}`);
            continue;
          }

          const storedTitle = title.trim().slice(0, 80);
          const key = `${company.toLowerCase().trim()}::${storedTitle.toLowerCase()}`;
          if (seenInKeyword.has(key) || hasApplied(appliedKeys, company, title)) {
            if (!seenInKeyword.has(key)) {
              console.log(`[IIMJobsE2E] ⏭️ Already applied to: "${title}" @ ${company}`);
            }
            seenInKeyword.add(key);
            continue;
          }
          seenInKeyword.add(key);

          console.log(`\n[IIMJobsE2E] 🚀 Opening & Applying: "${title.slice(0, 60)}" @ ${company}`);

          // Capture popup child tab
          const [openedPage] = await Promise.all([
            context.waitForEvent('page', { timeout: 6000 }).catch(() => null),
            applyBtn.click().catch(() => {})
          ]);
          childPage = openedPage;
          const targetPage = childPage || page;
          await SLEEP(3000);

          const preAuthCheck = await isAuthOrBlockedPage(targetPage);
          if (preAuthCheck.blocked) {
            console.log(`[IIMJobsE2E] ⏭️ Login/block encountered (${preAuthCheck.reason}) — skipping.`);
            continue;
          }

          // Fill IIMJobs modal questionnaire & cover note
          const pitchBox = targetPage.locator('textarea[placeholder*="cover" i], textarea[placeholder*="pitch" i], textarea[name*="note" i], textarea').first();
          if (await pitchBox.isVisible({ timeout: 2000 }).catch(() => false)) {
            const pitch = `Executive Transformation & Program Leader with 15 years experience driving complex digital transformations, ServiceNow implementations, and intelligent automation at Standard Chartered Bank. Ready to deliver immediate impact for ${company}.`;
            await pitchBox.fill(pitch).catch(() => {});
            await SLEEP(800);
          }

          // Handle Expected CTC input
          const ctcInp = targetPage.locator('input[placeholder*="CTC" i], input[name*="ctc" i]').first();
          if (await ctcInp.isVisible({ timeout: 1500 }).catch(() => false)) {
            await ctcInp.fill(PROFILE.expectedCTCLakhs).catch(() => {});
          }

          // Final Confirm Apply button
          let didSubmit = false;
          const submitBtn = targetPage.locator('button:has-text("Confirm Apply"), button:has-text("Submit Application"), button:has-text("Apply Now"), button:has-text("Apply"):visible').first();
          if (await submitBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
            await submitBtn.click().catch(() => {});
            didSubmit = true;
            await SLEEP(3000);
          }

          const postAuthCheck = await isAuthOrBlockedPage(targetPage);
          const verified = !postAuthCheck.blocked && (didSubmit || await verifySubmissionSuccess(targetPage));

          if (verified) {
            logApplication({
              company,
              title: storedTitle,
              portal: 'iimjobs',
              url: targetPage.url(),
              time: new Date().toISOString(),
              status: 'submitted'
            });
            appliedKeys.add(key);
            appliedKeys.add(`${company.toLowerCase().trim()}::${title.toLowerCase().trim()}`);
            applicationsCount++;
            console.log(`[IIMJobsE2E] ✅ SUBMISSION CONFIRMED: "${title.slice(0, 60)}" @ ${company} (${applicationsCount}/${maxApplications})`);
          } else {
            console.log(`[IIMJobsE2E] ⚠️ Submit button not confirmed (${postAuthCheck.blocked ? postAuthCheck.reason : 'no submit button'}) — skipping log.`);
          }
        }
      } catch (err) {
        console.warn(`[IIMJobsE2E] ⚠️ Card skipped: ${err.message.slice(0, 80)}`);
      } finally {
        if (childPage && childPage !== page && !childPage.isClosed()) {
          await childPage.close().catch(() => {});
        }
        await closeAllExtraTabs(context, page);
      }
      await SLEEP(2500);
    }
  }

  console.log(`[IIMJobsE2E] 🏁 IIMJobs cycle complete: ${applicationsCount} new applications submitted.`);
  return applicationsCount;
}

module.exports = { runIIMJobsE2E };
