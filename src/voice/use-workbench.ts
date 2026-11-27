import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { IndexedLedgerRepository } from '../db'
import { WageActions, WageService } from '../domain/wage-service'
import { VoiceController } from './controller'
import { createProfiles, detectMode } from './providers'
import { RingObservations } from './reliability'

export function useVoiceWorkbench(scope: 'demo' | 'personal') {
  const controller = useMemo(() => {
    const service = new WageService(
      new IndexedLedgerRepository(
        scope === 'demo' ? 'sakshi-demo-v3' : 'sakshi-ledger',
        scope === 'demo',
        scope === 'personal',
      ),
      scope === 'demo',
    )
    return new VoiceController(
      service,
      new WageActions(service),
      createProfiles(),
      new RingObservations(),
      detectMode,
    )
  }, [scope])
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  )
  useEffect(() => {
    void controller.initialize()
    return () => controller.dispose()
  }, [controller])
  return { controller, state }
}
