# Family layout and loading research

## Evidence

- The [pedigree drawing literature](https://pmc.ncbi.nlm.nih.gov/articles/PMC1866391/) identifies crossing minimization as a hard problem and describes layered graph drawing. Family relationships form a graph with shared parents, marriages and loops, so a simple tree layout is not a general replacement.
- The [DrawPed comparison](https://academic.oup.com/nar/article/52/W1/W61/7668056) describes constraints of pedigree-specific tools, including generation-spanning links and nested consanguinity loops.
- In [this Dagre performance discussion](https://github.com/Egonex-AI/Understand-Anything/issues/14), developers report slow main-thread layout and rendering for thousands of graph nodes, and discuss worker computation and limiting visible nodes. This is an external report, not a Folkbranch benchmark.
- [d3-dag](https://github.com/erikbrinkman/d3-dag) offers several layered strategies and documents different bundle and quality tradeoffs. Its benchmarks do not establish a win for Folkbranch.

## Project measurements and decisions

Earlier tests on synthetic families found roughly 235 ms for a changed 1,000-person graph versus 24 ms for a repeat that reused the order. Dagre and ordering dominate the cold computation. A shortcut that skipped Dagre improved speed but produced more crossings and card intersections; it was not adopted. Tests on real browsers and phones remain necessary.

At overview scale the renderer keeps 6,508 DOM elements on a 1,000-person fixture, down from 12,507. The measured initial JavaScript is 525 KiB, above the 380 KiB project target. A demo worker import change reduced gzip size from 287,467 to 223,364 bytes, with compatibility tests in Firefox and WebKit. These are different components and must not be added or described as a single end-to-end speedup.

The row-order search formerly retained all 3 to 13 candidate layouts until selection. It now retains the current best and one candidate. Candidate order and the 0.97 selection threshold are unchanged. Twenty-four complete synthetic layouts (sizes 30, 150, 600 and 1,000; seeds 2, 4 and 6; both orientations) matched the earlier implementation by serialized SHA-256. This is a reduction in retained candidates, not a measured peak RAM figure. Profile peak memory and GC on mobile before claiming a numeric saving.

Next candidates to assess include batching the complete ordering kernel, moving layout to a worker with stale-result protection, caching a versioned layout for the fictional demo and pruning initial imports. Compare complete input preparation, network transfer, initial paint, interactions, peak memory, fallback and diagram quality. Do not use only a microbenchmark of the WASM kernel.
