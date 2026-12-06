// Builds dist/Daybook.zip for someone else to install with "Set up Daybook.cmd".
// It holds the last commit's files, never your records, plus your Google
// credentials (if you have them) so they can connect Gmail without their own
// Google Cloud setup. Run: npm run share
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const credentials = 'data/google-credentials.json';
const output = 'dist/Daybook.zip';

const changes = execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' });
if (changes.trim() !== '') {
  console.log('Note: you have uncommitted changes. The zip holds the last commit only.\n');
}

fs.mkdirSync('dist', { recursive: true });
fs.rmSync(output, { force: true });

const args = ['archive', '--format=zip', '-o', output];
const hasCredentials = fs.existsSync(credentials);
if (hasCredentials) {
  // --add-file puts the file under the --prefix given just before it;
  // the last --prefix applies to the committed files.
  args.push('--prefix=Daybook/data/', `--add-file=${credentials}`);
}
args.push('--prefix=Daybook/', 'HEAD');
execFileSync('git', args, { stdio: 'inherit' });

console.log(`Made ${output}`);
if (hasCredentials) {
  console.log('It includes your Google credentials. Before they click Connect Gmail, add their');
  console.log('Gmail address under Google Auth Platform > Audience > Test users.');
} else {
  console.log('No data/google-credentials.json found, so Gmail import will need its own setup.');
}
