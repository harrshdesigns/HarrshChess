import { describe, expect, it } from 'vitest';
import { friendCode, makeCode, readChallenge, showCode } from '../shared/friends';

const code = 'ABCDEFGHJK';

describe('friends', () => {
  it('reads a code however it is typed', () => {
    expect(friendCode('abcde-fghjk')).toBe(code);
    expect(friendCode(showCode(code))).toBe(code);
    expect(friendCode('ABC')).toBeNull();
    expect(friendCode(makeCode(bytes => bytes.fill(200)))).not.toBeNull();
  });

  it('refuses a challenge that is not well formed', () => {
    const good = { t: 'challenge', from: { code, name: 'Kim' }, room: 'ABC234', clock: '5 + 3' };
    expect(readChallenge(good)).toEqual({ from: good.from, room: 'ABC234', clock: '5 + 3' });
    for (const bad of [null, 'x', { ...good, room: '../../x' }, { ...good, from: { code: 'no', name: 'Kim' } }, { ...good, clock: 5 }]) expect(readChallenge(bad)).toBeNull();
  });
});
