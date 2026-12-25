# Christmas quiz

A one-page quiz. Enough right answers open an invitation.

1. Edit `quiz.private.json` (questions, accepted answers, `needed`, invitation). Git ignores it, so keep your own copy.
   Optional `shortcut`: typed as the first answer, it opens the invitation directly.
2. Run `node build.mjs`.
3. Open or host `docs/index.html`.

The answers and invitation are encrypted in the built page. Short answers can still be guessed by a determined person. Each rebuild resets saved progress.
