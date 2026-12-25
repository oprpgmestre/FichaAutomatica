import { beforeEach, describe, expect, it, vi } from 'vitest';

const write = vi.fn();
vi.mock('./google/sheets', () => ({ write: (...a: unknown[]) => write(...a), ConflictError: class extends Error {}, SessionError: class extends Error {} }));
const sync = await import('./sync');

beforeEach(() => { vi.useFakeTimers(); write.mockReset().mockResolvedValue(undefined); sync.reset(); });
const wait = () => vi.advanceTimersByTimeAsync(sync.DELAY.ms);

describe('gravação em segundo plano', () => {
  it('junta toques seguidos numa única gravação', async () => {
    sync.queue('s', 'Ficha!K9', 10, 9);
    sync.queue('s', 'Ficha!K9', 10, 8);
    expect(sync.peek('s', 'Ficha!K9')).toBe(8);
    await wait();
    expect(write.mock.calls).toEqual([['s', [{ range: 'Ficha!K9', expected: 10, next: 8 }]]]);
    expect(sync.getState().state).toBe('saved');
  });
  it('não grava se voltou ao valor original', async () => {
    sync.queue('s', 'A!A1', 1, 2);
    sync.queue('s', 'A!A1', 1, 1);
    await wait();
    expect(write).not.toHaveBeenCalled();
  });
  it('guarda a alteração quando falha e reenvia', async () => {
    write.mockRejectedValueOnce(new Error('offline'));
    sync.queue('s', 'A!A1', 1, 2);
    await wait();
    expect(sync.getState()).toEqual({ state: 'error', message: 'offline' });
    expect(sync.peek('s', 'A!A1')).toBe(2);
    sync.retry();
    await wait();
    expect(write).toHaveBeenCalledTimes(2);
    expect(sync.getState().state).toBe('saved');
  });
});

describe('indicador', () => {
  it('o sumiço do "Salvo" não apaga um erro posterior', async () => {
    sync.queue('s', 'A!A1', 1, 2);
    await wait();
    write.mockRejectedValueOnce(new Error('offline'));
    sync.queue('s', 'A!A1', 2, 3);
    await wait();
    await vi.advanceTimersByTimeAsync(5000);
    expect(sync.getState().state).toBe('error');
  });
});
