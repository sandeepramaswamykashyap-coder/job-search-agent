/**
 * role_relevance_filter.js
 * 
 * Battle-Tested Precision Role Relevance Filter for Sandeep Ramaswamy Kashyap
 * 
 * Candidate Profile: 15+ years experience:
 *   Current Title: Manager | Agentic AI & Workflow Automation at Standard Chartered GBS
 *   Core Domains:
 *     1. ServiceNow (Architect, Solution Architect, Delivery Lead, Practice Lead, ITSM, GRC, HRSD)
 *     2. Business & Digital Transformation / Process Transformation / Process Excellence
 *     3. Technical Program Management (TPM) / Program Management / Delivery Management / PMO
 *     4. Intelligent Automation / AI Workflow / RPA / Agentic AI / Hyperautomation
 *     5. UAT Strategy / Quality Governance / Test Governance / Release Governance
 *     6. Operational Excellence / Operations Management (Banking, Tech, IT, BizOps, Strategy & Ops)
 *     7. Organizational Change Management (OCM) / Transition Management
 *     8. Banking Operations / Investment Banking Operations / Risk Operations
 */

// Universal Hard Exclude Patterns (Domains completely disjoint from Sandeep's background)
const UNIVERSAL_EXCLUDES = [
  // Junior / Student / Entry
  /\b(intern|internship|new grad|graduate|entry level|junior|associate customer|trainee|fresher|student|apprentice|tier 1)\b/i,

  // Sales / Business Development / Account Management / Revenue (STRICT EXCLUDE)
  /\b(account executive|account manager|sales|business development|bdr|sdr|growth manager|commercial director|commercial manager|deal desk|partnerships|quota|revenue director|account director|sales director|client executive|merchant success|customer success manager|enterprise sales|field sales|channel sales|sales operations|revops|revenue operations|revenue strategy)\b/i,

  // Marketing, Brand, PR & Creative (STRICT EXCLUDE)
  /\b(marketing|brand|content|copywriter|social media|\bpr\b|public relations|communications|events manager|demand gen|seo|creative director|art director|campaign)\b/i,

  // Design & Creative
  /\b(designer|ui designer|ux designer|product designer|graphic designer|visual designer)\b/i,

  // HR / Recruiting / Talent
  /\b(recruiter|talent acquisition|sourcer|recruiting|hrbp|hr business partner|hr generalist|people partner|compensation|benefits|people operations|talent manager)\b/i,

  // Finance, Accounting & Tax (unless banking operations/GRC)
  /\b(financial controller|fp&a|treasury|tax manager|accounting manager|accountant|payroll|auditor|wealth manager|fund manager|equity analyst|investment analyst|corporate controller)\b/i,

  // Legal
  /\b(legal counsel|corporate counsel|attorney|lawyer|paralegal|litigation|patent|legal operations)\b/i,

  // Facilities, Workplace & Physical
  /\b(workplace|occupancy|real estate|facilities|construction|manufacturing|supply chain|warehouse|logistics|store manager|retail|culinary|chef|security guard|driver|fleet)\b/i,

  // Healthcare / Clinical
  /\b(nurse|physician|clinical|pharmacist)\b/i,

  // Non-target Operations
  /\b(community operations|travel operations|billing operations)\b/i,

  // Pure IC Analyst / Specialist / Coordinator roles (Sandeep is 15+ yr Executive / Manager)
  /\b(analyst|specialist|coordinator)\b/i
];

// Target Relevant Leadership Domains (Must match at least one)
const RELEVANT_DOMAINS = [
  // 1. ServiceNow
  /\b(servicenow|service now|snow)\b/i,

  // 2. Transformation & Process Excellence
  /\b(transformation|business transformation|digital transformation|process transformation|operations transformation|process excellence)\b/i,

  // 3. Program / Portfolio / Delivery Management / PMO
  /\b(technical program manager|program manager|programme manager|delivery manager|delivery lead|service delivery|portfolio manager|pmo|project director|senior project manager|it project manager|agile delivery|agile coach|scrum master)\b/i,

  // 4. Intelligent Automation / AI Workflow / RPA
  /\b(intelligent automation|automation manager|automation lead|automation director|rpa|hyperautomation|agentic|ai workflow|workflow automation|process automation)\b/i,

  // 5. UAT Strategy & Quality Governance
  /\b(uat|user acceptance|quality governance|qa lead|test manager|testing manager|quality assurance manager)\b/i,

  // 6. Operations Leadership & Operational Excellence
  /\b(operations manager|senior operations manager|director of operations|head of operations|operational excellence|ops excellence|business operations|bizops|strategy & operations|product operations|it operations manager|operations lead|head of delivery)\b/i,

  // 7. Organizational Change Management (OCM) & Transition
  /\b(change management|organizational change|ocm|transition manager|service transition)\b/i,

  // 8. Banking Operations & Risk Governance
  /\b(banking operations|investment banking operations|financial services operations|regulatory operations|governance risk|risk operations|grc)\b/i
];

/**
 * Checks whether the title represents an individual contributor software/cloud/ML engineer or developer.
 * Preserves Program/Delivery/Operations Managers whose scope touches engineering/developer platforms.
 */
function isHandsOnDevOrEngineer(title) {
  const isManagerOrLead = /\b(program manager|technical program manager|delivery manager|delivery lead|operations manager|service delivery manager|pmo|director of operations|head of operations)\b/i.test(title);
  
  // Specific hands-on developer roles
  if (/\b(software developer|frontend developer|backend developer|fullstack developer|full stack developer|web developer|mobile developer|ios developer|android developer|rpa developer|python developer|java developer|developer advocate|developer relations|junior developer|senior developer)\b/i.test(title)) {
    return true;
  }

  // Pure standalone developer
  if (/\bdeveloper\b/i.test(title) && !isManagerOrLead) {
    return true;
  }

  // Pure standalone engineer or engineering IC
  const isEngIC = /\b(software engineer|cloud engineer|devops|site reliability|\bsre\b|ml engineer|machine learning engineer|data engineer|qa engineer|systems engineer|network engineer|security engineer|research engineer|forward deployed engineer|fullstack engineer|backend engineer|frontend engineer|mobile engineer|ios engineer|android engineer|platform engineer|infrastructure engineer|reliability engineer|member of technical staff)\b/i.test(title);
  if (isEngIC) return true;

  if (/\bdirector of engineering\b/i.test(title)) return true;
  if (/\bengineer\b/i.test(title) && !isManagerOrLead) return true;

  return false;
}

/**
 * Checks whether a job title is strictly relevant to Sandeep's 15+ yr leadership profile.
 * @param {string} title
 * @returns {boolean}
 */
function isRoleRelevant(title) {
  if (!title || typeof title !== 'string') return false;

  // 1. Universal Exclude Check
  for (const pattern of UNIVERSAL_EXCLUDES) {
    if (pattern.test(title)) {
      return false;
    }
  }

  // 2. Hands-on Dev / Engineer Exclusion Check
  if (isHandsOnDevOrEngineer(title)) {
    return false;
  }

  // 3. Relevant Domain Matching
  for (const pattern of RELEVANT_DOMAINS) {
    if (pattern.test(title)) {
      return true;
    }
  }

  return false;
}

module.exports = {
  isRoleRelevant,
  UNIVERSAL_EXCLUDES,
  RELEVANT_DOMAINS,
  isHandsOnDevOrEngineer
};
