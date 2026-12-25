// Makes the oldest email account in Firebase the owner of the booking log, before the site is live, so nobody else can get there first.
// Once there is an owner this changes nothing.
import { readFileSync } from 'node:fs';
import { ask, key, problem, say } from './google.mjs';

const db = process.env.TEST_DB || readFileSync('config.js', 'utf8').match(/databaseURL: '([^']+)'/)[1];
const people = `${process.env.TEST_AUTH || 'https://identitytoolkit.googleapis.com'}/v1/projects/${key.project_id}/accounts:batchGet?maxResults=1000`;
const later = why => { say('warning', `${why} The first email account to sign in at /admin will become the owner.`); process.exit(0); };
if (problem) later(problem);

const owner = await ask(`${db}/owner.json`);
if (!owner.ok) later(`Could not read the owner: ${owner.why}.`);
if (owner.body) { console.log('The booking log already has its owner.'); process.exit(0); }
const list = await ask(people);
if (!list.ok) later(`Could not look up the accounts: ${list.why}.`);
const [first] = (list.body.users || []).filter(u => u.email).sort((a, b) => a.createdAt - b.createdAt);
if (!first) { say('error', 'There is no email account yet. In Firebase, under Authentication, Users, add one for the owner, then run this again.'); process.exit(1); }
const set = await ask(`${db}/owner.json`, 'PUT', first.localId);
if (!set.ok) later(`Could not save the owner: ${set.why}.`);
console.log('The oldest email account is now the owner of the booking log.');
