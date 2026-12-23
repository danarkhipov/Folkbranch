/**
 * The wider preparation for use without a connection: the export code and fonts fetched ahead so a picture or a PDF can be
 * saved, and in the static demo the fonts in its copy, the figure in the banner and a button under Data Saver. Built and
 * released in 1.12.0. Fetching the app's windows ahead does not depend on it.
 * Read by the app, by the build of the static demo and by tests/ui/export-progress.mjs, so no imports here.
 */
export const FULL_OFFLINE: boolean = true
