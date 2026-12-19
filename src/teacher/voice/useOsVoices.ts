import { useEffect, useState } from 'react';
import { listVoices } from './speak';

/** The operating system's voices, read again when the list changes (it often loads late). */
export function useOsVoices(): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => listVoices());
  useEffect(() => {
    const update = () => {
      setVoices(listVoices());
    };
    // The very object it listens to stops being listened to.
    let synth: SpeechSynthesis;
    try {
      synth = speechSynthesis;
      synth.addEventListener('voiceschanged', update);
    } catch {
      return;
    }
    // The list may have arrived between the first render and this subscription.
    update();
    return () => {
      synth.removeEventListener('voiceschanged', update);
    };
  }, []);
  return voices;
}
