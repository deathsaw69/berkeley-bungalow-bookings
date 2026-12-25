// Guests book without an account, which needs Anonymous sign-in to be on in Firebase. This only looks, and says so if it is off.
import { ask, key, problem, say } from './google.mjs';

const project = problem ? { why: problem } : await ask(`https://identitytoolkit.googleapis.com/admin/v2/projects/${key.project_id}/config`);
if (!project.ok) say('warning', `Could not check whether guests can book: ${project.why}`);
else if (project.body.signIn?.anonymous?.enabled) console.log('Guests can book: Anonymous sign-in is on.');
else say('warning', 'Guests cannot book. In Firebase, under Authentication, Sign-in method, turn on Anonymous.');
