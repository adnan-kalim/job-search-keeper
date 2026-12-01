// The single description of Daybook's data. The server uses it to accept only
// known fields; the browser builds every table and form from it.
//
// Field types: text, longtext, date, time, number, select, url, link.
// A "link" field stores "<collection>/<id>" pointing at one of `targets`.

export const APPLICATION_STATUSES = [
  'Wishlist', 'Applied', 'Screening', 'Online assessment', 'Interviewing', 'Offer',
  'Accepted', 'Rejected', 'Withdrawn', 'Ghosted',
];

export const OUTREACH_STATUSES = [
  'To reach out', 'Reached out', 'Replied', 'Call / meeting',
  'Positive', 'Not a fit', 'No reply',
];

export const ACTIVITY_CATEGORIES = [
  'Applying', 'Outreach', 'Online assessment', 'Interview prep', 'Learning',
  'Portfolio / projects', 'Research', 'Admin', 'Other',
];

export const INTERVIEW_OUTCOMES = [
  'Scheduled', 'Done – waiting', 'Passed', 'Rejected', 'Cancelled',
];

// Chip colour family for each status-like value.
export const TONES = {
  Wishlist: 'closed', Applied: 'waiting', Screening: 'accent', 'Online assessment': 'accent', Interviewing: 'accent',
  Offer: 'positive', Accepted: 'positive', Rejected: 'closed', Withdrawn: 'closed', Ghosted: 'ghost',
  'To reach out': 'outline', 'Reached out': 'waiting', Replied: 'accent', 'Call / meeting': 'accent',
  Positive: 'positive', 'Not a fit': 'closed', 'No reply': 'ghost',
  Scheduled: 'accent', 'Done – waiting': 'waiting', Passed: 'positive', Cancelled: 'closed',
};

export const SCHEMA = {
  applications: {
    label: 'Applications',
    singular: 'application',
    addLabel: 'Add application',
    searchPlaceholder: 'Search company, role, notes…',
    filterField: 'status',
    titleFields: ['company', 'role'],
    fields: [
      { name: 'company', label: 'Company', type: 'text', required: true },
      { name: 'role', label: 'Role', type: 'text', required: true },
      { name: 'status', label: 'Status', type: 'select', options: APPLICATION_STATUSES, default: 'Applied' },
      { name: 'dateApplied', label: 'Date applied', type: 'date', default: 'today' },
      {
        name: 'source', label: 'Source', type: 'text',
        suggestions: ['LinkedIn', 'Company site', 'Referral', 'Job board', 'Recruiter', 'Wellfound', 'Indeed'],
      },
      { name: 'location', label: 'Location', type: 'text' },
      { name: 'salary', label: 'Salary range', type: 'text' },
      { name: 'link', label: 'Job posting', type: 'url' },
      { name: 'nextStep', label: 'Next step', type: 'text' },
      { name: 'nextStepDate', label: 'Next step by', type: 'date' },
      { name: 'notes', label: 'Notes', type: 'longtext' },
    ],
    sortBy: 'dateApplied',
  },

  outreach: {
    label: 'Outreach',
    singular: 'person',
    addLabel: 'Add person',
    searchPlaceholder: 'Search people, labs, companies…',
    filterField: 'status',
    titleFields: ['name', 'organization'],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      { name: 'organization', label: 'Organization', type: 'text' },
      { name: 'type', label: 'Type', type: 'select', options: ['Industry', 'Academic'], default: 'Industry' },
      { name: 'about', label: 'Their role or research area', type: 'text' },
      { name: 'contact', label: 'Email, LinkedIn or lab page', type: 'text' },
      {
        name: 'askingFor', label: 'Asking for', type: 'select',
        options: ['Referral', 'Advice', 'Job lead', 'PhD position', 'Research assistant', 'Collaboration', 'Other'],
      },
      { name: 'status', label: 'Status', type: 'select', options: OUTREACH_STATUSES, default: 'Reached out' },
      { name: 'lastContacted', label: 'Last contacted', type: 'date', default: 'today' },
      { name: 'followUpDate', label: 'Follow up on', type: 'date' },
      { name: 'notes', label: 'Notes', type: 'longtext' },
    ],
    sortBy: 'lastContacted',
  },

  activities: {
    label: 'Activity',
    pageTitle: 'Activity log',
    singular: 'work session',
    addLabel: 'Log work',
    searchPlaceholder: 'Search descriptions…',
    filterField: 'category',
    titleFields: ['description'],
    fields: [
      { name: 'date', label: 'Date', type: 'date', required: true, default: 'today' },
      { name: 'minutes', label: 'Minutes', type: 'number', required: true, min: 1, max: 600 },
      { name: 'category', label: 'Category', type: 'select', options: ACTIVITY_CATEGORIES, default: 'Applying' },
      { name: 'description', label: 'What did you work on?', type: 'text', required: true },
      { name: 'relatedTo', label: 'Related to', type: 'link', targets: ['applications', 'outreach'] },
    ],
    sortBy: 'date',
  },

  interviews: {
    label: 'Interviews',
    singular: 'interview',
    addLabel: 'Add interview',
    searchPlaceholder: 'Search companies, people, notes…',
    filterField: 'outcome',
    titleFields: ['round'],
    fields: [
      { name: 'relatedTo', label: 'Linked to', type: 'link', targets: ['applications', 'outreach'], required: true },
      { name: 'date', label: 'Date', type: 'date', required: true, default: 'today' },
      { name: 'time', label: 'Time', type: 'time' },
      { name: 'round', label: 'Round', type: 'text' },
      { name: 'format', label: 'Format', type: 'select', options: ['Phone', 'Video', 'In person'], default: 'Video' },
      { name: 'interviewers', label: 'Interviewers', type: 'text' },
      { name: 'outcome', label: 'Outcome', type: 'select', options: INTERVIEW_OUTCOMES, default: 'Scheduled' },
      { name: 'prep', label: 'Prep notes', type: 'longtext' },
      { name: 'questions', label: 'Questions asked', type: 'longtext', section: 'After the interview' },
      { name: 'notes', label: 'How it went', type: 'longtext' },
    ],
    sortBy: 'date',
  },
};

export const COLLECTIONS = Object.keys(SCHEMA);

// Gmail import candidates waiting for review. Not user-editable through the
// generic API, so they live outside SCHEMA.
export const IMPORTS = 'imports';
