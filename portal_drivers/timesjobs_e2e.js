/**
 * portal_drivers/timesjobs_e2e.js — Full End-to-End TimesJobs Driver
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
  isAuthOrBlockedPage
} = require('../universal_form_resolver');

const credentials = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'credentials.json'), 'utf8'));

const SLEEP = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function ensureTimesJobsLoggedIn(page) {
  try {
    console.log('[TimesJobsE2E] 🌐 Checking TimesJobs session...');
    await page.goto('https://www.timesjobs.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await SLEEP(2500);

    const loginVisible = await page.locator('a:has-text("Login"):visible, button:has-text("Login"):visible').first().isVisible({ timeout: 2000 }).catch(() => false);
    if (!loginVisible) {
      return true;
    }

    if (!credentials?.timesjobs?.username || !credentials?.timesjobs?.password) {
      console.warn('[TimesJobsE2E] ⚠️ Missing credentials.timesjobs in credentials.json — skipping.');
      return false;
    }

    await page.goto('https://www.timesjobs.com/candidate/login.html', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await SLEEP(3000);

    const userInp = page.locator('#j_username, input[name="j_username"], input[type="email"]:visible, input[type="text"]:visible').first();
    if (await userInp.isVisible({ timeout: 3000 }).catch(() => false)) {
      console.log('[TimesJobsE2E] 🔑 Entering credentials...');
      await userInp.fill(credentials.timesjobs.username);
      await SLEEP(600);
      const passInp = page.locator('#j_password, input[type="password"]:visible').first();
      await passInp.fill(credentials.timesjobs.password);
      await SLEEP(600);
      await page.click('button[type="submit"], input[type="submit"], .btn-submit');
      await page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
      await SLEEP(3000);
    }
    return !(await isAuthOrBlockedPage(page)).blocked;
  } catch (err) {
    console.warn(`[TimesJobsE2E] Login notice: ${err.message}`);
    return false;
  }
}

async function runTimesJobsE2E(page, context, maxApplications = 10) {
  console.log('\n======================================================================');
  console.log('⏰ [TIMESJOBS E2E] STARTING END-TO-END TIMESJOBS APPLICATIONS');
  console.log('======================================================================');

  const loggedIn = await ensureTimesJobsLoggedIn(page);
  if (!loggedIn) {
    console.log('[TimesJobsE2E] 🏁 TimesJobs cycle skipped: session/credentials unavailable.');
    return 0;
  }

  const existing = getAllApplications();
  const appliedKeys = buildAppliedKeysSet(existing);

  let applicationsCount = 0;

  const TIMESJOBS_ROLES = [
    'Senior Manager',
    'Senior Operations Manager',
    'Program Manager',
    'Technical Program Manager'
  ];

  try {
    for (const role of TIMESJOBS_ROLES) {
      if (applicationsCount >= maxApplications) break;

      const encoded = encodeURIComponent(`"${role}"`);
      const searchUrl = `https://www.timesjobs.com/job-search?keywords=${encoded}&location=Bengaluru`;
      console.log(`\n[TimesJobsE2E] 🔍 Searching: "${role}" in Bengaluru...`);
      await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await SLEEP(5000);

      const jobCards = await page.locator('.job-bx, .job-tuple, .srp-listing, [class*="job-card"]').all();
      console.log(`[TimesJobsE2E] Found ${jobCards.length} job cards for "${role}".`);

      const seenInRole = new Set();
      for (const card of jobCards.slice(0, 8)) {
        if (applicationsCount >= maxApplications) break;

        try {
          const titleEl = card.locator('h2 a, .job-title, h3, h2').first();
          const compEl = card.locator('h3.joblist-comp-name, .company-name, [class*="company"]').first();

          const title = (await titleEl.innerText().catch(() => '')).trim();
          const company = (await compEl.innerText().catch(() => 'TimesJobs Employer')).trim();

          if (!title || !company) continue;
          if (!isRoleRelevant(title)) continue;

          const key = `${company.toLowerCase().trim()}::${title.toLowerCase().trim()}`;
          if (seenInRole.has(key) || hasApplied(appliedKeys, company, title)) {
            if (!seenInRole.has(key)) {
              console.log(`[TimesJobsE2E] ⏭️ Already applied to: "${title}" @ ${company}`);
            }
            seenInRole.add(key);
            continue;
          }
          seenInRole.add(key);

          const applyBtn = card.locator('a:has-text("Apply"):visible, button:has-text("Apply"):visible').first();
          if (await applyBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
            console.log(`\n[TimesJobsE2E] 🚀 Submitting Application for "${title}" @ ${company}...`);
            await applyBtn.click().catch(() => {});
            await SLEEP(2500);

            if ((await isAuthOrBlockedPage(page)).blocked) {
              console.log(`[TimesJobsE2E] ⏭️ Auth wall triggered — skipping "${title}" @ ${company}`);
              continue;
            }

            const submitted = await resolveAndSubmitModal(page, { company, title });
            const verified = !(await isAuthOrBlockedPage(page)).blocked && (submitted || await verifySubmissionSuccess(page));

            if (verified) {
              logApplication({
                company,
                title,
                portal: 'timesjobs',
                url: page.url(),
                time: new Date().toISOString(),
                status: 'submitted'
              });
              appliedKeys.add(key);
              applicationsCount++;
              console.log(`[TimesJobsE2E] ✅ SUBMISSION CONFIRMED: "${title}" @ ${company} (${applicationsCount}/${maxApplications})`);
            }
          }
        } catch (err) {
          console.warn(`[TimesJobsE2E] ⚠️ Card skipped: ${err.message.slice(0, 80)}`);
        } finally {
          await closeAllExtraTabs(context, page);
        }
        await SLEEP(2000);
      }
    }
  } catch (err) {
    console.error(`[TimesJobsE2E] Error: ${err.message}`);
  }

  console.log(`[TimesJobsE2E] 🏁 TimesJobs cycle complete: ${applicationsCount} new applications submitted.`);
  return applicationsCount;
}

module.exports = { runTimesJobsE2E };
