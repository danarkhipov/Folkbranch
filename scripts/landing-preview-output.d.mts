export type PreviewFileDigest = { bytes: number; sha256: string }

export function collectPreviewFiles(directory: string, prefix?: string): Promise<Record<string, PreviewFileDigest>>
export function assertOwnedPreviewOutput(output: string, markerFile: string, markerKind: string): Promise<boolean>
