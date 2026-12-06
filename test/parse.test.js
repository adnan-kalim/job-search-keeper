// One made-up email per real-world template. Companies and people are
// fictional; the wording matches what hiring systems actually send.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseEmail, htmlToText, decodeEntities, cleanRole, isPlausibleRole } from '../src/gmail/parse.js';

const NOV_17 = new Date(2026, 10, 17, 9, 30).getTime();

function email(subject, from, text, html = '') {
  return { id: 'm', receivedAt: NOV_17, subject, from, text, html };
}

function fields(result) {
  return { verdict: result.verdict, company: result.company, role: result.role };
}

// ---------- matches: both fields read from a strong rule ----------

const MATCHES = [
  {
    name: 'LinkedIn Easy Apply: role is the line after the company',
    email: email('Sam, your application was sent to Bramble Labs', 'LinkedIn <jobs-noreply@linkedin.com>',
      'Your application was sent to Bramble Labs\nAI Engineer, Intern\nBramble Labs\nSan Francisco, CA\nView job: https://www.linkedin.com/comm/jobs/view/4000000001/?trackingId=x'),
    want: { company: 'Bramble Labs', role: 'AI Engineer, Intern' },
  },
  {
    name: 'Workday: "our ___ position, <req number>"',
    email: email('Thank you for your application!', 'Kestrel HR <KestrelHR@workday.kestrel.com>', '',
      '<p>Dear Sam, thank you for applying to our Software Application Engineer Intern position, 1234567.</p><p>Thank you for your interest in joining Kestrel.</p>'),
    want: { company: 'Kestrel', role: 'Software Application Engineer Intern' },
  },
  {
    name: 'subject "<role> at <company>: Thank you for applying"',
    email: email('Internship - Vision Tooling at Quarry: Thank you for applying', 'Quarry People Operations <quarry@myworkday.com>',
      'You have successfully submitted your application for the position of Internship - Vision Tooling.'),
    want: { company: 'Quarry', role: 'Internship - Vision Tooling' },
  },
  {
    name: 'SmartRecruiters: "the following position:" with leftover &nbsp;',
    email: email('Your Application for Platform Engineer Intern', 'Larkspur <notification@smartrecruiters.com>',
      'Hi Sam, Thank you for your interest in Larkspur&nbsp; We have received your application for the following position: &nbsp;Platform Engineer Intern, Graduate - Summer 2027. What happens next?'),
    want: { company: 'Larkspur', role: 'Platform Engineer Intern, Graduate - Summer 2027' },
  },
  {
    name: 'Greenhouse: "interest in the ___ position" plus subject company',
    email: email('Thank You for Applying to Northwind!', 'no-reply@us.greenhouse-mail.io',
      'Hi Sam, Thank you for your interest in the 2027 Summer Intern, MS/PhD, Software Engineer position, we are thrilled you want to join our team!'),
    want: { company: 'Northwind', role: '2027 Summer Intern, MS/PhD, Software Engineer' },
  },
  {
    name: 'Greenhouse: "applying for the ___ role"',
    email: email('Thank you for applying to Fennel', 'no-reply@us.greenhouse-mail.io',
      'Hi Sam, Thank you for applying for the Software Engineering Internship - Denver role and for choosing Fennel in your job search!'),
    want: { company: 'Fennel', role: 'Software Engineering Internship - Denver' },
  },
  {
    name: 'Ashby: "your application for ___ has been received", company from "interest in <co>, <name>" subject',
    email: email('Thanks for your interest in Gravel, Sam', 'Talent Team at Gravel <no-reply@ashbyhq.com>',
      "Hi Sam,\n\nWe're glad you're here! Your application for Software Engineer Intern has been received, and our team will be reviewing it carefully.\n\nWe appreciate your interest in Gravel & wish you the best in your search.\n\nBest,\nThe Talent Team at Gravel"),
    want: { company: 'Gravel', role: 'Software Engineer Intern' },
  },
  {
    name: '"received your job application for ___ - <req number>", company from the sign-off',
    email: email('Your recent job application for Full Stack Data Engineer (Masters Coop) - 159301', 'Human Resources <noreply@sorrel.com>',
      'Hello, Sam,\n\nWe received your job application for Full Stack Data Engineer (Masters Coop) - 159301. If your profile corresponds to our requirements, a member of our Recruiting team will contact you.\n\nIf you were requested to provide additional info about your job application, or if you want to manage your profile, go to your candidate self service page.\n\nSincerely,\n\nSorrel\n\nRecruiting Team'),
    want: { company: 'Sorrel', role: 'Full Stack Data Engineer (Masters Coop)' },
  },
  {
    name: 'job-board style: "(ID: …) position" is trimmed',
    email: email('Thank you for Applying to Orinoco!', 'noreply@mail.orinoco.jobs', '',
      "<p>Thanks for applying to Orinoco! We've received your application for the Software Development Engineer Intern - Summer 2027 (USA) (ID: 10000001) position.</p>"),
    want: { company: 'Orinoco', role: 'Software Development Engineer Intern - Summer 2027 (USA)' },
  },
  {
    name: 'Workday: "At <company>, we" intro and a "( R12345 )" requisition ID',
    email: email('Thank you for applying!', 'Workday <noreply@myworkday.com>',
      'Dear Sam,\nAt Halyard Systems, we believe great ideas can come from anyone.\nThank you for your interest in joining us!. We received your application for the Software Engineer Intern - Summer 2027 ( R12345 ) position, and our hiring team is reviewing your information.\nThank you,\nHalyard Systems Global Talent Acquisition'),
    want: { company: 'Halyard Systems', role: 'Software Engineer Intern - Summer 2027' },
  },
  {
    name: '"interest in the ___ position with <company>!"',
    email: email('Thank you for applying to Tumbleweed!', 'noreply_hr@tumbleweed.com',
      'Hi Sam, Thank you for your interest in the Intern - Web Software Engineer position with Tumbleweed! We’ve received your application.'),
    want: { company: 'Tumbleweed', role: 'Intern - Web Software Engineer' },
  },
  {
    name: '"applied for the role of ___ at <company>"',
    email: email('Application Received for Software Intern', 'Workday_no_reply cobalt <cobalt@myworkday.com>', '',
      '<p>Congratulations! You’ve successfully applied for the role of Software Intern at Cobalt Systems.</p>'),
    want: { company: 'Cobalt Systems', role: 'Software Intern' },
  },
  {
    name: 'job-number style: "(Job number: …)" and "a career at <company>"',
    email: email('Thank you for your application!', 'Aster Careers <donotreply@email.careers.aster.com>', '',
      '<p>Thank you for taking the time to submit your application for AI Software Engineering Intern (Job number: 200000001). We’re glad you’re interested in a career at Aster, and we’re here to help.</p>'),
    want: { company: 'Aster', role: 'AI Software Engineering Intern' },
  },
  {
    name: 'requisition-id style: REQ id stripped, "opportunity with <company>"',
    email: email('Got it! Application received for: REQ300002 Summer 2027 Software Engineering Intern', 'MyWorkday Magenta-Tel <magentatel@myworkday.com>',
      'You just made the first move towards an exciting opportunity with Magenta-Tel—thanks for applying to the REQ300002 Summer 2027 Software Engineering Intern position!'),
    want: { company: 'Magenta-Tel', role: 'Summer 2027 Software Engineering Intern' },
  },
  {
    name: 'company-dash-role style: "apply for <company> - <role> ."',
    email: email('Thank you for Applying', 'Granite Workday Notifications <granite@myworkday.com>', '',
      '<p>Hi Sam , Thank you for taking the time to apply for Granite Power - Grid Systems Intern - Summer 2027 . So, what happens now?</p>'),
    want: { company: 'Granite Power', role: 'Grid Systems Intern - Summer 2027' },
  },
  {
    name: 'subject "Your application for ___ at <company>"',
    email: email('Your application for Software Engineer Intern 2027 (USA) at Pinecrest', 'no-reply@us.greenhouse-mail.io',
      'Hi Sam, Thank you for your interest in joining the Pinecrest team! We appreciate the time you took to apply for a role with us.'),
    want: { company: 'Pinecrest', role: 'Software Engineer Intern 2027 (USA)' },
  },
  {
    name: 'bracketed requisition number in brackets is trimmed',
    email: email('Thank you for applying to Juniper Energy, Sam', 'Juniper Energy Talent Acquisition <talent@juniper-energy.com>',
      'Thank you for applying for the Software Engineering Intern (300001) position.'),
    want: { company: 'Juniper Energy', role: 'Software Engineering Intern' },
  },
];

for (const { name, email: message, want } of MATCHES) {
  test(`match — ${name}`, () => {
    assert.deepEqual(fields(parseEmail(message)), { verdict: 'match', ...want });
  });
}

// ---------- partials: a confirmation, but something needs the user ----------

test('partial — the email never names the role', () => {
  const result = parseEmail(email('Thanks for applying to Gravel!', 'noreply@gravel.com',
    'Hi Sam, We appreciate your interest in joining our team. We’ll review your application carefully.'));
  assert.equal(result.verdict, 'partial');
  assert.equal(result.company, 'Gravel');
  assert.equal(result.companyConfidence, 'sure');
  assert.equal(result.roleConfidence, 'missing');
  assert.deepEqual(result.reasons, ['Role isn’t named in the email']);
});

test('partial — company only guessable from the sender name', () => {
  const result = parseEmail(email('Thank you for your application', 'Saffron Human Resources <careers@saffron.com>',
    'Hi Sam, We received your application. A member of our HR team will be in touch soon.'));
  assert.equal(result.verdict, 'partial');
  assert.equal(result.company, 'Saffron');
  assert.equal(result.companyConfidence, 'guess');
});

test('partial — sentence fragments are never accepted as a role', () => {
  const result = parseEmail(email('Application Received: Thank you, Sam, for your interest in Basalt.', 'Basalt Careers <careers@hiring.basalt.com>',
    'We are writing to confirm the receipt of your application. We appreciate your interest in joining our team.'));
  assert.equal(result.verdict, 'partial');
  assert.equal(result.role, '');
});

// ---------- not matched: not a new application ----------

const SKIPS = [
  ['a rejection', email('Your Application to Mosaic', 'Mosaic <noreply@mosaic.work>',
    'Hi Sam, Thanks again for your interest in Mosaic. After reviewing your application, we’ve decided not to move forward at this time.'), 'Rejection email'],
  ['a rejection that also thanks you for applying', email('Thank you for applying to Ridgeline', 'Ridgeline <notification@smartrecruiters.com>',
    'Thank you for your interest in the Software Engineering position at Ridgeline. While your skills are impressive, we have decided to proceed with other candidates.'), 'Rejection email'],
  ['an interview invitation', email('Thanks for applying - next steps', 'Tessellate <talent@tessellate.ai>',
    'Thanks for applying! We would like to schedule an interview with you next week.'), 'Interview invitation'],
  ['a security code', email('Security code for your application to Quill', 'Greenhouse <no-reply@us.greenhouse-mail.io>',
    'Copy and paste this code into the security code field on your application: 12345678'), 'Security code email'],
  ['a LinkedIn update digest', email('Your update from Fjord', 'LinkedIn <jobs-noreply@linkedin.com>',
    'Your update from Fjord ---------- This email was intended for Sam Lee'), 'LinkedIn update digest'],
  ['an unrelated email', email('Your weekly newsletter', 'News <news@example.com>', 'Here are this week’s stories.'), 'No "application received" wording'],
];

for (const [name, message, reason] of SKIPS) {
  test(`not matched — ${name}`, () => {
    const result = parseEmail(message);
    assert.equal(result.verdict, 'none');
    assert.deepEqual(result.reasons, [reason]);
  });
}

// ---------- helpers ----------

test('job links are found and tracking parameters dropped', () => {
  const result = parseEmail(email('Sam, your application was sent to Bramble', 'LinkedIn <jobs-noreply@linkedin.com>',
    'Your application was sent to Bramble\nData Analyst Intern\nView job: https://www.linkedin.com/comm/jobs/view/123456?trk=x'));
  assert.equal(result.link, 'https://www.linkedin.com/comm/jobs/view/123456');
  assert.equal(result.source, 'LinkedIn');
  assert.equal(result.dateApplied, '2026-11-17');
});

test('entities decode, including numeric ones', () => {
  assert.equal(decodeEntities('Here&#39;s A&nbsp;&amp;&nbsp;B &#x2014; done'), 'Here\'s A & B — done');
});

test('htmlToText drops styles and keeps line breaks', () => {
  const lines = htmlToText('<style>p{color:red}</style><p>One</p><p>Two &amp; three</p>')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  assert.deepEqual(lines, ['One', 'Two & three']);
});

test('role cleaning and the plausibility check', () => {
  assert.equal(cleanRole('the REQ300002 Summer 2027 Software Engineering Intern position'), 'Summer 2027 Software Engineering Intern');
  assert.equal(isPlausibleRole('Software Application Engineer Intern'), true);
  assert.equal(isPlausibleRole('the'), false);
  assert.equal(isPlausibleRole('Thank you, Sam, for your interest in Basalt'), false);
});
