import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseConfirmation, htmlToText } from '../src/gmail/parse.js';

const NOV_17 = new Date(2026, 10, 17, 9, 30).getTime();

function email(overrides) {
  return { id: 'm1', receivedAt: NOV_17, subject: '', from: '', text: '', html: '', ...overrides };
}

test('LinkedIn Easy Apply confirmation gives company, source and job link', () => {
  const result = parseConfirmation(email({
    subject: 'Sam, your application was sent to Halcyon Bio',
    from: 'LinkedIn <jobs-noreply@linkedin.com>',
    text: 'Your application was sent to Halcyon Bio\nComputational Biologist\nHalcyon Bio · San Diego\nView job: https://www.linkedin.com/comm/jobs/view/3912345678?trk=eml',
  }));
  assert.equal(result.company, 'Halcyon Bio');
  assert.equal(result.source, 'LinkedIn');
  assert.equal(result.dateApplied, '2026-11-17');
  assert.equal(result.link, 'https://www.linkedin.com/comm/jobs/view/3912345678');
});

test('Greenhouse confirmation with role and company in the body', () => {
  const result = parseConfirmation(email({
    subject: 'Thank you for applying to Northwind Robotics',
    from: 'Northwind Robotics Recruiting <no-reply@us.greenhouse-mail.io>',
    text: 'Hi Sam,\n\nThanks for applying for the ML Engineer position at Northwind Robotics. Our team will review your application.',
  }));
  assert.equal(result.company, 'Northwind Robotics');
  assert.equal(result.role, 'ML Engineer');
});

test('"Role at Company" in the subject', () => {
  const result = parseConfirmation(email({
    subject: 'Application received: Data Scientist at Lumen Health',
    from: 'Lumen Health <talent@lumenhealth.com>',
    text: 'We have received your application.',
  }));
  assert.equal(result.role, 'Data Scientist');
  assert.equal(result.company, 'Lumen Health');
});

test('falls back to the sender name, stripping generic words', () => {
  const result = parseConfirmation(email({
    subject: 'We received your application',
    from: 'Atlas Climate Careers <careers@atlasclimate.org>',
    text: 'Thank you for your application. We will be in touch.',
  }));
  assert.equal(result.company, 'Atlas Climate');
  assert.equal(result.role, '');
});

test('falls back to the sender domain when the name is generic', () => {
  const result = parseConfirmation(email({
    subject: 'Application submitted',
    from: 'Hiring Team <jobs@mail.kestreldata.io>',
    text: 'Your application has been submitted.',
  }));
  assert.equal(result.company, 'Kestreldata');
});

test('does not use the ATS name as the company', () => {
  const result = parseConfirmation(email({
    subject: 'Application confirmation',
    from: 'Workday <noreply@myworkday.com>',
    text: 'Your application has been received.',
  }));
  assert.equal(result.company, '');
  assert.equal(result.source, 'Company site');
});

test('rejections are not new applications', () => {
  const result = parseConfirmation(email({
    subject: 'Thank you for your application',
    from: 'Quill & Co <careers@quill.co>',
    text: 'Thank you for your application. Unfortunately, we have decided to move forward with other candidates.',
  }));
  assert.equal(result, null);
});

test('interview invitations are not new applications', () => {
  const result = parseConfirmation(email({
    subject: 'Thanks for applying - next steps',
    from: 'Parallax Analytics <talent@parallax.ai>',
    text: 'Thanks for applying! We would like to schedule an interview with you.',
  }));
  assert.equal(result, null);
});

test('unrelated emails are ignored', () => {
  const result = parseConfirmation(email({
    subject: 'Your weekly job alerts',
    from: 'Indeed <alert@indeed.com>',
    text: '12 new jobs match your search.',
  }));
  assert.equal(result, null);
});

test('reads HTML-only emails', () => {
  const result = parseConfirmation(email({
    subject: 'Thank you for applying',
    from: 'Meridian Bank <noreply@meridianbank.com>',
    html: '<p>Thank you for applying for the <b>Quant Researcher</b> role at Meridian&nbsp;Bank.</p>',
  }));
  assert.equal(result.role, 'Quant Researcher');
  assert.equal(result.company, 'Meridian Bank');
});

test('htmlToText drops styles and keeps line breaks', () => {
  const text = htmlToText('<style>p{color:red}</style><p>One</p><p>Two &amp; three</p>');
  assert.equal(text.trim(), 'One\nTwo & three');
});
