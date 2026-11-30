/**
 * portal_drivers/indeed_e2e.js — Full End-to-End Indeed Apply Driver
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

const INDEED_ROLES = [
  'Senior Manager',
  'Senior Operations Manager',
  'Program Manager',
  'Technical Program Manager',
  'Operations Transformation'
];

async function ensureIndeedLoggedIn(page) {
  try {
    console.log('[IndeedE2E] 🌐 Checking Indeed session status...');
    await page.goto('https://in.indeed.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await SLEEP(3000);

    const blockCheck = await isAuthOrBlockedPage(page);
    if (blockCheck.blocked && blockCheck.reason.startsWith('anti_bot')) {
      console.warn(`[IndeedE2E] ⚠️ Indeed blocked (${blockCheck.reason}) — skipping without bypass.`);
      return false;
    }

    const signInVisible = await page.locator('a[href*="secure.indeed.com/auth"]:visible, li.link-signin:visible, a:has-text("Sign in"):visible').first().isVisible({ timeout: 2000 }).catch(() => false);
    if (!signInVisible && !page.url().includes('secure.indeed.com/auth')) {
      console.log('[IndeedE2E] ✅ Verified Indeed session active.');
      return true;
    }

    if (!credentials?.indeed?.username) {
      console.warn('[IndeedE2E] ⚠️ Missing Indeed credentials.');
      return false;
    }

    await page.goto('https://secure.indeed.com/auth', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await SLEEP(3000);

    const emailInp = page.locator('input[type="email"], #ifl-InputFormField-3, input[name="__email"]').first();
    if (await emailInp.isVisible({ timeout: 3000 }).catch(() => false)) {
      console.log('[IndeedE2E] 🔑 Entering email...');
      await emailInp.fill(credentials.indeed.username);
      await SLEEP(600);
      await page.click('button[type="submit"]').catch(() => {});
      await SLEEP(3000);

      const passInp = page.locator('input[type="password"]').first();
      if (await passInp.isVisible({ timeout: 3000 }).catch(() => false) && credentials.indeed.password) {
        await passInp.fill(credentials.indeed.password);
        await SLEEP(600);
        await page.click('button[type="submit"]').catch(() => {});
        await SLEEP(4000);
      }
    }

    const postAuth = await isAuthOrBlockedPage(page);
    if (postAuth.blocked) {
      console.warn(`[IndeedE2E] ⚠️ Indeed still requires sign-in/OTP (${postAuth.reason}). Complete login in visible browser to enable Indeed Apply.`);
      return false;
    }
    return true;
  } catch (err) {
    console.warn(`[IndeedE2E] Login notice: ${err.message}`);
    return false;
  }
}

async function runIndeedE2E(page, context, maxApplications = 10) {
  console.log('\n======================================================================');
  console.log('💼 [INDEED E2E] STARTING END-TO-END INDEED APPLICATIONS');
  console.log('======================================================================');

  const loggedIn = await ensureIndeedLoggedIn(page);
  if (!loggedIn) {
    console.log('[IndeedE2E] 🏁 Indeed cycle skipped: sign-in/OTP or anti-bot gate active.');
    return 0;
  }

  const existing = getAllApplications();
  const appliedKeys = buildAppliedKeysSet(existing);

  let applicationsCount = 0;

  for (const role of INDEED_ROLES) {
    if (applicationsCount >= maxApplications) break;

    const encoded = encodeURIComponent(role);
    const searchUrl = `https://in.indeed.com/jobs?q=${encoded}&l=Bengaluru%2C+Karnataka&sc=0kf%3Aattr%28DSQF7%29%3B`; // Easily Apply filter
    console.log(`\n[IndeedE2E] 🔍 Searching: "${role}" on Indeed...`);
    await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 35000 });
    await SLEEP(3500);

    if ((await isAuthOrBlockedPage(page)).blocked) {
      console.warn('[IndeedE2E] ⚠️ Search blocked or redirected to auth — stopping.');
      break;
    }

    const jobCards = await page.locator('.job_seen_beacon, .resultContent, [data-jk]').all();
    console.log(`[IndeedE2E] Found ${jobCards.length} job cards for "${role}".`);

    for (const card of jobCards.slice(0, 8)) {
      if (applicationsCount >= maxApplications) break;

      let childPage = null;
      try {
        const titleEl = card.locator('h2.jobTitle, a[data-jk]').first();
        const compEl = card.locator('[data-testid="company-name"], .companyName').first();

        const title = (await titleEl.innerText().catch(() => '')).trim();
        const company = (await compEl.innerText().catch(() => 'Indeed Employer')).trim();

        if (!title || !company) continue;
        if (!isRoleRelevant(title)) {
          console.log(`[IndeedE2E] ⏭️ Skipping off-domain role: "${title}" @ ${company}`);
          continue;
        }

        const key = `${company.toLowerCase().trim()}::${title.toLowerCase().trim()}`;
        if (hasApplied(appliedKeys, company, title)) {
          console.log(`[IndeedE2E] ⏭️ Already applied to: "${title}" @ ${company}`);
          continue;
        }

        console.log(`\n[IndeedE2E] 📝 Reviewing & Applying: "${title}" @ ${company}`);
        await card.click().catch(() => {});
        await SLEEP(3000);

        const applyBtn = page.locator('#indeedApplyButton:visible, button:has-text("Apply now"):visible, button:has-text("Easily apply"):visible').first();
        if (await applyBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
          console.log(`[IndeedE2E] 🚀 Triggering Indeed Apply modal...`);

          const [openedPage] = await Promise.all([
            context.waitForEvent('page', { timeout: 5000 }).catch(() => null),
            applyBtn.click().catch(() => {})
          ]);
          childPage = openedPage;
          const targetPage = childPage || page;
          await SLEEP(3000);

          const authCheck = await isAuthOrBlockedPage(targetPage);
          if (authCheck.blocked) {
            console.log(`[IndeedE2E] ⏭️ Redirected to auth/block (${authCheck.reason}) — skipping log.`);
            continue;
          }

          const submitted = await resolveAndSubmitModal(targetPage, { company, title });
          const postAuthCheck = await isAuthOrBlockedPage(targetPage);
          const verified = !postAuthCheck.blocked && (submitted || await verifySubmissionSuccess(targetPage));

          if (verified) {
            logApplication({
              company,
              title,
              portal: 'indeed',
              url: targetPage.url(),
              time: new Date().toISOString(),
              status: 'submitted'
            });
            appliedKeys.add(key);
            applicationsCount++;
            console.log(`[IndeedE2E] ✅ SUBMISSION CONFIRMED: "${title}" @ ${company} (${applicationsCount}/${maxApplications})`);
          } else {
            console.log(`[IndeedE2E] ⚠️ Apply not confirmed (${postAuthCheck.blocked ? postAuthCheck.reason : 'modal incomplete'}) — not logging.`);
          }
        }
      } catch (err) {
        console.warn(`[IndeedE2E] ⚠️ Card skipped: ${err.message.slice(0, 80)}`);
      } finally {
        if (childPage && childPage !== page && !childPage.isClosed()) {
          await childPage.close().catch(() => {});
        }
        await closeAllExtraTabs(context, page);
      }
      await SLEEP(2500);
    }
  }

  console.log(`[IndeedE2E] 🏁 Indeed cycle complete: ${applicationsCount} new applications submitted.`);
  return applicationsCount;
}

module.exports = { runIndeedE2E };
