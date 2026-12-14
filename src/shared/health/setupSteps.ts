// The steps of "use your own Google project" (health-biometrics F2, F45-F50):
// one list, read by the Health window's guided setup and by `krnl health setup`,
// so both say the same thing in the same order. Pure.
//
// Google's Personal mode (since late 2026): one page makes a project and a
// Desktop key that work only for the person who made them, with no publishing,
// no verification, no domain, no "unverified app" page and no 7-day sign-out.
// The older route (External consent screen, then Publish app) is blocked for
// many personal projects, so the guide no longer uses it.

/** Google's own name for the project Personal mode makes. */
export const PERSONAL_PROJECT = 'personal-mode-app';

export type SetupStepId = 'twostep' | 'personal' | 'api' | 'file';

export interface SetupStep {
  id: SetupStepId;
  /** "Make your personal key". */
  title: string;
  /** What to do there, in two short sentences at most. */
  text: string;
  /** Every click, in order, in plain words (the window lists them beside the picture). */
  details: string[];
  /** Pages to open, in order. */
  links: Array<{ label: string; url: string }>;
  /** What to type or pick, each with a copy button. */
  copy: Array<{ label: string; value: string; display?: string }>;
}

export const SETUP_STEPS: readonly SetupStep[] = [
  {
    id: 'twostep', title: 'Turn on 2-Step Verification',
    text: 'Google Cloud only opens for accounts with 2-Step Verification. If your phone already confirms your Google sign-ins, it is on: press Next.',
    details: [
      'Open the page and sign in with the Google account your Fitbit uses.',
      'Press "Turn on 2-Step Verification" and follow Google: it sends a code or a prompt to your phone.',
      'When the page says "2-Step Verification is on", come back and press Next.',
    ],
    links: [{ label: 'Open 2-Step Verification', url: 'https://myaccount.google.com/signinoptions/twosv' }],
    copy: [],
  },
  {
    id: 'personal', title: 'Make your personal key',
    text: 'Google makes a project and a key that work only for you. No website, no domain, no publishing.',
    details: [
      'Sign in with the same Google account if Google asks.',
      `Leave everything as it is: "Create a new project" (Google names it ${PERSONAL_PROJECT}), "Desktop app" and the name.`,
      'Tick "I agree to the Google API services user data policy" and press Create. Wait until the circle stops and a client ID and secret show.',
      'Press Download JSON. No button? Open Clients on the left and press the download arrow next to the new client.',
    ],
    links: [{ label: 'Open Personal mode', url: 'https://console.cloud.google.com/auth/overview/personal' }],
    copy: [],
  },
  {
    id: 'api', title: 'Turn on the Google Health API',
    text: `Turn it on in the project Google just made, ${PERSONAL_PROJECT}.`,
    details: [
      `At the top left, next to "Google Cloud", press the project picker and choose ${PERSONAL_PROJECT}.`,
      'Press Enable. If it says "Manage" or "API enabled", it is already on.',
      'If Google asks you to sign in or confirm with your phone again, do that first.',
    ],
    links: [{ label: 'Open the API page', url: 'https://console.cloud.google.com/apis/library/health.googleapis.com' }],
    copy: [{ label: 'Project to pick', value: PERSONAL_PROJECT }],
  },
  {
    id: 'file', title: 'KRNL0 finds the key',
    text: 'Leave the file in your Downloads folder. KRNL0 picks it up by itself and moves on.',
    details: [
      'The key is a file named client_secret_….json. Do not open or share it.',
      'KRNL0 looks in Downloads every few seconds. Saved it somewhere else? Move it to Downloads, then press Find it now.',
    ],
    links: [],
    copy: [],
  },
];

/** Before you start: what Google needs from the phone first. */
export const BEFORE_YOU_START = [
  'Open the Google Health (Fitbit) app on your phone once, with the same Google account.',
] as const;

/** A console link for a known project. */
export const withProject = (url: string, project: string | null): string => (project ? `${url}${url.includes('?') ? '&' : '?'}project=${encodeURIComponent(project)}` : url);

/** The same steps as plain text, for `krnl health setup`. */
export function setupGuideText(): string {
  const out = ['Connect with your own Google project (free, about 3 minutes, no domain, no limit on you).', ...BEFORE_YOU_START.map((b) => `Before you start: ${b}`), ''];
  SETUP_STEPS.forEach((s, i) => {
    out.push(`  ${i + 1}. ${s.title}. ${s.text}`);
    for (const l of s.links) out.push(`       ${l.label}: ${l.url}`);
    for (const d of s.details) out.push(`       - ${d}`);
  });
  out.push('', 'Then:  krnl health setup --find     (picks the newest client_secret_….json in Downloads)',
    '  or   krnl health setup --client "<path to the downloaded file>"',
    '  then krnl health connect own',
    '', 'The key works only for you, so Google shows no "unverified app" page and never signs you out after a week.',
    'Want your own AI tool to do it with you?  krnl health setup --prompt  prints a prompt to paste into it.');
  return out.join('\n');
}
