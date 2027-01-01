'use client'
import { backupPasswordRule, shortBackupPassword } from '@/lib/backup-password'
import { useState } from 'react'
import { useDates, useT } from '@/lib/client'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { SwitchRow } from './ui/switch'
import { Section } from './ui/section'
import { Notice } from '@/components/ui/notice'
import { useFullBackup } from './backup/backup-notice'

export function FullBackup() {
  const { data, change, isError } = useFullBackup()
  const t = useT()
  const fmt = useDates()
  const [secure, setSecure] = useState<boolean>()
  const [password, setPassword] = useState('')
  const [draft, edit] = useState<string>()
  const failure = t('Full copy failed. Check the folder and free space.')
  if (!data) return isError ? <p role="alert">{t('That did not work. Check the connection and try again.')}</p> : null
  const encrypted = secure ?? data.encrypted
  const folder = draft ?? data.folder ?? data.root
  return (
    <Section title={t('Daily full copy')} description={t('Keep 7 verified copies with photos. Docker and Railway need a separate persistent volume.')}>
      <p className="text-sm">{t('On your own server, you are responsible for keeping your data safe.')}</p>
      <p className="text-sm">{data.last ? (data.same ? t('Last copy') : t('Last copy on another disk')) + ' · ' + fmt.stamp(data.last) : t('No full copy on another disk yet.')}</p>
      {data.same && <Notice size="sm">{t('Same volume as the archive. A disk failure could destroy both.')}</Notice>}
      <label className="flex flex-col gap-1 text-xs break-anywhere">
        <span>{t('Existing server folder under')} {data.root}</span>
        <span className="text-ink-soft">FOLKBRANCH_BACKUP_ROOT</span>
        <Input value={folder} disabled={change.isPending} onChange={e => { edit(e.target.value); change.reset() }} />
      </label>
      <SwitchRow title={t('Encrypt with a password')} checked={encrypted} disabled={change.isPending} onChange={on => { setSecure(on); setPassword('') }} />
      {encrypted && <>
        <Notice>{t('If you forget the password, you cannot open the copy or recover the password. This protects a stolen copy, not a compromised server.')}</Notice>
        <label className="flex flex-col gap-1 text-xs">{data.encrypted ? t('New password (leave blank to keep the current one)') : t('Copy password')}
          <Input type="password" autoComplete="new-password" maxLength={512} value={password} disabled={change.isPending} onChange={e => setPassword(e.target.value)} />
        </label>
        <p className={password && shortBackupPassword(password) ? 'text-xs text-destructive' : 'text-xs text-ink-soft'}>{backupPasswordRule(t)}</p>
      </>}
      {(change.isError || data.problem) && <Notice size="sm">{!change.isError && data.problem === 'disk' ? t('No copy was made: the disk is almost full.') : data.problem === 'large' ? t('file too large') : change.error?.message === 'folder' || (!change.isError && data.problem === 'folder') ? t('This folder cannot be used. Choose an existing folder inside {root}, outside the app and its data, and check that the disk is connected.').replace('{root}', () => data.root) : failure}</Notice>}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={!folder || change.isPending || (encrypted && (password ? shortBackupPassword(password) : !data.encrypted))} onClick={() => change.mutate({
          action: 'save', folder, password: encrypted ? password || undefined : null,
        }, { onSuccess: () => { setPassword(''); setSecure(undefined); change.reset() } })}>{change.isPending ? t('Copying…') : data.folder === folder && !password && encrypted === data.encrypted ? t('Copy now') : t('Save and copy now')}</Button>
        {data.enabled && <Button variant="ghost" disabled={change.isPending} onClick={() => change.mutate({ action: 'stop' }, { onSuccess: () => edit(undefined) })}>{t('Turn off')}</Button>}
      </div>
    </Section>
  )
}
