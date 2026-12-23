// Used by go-live.sh. Checks a LibreLinkUp login and asks whose readings to show.
// Talks to you on the terminal, and prints only "<region> <id>" for the script.
import readline from 'node:readline/promises';
import { login, connections } from '../lib/libre.js';
const say = (s) => process.stderr.write(s + '\n');
const WHY = {
  password: "LibreLinkUp didn't accept that email and password.",
  terms: 'Open the LibreLinkUp app, accept the new terms, then try again.',
  busy: 'LibreLinkUp asked to slow down. Wait a few minutes, then try again.',
  unreachable: "LibreLinkUp isn't answering. Check your internet and try again.",
  blocked: 'LibreLinkUp refused the connection. Try again later.',
  refused: "LibreLinkUp gave an answer this setup doesn't understand. Try again later.",
  region: "That region isn't supported yet.",
};
try {
  const s = await login(),
    list = await connections(s);
  if (!list.length) {
    say('   Nobody shares readings with this LibreLinkUp account yet. See step 1 in the README.');
    process.exit(1);
  }
  let i = 0;
  if (list.length > 1) {
    say('   This account follows more than one person:');
    list.forEach((p, n) => say(`     ${n + 1}. ${[p.firstName, p.lastName].filter(Boolean).join(' ')}`));
    const rl = readline.createInterface({ input: process.stdin, output: process.stderr });
    do {
      i = Number(await rl.question('   Whose readings should the dashboard show? Type the number: ')) - 1;
    } while (!list[i]);
    rl.close();
  }
  process.stdout.write(`${s.region} ${list[i].patientId}`);
} catch (e) {
  say('   ' + (WHY[e.code] || e.message));
  process.exit(1);
}
