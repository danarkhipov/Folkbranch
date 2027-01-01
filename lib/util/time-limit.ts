/**
 * When a request is given up: a connection that died in silence (another Wi-Fi, a laptop that slept) answers nothing, ever, and
 * whatever waits behind it would wait for good. Half a minute, and longer for a large body on a slow line. The server may have
 * got it all the same, so only what may be sent twice is sent under this.
 */
export const timeLimit = (body = '') => AbortSignal.timeout(30_000 + Math.round(body.length / 20))
