// The loader's look: the one source. The server puts it inline in the document head (app/layout.tsx), so the mark is
// painted and turning on the first frame, before any script or style file arrives; the retry screen brings it along
// (it is drawn without the app's styles); the demo router keeps a copy of it that tests/loader.test.ts holds equal.
//
// The mark turns through two half-turns, with a pause at each. The two paths move only slightly, in sync with each half.
// A displayed loader completes a full turn before it is dismissed (loader.tsx).

/** One complete turn, including both pauses. */
export const TURN_MS = 1540

export const LOADER_CSS = `.fb-loader{display:block;flex:none;box-sizing:border-box;width:34px;height:34px;contain:layout size;will-change:transform,opacity;transform-origin:50% 50%;animation:fb-turn 1.54s cubic-bezier(.42,0,.58,1) infinite}
.fb-loader svg{display:block;width:100%;height:100%;overflow:visible}
.fb-loader .a{fill:var(--fb-a,var(--ink,#2a2620))}.fb-loader .b{fill:var(--fb-b,var(--accent,#a4502e))}
.fb-wait .fb-loader{animation:fb-appear .3s ease-out .4s both,fb-turn 1.54s cubic-bezier(.42,0,.58,1) .4s infinite}
.fb-loader .a,.fb-loader .b{animation-duration:.77s;animation-timing-function:ease-in-out;animation-iteration-count:infinite}
.fb-loader .a{animation-name:fb-hook-a}.fb-loader .b{animation-name:fb-hook-b}
.fb-wait .fb-loader .a,.fb-wait .fb-loader .b{animation-delay:.4s}
@keyframes fb-turn{0%{transform:rotate(0deg)}38%,50%{transform:rotate(180deg)}88%,100%{transform:rotate(360deg)}}
@keyframes fb-hook-a{0%,76%,100%{transform:translateX(0)}38%{transform:translateX(.75px)}}
@keyframes fb-hook-b{0%,76%,100%{transform:translateX(0)}38%{transform:translateX(-.75px)}}
@keyframes fb-appear{from{opacity:0}to{opacity:1}}
@keyframes fb-fade{0%,100%{opacity:1}50%{opacity:.45}}
@media (prefers-reduced-motion:reduce){.fb-loader{animation:fb-fade 2.6s ease-in-out infinite!important}.fb-loader .a,.fb-loader .b{animation:none!important}.fb-wait .fb-loader{animation:fb-appear .3s ease-out .4s both,fb-fade 2.6s ease-in-out .4s infinite!important}}
.fb-loader-inline{display:flex;align-items:center;gap:12px}
.fb-loader-screen{position:fixed;inset:0;z-index:1;display:grid;place-items:center;pointer-events:none;transition:opacity .2s ease-out}
.fb-loader-screen.cover{z-index:70;background-color:var(--paper,#f7f3ea);background-image:radial-gradient(var(--paper-dot,#d9d2c2) 1px,transparent 1.2px);background-size:22px 22px}
.fb-loader-screen.leaving{opacity:0}`
