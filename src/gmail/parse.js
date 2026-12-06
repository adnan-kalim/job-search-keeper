// Reads an email and decides whether it confirms a new job application.
//
// Four stages, each small enough to check on its own:
//   1. normalize  - decode entities and markup, split the sender apart
//   2. classify   - confirmation, rejection, interview, or other
//   3. extract    - rules propose a company and role, each "strong" or "weak"
//   4. verdict    - "match"   both fields strong: safe to add automatically
//                   "partial" a confirmation, but a field is weak or missing:
//                             ask the user
//                   "none"    not a new application (with a reason)
//
// Pattern rules, not AI: free and offline. Every rule here comes from a real
// confirmation email template; anything they can't read lands as "partial".

// Subjects Gmail is asked for. Kept broad; classify() decides what counts.
export const SUBJECT_PHRASES = [
  'thank you for applying',
  'thanks for applying',
  'thank you for your application',
  'thanks for your application',
  'application received',
  'received your application',
  'application submitted',
  'application confirmation',
  'your application was sent',
  'your application to',
  'your application for',
  'your recent job application',
  // "Thank you for your interest in ..." (and Workday's typo "Thank you in your interest in")
  'your interest in',
];

// Searched anywhere in the email, so a confirmation with an odd subject
// still gets fetched.
export const BODY_PHRASES = [
  'received your application',
  'received your job application',
];

// ---------- 1. Normalize ----------

const NAMED_ENTITIES = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
  rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…',
};

export function decodeEntities(text) {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&([a-z]+);/gi, (whole, name) => NAMED_ENTITIES[name.toLowerCase()] ?? whole);
}

export function htmlToText(html) {
  const text = html
    .replace(/<(?:style|script|head)[^>]*>[\s\S]*?<\/(?:style|script|head)>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(?:p|div|tr|li|h\d|table)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return decodeEntities(text);
}

function tidyLines(text) {
  return text
    .replace(/ /g, ' ')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean);
}

function parseSender(from) {
  const match = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(from || '');
  const name = match ? match[1].trim() : '';
  const address = (match ? match[2] : from || '').trim().toLowerCase();
  const [local = '', domain = ''] = address.split('@');
  return { name, address, local, domain };
}

const SYSTEMS = [
  { name: 'LinkedIn', domains: ['linkedin.com'], source: 'LinkedIn' },
  { name: 'Indeed', domains: ['indeed.com'], source: 'Indeed' },
  { name: 'Wellfound', domains: ['wellfound.com', 'angel.co'], source: 'Wellfound' },
  { name: 'Greenhouse', domains: ['greenhouse.io', 'greenhouse-mail.io'], source: 'Company site' },
  { name: 'Workday', domains: ['myworkday.com', 'myworkdayjobs.com', 'workday.com'], source: 'Company site' },
  { name: 'Ashby', domains: ['ashbyhq.com'], source: 'Company site' },
  { name: 'SmartRecruiters', domains: ['smartrecruiters.com'], source: 'Company site' },
  { name: 'Lever', domains: ['lever.co'], source: 'Company site' },
  { name: 'Gem', domains: ['gem.com'], source: 'Company site' },
  { name: 'iCIMS', domains: ['icims.com'], source: 'Company site' },
  { name: 'Jobvite', domains: ['jobvite.com'], source: 'Company site' },
  { name: 'Workable', domains: ['workable.com', 'workablemail.com'], source: 'Company site' },
];

function findSystem(domain) {
  return SYSTEMS.find((system) => system.domains.some((d) => domain === d || domain.endsWith('.' + d))) || null;
}

export function normalize(message) {
  const fromText = message.text ? tidyLines(decodeEntities(message.text)) : [];
  const fromHtml = message.html ? tidyLines(htmlToText(message.html)) : [];
  // Some plain-text parts are a stub ("view this email in a browser"); use
  // whichever version actually says more.
  const lines = fromText.join(' ').length >= 200 || fromHtml.length === 0 ? fromText : fromHtml;
  const sender = parseSender(message.from);
  return {
    subject: decodeEntities(message.subject || '').replace(/\s+/g, ' ').trim(),
    lines,
    flat: lines.join(' ').slice(0, 4000),
    sender,
    system: findSystem(sender.domain),
    rawHtml: message.html || '',
    receivedAt: message.receivedAt,
  };
}

// ---------- 2. Classify ----------

const OTHER_PATTERNS = [
  { pattern: /security code|verification code|one-time code/i, reason: 'Security code email' },
  { pattern: /^your update from /i, reason: 'LinkedIn update digest' },
  { pattern: /job alert|jobs? (?:you may|that match)/i, reason: 'Job alert' },
];

const REJECTION_PATTERNS = [
  /unfortunately/i,
  /decided (?:not )?to (?:move|proceed|pursue|go)(?: forward)? with other/i,
  /decided not to (?:move|proceed) forward/i,
  /decided to move forward with (?:other )?(?:candidates|applicants)/i,
  /(?:not|won['’]t) (?:be )?(?:moving|move|proceeding|progressing) forward with your/i,
  /proceed with other candidates/i,
  /regret to inform/i,
  /no longer (?:under consideration|being considered)/i,
  /will not be (?:progressing|moving forward|proceeding)/i,
];

const INTERVIEW_PATTERNS = [
  /\b(?:invite|invites|inviting) you to (?:an? )?(?:interview|phone screen|video interview)/i,
  /would like to schedule (?:an? |your )?(?:interview|call|phone screen)/i,
];

const CONFIRMATION_PATTERNS = [
  /thank(?:s| you)(?: so much)? for (?:applying|your application|submitting|taking the time to (?:apply|submit))/i,
  /application (?:has been |was )?(?:received|submitted)/i,
  /(?:we(?:['’]ve| have)? |we )?received your (?:job )?application/i,
  /your application (?:was sent|is in|has been received)/i,
  // Ashby: "Your application for Software Engineer Intern has been received"
  /your application (?:for|to) [^.!\n]{1,120}? (?:has been|was) (?:received|submitted)/i,
  /successfully (?:applied|submitted)/i,
  /receipt of your application/i,
  /application confirmation/i,
  /appreciate the time you took to apply/i,
];

function classify(email) {
  const head = `${email.subject}\n${email.flat.slice(0, 3000)}`;
  for (const { pattern, reason } of OTHER_PATTERNS) {
    if (pattern.test(email.subject) || pattern.test(email.flat.slice(0, 300))) {
      return { kind: 'other', reason };
    }
  }
  if (REJECTION_PATTERNS.some((p) => p.test(head))) {
    return { kind: 'rejection', reason: 'Rejection email' };
  }
  if (INTERVIEW_PATTERNS.some((p) => p.test(head))) {
    return { kind: 'interview', reason: 'Interview invitation' };
  }
  if (CONFIRMATION_PATTERNS.some((p) => p.test(head))) {
    return { kind: 'confirmation', reason: '' };
  }
  return { kind: 'other', reason: 'No "application received" wording' };
}

// ---------- 3. Extract ----------

// Words that appear in job titles. A "role" without one is a misread.
const JOB_WORD = /\b(?:intern(?:ship)?s?|engineer(?:ing|s)?|developer|development|scientist|science|analyst|analytics|researcher|research|associate|designer|design|manager|fellow(?:ship)?|specialist|consultant|architect|co-?op|graduate|technician|programmer|lead|director|assistant|software|data|ai|ml|quant|product|operations)\b/i;
// Words that only appear when a regex swallowed part of a sentence.
// ("Application" is left out: "Software Application Engineer" is a real title.)
const SENTENCE_WORD = /\b(?:thank|thanks|your|you|we|our|us|interest|interested|applying|following|received|review)\b/i;

const COMPANY_NOISE = /\b(?:(?:my)?workday(?:_no_reply)?|notifications?|no[-_ ]?reply|careers?|recruiting|recruitment|recruiters?|talent(?: acquisition)?|hiring(?: team)?|people(?: operations| team)?|human resources|hr|jobs?|team|mail)\b/gi;
const COMPANY_STOPLIST = /^(?:the|a|an|us|our|our team|the team|your|you|joining|joining us)$/i;

function words(value) {
  return value.split(/\s+/).filter(Boolean);
}

export function cleanRole(raw) {
  if (!raw) {
    return '';
  }
  let role = raw
    .replace(/\s+/g, ' ')
    .replace(/^(?:the|a|an|our)\s+/i, '')
    .replace(/\(\s*(?:ID|Job (?:number|ID)|Req(?:uisition)?(?: ID)?)\s*:?\s*[\w-]+\s*\)/gi, '')
    .replace(/\bREQ[-_]?\d+\b/gi, '')
    // Workday requisition IDs: "( R68679 )", "(JR123456)"
    .replace(/\(\s*J?R-?\d{4,}\s*\)/gi, '')
    .replace(/\s*\(\d{4,}\)/g, '')
    .replace(/,\s*\d{5,}\s*$/, '')
    // "Full Stack Data Engineer - 159301". Five digits or more, so "- 2027" stays.
    .replace(/\s+[-–]\s*\d{5,}\s*$/, '')
    .replace(/\s+(?:position|role|job|opening|opportunity)\s*$/i, '')
    .replace(/[\s.,!:;|\-–—]+$/, '')
    .replace(/^[\s.,!:;|\-–—]+/, '')
    .trim();
  role = role.replace(/\s{2,}/g, ' ');
  return role;
}

export function isPlausibleRole(role) {
  const count = words(role).length;
  return count >= 1 && count <= 16 && JOB_WORD.test(role) && !SENTENCE_WORD.test(role);
}

export function cleanCompany(raw) {
  if (!raw) {
    return '';
  }
  return raw
    .replace(/\s+/g, ' ')
    .replace(/^(?:the|joining(?: the)?|joining our team at)\s+/i, '')
    .replace(/\s+team$/i, '')
    .replace(/,?\s+(?:inc|llc|ltd|corp|corporation)\.?$/i, '')
    .replace(/[\s.,!:;|\-–—'’"]+$/, '')
    .trim();
}

function isPlausibleCompany(company) {
  const count = words(company).length;
  if (count === 0 || count > 6 || COMPANY_STOPLIST.test(company)) {
    return false;
  }
  // "2027 Summer Intern" is a role that landed in the company slot.
  return !/\b(?:intern(?:ship)?|engineer|developer|position|role)\b/i.test(company) && !SENTENCE_WORD.test(company);
}

function isSystemName(company) {
  return SYSTEMS.some((s) => s.name.toLowerCase() === company.toLowerCase());
}

function titleCase(value) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

// Each rule reads the normalized email and may propose a role and/or company.
// They run in order; the first plausible strong value for each field wins.
const ROLE_RULES = [
  // LinkedIn Easy Apply: "Your application was sent to Bramble Labs" / "AI Engineer, Intern"
  (email) => {
    const index = email.lines.findIndex((line) => /^your application was sent to /i.test(line));
    if (index === -1) {
      return null;
    }
    const company = email.lines[index].replace(/^your application was sent to /i, '');
    return { company, role: email.lines[index + 1] || '' };
  },
  // Subject "Internship - Vision Tooling at Quarry: Thank you for applying"
  (email) => {
    const m = /^(.+?) at (.+?):\s*thank/i.exec(email.subject);
    return m ? { role: m[1], company: m[2] } : null;
  },
  // Subject "Your application for Software Engineer Intern 2027 (USA) at Pinecrest"
  (email) => {
    const m = /(?:application|applying) (?:to|for) (?:the )?(.+?) at ([^!.:]+?)(?:\s+is in)?[!.]?$/i.exec(email.subject);
    return m ? { role: m[1], company: m[2] } : null;
  },
  // Subject "Your application to 2027 Summer Intern – Software Engineer, Robotics Platform is in!"
  (email) => {
    const m = /^your application (?:to|for) (.+?) is in!?$/i.exec(email.subject);
    return m ? { role: m[1] } : null;
  },
  // Subject "Got it! Application received for: REQ300002 Summer 2027 Software Engineering Intern"
  // and "Application Received for Software Intern"
  (email) => {
    const m = /application received for:?\s*(.+)$/i.exec(email.subject);
    return m ? { role: m[1] } : null;
  },
  // "...our Software Application Engineer Intern position, 1234567" (Workday)
  (email) => {
    const m = /\bour (.+?) position, ?\d+/i.exec(email.flat);
    return m ? { role: m[1] } : null;
  },
  // "...for the position of Internship - Vision Tooling."
  (email) => {
    const m = /the position of (.+?)(?:\.\s| at | with |$)/i.exec(email.flat);
    return m ? { role: m[1] } : null;
  },
  // "...for the following position: Platform Engineer Intern, ..."
  (email) => {
    const m = /following position:\s*(.+?)(?:\.\s|$)/i.exec(email.flat);
    return m ? { role: m[1] } : null;
  },
  // "...applied for the role of Software Intern at Cobalt Systems."
  (email) => {
    const m = /for the role of (.+?) at (.+?)[.!]/i.exec(email.flat);
    return m ? { role: m[1], company: m[2] } : null;
  },
  // "...interest in the Intern - Web Software Engineer position with Tumbleweed!"
  (email) => {
    const m = /interest in the (.+?) (?:position|role) (?:with|at) (.+?)(?:[!.,]|\sand\s)/i.exec(email.flat);
    return m ? { role: m[1], company: m[2] } : null;
  },
  // "...application for the Software Engineer (Backend) - Intern position at Lantern Health."
  (email) => {
    const m = /application for the (.+?) (?:position|role) (?:at|with|within) (.+?)(?:[!.,]|\sand\s)/i.exec(email.flat);
    return m ? { role: m[1], company: m[2] } : null;
  },
  // "...application for the Software Development Engineer Intern ... (ID: 10000001) position."
  // "...applying for the Software Engineering Internship - San Francisco role"
  // "...application for our [Summer 2027] Software Engineer Intern role"
  (email) => {
    const m = /(?:application|applying|apply) (?:for|to) (?:the|our) (.+?) (?:position|role)\b/i.exec(email.flat);
    return m ? { role: m[1] } : null;
  },
  // "...interest in the 2027 Summer Intern, MS/PhD, Software Engineer, ... position, we are thrilled"
  (email) => {
    const m = /interest in (?:the|our) (.+?) (?:position|role)\b/i.exec(email.flat);
    return m ? { role: m[1] } : null;
  },
  // "...application for AI Software Engineering Intern (Job number: 200000001)."
  (email) => {
    const m = /application for (.+?) \((?:job number|job id|req)/i.exec(email.flat);
    return m ? { role: m[1] } : null;
  },
  // "...application for the Summer 2027 Software Engineer Intern- ... at Basalt Materials."
  (email) => {
    const m = /application for the (.+?) at ([A-Z][\w&.'’ -]{1,60}?)[.!]/.exec(email.flat);
    return m ? { role: m[1], company: m[2] } : null;
  },
  // "...taking the time to apply for Granite Power - Grid Systems Intern - Summer 2027 ."
  (email) => {
    const m = /to apply for (.+?) - (.+?)\s*\.(?:\s|$)/i.exec(email.flat);
    return m ? { company: m[1], role: m[2] } : null;
  },
  // "...interest in Software Engineering Intern, Storage Team (Summer 2027) at Foundry Works."
  (email) => {
    const m = /interest in (.+?) at ([A-Z][\w&.'’ -]{1,60}?)[.!]/.exec(email.flat);
    return m ? { role: m[1], company: m[2] } : null;
  },
  // Ashby: "Your application for Software Engineer Intern has been received"
  (email) => {
    const m = /your application (?:for|to) (?:the )?([^.!\n]{1,120}?) (?:has been|was) (?:received|submitted)/i.exec(email.flat);
    return m ? { role: m[1] } : null;
  },
  // "...received your application for Software Engineer Intern (Summer 2027)."
  // "...received your job application for Full Stack Data Engineer - 159301."
  (email) => {
    const m = /received your (?:job )?application for (?:the )?(.+?)(?:\.\s|\.$|!)/i.exec(email.flat);
    return m ? { role: m[1] } : null;
  },
  // "...for the Software Engineer, Intern role at Pike"
  (email) => {
    const m = /\bthe (.+?) (?:position|role) at (.+?)(?:[!.,]|\sand\s)/i.exec(email.flat);
    return m ? { role: m[1], company: m[2] } : null;
  },
];

const COMPANY_RULES = [
  // Subject "Thanks for applying to Gravel!" / "Thank you for applying to Juniper Energy, Sam"
  (email) => {
    const m = /(?:applying|application|apply) to (?!our\b|the\b|a\b)(.+?)(?:[!,.]|$)/i.exec(email.subject);
    return m ? m[1] : null;
  },
  // Subject "Marble Toys - Thank You for Applying" / "Hopscotch Networks | Application Received"
  (email) => {
    const m = /^(.+?)\s*[-|–]\s*(?:thank you for applying|application received)/i.exec(email.subject);
    return m ? m[1] : null;
  },
  // Ashby subject "Thanks for your interest in Gravel, Sam". The trailing first
  // name is required, so a subject naming only a job title isn't read as a company.
  (email) => {
    const m = /your interest in (?!the\b|our\b|a\b|an\b)(.+?), [A-Z][\w'’-]*!?$/.exec(email.subject);
    return m ? m[1] : null;
  },
  // Body "Thanks for applying to Mosaic!"
  (email) => {
    const m = /(?:applying|apply) to ([A-Z][\w&.'’-]*(?: [A-Z][\w&.'’-]*){0,4})(?=[!.,]| and\b)/.exec(email.flat);
    return m ? m[1] : null;
  },
  // Body "Thank you for your interest in joining Aster!" / "interest in Northwind!"
  (email) => {
    // Ends at punctuation, or where a stray &nbsp; left no full stop: "interest in Larkspur We have…"
    const m = /interest in (?:joining )?(?:the )?([A-Z][\w&.'’-]*(?: [A-Z][\w&.'’-]*){0,4}?)(?: team)?(?:[!.]|\s+(?=We\b|Our\b))/.exec(email.flat);
    return m ? m[1] : null;
  },
  // Body "...an exciting opportunity with Magenta-Tel" / "...a career at Halcyon"
  (email) => {
    const m = /(?:opportunity|career) (?:at|with) ([A-Z][\w&.'’-]*(?: [A-Z][\w&.'’-]*){0,4})/.exec(email.flat);
    return m ? m[1] : null;
  },
  // Body "...joining our team at Fennel."
  (email) => {
    const m = /team at ([A-Z][\w&.'’-]*(?: [A-Z][\w&.'’-]*){0,4})[!.]/.exec(email.flat);
    return m ? m[1] : null;
  },
  // Body "At Halyard Systems, we believe..." (Workday intro paragraph)
  (email) => {
    const m = /\bAt ([A-Z][\w&.'’-]*(?: [A-Z][\w&.'’-]*){0,4}), we\b/.exec(email.flat);
    return m ? m[1] : null;
  },
  // Sign-off "Sincerely, Sorrel Recruiting Team"
  (email) => {
    const m = /\b(?:Sincerely|Regards|Best regards|Kind regards),? (?:The )?([A-Z][\w&.'’-]*(?: [A-Z][\w&.'’-]*){0,3}?) (?:Recruiting|Recruitment|Talent Acquisition|Hiring) Team\b/.exec(email.flat);
    return m ? m[1] : null;
  },
];

// A guess from who sent the email: "Larkspur Storage Hiring Team" -> "Western
// Digital"; "gevernova@myworkday.com" -> "Gevernova"; "talent@kestreldata.io"
// -> "Kestreldata".
function companyFromSender(email) {
  const { name, local, domain } = email.sender;
  // A sender called "LinkedIn" or "Workday" names the hiring system, not the employer.
  // "Talent Team at Gravel" leaves "at Gravel" once the noise words go.
  const withoutNoise = name.replace(/\s+(?:via|@)\s+.*$/i, '').replace(COMPANY_NOISE, ' ').replace(/^\s*at\s+/i, '');
  const stripped = cleanCompany(withoutNoise);
  if (stripped && isPlausibleCompany(stripped) && !isSystemName(stripped)) {
    return titleCase(stripped);
  }
  if (email.system && email.system.name === 'Workday' && local && !/no.?reply/i.test(local)) {
    return titleCase(local);
  }
  if (!email.system) {
    const parts = domain.split('.').filter((p) => !/^(?:mail|email|careers|jobs|hiring|notifications?|noa|us|hr)$/i.test(p));
    const label = parts.length >= 2 ? parts[parts.length - 2] : '';
    return label ? titleCase(label) : '';
  }
  return '';
}

function extract(email) {
  let role = '';
  let company = '';
  for (const rule of ROLE_RULES) {
    const found = rule(email);
    if (!found) {
      continue;
    }
    const candidateRole = cleanRole(found.role);
    if (!role && candidateRole && isPlausibleRole(candidateRole)) {
      role = candidateRole;
    }
    const candidateCompany = cleanCompany(found.company);
    if (!company && candidateCompany && isPlausibleCompany(candidateCompany)) {
      company = candidateCompany;
    }
    if (role && company) {
      break;
    }
  }
  if (!company) {
    for (const rule of COMPANY_RULES) {
      const candidate = cleanCompany(rule(email));
      if (candidate && isPlausibleCompany(candidate)) {
        company = candidate;
        break;
      }
    }
  }

  const result = {
    role,
    roleConfidence: role ? 'sure' : 'missing',
    company,
    companyConfidence: company ? 'sure' : 'missing',
  };
  if (!company) {
    const guess = companyFromSender(email);
    if (guess) {
      result.company = guess;
      result.companyConfidence = 'guess';
    }
  }
  return result;
}

// ---------- 4. Verdict ----------

const JOB_LINK_PATTERNS = [
  /https?:\/\/(?:www\.)?linkedin\.com\/(?:comm\/)?jobs\/view\/\d+/i,
  /https?:\/\/(?:job-)?boards\.greenhouse\.io\/[^\s"'<>]+\/jobs\/\d+/i,
  /https?:\/\/jobs\.lever\.co\/[^\s"'<>?]+/i,
  /https?:\/\/[a-z0-9-]+\.wd\d+\.myworkdayjobs\.com\/[^\s"'<>?]+\/job\/[^\s"'<>?]+/i,
  /https?:\/\/jobs\.ashbyhq\.com\/[^\s"'<>?]+/i,
  /https?:\/\/jobs\.smartrecruiters\.com\/[^\s"'<>?]+/i,
];

function findJobLink(email) {
  const haystack = `${email.flat}\n${email.rawHtml}`;
  for (const pattern of JOB_LINK_PATTERNS) {
    const m = pattern.exec(haystack);
    if (m) {
      return m[0];
    }
  }
  return '';
}

function localDate(ms) {
  const d = new Date(ms);
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

// Every email gets a verdict. Callers decide what each verdict means
// (the importer adds matches, queues partials, and lists the rest as skipped).
export function parseEmail(message) {
  const email = normalize(message);
  const { kind, reason } = classify(email);
  const base = { kind, dateApplied: localDate(email.receivedAt) };

  if (kind !== 'confirmation') {
    return { ...base, verdict: 'none', reasons: [reason], company: '', role: '', companyConfidence: 'missing', roleConfidence: 'missing', source: '', link: '' };
  }

  const fields = extract(email);
  const reasons = [];
  if (fields.roleConfidence === 'missing') {
    reasons.push('Role isn’t named in the email');
  }
  if (fields.companyConfidence === 'guess') {
    reasons.push('Company guessed from the sender');
  }
  if (fields.companyConfidence === 'missing') {
    reasons.push('Company not found');
  }

  return {
    ...base,
    ...fields,
    verdict: reasons.length === 0 ? 'match' : 'partial',
    reasons,
    source: email.system ? email.system.source : '',
    link: findJobLink(email),
  };
}
