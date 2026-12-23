// The photo viewer's file, asked for when a gallery is opened so the first press shows the photo's frame at once. One import
// site: a second can give the bundler a second file.
export const loadViewer = () => import('./photo-dialog').then((m) => m.PhotoDialog)
