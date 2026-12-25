// Shared by the build and the page, so both read an answer the same way.
export function normalize(s) {
  return s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim()
    .replace(/^((the|a|an|in|on|at)\s+)+/, '')
    .replace(/[^\p{L}\p{N}∞]/gu, '');
}
