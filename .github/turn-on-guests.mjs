// Run once, with Neil's approval: turns on Anonymous sign-in, which guests need to book. Changes nothing else.
import { ask, key, problem, say } from './google.mjs';

if (problem) { say('error', problem); process.exit(1); }
const config = `https://identitytoolkit.googleapis.com/admin/v2/projects/${key.project_id}/config`;
const look = async () => {
  const r = await ask(config);
  if (!r.ok) { say('error', `Could not read the setting: ${r.why}`); process.exit(1); }
  return r.body;
};
// Everything but the one switch, to compare before and after. Never printed: the logs are public.
const rest = c => { const copy = structuredClone(c); delete copy.signIn?.anonymous; return JSON.stringify(copy); };

const before = await look();
console.log('Before: guest sign-in is', before.signIn?.anonymous?.enabled ? 'on' : 'off');
if (!before.signIn?.anonymous?.enabled) {
  const set = await ask(`${config}?updateMask=signIn.anonymous.enabled`, 'PATCH', { signIn: { anonymous: { enabled: true } } });
  if (!set.ok) { say('error', `Could not turn it on: ${set.why}`); process.exit(1); }
}
const after = await look();
console.log('After: guest sign-in is', after.signIn?.anonymous?.enabled ? 'on' : 'off');
console.log('Everything else is', rest(before) === rest(after) ? 'unchanged' : 'DIFFERENT');
process.exit(after.signIn?.anonymous?.enabled ? 0 : 1);
