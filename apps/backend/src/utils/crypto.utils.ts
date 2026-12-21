import crypto, { createHash, createHmac } from 'node:crypto'

const CHARACTER_CLASSES = [/[a-z]/, /[A-Z]/, /\d/, /[^a-z\d]/i]

// Guarantees one character of every class present in `chars`: SonarQube 26.10 rejects
// `change_password` with a 400 when a class is missing, which broke the adoption path.
export function generateRandomPassword(length = 24, chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@-_#*') {
  const alphabet = [...chars]
  const required = CHARACTER_CLASSES
    .map(re => alphabet.filter(char => re.test(char)))
    .filter(classChars => classChars.length > 0)
    .map(classChars => classChars[crypto.randomInt(classChars.length)])
  const password = required.slice(0, Math.max(0, length))
  while (password.length < length) password.push(alphabet[crypto.randomInt(alphabet.length)])
  // Shuffle so the guaranteed characters do not sit at predictable positions
  for (let i = password.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1)
    const char = password[i]
    password[i] = password[j]
    password[j] = char
  }
  return password.join('')
}

// SonarQube project ownership matching
// recomputes keys to decide which projects to reconcile or delete.
export function generateProjectKey(projectSlug: string, internalRepoName: string) {
  const repoHash = createHmac('sha256', '')
    .update(internalRepoName)
    .digest('hex')
    .slice(0, 4)
  return `${projectSlug}-${internalRepoName}-${repoHash}`
}

const TOKEN_ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-'
const TOKEN_LENGTH = 48

export interface TokenPair {
  // Plaintext token, returned to the caller once and never stored
  password: string
  // SHA-256 hex digest of the token (64 lowercase hex chars)
  hash: string
}

// Unsalting SHA-256 hex digest used to store and look up access tokens.
// Single source of truth for the token hash format: creation, auth lookup and
// tests must all go through it. Preserve unsalted `sha256(token)` to keep
// existing stored tokens valid.
export function hashToken(password: string): string {
  return createHash('sha256').update(password).digest('hex')
}

// Generate a secure random access token and its SHA-256 storage hash.
// The plaintext token is shown to the caller exactly once; only the hash is
// persisted.
export function generateTokenPair(length: number = TOKEN_LENGTH): TokenPair {
  const password = generateRandomPassword(length, TOKEN_ALPHABET)
  return { password, hash: hashToken(password) }
}
