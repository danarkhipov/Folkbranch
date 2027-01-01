// What the app keeps on a device, in one list: the name, whose it is and what signing out does with it. A new key,
// cookie, database or cache is added here; tests/device-data.test.ts fails for one the list does not know.
// The rule is that signing out keeps: only a copy of what the server already holds is removed.

export type Store = 'local' | 'session' | 'cookie' | 'idb' | 'cache'

export interface Kept {
  store: Store
  /** `{user}` stands for the id of the account, `*` for anything. */
  name: string
  /** `account`: what one person read, typed or chose as themselves. `device`: how this screen is set up, for anyone. */
  whose: 'account' | 'device'
  /** `copy`: removed at sign-out, the server has it (a page's copy stays while its text is unsent). */
  onSignOut: 'keep' | 'copy'
  /** Required for what an account leaves behind. */
  why?: string
}

const FACE_PRINTS = 'folkbranch-face-prints'
/** Each account has its own store of face prints: nobody is matched against what another account's eyes saw. */
export const facePrintsName = (userId: string) => `${FACE_PRINTS}:${userId}`

const copies = (store: Store, ...names: string[]): Kept[] => names.map((name) => ({ store, name, whose: 'account', onSignOut: 'copy' }))
const kept = (store: Store, why: string, ...names: string[]): Kept[] => names.map((name) => ({ store, name, whose: 'account', onSignOut: 'keep', why }))
const screen = (store: Store, ...names: string[]): Kept[] => names.map((name) => ({ store, name, whose: 'device', onSignOut: 'keep' }))

export const DEVICE_DATA: readonly Kept[] = [
  // Pages edited together: this device's copy and its marks.
  ...copies('local', 'fb-page:{user}:*'),
  ...copies('idb', 'fb-page:{user}:*'),
  // Worked out from the photos again; the last is the one store that accounts of earlier versions shared.
  ...copies('idb', facePrintsName('{user}'), FACE_PRINTS),

  ...kept('local', 'photo edits awaiting local storage by the outbox', 'photo-draft:{user}:*'),
  ...kept('local', 'conversations with the assistant the archive has not confirmed yet', 'folkbranch-chats:{user}'),
  ...kept('local', 'page text that has not reached the server, offered to its author alone', 'page-draft:*', 'kept-draft:{user}:*'),
  ...kept('idb', 'changes that have not reached the server wait for the next sign-in of this account', 'folkbranch-sync:{user}'),
  ...kept('local', 'goes with the waiting changes: it tells the server which archive they were made against', 'folkbranch-sync-epoch:{user}'),
  ...kept('local', 'the person\'s own choice of who answers', 'folkbranch-model:{user}'),

  ...screen('local',
    'bars-hidden', 'folkbranch-archive-lang', 'folkbranch-tour', 'folkbranch-loader-seen', 'fb-collab',
    'chart-direction', 'folkbranch.chart.look.mine', 'folkbranch.chart.layers*', 'folkbranch.map.layers', 'folkbranch.legend.*', 'map-tiles-2',
    'pages-last:*', 'pages-inside-open:*', 'page-tree-collapsed', 'pages-order', 'pages-sidebar', 'pages-tree-width',
    'person-panel-width', 'person-panel-height', 'assistant-width', 'folkbranch.print.settings',
    'smart-features', 'smart-model-choice', 'speech-model:*', 'speech-cloud', 'faces-cloud'),
  ...screen('session', 'folkbranch.mapSpeed'),
  ...screen('cookie', 'folkbranch-lang'),
  // The app's own files and the downloaded models: nothing of the family.
  ...screen('cache', 'folkbranch-v*', 'folkbranch-models', 'transformers*'),
]

const matches = (pattern: string, name: string, userId = '*') =>
  new RegExp(`^${pattern.replace('{user}', userId).split('*').map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`).test(name)

export const ruleFor = (store: Store, name: string) => DEVICE_DATA.find((k) => k.store === store && matches(k.name, name))

/** Whether signing this account out removes what is kept under this name. */
export const forgottenAtSignOut = (store: Store, name: string, userId: string) =>
  DEVICE_DATA.some((k) => k.store === store && k.onSignOut === 'copy' && matches(k.name, name, userId))

/** The copies with a fixed name, so they can be removed in a browser that cannot list its databases. */
export const fixedDatabases = (userId: string) =>
  DEVICE_DATA.filter((k) => k.store === 'idb' && k.onSignOut === 'copy' && !k.name.includes('*')).map((k) => k.name.replace('{user}', userId))

/** Whether a database holds face prints, of any account or of an earlier version. */
export const isFacePrints = (name: string) => name === FACE_PRINTS || name.startsWith(facePrintsName(''))
