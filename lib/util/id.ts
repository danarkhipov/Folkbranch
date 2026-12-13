// Ids for things made on a screen or on the server: 12 characters from nanoid's URL-safe alphabet. No id's shape is
// checked anywhere (the schemas only cap its length at 40), so older 8-character ids and these live side by side.
import { nanoid } from 'nanoid'

export const newId = () => nanoid(12)
