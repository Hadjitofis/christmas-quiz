// Encrypts quiz.private.json into docs/index.html. Run: node build.mjs
//
// Each question has a random secret, encrypted once per accepted answer.
// The invitation key is wrapped once for every set of `needed` secrets, so
// any `needed` right answers open it and fewer do not.
import { readFileSync, writeFileSync } from 'node:fs';
import { webcrypto as c } from 'node:crypto';
import { normalize } from './src/normalize.mjs';

const ITER = 300000;
const quiz = JSON.parse(readFileSync(new URL('quiz.private.json', import.meta.url), 'utf8'));
const n = quiz.questions.length;
if (!(quiz.needed >= 1 && quiz.needed <= n)) throw new Error(`"needed" must be 1 to ${n}`);

const b64 = (b) => Buffer.from(b).toString('base64');
const rand = (k) => c.getRandomValues(new Uint8Array(k));
const enc = new TextEncoder();
const aes = (raw) => c.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
async function seal(key, data) {
  const iv = rand(12);
  return b64(Buffer.concat([iv, Buffer.from(await c.subtle.encrypt({ name: 'AES-GCM', iv }, key, data))]));
}

async function stretch(answer, salt) {
  const base = await c.subtle.importKey('raw', enc.encode(answer), 'PBKDF2', false, ['deriveBits']);
  return aes(await c.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, base, 256));
}

const secrets = [];
const questions = [];
for (const { q, hint, answers } of quiz.questions) {
  const secret = rand(32);
  const salt = rand(16);
  const boxes = [];
  for (const a of new Set(answers.map(normalize))) {
    if (!a) throw new Error(`Empty answer for: ${q}`);
    boxes.push(await seal(await stretch(a, salt), secret));
  }
  secrets.push(secret);
  questions.push({ q, hint, salt: b64(salt), boxes });
}

function* sets(k, from = 0) {
  if (!k) return yield [];
  for (let i = from; i <= n - k; i++) for (const rest of sets(k - 1, i + 1)) yield [i, ...rest];
}
const master = rand(32);
const locks = {};
for (const set of sets(quiz.needed)) {
  const raw = await c.subtle.digest('SHA-256', Buffer.concat(set.map((i) => secrets[i])));
  locks[set.join()] = await seal(await aes(raw), master);
}
const letter = await seal(await aes(master), enc.encode(JSON.stringify(quiz.invitation)));

// Optional: typing `shortcut` as the first answer opens the invitation directly.
const shortcut = quiz.shortcut
  ? await seal(await stretch(normalize(quiz.shortcut), Buffer.from(questions[0].salt, 'base64')), master) : null;

const data = { id: b64(rand(6)), iter: ITER, needed: quiz.needed, questions, locks, letter, shortcut };
const src = (f) => new URL('src/' + f, import.meta.url);
const font = (name) => 'data:font/woff2;base64,' + b64(readFileSync(src(`fonts/${name}-latin-400-normal.woff2`)));
const html = readFileSync(new URL('src/page.html', import.meta.url), 'utf8')
  .replace('/*FONT400*/', () => font('pixelify-sans'))
  .replace('/*FONTVT*/', () => font('vt323'))
  .replace('/*SCENE*/', () => readFileSync(src('scene.js'), 'utf8'))
  .replace('/*NORMALIZE*/', () => normalize.toString())
  .replace('/*DATA*/null', () => JSON.stringify(data).replace(/</g, '\\u003c'));
writeFileSync(new URL('docs/index.html', import.meta.url), html);
console.log(`Built docs/index.html: ${n} questions, ${quiz.needed} needed`);
if (/GOES? HERE/i.test(JSON.stringify(quiz.invitation))) console.warn('Note: the invitation is still a placeholder.');
