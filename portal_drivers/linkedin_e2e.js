/**
 * portal_drivers/linkedin_e2e.js — Full End-to-End LinkedIn Easy Apply Driver
 */

const path = require('path');
const fs = require('fs');
const { logApplication, getAllApplications } = require('../applications_db');
const { isRoleRelevant } = require('../role_relevance_filter');
const {
  resolveAndSubmitModal,
  closeAllExtraTabs,
  verifySubmissionSuccess,
  buildAppliedKeysSet,
  hasApplied,
  isAuthOrBlockedPage,
  ensureLinkedInLoggedIn
} = require('../universal_form_resolver');

const credentials = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'credentials.json'), 'utf8'));

const SLEEP = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const LINKEDIN_ROLES = [
  'Senior Manager',
  'Senior Operations Manager',
  'Program Manager',
  'Technical Program Manager',
  'Transformation Director',
  'ServiceNow Manager',
  'Head of Operations'
];

async function runLinkedInE2E(page, context, maxApplications = 10) {
  console.log('\n======================================================================');
  console.log('💼 [LINKEDIN E2E] STARTING END-TO-END EASY APPLY SUBMISSIONS');
  console.log('======================================================================');

  const loggedIn = await ensureLinkedInLoggedIn(page, credentials, 'LinkedInE2E');
  if (!loggedIn) {
    console.warn('[LinkedInE2E] Session not logged in or requires checkpoint/2FA. Skipping cycle.');
    return 0;
  }

  const existing = getAllApplications();
  const appliedKeys = buildAppliedKeysSet(existing);

  let applicationsCount = 0;

  for (const role of LINKEDIN_ROLES) {
    if (applicationsCount >= maxApplications) break;

    const encoded = encodeURIComponent(role);
    const searchUrl = `https://www.linkedin.com/jobs/search/?keywords=${encoded}&location=Bengaluru&f_AL=true`;
    console.log(`\n[LinkedInE2E] 🔍 Searching Easy Apply for "${role}" in Bengaluru...`);
    await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 35000 });
    await SLEEP(4000);

    const authCheck = await isAuthOrBlockedPage(page);
    if (authCheck.blocked) {
      console.warn(`[LinkedInE2E] ⚠️ Auth/block encountered (${authCheck.reason}) — stopping cycle.`);
      break;
    }

    // Wait for jobs container or list to render
    await page.waitForSelector('ul.scaffold-layout__list-container, .jobs-search-results-list, [data-occludable-job-id], [data-job-id], .job-card-container, .jobs-search-results__list-item', { timeout: 8000 }).catch(() => {});

    // Scroll to populate job card list
    await page.evaluate(() => window.scrollBy(0, 700)).catch(() => {});
    await SLEEP(2000);

    const jobCards = await page.locator('.jobs-search-results__list-item, .job-card-container, [data-job-id], li[data-occludable-job-id], .scaffold-layout__list-container > li, .job-card-job-posting-card-wrapper').all();
    console.log(`[LinkedInE2E] Found ${jobCards.length} Easy Apply cards for "${role}".`);

    const seenInRole = new Set();
    for (const card of jobCards.slice(0, 12)) {
      if (applicationsCount >= maxApplications) break;

      try {
        await card.scrollIntoViewIfNeeded().catch(() => {});
        const titleEl = card.locator('.job-card-list__title, .artdeco-entity-lockup__title, strong, a[data-control-name="job_card_click"], a[href*="/jobs/view/"]').first();
        const compEl = card.locator('.job-card-container__primary-description, .artdeco-entity-lockup__subtitle, .job-card-container__company-name').first();

        const title = (await titleEl.innerText().catch(() => '')).split('\n')[0].trim();
        const company = (await compEl.innerText().catch(() => 'LinkedIn Employer')).split('\n')[0].trim();

        if (!title || !company) continue;
        if (!isRoleRelevant(title)) {
          console.log(`[LinkedInE2E] ⏭️ Skipping off-domain role: "${title}" @ ${company}`);
          continue;
        }

        const key = `${company.toLowerCase().trim()}::${title.toLowerCase().trim()}`;
        if (seenInRole.has(key) || hasApplied(appliedKeys, company, title)) {
          if (!seenInRole.has(key)) {
            console.log(`[LinkedInE2E] ⏭️ Already applied to: "${title}" @ ${company}`);
          }
          seenInRole.add(key);
          continue;
        }
        seenInRole.add(key);

        console.log(`\n[LinkedInE2E] 📝 Reviewing: "${title}" @ ${company}`);
        await card.click().catch(() => {});
        await SLEEP(2500);

        // Click Easy Apply button
        const easyApplyBtn = page.locator('button.jobs-apply-button:visible, button:has-text("Easy Apply"):visible').first();
        if (await easyApplyBtn.isVisible({ timeout: 2500 }).catch(() => false)) {
          console.log(`[LinkedInE2E] 🚀 Triggering Easy Apply modal...`);
          await easyApplyBtn.click().catch(() => {});
          await SLEEP(2500);

          // Solve modal wizard
          const submitted = await resolveAndSubmitModal(page, { company, title, maxSteps: 6 });
          const verified = !(await isAuthOrBlockedPage(page)).blocked && (submitted || await verifySubmissionSuccess(page));

          // Dismiss any remaining dialog / feedback
          const dismissBtn = page.locator('button[aria-label="Dismiss"], button:has-text("Done")').first();
          if (await dismissBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
            await dismissBtn.click().catch(() => {});
            await SLEEP(1000);
          }

          if (verified) {
            logApplication({
              company,
              title,
              portal: 'linkedin_easy_apply',
              url: page.url(),
              time: new Date().toISOString(),
              status: 'submitted'
            });
            appliedKeys.add(key);
            applicationsCount++;
            console.log(`[LinkedInE2E] ✅ SUBMISSION CONFIRMED: "${title}" @ ${company} (${applicationsCount}/${maxApplications})`);
          } else {
            console.log(`[LinkedInE2E] ⚠️ Easy Apply not completed for "${title}" @ ${company}`);
          }
        }
      } catch (err) {
        console.warn(`[LinkedInE2E] ⚠️ Card skipped: ${err.message.slice(0, 80)}`);
      } finally {
        await closeAllExtraTabs(context, page);
      }
      await SLEEP(3000);
    }
  }

  console.log(`[LinkedInE2E] 🏁 LinkedIn cycle complete: ${applicationsCount} new applications submitted.`);
  return applicationsCount;
}

module.exports = { runLinkedInE2E };
