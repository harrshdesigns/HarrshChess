import { useEffect, useState } from 'react';
import { useAssistLocked, serverInfo } from '../lib/api';
import { useSettings } from '../lib/settings';
import { UciEngine, type EngineTransport } from './uci';

export function createEngine(strong: boolean, hashMb: number): UciEngine {
  const path = strong ? '/engine-full/stockfish-full.js' : '/engine/stockfish.js';
  return new UciEngine(new Worker(path) as unknown as EngineTransport, { Hash: hashMb });
}

/**
 * An engine owned by the calling component. It is null while engine help is not allowed,
 * and is shut down as soon as a live game locks assistance.
 */
export function useEngine(enabled = true): UciEngine | null {
  const locked = useAssistLocked();
  const { strongEngine, engineHash } = useSettings();
  const info = serverInfo.use(); // a hook: must run on every render, not only when strong mode is on
  const strong = strongEngine && !!info?.strongEngine;
  const [engine, setEngine] = useState<UciEngine | null>(null);
  const active = enabled && !locked;
  useEffect(() => {
    if (!active) return;
    const instance = createEngine(strong, engineHash);
    setEngine(instance);
    return () => {
      instance.destroy();
      setEngine(null);
    };
  }, [active, strong, engineHash]);
  return active ? engine : null;
}
