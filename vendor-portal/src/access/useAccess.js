import { useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { buildAccess } from './buildAccess';

export function useAccess() {
  const { currentUser } = useAuth();
  return useMemo(() => buildAccess(currentUser), [currentUser]);
}
