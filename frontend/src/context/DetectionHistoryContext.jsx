/**
 * DetectionHistoryContext — session-only detection history store.
 *
 * Provides:
 *   history  — array of detection records for this session
 *   addDetection(result, source)  — add a new detection record
 *   clearHistory()  — clear all records
 *
 * Records are NOT persisted. When the browser tab is closed or refreshed,
 * history resets. No database, no localStorage. This is intentional.
 */
import { createContext, useCallback, useContext, useReducer } from 'react'

export const DetectionHistoryContext = createContext(null)

function reducer(state, action) {
  switch (action.type) {
    case 'ADD':
      return [action.record, ...state]
    case 'CLEAR':
      return []
    default:
      return state
  }
}

export function DetectionHistoryProvider({ children }) {
  const [history, dispatch] = useReducer(reducer, [])

  const addDetection = useCallback((result, source = 'upload') => {
    if (!result) return
    const record = {
      id: `det_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      source,  // 'upload' | 'camera'
      status: result.status,
      plates: result.plates || [],
      timing_ms: result.timing_ms || null,
      // Convenience fields from first plate
      plateText: result.plates?.[0]?.text || null,
      detConf: result.plates?.[0]?.det_conf || null,
      ocrConf: result.plates?.[0]?.ocr_conf || null,
      plateStatus: result.plates?.[0]?.status || result.status || 'unknown',
    }
    dispatch({ type: 'ADD', record })
  }, [])

  const clearHistory = useCallback(() => dispatch({ type: 'CLEAR' }), [])

  return (
    <DetectionHistoryContext.Provider value={{history, addDetection, clearHistory}}>
      {children}
    </DetectionHistoryContext.Provider>
  )
}

export function useDetectionHistory() {
  const ctx = useContext(DetectionHistoryContext)
  if (!ctx) throw new Error('useDetectionHistory must be used inside DetectionHistoryProvider')
  return ctx
}
