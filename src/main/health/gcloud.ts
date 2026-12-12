// Steps 1 and 2 of the own-project setup by the gcloud tool, when it is
// installed and signed in (health-biometrics F48): make a project and turn on
// the Google Health API. Answers in plain words. Shared by the window (IPC) and
// `krnl health setup --gcloud`.

import { execFile } from 'child_process';
import { randomBytes } from 'crypto';

interface Run { ok: boolean; out: string; err: string }
function gcloud(args: string[], timeoutMs: number): Promise<Run> {
  return new Promise((resolve) => {
    // gcloud is a .cmd on Windows: run it through the shell there, with fixed arguments only
    execFile('gcloud', args, { timeout: timeoutMs, shell: process.platform === 'win32', windowsHide: true }, (error, stdout, stderr) => {
      resolve({ ok: !error, out: String(stdout ?? '').trim(), err: String(stderr ?? '').trim() });
    });
  });
}

/** Is gcloud installed, and is someone signed in? */
export async function gcloudStatus(): Promise<{ installed: boolean; account: string | null }> {
  const v = await gcloud(['--version'], 15_000);
  if (!v.ok) return { installed: false, account: null };
  const a = await gcloud(['config', 'get-value', 'account'], 15_000);
  const account = a.ok && a.out && !/unset/i.test(a.out) ? a.out.split(/\r?\n/).pop()!.trim() : null;
  return { installed: true, account };
}

/** Make a project and turn on the Google Health API. */
export async function gcloudSetup(): Promise<{ ok: boolean; message: string; project?: string }> {
  const st = await gcloudStatus();
  if (!st.installed) return { ok: false, message: 'The gcloud tool is not installed on this computer, so do steps 1 and 2 in the browser.' };
  if (!st.account) return { ok: false, message: 'gcloud is installed but not signed in. Run "gcloud auth login" once, or do steps 1 and 2 in the browser.' };
  const project = `krnl0-health-${randomBytes(3).toString('hex')}`;
  const made = await gcloud(['projects', 'create', project, '--name=KRNL0-Health', '--quiet'], 120_000);
  if (!made.ok) return { ok: false, message: /quota|limit/i.test(made.err) ? 'Google would not make another project for this account (it has a limit). Delete an old one, or do step 1 in the browser.' : 'Google did not make the project. Do steps 1 and 2 in the browser instead.' };
  const on = await gcloud(['services', 'enable', 'health.googleapis.com', `--project=${project}`, '--quiet'], 180_000);
  if (!on.ok) return { ok: false, project, message: `The project ${project} is made, but the API is not on yet. Do step 2 in the browser.` };
  return { ok: true, project, message: `Done: project ${project}, with the Google Health API on.` };
}
