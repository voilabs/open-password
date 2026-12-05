import { afterEach, describe, expect, it, vi } from 'vitest';
import { startAutoSync } from '../../apps/desktop/src/auto-sync';

afterEach(() => vi.useRealTimers());
describe('Desktop automatic sync', () => {
  it('syncs after edits, retries offline and stops on lock/unmount', async () => {
    vi.useFakeTimers();
    const report = { errors: [], pulled: [], pushed: [], deletedRemote: [], deletedLocal: [], conflicts: [] };
    let changed = () => {};
    const off = vi.fn();
    const vault = { isLocked: false, onChange: (cb: () => void) => { changed = cb; return off; }, sync: vi.fn().mockResolvedValue(report) };
    const states: string[] = [];
    const controller = startAutoSync(vault, state => states.push(state), vi.fn());
    await vi.advanceTimersByTimeAsync(0);
    expect(vault.sync).toHaveBeenCalledTimes(1);
    changed(); changed();
    await vi.advanceTimersByTimeAsync(150);
    expect(vault.sync).toHaveBeenCalledTimes(2);
    vault.sync.mockRejectedValueOnce(new Error('offline'));
    await vi.advanceTimersByTimeAsync(4850);
    expect(states.at(-1)).toBe('retrying');
    await vi.advanceTimersByTimeAsync(5000);
    expect(states.at(-1)).toBe('synced');
    const count = vault.sync.mock.calls.length;
    controller.stop();
    changed();
    await vi.advanceTimersByTimeAsync(10000);
    expect(vault.sync).toHaveBeenCalledTimes(count);
    expect(off).toHaveBeenCalledOnce();
  });
  it('does not claim success when individual records fail to sync', async () => {
    vi.useFakeTimers();
    const states: string[] = [];
    const vault = { isLocked: false, onChange: () => () => {}, sync: vi.fn().mockResolvedValue({ errors: [{ message: 'conflict' }] }) };
    const task = startAutoSync(vault, state => states.push(state), () => {});
    await vi.advanceTimersByTimeAsync(0);
    expect(states.at(-1)).toBe('retrying');
    task.stop();
  });
});
