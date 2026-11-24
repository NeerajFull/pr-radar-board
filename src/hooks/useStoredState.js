import { useCallback, useState } from 'react';

const read = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};

export const useStoredState = (key, fallback) => {
  const [value, setValue] = useState(() => read(key, fallback));
  const update = useCallback((next) => {
    setValue((current) => {
      const resolved = typeof next === 'function' ? next(current) : next;
      try {
        localStorage.setItem(key, JSON.stringify(resolved));
      } catch {
        return resolved;
      }
      return resolved;
    });
  }, [key]);
  return [value, update];
};
