// A collaborator's colour on a page edited together: one of the kit's tones, the same for one person everywhere.
const CURSOR_COLORS = ['#b5552f', '#3f6169', '#3d683a', '#8a5412', '#6b4c9a', '#a33b5c', '#2f6fa3', '#5b6b2f']

export const cursorColor = (userId: string) => CURSOR_COLORS[[...userId].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % CURSOR_COLORS.length]
