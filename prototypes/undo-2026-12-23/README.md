# Undoing a move on the chart

The screenshots show the shared notification component in 1.13 with a fictional archive. The first row of sheet.png shows undo, followed by success, information, loading, warning and error. The full screens are alongside it. We used the same examples in ToastHost and checked real dragging separately.

In Chromium, we delayed each save and undo request by 550 ms and measured from pointerup to the first frame with an available button. Results for this test family may vary across devices.

| Check | Before | After |
|---|---|---|
| 1.12, mouse, ≤100 ms | 748.7 ms | 16.2 ms |
| 1.13, mouse, ≤100 ms | 754.2 ms | 20.0 ms |
| Touch, ≤100 ms | entire canvas moved | 15.0 and 18.8 ms |
| Screen position restored before server response, error <1 px | no | yes in both versions |
| Drag a couple by each spouse in turn for 65 px | 0 px with card open | 65 px both times, error <1 px |
| Three moves of one card | combined | three distinct steps |
| Lines in a short notification with buttons | 2 | 1 |
| Desktop height, ≤52 px | 80 px | 48 px |
| Phone height, ≤60 px | 92 px | 58 px |
| Undo with history open | possible duplicate | one available button |
| Screenshots of six variants at two sizes | 12 | 12 |

Browser checks live in tests/ui/chart-undo.mjs, tests/ui/undo.mjs, tests/ui/toast.mjs and tests/ui/toast-placement.mjs. The phone checks used Chromium touch emulation. After reopening the archive, undo uses the saved server history.
