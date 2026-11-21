// Pattern rules that recognise "we got your application" emails and pull out
// company, role, date, source and job link. Rules, not AI: free and offline,
// but unusual formats come through with blanks the user fills in at review.

// Subjects Gmail is asked for. Kept broad; the rules below decide what counts.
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
];

const RECEIPT_PATTERNS = [
  /thank(?:s| you) for (?:applying|your application|submitting your application)/i,
  /application (?:has been |was )?(?:received|submitted)/i,
  /received your application/i,
  /your application was sent/i,
  /application confirmation/i,
  /successfully (?:applied|submitted)/i,
];

// A "thank you for your application" email can also be a rejection or an
// interview invite. Those are not new applications.
const NOT_A_RECEIPT_PATTERNS = [
  /unfortunately/i,
  /not (?:to )?(?:move|moving|proceed|proceeding) forward/i,
  /decided to (?:pursue|move forward with) other/i,
  /regret to inform/i,
  /no longer (?:under consideration|being considered)/i,
  /will not be (?:progressing|moving)/i,
  /invite you to (?:an? )?interview/i,
  /schedule (?:an?|your) (?:interview|call)/i,
];

const ATS = [
  { domain: 'linkedin.com', name: 'LinkedIn', source: 'LinkedIn' },
  { domain: 'indeed.com', name: 'Indeed', source: 'Indeed' },
  { domain: 'wellfound.com', name: 'Wellfound', source: 'Wellfound' },
  { domain: 'angel.co', name: 'Wellfound', source: 'Wellfound' },
  { domain: 'greenhouse.io', name: 'Greenhouse', source: 'Company site' },
  { domain: 'lever.co', name: 'Lever', source: 'Company site' },
  { domain: 'myworkday.com', name: 'Workday', source: 'Company site' },
  { domain: 'myworkdayjobs.com', name: 'Workday', source: 'Company site' },
  { domain: 'workday.com', name: 'Workday', source: 'Company site' },
  { domain: 'ashbyhq.com', name: 'Ashby', source: 'Company site' },
  { domain: 'smartrecruiters.com', name: 'SmartRecruiters', source: 'Company site' },
  { domain: 'icims.com', name: 'iCIMS', source: 'Company site' },
  { domain: 'jobvite.com', name: 'Jobvite', source: 'Company site' },
  { domain: 'workablemail.com', name: 'Workable', source: 'Company site' },
  { domain: 'workable.com', name: 'Workable', source: 'Company site' },
  { domain: 'bamboohr.com', name: 'BambooHR', source: 'Company site' },
  { domain: 'recruitee.com', name: 'Recruitee', source: 'Company site' },
  { domain: 'teamtailor.com', name: 'Teamtailor', source: 'Company site' },
];

const JOB_LINK_PATTERNS = [
  /https?:\/\/(?:www\.)?linkedin\.com\/(?:comm\/)?jobs\/view\/\d+/i,
  /https?:\/\/(?:job-)?boards\.greenhouse\.io\/[^\s"'<>]+\/jobs\/\d+/i,
  /https?:\/\/jobs\.lever\.co\/[^\s"'<>?]+/i,
  /https?:\/\/[a-z0-9-]+\.wd\d+\.myworkdayjobs\.com\/[^\s"'<>?]+/i,
  /https?:\/\/jobs\.ashbyhq\.com\/[^\s"'<>?]+/i,
  /https?:\/\/jobs\.smartrecruiters\.com\/[^\s"'<>?]+/i,
  /https?:\/\/apply\.workable\.com\/[^\s"'<>?]+/i,
  /https?:\/\/wellfound\.com\/jobs\/[^\s"'<>?]+/i,
];

// Words that make a sender name generic ("Acme Careers" -> "Acme").
const SENDER_NOISE = /\b(?:careers?|recruiting|recruitment|recruiters?|talent(?: acquisition)?|hiring(?: team)?|jobs?|hr|people(?: team)?|team|no-?reply|notifications?|applications?)\b/gi;

export function htmlToText(html) {
  return html
    .replace(/<(?:style|script)[^>]*>[\s\S]*?<\/(?:style|script)>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(?:p|div|tr|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&#39;|&rsquo;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&ndash;|&mdash;/gi, '-')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*/g, '\n');
}

function parseFrom(from) {
  const match = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(from);
  if (match) {
    return { name: match[1].trim(), address: match[2].trim().toLowerCase() };
  }
  return { name: '', address: from.trim().toLowerCase() };
}

function findAts(address) {
  const domain = address.split('@')[1] || '';
  return ATS.find((ats) => domain === ats.domain || domain.endsWith('.' + ats.domain)) || null;
}

function tidy(value) {
  if (!value) {
    return '';
  }
  const cleaned = value
    .replace(/\s+/g, ' ')
    .replace(/^(?:the|a|an)\s+/i, '')
    .replace(/[\s.,!:;|\-–—]+$/, '')
    .trim();
  // A real company or role name is short; anything longer is a sentence the
  // pattern swallowed by mistake.
  if (cleaned.length > 80 || cleaned.split(' ').length > 9) {
    return '';
  }
  return cleaned;
}

function companyFromSender(name, address) {
  const ats = findAts(address);
  const withoutVia = name.replace(/\s+(?:via|@|at)\s+.*$/i, '');
  const stripped = tidy(withoutVia.replace(SENDER_NOISE, ' '));
  const looksLikeAts = ats && stripped.toLowerCase() === ats.name.toLowerCase();
  if (stripped && !looksLikeAts) {
    return stripped;
  }
  if (ats) {
    return '';
  }
  // Fall back to the sender's domain: "talent@mail.acme.io" -> "Acme".
  const domain = address.split('@')[1] || '';
  const parts = domain.split('.');
  const label = parts.length >= 2 ? parts[parts.length - 2] : '';
  return label ? label.charAt(0).toUpperCase() + label.slice(1) : '';
}

// "applying for the ML Engineer" -> "ML Engineer". Regexes match from the
// first "for" in a sentence, so the role is whatever follows the last one.
function afterLastFor(value) {
  return value.replace(/^.*\bfor (?:the |our )?/i, '');
}

// Each rule looks at one piece of text and may return a role and/or company.
const RULES = [
  // LinkedIn Easy Apply: "Sam, your application was sent to Acme"
  (text) => {
    const m = /your application was sent to (.+?)(?:\n|$)/i.exec(text);
    return m ? { company: m[1] } : null;
  },
  // "...for the Data Scientist position at Acme."
  (text) => {
    const m = /for (?:the |our )?(.+?) (?:position|role|job|opening|opportunity) (?:at|with) (.+?)(?:[.!,;\n]|$)/i.exec(text);
    return m ? { role: afterLastFor(m[1]), company: m[2] } : null;
  },
  // "Your application: Data Scientist at Acme"
  (text) => {
    const m = /application[^:\n]*:\s*(.+?) at (.+?)(?:\n|$)/i.exec(text);
    return m ? { role: m[1], company: m[2] } : null;
  },
  // "...applying for the Data Scientist position"
  (text) => {
    const m = /(?:applying|application|applied) (?:to|for) (?:the |our )?(.+?) (?:position|role|job|opening)\b/i.exec(text);
    return m ? { role: afterLastFor(m[1]) } : null;
  },
  // "Thank you for applying to Acme" (capitalised name required)
  (text) => {
    const m = /(?:applying|application|applied|interest) (?:to|at|with|in) ((?:[A-Z0-9][\w&.'-]*)(?:\s+(?:[A-Z0-9&][\w&.'-]*|of|and|for))*)/.exec(text);
    return m ? { company: m[1] } : null;
  },
  // "Application received - Senior Data Scientist"
  (text) => {
    const m = /application (?:received|confirmation|submitted)\s*[-–:|]\s*(.+?)(?:\n|$)/i.exec(text);
    return m ? { role: m[1] } : null;
  },
];

function applyRules(texts) {
  const found = { role: '', company: '' };
  for (const text of texts) {
    for (const rule of RULES) {
      const result = rule(text);
      if (!result) {
        continue;
      }
      if (!found.role && result.role) {
        found.role = tidy(result.role);
      }
      if (!found.company && result.company) {
        found.company = tidy(result.company);
      }
      if (found.role && found.company) {
        return found;
      }
    }
  }
  return found;
}

function findJobLink(text, html) {
  const haystack = `${text}\n${html}`;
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

// Returns null when the email is not an application confirmation.
export function parseConfirmation(message) {
  const body = message.text || htmlToText(message.html || '');
  const opening = body.slice(0, 3000);
  const subjectAndOpening = `${message.subject}\n${opening}`;

  const isReceipt = RECEIPT_PATTERNS.some((p) => p.test(subjectAndOpening));
  if (!isReceipt) {
    return null;
  }
  const isSomethingElse = NOT_A_RECEIPT_PATTERNS.some((p) => p.test(subjectAndOpening));
  if (isSomethingElse) {
    return null;
  }

  const sender = parseFrom(message.from);
  const ats = findAts(sender.address);
  const found = applyRules([message.subject, opening]);

  return {
    company: found.company || companyFromSender(sender.name, sender.address),
    role: found.role,
    dateApplied: localDate(message.receivedAt),
    source: ats ? ats.source : '',
    link: findJobLink(body, message.html || ''),
  };
}
