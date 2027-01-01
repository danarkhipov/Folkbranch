# Print or picture

The window that makes a PDF, an SVG or a picture of the chart. Screens import `print-dialog.tsx`
(the entry). Drawing the file itself is in `lib/export/` and `lib/print-*.ts`; the preview is made by the
same code as the file.

| File | What |
|---|---|
| `print-model.ts` | the choices (remembered on the device) and what they make of the family: layout, markers, key, paper |
| `print-scope.tsx`, `print-sheet-settings.tsx`, `print-look-settings.tsx` | the settings, one section each |
| `print-export.ts` | saving and sharing the file |
| `print-preview-job.ts`, `print-preview.tsx` | the preview and its zoom |

Browser checks: `pnpm verify --only ui --ui print,export-progress`.
