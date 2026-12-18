import { describe, expect, it } from 'vitest';
import { formatCurrency, isJwtExpired } from '@/lib/utils';

describe('utils', () => {
  it('formats INR currency with two decimals', () => {
    expect(formatCurrency(1250.5, 'INR')).toContain('1,250.50');
  });

  it('detects expired and invalid JWTs', () => {
    expect(isJwtExpired('invalid')).toBe(true);
    const pastExp = Math.floor(Date.now() / 1000) - 60;
    const expiredJwt = `a.${btoa(JSON.stringify({ exp: pastExp }))}.c`;
    expect(isJwtExpired(expiredJwt)).toBe(true);

    const futureExp = Math.floor(Date.now() / 1000) + 3600;
    const validJwt = `a.${btoa(JSON.stringify({ exp: futureExp }))}.c`;
    expect(isJwtExpired(validJwt)).toBe(false);
  });
});
