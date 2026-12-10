// The loader's look: the one source. The server puts it inline in the document head (app/layout.tsx), so the mark is
// painted and turning on the first frame, before any script or style file arrives; the retry screen brings it along
// (it is drawn without the app's styles); the demo router keeps a copy of it that tests/loader.test.ts holds equal.
//
// What makes the turn smooth when the page is busy: it is a plain box (.fb-loader) that turns, with only `transform`
// and `opacity` animated, which the browser's compositor runs on its own thread; the box has a fixed size, its own
// layer (will-change) and contains its layout and paint, and the mark inside it (the <svg>) never changes, so it is
// drawn once. Nothing here asks the page's main thread for a frame.

/** One turn. Keep in step with fb-turn below (tests/loader.test.ts does). */
export const TURN_MS = 1000

export const LOADER_CSS = `.fb-loader{display:block;flex:none;box-sizing:border-box;width:48px;height:48px;contain:layout paint size;will-change:transform,opacity;transform-origin:50% 50%;animation:fb-turn 1s cubic-bezier(.42,0,.58,1) infinite}
.fb-loader svg{display:block;width:100%;height:100%}
.fb-loader .a{fill:var(--fb-a,var(--ink,#2a2620))}.fb-loader .b{fill:var(--fb-b,var(--accent,#a4502e))}
.fb-wait .fb-loader{animation:fb-appear .3s ease-out .4s both,fb-turn 1s cubic-bezier(.42,0,.58,1) .4s infinite}
@keyframes fb-turn{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
@keyframes fb-appear{from{opacity:0}to{opacity:1}}
@keyframes fb-fade{0%,100%{opacity:1}50%{opacity:.45}}
@media (prefers-reduced-motion:reduce){.fb-loader{animation:fb-fade 2.6s ease-in-out infinite!important}.fb-wait .fb-loader{animation:fb-appear .3s ease-out .4s both,fb-fade 2.6s ease-in-out .4s infinite!important}}
.fb-loader-inline{display:flex;align-items:center;gap:12px}
.fb-loader-screen{position:fixed;inset:0;z-index:1;display:grid;place-items:center;pointer-events:none;transition:opacity .2s ease-out}
.fb-loader-screen.cover{z-index:70;background-color:var(--paper,#f7f3ea);background-image:radial-gradient(var(--paper-dot,#d9d2c2) 1px,transparent 1.2px);background-size:22px 22px}
.fb-loader-screen.leaving{opacity:0}`
