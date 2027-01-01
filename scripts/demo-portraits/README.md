# Demo portrait generation rules

Use the same fictional family for the app, browser demo and every landing language. See the [family reference](../../docs/DEMO-FAMILY.ru.md). Never use a visitor's photos or a private family archive.

1. Choose the year of the **photograph** first. Check birth, death, the age shown and the story. A child who died young must still look that age. Use clothing, hairstyle, background and camera style from that time and place.
2. For the earliest generations, use a softly focused black-and-white or sepia print with fine grain, muted contrast and modest wear. Keep the face recognisable. Avoid modern accessories, digital sharpness, fake scratches and heavy blur.
3. For mid-century scenes, favour black-and-white film. In the transition to colour, either film stock can fit the period. Recent generations should have natural colour, clearer detail and contemporary candid framing. For a living person shown today, use a modern colour photo.
4. Generate a distinct face for each person. Centre it in a square with room for a circular crop. Check eyes, chin, hair, edge seams, and legibility at thumbnail size. Do not add dates or text to the pixels.
5. Save one WebP named by the stable person key. Set its fictional capture year in `lib/demo-data/demo-portraits.ts`. Reuse the same face in every locale and update matching landing assets together. Keep group illustrations separate.
6. Review the contact sheet in date order and compare each portrait against the card and relatives. Run `node scripts/demo-family-reference.mjs` and `pnpm exec vitest run tests/demo-portraits.test.ts tests/demo-family.test.ts tests/demo-load.test.ts` before committing.
