// The print window's choices and what they make of the family, as every part of the window reads them (print-model.ts).
import type { usePrintModel, usePrintOptions } from './print-model'

export type PrintOptions = ReturnType<typeof usePrintOptions>
export type PrintModel = ReturnType<typeof usePrintModel>
