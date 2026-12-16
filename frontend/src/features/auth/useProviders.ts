'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';

// Is "Continue with Google" set up on the server? Until we know (or if we cannot ask), the button stays hidden.
export function useGoogleEnabled(): boolean {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ google: boolean }>('/api/auth/providers', { auth: false })
      .then((data) => {
        if (!cancelled) setEnabled(data.google === true);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  return enabled;
}