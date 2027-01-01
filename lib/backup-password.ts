// A new password of a full copy: what protects a stolen disk. Passwords chosen before keep opening their copies.
const MIN = 10

export const shortBackupPassword = (password: string) => [...password].length < MIN

/** What to say about one that is too short, in the words of whoever `t` speaks to. */
export const backupPasswordRule = (t: (phrase: string) => string) => t('The password needs at least {min} characters.').replace('{min}', String(MIN))
