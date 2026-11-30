/**
 * portal_drivers/foundit_e2e.js — Full End-to-End Foundit (Monster India) Driver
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

const FOUNDIT_ROLES = [
  'Senior Manager',
  'Senior Operations Manager',
  'Program Manager',
  'Technical Program Manager',
  'Operations Transformation',
  'ServiceNow Practice Lead'
];

async function ensureFounditLoggedIn(page) {
  try {
    console.log('[FounditE2E] 🌐 Navigating to Foundit seeker dashboard...');
    await page.goto('https://www.foundit.in/seeker/dashboard', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await SLEEP(3000);

    const cookieBtn = page.locator('#acceptAll').first();
    if (await cookieBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
      await cookieBtn.click().catch(() => {});
      await SLEEP(500);
    }

    const preCheck = await isAuthOrBlockedPage(page);
    if (preCheck.blocked && preCheck.reason.startsWith('anti_bot')) {
      console.warn(`[FounditE2E] ⚠️ Access blocked (${preCheck.reason}) — skipping without bypass.`);
      return false;
    }

    if (page.url().includes('login') || page.url().includes('rio') || page.url().includes('sign-out')) {
      if (!credentials?.foundit?.username || !credentials?.foundit?.password) {
        console.warn('[FounditE2E] ⚠️ Missing Foundit credentials.');
        return false;
      }
      console.log('[FounditE2E] 🔑 Submitting login credentials...');
      const loginViaPasswordBtn = page.locator('text=Login via Password').first();
      if (await loginViaPasswordBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
        await loginViaPasswordBtn.click();
        await SLEEP(1200);
      }
      const userInp = page.locator('#userName, input[name="userName"]').first();
      const passInp = page.locator('#password, input[name="password"]').first();
      if (await userInp.isVisible({ timeout: 4000 }).catch(() => false)) {
        await userInp.click().catch(() => {});
        await userInp.fill('').catch(() => {});
        await userInp.pressSequentially(credentials.foundit.username, { delay: 15 }).catch(async () => {
          await userInp.fill(credentials.foundit.username).catch(() => {});
        });
        await SLEEP(400);
        await passInp.click().catch(() => {});
        await passInp.fill('').catch(() => {});
        await passInp.pressSequentially(credentials.foundit.password, { delay: 15 }).catch(async () => {
          await passInp.fill(credentials.foundit.password).catch(() => {});
        });
        await SLEEP(600);
        await page.locator('#loginSubmit').click({ force: true }).catch(() => {});
        await page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
        await SLEEP(4000);
      }
    }

    const postCheck = await isAuthOrBlockedPage(page);
    if (postCheck.blocked) {
      console.warn(`[FounditE2E] ⚠️ Foundit login did not complete (${postCheck.reason}). Skipping authenticated apply.`);
      return false;
    }
    return true;
  } catch (err) {
    console.warn(`[FounditE2E] Login notice: ${err.message}`);
    return false;
  }
}

async function runFounditE2E(page, context, maxApplications = 15) {
  console.log('\n======================================================================');
  console.log('🦖 [FOUNDIT E2E] STARTING END-TO-END FOUNDIT APPLICATIONS');
  console.log('======================================================================');

  const loggedIn = await ensureFounditLoggedIn(page);
  if (!loggedIn) {
    console.log('[FounditE2E] 🏁 Foundit skipped: login/session unavailable.');
    return 0;
  }

  const existing = getAllApplications();
  const appliedKeys = buildAppliedKeysSet(existing);

  let applicationsCount = 0;

  for (const role of FOUNDIT_ROLES) {
    if (applicationsCount >= maxApplications) break;

    const encoded = encodeURIComponent(role);
    const searchUrl = `https://www.foundit.in/srp/results?query=${encoded}&locations=Bengaluru`;
    console.log(`\n[FounditE2E] 🔍 Searching: "${role}" on Foundit...`);
    await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await SLEEP(4000);

    const jobCards = await page.locator('.cardContainer, .srpCard, .job-card, .card-body').all();
    console.log(`[FounditE2E] Found ${jobCards.length} job cards for "${role}".`);

    for (const card of jobCards.slice(0, 12)) {
      if (applicationsCount >= maxApplications) break;

      let childPage = null;
      try {
        const titleText = await card.locator('.jobTitle, .title, h3, h2').first().innerText().catch(() => '');
        const rawCompany = await card.locator('.companyName, .company, .cardHead').first().innerText().catch(() => 'Foundit Partner');
        const companyText = rawCompany.split('\n').pop().trim() || 'Foundit Partner';

        const title = titleText.trim();
        const company = companyText.trim();
        if (!title || !company) continue;

        if (!isRoleRelevant(title)) {
          console.log(`[FounditE2E] ⏭️ Skipping off-domain role: "${title}" @ ${company}`);
          continue;
        }

        const cardBodyText = await card.innerText().catch(() => '');
        const expMatch = cardBodyText.match(/(\d+)\s*-\s*(\d+)\s*Years/i);
        if (expMatch && parseInt(expMatch[2], 10) < 8) {
          console.log(`[FounditE2E] ⏭️ Skipping low-seniority role (${expMatch[0]}): "${title}" @ ${company}`);
          continue;
        }

        const key = `${company.toLowerCase().trim()}::${title.toLowerCase().trim()}`;
        if (hasApplied(appliedKeys, company, title)) {
          console.log(`[FounditE2E] ⏭️ Already applied to: "${title}" @ ${company}`);
          continue;
        }

        console.log(`\n[FounditE2E] 📝 Reviewing & Applying: "${title}" @ ${company}`);

        // Click card title to load detail pane (or open popup tab)
        const clickTarget = card.locator('.jobTitle, .title, h3, h2').first();
        const [openedPage] = await Promise.all([
          context.waitForEvent('page', { timeout: 5000 }).catch(() => null),
          clickTarget.click().catch(() => card.click().catch(() => {}))
        ]);
        childPage = openedPage;
        const targetPage = childPage || page;
        await SLEEP(2500);

        const applyBtn = targetPage.locator([
          'button:has-text("Apply Now"):visible',
          'button:has-text("Quick Apply"):not(.quickApplyFilter):visible',
          'a:has-text("Apply Now"):visible',
          'button:has-text("Apply"):not(.quickApplyFilter):visible'
        ].join(', ')).first();

        if (await applyBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
          const btnText = (await applyBtn.innerText().catch(() => '')).trim();
          if (/already applied|applied$/i.test(btnText)) {
            console.log(`[FounditE2E] ⏭️ Already applied on Foundit: "${title}" @ ${company}`);
            continue;
          }
          if (/company site|external/i.test(btnText)) {
            console.log(`[FounditE2E] ⏭️ External redirect (${btnText}) — skipping.`);
            continue;
          }

          console.log(`[FounditE2E] 🚀 Clicking "${btnText}" button...`);
          const [applyTab] = await Promise.all([
            context.waitForEvent('page', { timeout: 4000 }).catch(() => null),
            applyBtn.click().catch(() => {})
          ]);
          if (applyTab) childPage = applyTab;
          const activeTarget = applyTab || targetPage;
          await SLEEP(3000);

          const postClickAuth = await isAuthOrBlockedPage(activeTarget);
          const loginModalVisible = await activeTarget.locator('text=Login via Password').first().isVisible({ timeout: 1000 }).catch(() => false);
          if (postClickAuth.blocked || loginModalVisible) {
            console.log(`[FounditE2E] ⏭️ Login prompt triggered on apply — skipping "${title}" @ ${company}`);
            continue;
          }

          // Handle dynamic modal questionnaire
          const submitted = await resolveAndSubmitModal(activeTarget, { company, title });
          const verified = !(await isAuthOrBlockedPage(activeTarget)).blocked && (submitted || await verifySubmissionSuccess(activeTarget));

          if (verified) {
            logApplication({
              company,
              title,
              portal: 'foundit',
              url: activeTarget.url(),
              time: new Date().toISOString(),
              status: 'submitted'
            });
            appliedKeys.add(key);
            applicationsCount++;
            console.log(`[FounditE2E] ✅ SUBMISSION CONFIRMED: "${title}" @ ${company} (${applicationsCount}/${maxApplications})`);
          } else {
            console.log(`[FounditE2E] ⚠️ Submission not confirmed for "${title}" @ ${company}`);
          }
        }
      } catch (err) {
        console.warn(`[FounditE2E] ⚠️ Card skipped: ${err.message.slice(0, 80)}`);
      } finally {
        if (childPage && childPage !== page && !childPage.isClosed()) {
          await childPage.close().catch(() => {});
        }
        await closeAllExtraTabs(context, page);
      }
      await SLEEP(2500);
    }
  }

  console.log(`[FounditE2E] 🏁 Foundit cycle complete: ${applicationsCount} new applications submitted.`);
  return applicationsCount;
}

module.exports = { runFounditE2E };
