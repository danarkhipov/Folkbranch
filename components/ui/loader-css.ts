// The loader's look: the one source. The server puts it inline in the document head (app/layout.tsx), so the mark is
// painted and turning on the first frame, before any script or style file arrives; the retry screen brings it along
// (it is drawn without the app's styles); the demo router keeps a copy of it that tests/loader.test.ts holds equal.
//
// The mark goes round in two equal half-turns: each gathers speed to its middle and slows to its end, where it still moves
// (about 40 degrees a second), as a mark that stops looks like a page that has stopped. Its two parts keep their colours (only
// the box turns). It turns so for as long as the page loads; only when everything is ready does it spin up, for a moment, and go
// into a point (loader.tsx). Only the box turns (transform and opacity, which the browser runs off the page's thread); nothing
// inside the drawing moves, as that would wait for a busy page.
// Under the mark of a long wait, phrases follow one another (components/ui/loader-words.tsx), by the same kind of animation.

/** One complete turn. Keep in step with fb-turn below (tests/loader.test.ts does). */
export const TURN_MS = 1800
/** How many phrases there are, how long each has, and how long after the loader the first shows: a quicker load shows none. */
export const WORDS = 14
export const WORD_MS = 1800
export const WORDS_AFTER_MS = 600

export const LOADER_CSS = `.fb-loader{display:block;flex:none;box-sizing:border-box;width:34px;height:34px;contain:layout size;will-change:transform,opacity;transform-origin:50% 50%;animation:fb-turn 1.8s cubic-bezier(.5,.1,.5,.9) infinite}
.fb-loader svg{display:block;width:100%;height:100%;overflow:visible}
.fb-loader .a{fill:var(--fb-a,var(--ink,#2a2620))}.fb-loader .b{fill:var(--fb-b,var(--accent,#a4502e))}
.fb-wait .fb-loader{animation:fb-appear .3s ease-out .4s both,fb-turn 1.8s cubic-bezier(.5,.1,.5,.9) .4s infinite}
@keyframes fb-turn{0%{transform:rotate(0deg)}50%{transform:rotate(180deg)}100%{transform:rotate(360deg)}}
@keyframes fb-appear{from{opacity:0}to{opacity:1}}
@keyframes fb-fade{0%,100%{opacity:1}50%{opacity:.45}}
@media (prefers-reduced-motion:reduce){.fb-loader{animation:fb-fade 2.6s ease-in-out infinite!important}.fb-wait .fb-loader{animation:fb-appear .3s ease-out .4s both,fb-fade 2.6s ease-in-out .4s infinite!important}}
.fb-loader-inline{display:flex;align-items:center;gap:12px}
.fb-loader-words{position:absolute;top:calc(100% + 26px);left:50%;width:min(88vw,30rem);height:3em;margin-left:calc(min(88vw,30rem)/-2);text-align:center;font-family:var(--font-serif,Georgia,serif);font-size:17px;line-height:1.5;color:var(--ink-soft,#5d5446)}
.fb-loader-words.flow{position:relative;top:auto;left:auto;width:100%;margin:0;font-size:15px}
.fb-loader-words>span{position:absolute;inset:0;text-wrap:balance;opacity:0;animation:fb-word 25.2s linear infinite both;animation-delay:calc(var(--from,.6s) + var(--i)*1.8s)}
.fb-loader-words.quiet{visibility:hidden}
@keyframes fb-word{0%{opacity:0;transform:translateY(9px);animation-timing-function:cubic-bezier(.2,.7,.3,1)}1.7%,6.3%{opacity:1;transform:translateY(0)}6.3%{animation-timing-function:ease-in}7.5%,100%{opacity:0;transform:translateY(-7px)}}
@keyframes fb-word-still{0%{opacity:1}7.142857%,100%{opacity:0}}
@media (prefers-reduced-motion:reduce){.fb-loader-words>span{animation:fb-word-still 25.2s step-end calc(var(--from,.6s) + var(--i)*1.8s) infinite!important}}
.fb-loader-body{position:relative}
.fb-loader-screen{position:fixed;inset:0;z-index:1;display:grid;place-items:center;pointer-events:none;transition:opacity .2s ease-out}
.fb-loader-screen.cover{z-index:70;background-color:var(--paper,#f7f3ea);background-image:radial-gradient(var(--paper-dot,#d9d2c2) 1px,transparent 1.2px);background-size:22px 22px}
.fb-loader-screen.leaving{opacity:0}`
