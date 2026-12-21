/**
 * CI only: fills the store credentials into the "production" submit profile of eas.json just
 * before `eas submit`, so the committed eas.json keeps working for manual submits.
 * Only file paths and IDs are written; the key files themselves stay in $RUNNER_TEMP.
 *
 *   node scripts/ci-submit-profile.cjs android   (PLAY_KEY_PATH, PLAY_TRACK, PLAY_RELEASE_STATUS)
 *   node scripts/ci-submit-profile.cjs ios       (ASC_KEY_PATH, ASC_KEY_ID, ASC_ISSUER_ID, ASC_APP_ID, APPLE_TEAM_ID)
 */
const fs = require('fs');
const path = require('path');

const platform = process.argv[2];
const file = path.resolve(__dirname, '../eas.json');
const eas = JSON.parse(fs.readFileSync(file, 'utf8'));
const profile = (((eas.submit ??= {}).production ??= {})[platform] ??= {});

function need(name) {
  const value = (process.env[name] || '').trim();
  if (!value) {
    console.error(`::error::${name} is not set`);
    process.exit(1);
  }
  return value;
}

if (platform === 'android') {
  profile.serviceAccountKeyPath = need('PLAY_KEY_PATH');
  const track = (process.env.PLAY_TRACK || '').trim();
  if (track) {
    if (!['internal', 'alpha', 'beta', 'production'].includes(track)) {
      console.error(`::error::Unknown Play track ${track}`);
      process.exit(1);
    }
    profile.track = track;
  }
  profile.track ??= 'internal';
  // completed = rolled out to the track's testers/users right away; draft = waits in Play Console
  const status = (process.env.PLAY_RELEASE_STATUS || '').trim();
  if (status) {
    if (!['completed', 'draft', 'inProgress', 'halted'].includes(status)) {
      console.error(`::error::Unknown Play release status ${status}`);
      process.exit(1);
    }
    profile.releaseStatus = status;
  }
} else if (platform === 'ios') {
  // with no key file, eas submit uses the App Store Connect API key stored on EAS
  const keyPath = (process.env.ASC_KEY_PATH || '').trim();
  if (keyPath && fs.existsSync(keyPath) && fs.statSync(keyPath).size > 0) {
    profile.ascApiKeyPath = keyPath;
    profile.ascApiKeyId = need('ASC_KEY_ID');
    profile.ascApiKeyIssuerId = need('ASC_ISSUER_ID');
  }
  profile.ascAppId = (process.env.ASC_APP_ID || '').trim() || String(profile.ascAppId || '');
  if (!/^\d+$/.test(profile.ascAppId)) {
    console.error('::error::ASC_APP_ID must be the numeric Apple ID of the app in App Store Connect');
    process.exit(1);
  }
  const team = (process.env.APPLE_TEAM_ID || '').trim();
  if (team) profile.appleTeamId = team;
} else {
  console.error('Usage: ci-submit-profile.cjs android|ios');
  process.exit(1);
}

fs.writeFileSync(file, `${JSON.stringify(eas, null, 2)}\n`);
const shown = { ...profile };
for (const key of ['serviceAccountKeyPath', 'ascApiKeyPath']) if (shown[key]) shown[key] = '<runner temp file>';
console.log(`submit.production.${platform}: ${JSON.stringify(shown)}`);
