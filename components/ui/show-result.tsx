'use client'

import { createContext, useContext } from 'react'
import type { Problem } from './problems'

/** What an action did, kept after the row it came from is gone. */
export type Result = {
  ok?: string
  error?: string
  lists?: { title: string; items: Problem[] }[]
  /** Tutors Telegram could not reach about this job. They can be asked once more. */
  askAgain?: { jobId: number; names: string[] }
}

/** Filled by ResultsProvider in the dashboard layout. */
export const ShowResult = createContext<(result: Result) => void>(() => {})
export const useShowResult = () => useContext(ShowResult)
