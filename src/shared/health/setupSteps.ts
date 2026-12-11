// The steps of "use your own Google project" (health-biometrics F2, F45-F49):
// one list, read by the Health window's guided setup and by `krnl health setup`,
// so both say the same thing in the same order. Pure.

export const HEALTH_SCOPES = [
  'https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly',
  'https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly',
  'https://www.googleapis.com/auth/googlehealth.sleep.readonly',
  'https://www.googleapis.com/auth/googlehealth.settings.readonly',
] as const;

export const APP_NAME = 'KRNL0';
export const PROJECT_NAME = 'KRNL0 Health';

export type SetupStepId = 'project' | 'api' | 'consent' | 'scopes' | 'client' | 'file';

export interface SetupStep {
  id: SetupStepId;
  /** "Make a Google Cloud project". */
  title: string;
  /** What to do there, in two short sentences at most. */
  text: string;
  /** Console pages to open, in order (a project id is added when known). */
  links: Array<{ label: string; url: string }>;
  /** What to type or pick, each with a copy button. */
  copy: Array<{ label: string; value: string; display?: string }>;
  /** gcloud can do this step. */
  gcloud: boolean;
}

export const SETUP_STEPS: readonly SetupStep[] = [
  {
    id: 'project', title: 'Make a Google Cloud project', gcloud: true,
    text: 'Google keeps your key in a project of your own. Type the name, then press Create.',
    links: [{ label: 'Open New project', url: 'https://console.cloud.google.com/projectcreate' }],
    copy: [{ label: 'Project name', value: PROJECT_NAME }],
  },
  {
    id: 'api', title: 'Turn on the Google Health API', gcloud: true,
    text: 'Press Enable. If Google asks which project, pick the one you just made.',
    links: [{ label: 'Open the API page', url: 'https://console.cloud.google.com/apis/library/health.googleapis.com' }],
    copy: [],
  },
  {
    id: 'consent', title: 'Name the app and publish it', gcloud: false,
    text: 'On Branding, name the app KRNL0, add your email and save. On Audience, pick External and press Publish app, so it says In production.',
    links: [
      { label: 'Open Branding', url: 'https://console.cloud.google.com/auth/branding' },
      { label: 'Open Audience', url: 'https://console.cloud.google.com/auth/audience' },
    ],
    copy: [{ label: 'App name', value: APP_NAME }],
  },
  {
    id: 'scopes', title: 'Allow the health data', gcloud: false,
    text: 'Press Add or remove scopes, filter for Google Health API, tick these four, then Update and Save.',
    links: [{ label: 'Open Data access', url: 'https://console.cloud.google.com/auth/scopes' }],
    copy: [{ label: 'The four scopes', value: HEALTH_SCOPES.join('\n'), display: 'all 4 health scopes' }],
  },
  {
    id: 'client', title: 'Make the key', gcloud: false,
    text: 'Press Create client, pick Desktop app, press Create, then Download JSON.',
    links: [{ label: 'Open Clients', url: 'https://console.cloud.google.com/auth/clients' }],
    copy: [],
  },
  {
    id: 'file', title: 'KRNL0 finds the key', gcloud: false,
    text: 'Leave the file in your Downloads folder. KRNL0 picks it up by itself and moves on.',
    links: [],
    copy: [],
  },
];

/** A console link for a known project. */
export const withProject = (url: string, project: string | null): string => (project ? `${url}${url.includes('?') ? '&' : '?'}project=${encodeURIComponent(project)}` : url);

/** The same steps as plain text, for `krnl health setup`. */
export function setupGuideText(): string {
  const out = ['Connect with your own Google project (free, about 5 minutes, no limit on you).', 'Before you start: open the Google Health (Fitbit) app on your phone once, with the same Google account.', ''];
  SETUP_STEPS.forEach((s, i) => {
    out.push(`  ${i + 1}. ${s.title}. ${s.text}`);
    for (const l of s.links) out.push(`       ${l.label}: ${l.url}`);
    for (const c of s.copy) out.push(`       ${c.label}: ${c.value.split('\n').join('\n                     ')}`);
  });
  out.push('', 'Then:  krnl health setup --find     (picks the newest client_secret_….json in Downloads)',
    '  or   krnl health setup --client "<path to the downloaded file>"',
    '  then krnl health connect own',
    '', 'Steps 1 and 2 by themselves, if you have the gcloud tool:  krnl health setup --gcloud',
    'Google will say "Google hasn\'t verified this app". That is expected: it is your own app. Choose Advanced, then Go to KRNL0.');
  return out.join('\n');
}
