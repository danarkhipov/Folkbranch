// Drops three rules of the page editor's stylesheet (BlockNote), for a mode of suggested edits this app does not have:
// `.bn-suggestion-node:has(.bn-block-content) > *` and its kin. "Anything inside whatever contains X" cannot be narrowed down
// by Chromium: with them on the page, each person put on the chart made it work out the styles of the whole app anew, about
// two thousand elements, 4 ms on a fast computer and 20 on a phone, and that for every step of a zoom (the app's own rules
// with :has on #app-shell are what it goes through). tests/vendor-css.test.ts says if an update brings such a rule back.
const BLANKET = /\.bn-suggestion-node[\w-]*:has\(/
const plugin = () => ({
  postcssPlugin: 'no-blanket-has',
  Rule(rule) {
    if (!BLANKET.test(rule.selector)) return
    const kept = rule.selectors.filter((s) => !BLANKET.test(s))
    if (kept.length) rule.selectors = kept
    else rule.remove()
  },
})
plugin.postcss = true
module.exports = plugin
