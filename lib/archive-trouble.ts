// Why the archive cannot be opened, in words for the person who runs the app: the page and the log say the same.

export type ArchiveTrouble = 'empty-database' | 'no-access' | 'damaged' | 'disk-full' | 'no-volume' | 'unknown'

/** What happened, then what to do. */
export const TROUBLE_WORDS: Record<ArchiveTrouble, [string, string]> = {
  'empty-database': ['The database is empty or missing, but the data folder holds photos.', 'The app stopped here so as not to start an empty archive over them. Put your family.db back into the data folder (copies are in its backups folder), or put back your own full copy. To start a new, empty archive on purpose, first move the media and media-orphans folders somewhere else. Then restart the app.'],
  'no-access': ['The app is not allowed to read or write its data folder.', 'Let the account that runs the app own the data folder and everything in it, and check that the drive is not read-only. With Docker, do not set another user for the container. Then restart the app.'],
  damaged: ['The database file is damaged, or is not a database.', 'Do not delete anything. Copy the whole data folder somewhere safe. Then put a copy of family.db from its backups folder in its place and remove family.db-wal and family.db-shm, or restore a full copy.'],
  'disk-full': ['There is no free space left on the disk.', 'Free some space, then restart the app. Nothing was deleted.'],
  'no-volume': ['No volume is attached, so nothing would survive a deploy.', 'In Railway, add a volume to this service with the mount path /data, then deploy again.'],
  unknown: ['The app could not open the archive.', 'Do not delete anything. Copy the whole data folder somewhere safe, and look in the log of the app for the reason.'],
}
