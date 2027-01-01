// A screen of its own with one card in the middle: signing in, and the other questions asked outside the app. Apart from
// the sign-in screens, so that a page which only wants the look does not bring them along (stats-consent.tsx is part of
// the app's own page: what it imports is loaded before the chart).
export const shell = 'canvas !overflow-auto !cursor-default !touch-auto grid place-items-center p-4'
export const card = 'float w-full max-w-sm p-6 flex flex-col gap-3'
