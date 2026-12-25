// Makes sure the site's address (hosting.site in firebase.json) belongs to this Firebase project, and claims it if it is still free.
import { readFileSync } from 'node:fs';
import { ask, key, problem, say } from './google.mjs';

const { site } = JSON.parse(readFileSync('firebase.json', 'utf8')).hosting;
const sites = `${process.env.FIREBASE_HOSTING_API_URL || 'https://firebasehosting.googleapis.com'}/v1beta1/projects/${key.project_id}/sites`;
const stop = why => { say('error', why); process.exit(1); };
if (problem) stop(problem);

const mine = await ask(`${sites}/${site}`);
if (mine.ok) console.log(`https://${site}.web.app already belongs to this project.`);
else if (mine.status !== 404 && mine.status !== 403) stop(`Could not look up ${site}: ${mine.why}`);
else {
  const made = await ask(`${sites}?siteId=${site}`, 'POST', {});
  if (!made.ok) stop(`Could not claim ${site}.web.app: ${made.why}`);
  console.log(`Claimed https://${site}.web.app`);
}
