/**
 * dynamic_portal_expander.js — Autonomous Daily ATS Portal Discovery Engine
 * 
 * Continuously discovers and verifies new company career boards across:
 * - Greenhouse (boards-api.greenhouse.io)
 * - Ashby (api.ashbyhq.com)
 * - Lever (api.lever.co)
 * - SmartRecruiters (api.smartrecruiters.com)
 * 
 * Discovered boards are validated against live HTTP endpoints and saved to
 * dynamic_companies.json, automatically expanding the application universe daily.
 */

const fs = require('fs');
const path = require('path');
const https = require('https');

const DYNAMIC_COMPANIES_FILE = path.join(__dirname, 'dynamic_companies.json');

// Candidate seed list of high-growth global scaleups, AI labs, banks, and enterprise SaaS
const SEED_DISCOVERY_CANDIDATES = [
  // AI / LLMs / Infrastructure
  'langchain', 'pinecone', 'togetherai', 'groq', 'anyscale', 'baseten', 'runwayml',
  'deepgram', 'cartesia', 'tavily', 'fal', 'livekit', 'elevenlabs', 'mistral',
  'cursor', 'writer', 'cohere', 'modal', 'replicate', 'vapi', 'unstructured',
  'dust', 'dify', 'qdrant', 'weaviate', 'chroma', 'mem0', 'voyageai', 'lamini',
  'perplexity', 'cognition', 'figure', 'character', 'pika', 'heygen', 'suno',
  // Fintech & Digital Banks
  'ramp', 'mercury', 'brex', 'plaid', 'chime', 'revolut', 'monzo', 'klarna',
  'sofi', 'wise', 'remitly', 'payoneer', 'circle', 'ripple', 'starlingbank',
  'oaknorth', 'checkout', 'worldline', 'affirm', 'gusto', 'bill', 'marqeta',
  'traderepublic', 'n26', 'almanac', 'tessian', 'alloy', 'unit', 'synapse',
  // Enterprise Workflow & Automation
  'uipath', 'automationanywhere', 'celonis', 'dataiku', 'alteryx', 'boomi',
  'mulesoft', 'informatica', 'appdynamics', 'workato', 'zapier', 'make',
  'bardeen', 'activepieces', 'kestra', 'prefect', 'dagster', 'temporal',
  // Global Consulting & Professional Services
  'slalom', 'kearney', 'alixpartners', 'westmonroe', 'pointb', 'huronconsulting',
  'zsassociates', 'fractalanalytics', 'sutherland', 'genpact', 'wipro',
  'capgemini', 'publicissapient', 'cognizant', 'infosys', 'ltimindtree',
  // Developer Tools & Cloud Infrastructure
  'vercel', 'supabase', 'neon', 'planetscale', 'turso', 'convex', 'clerk',
  'auth0', 'stytch', 'svix', 'resend', 'postmark', 'knock', 'novu',
  'sentry', 'datadog', 'dynatrace', 'newrelic', 'sumologic', 'grafana',
  'chronosphere', 'coralogix', 'betterstack', 'incident', 'rootly', 'pagerduty'
];

function checkEndpoint(url) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      clearTimeout(hardTimer);
      resolve(val);
    };
    const req = https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, timeout: 5000 }, (res) => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          try {
            const json = JSON.parse(data);
            const count = Array.isArray(json) ? json.length :
                          (json.jobs ? json.jobs.length :
                          (json.content ? json.content.length : 0));
            finish({ valid: count > 0, count });
          } catch (_) {
            finish({ valid: false, count: 0 });
          }
        });
      } else {
        res.resume();
        finish({ valid: false, count: 0 });
      }
    });
    const hardTimer = setTimeout(() => {
      try { req.destroy(); } catch (_) {}
      finish({ valid: false, count: 0 });
    }, 6000);
    req.on('error', () => finish({ valid: false, count: 0 }));
    req.on('timeout', () => { try { req.destroy(); } catch (_) {} finish({ valid: false, count: 0 }); });
  });
}

async function runDailyPortalDiscovery(force = false) {
  console.log('\n======================================================================');
  console.log('🔍 [PortalExpander] STARTING DAILY AUTONOMOUS PORTAL DISCOVERY SWEEP');
  console.log(`Timestamp: ${new Date().toLocaleString()}`);
  console.log('======================================================================');

  let dynamicDb = { greenhouse: [], lever: [], ashby: [], smartrecruiters: [] };
  if (fs.existsSync(DYNAMIC_COMPANIES_FILE)) {
    try {
      dynamicDb = JSON.parse(fs.readFileSync(DYNAMIC_COMPANIES_FILE, 'utf8'));
    } catch (_) {}
  }

  const lastRunMs = dynamicDb.lastDiscoveryAt ? Date.parse(dynamicDb.lastDiscoveryAt) : 0;
  if (!force && !process.argv.includes('--force') && lastRunMs && (Date.now() - lastRunMs) < 12 * 60 * 60 * 1000) {
    console.log(`[PortalExpander] ⏭️ Discovery ran recently (${dynamicDb.lastDiscoveryAt}) — using cached ${dynamicDb.greenhouse.length + dynamicDb.lever.length + dynamicDb.ashby.length + dynamicDb.smartrecruiters.length} portals.`);
    return dynamicDb;
  }

  let newlyAdded = 0;
  const tasks = [];

  for (const slug of SEED_DISCOVERY_CANDIDATES) {
    const cleanSlug = slug.toLowerCase().replace(/[^a-z0-9]/g, '');

    if (!dynamicDb.ashby.includes(cleanSlug)) {
      tasks.push(async () => {
        const res = await checkEndpoint(`https://api.ashbyhq.com/posting-api/job-board/${cleanSlug}`);
        if (res.valid && !dynamicDb.ashby.includes(cleanSlug)) {
          dynamicDb.ashby.push(cleanSlug);
          newlyAdded++;
          console.log(`[PortalExpander] ⚡ Discovered active Ashby board: "${cleanSlug}" (${res.count} live jobs)`);
        }
      });
    }

    if (!dynamicDb.greenhouse.includes(cleanSlug)) {
      tasks.push(async () => {
        const res = await checkEndpoint(`https://boards-api.greenhouse.io/v1/boards/${cleanSlug}/jobs`);
        if (res.valid && !dynamicDb.greenhouse.includes(cleanSlug)) {
          dynamicDb.greenhouse.push(cleanSlug);
          newlyAdded++;
          console.log(`[PortalExpander] 🏢 Discovered active Greenhouse board: "${cleanSlug}" (${res.count} live jobs)`);
        }
      });
    }

    if (!dynamicDb.lever.includes(cleanSlug)) {
      tasks.push(async () => {
        const res = await checkEndpoint(`https://api.lever.co/v0/postings/${cleanSlug}?mode=json`);
        if (res.valid && !dynamicDb.lever.includes(cleanSlug)) {
          dynamicDb.lever.push(cleanSlug);
          newlyAdded++;
          console.log(`[PortalExpander] 🎯 Discovered active Lever board: "${cleanSlug}" (${res.count} live jobs)`);
        }
      });
    }
  }

  const CONCURRENCY = 15;
  for (let i = 0; i < tasks.length; i += CONCURRENCY) {
    await Promise.all(tasks.slice(i, i + CONCURRENCY).map(fn => fn().catch(() => {})));
  }

  dynamicDb.lastDiscoveryAt = new Date().toISOString();
  fs.writeFileSync(DYNAMIC_COMPANIES_FILE, JSON.stringify(dynamicDb, null, 2));
  console.log(`[PortalExpander] ✅ Daily Portal Sweep complete. Newly added: ${newlyAdded} portals.`);
  console.log(`[PortalExpander] 📊 Total dynamic portals in database: ${dynamicDb.greenhouse.length + dynamicDb.lever.length + dynamicDb.ashby.length + dynamicDb.smartrecruiters.length}`);

  return dynamicDb;
}

module.exports = { runDailyPortalDiscovery };

if (require.main === module) {
  runDailyPortalDiscovery();
}
