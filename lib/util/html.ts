// Text put into HTML, SVG or XML that we write as a string (the printable person sheet, the shareable family file, the
// chart picture): the five characters that could end a text or an attribute become references, so a name like
// O'Brien <Jr> stays text and nothing typed by a person can open a tag.
const REFS: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => REFS[c])
