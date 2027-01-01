import { addWithoutBlocking } from './queue';

const never = () => new Promise<never>(() => undefined);

describe('addWithoutBlocking', () => {
  it('waits for the job to be added while Redis is up', async () => {
    let added = false;
    await addWithoutBlocking({ status: 'ready' }, 'job', async () => {
      await new Promise((r) => setTimeout(r, 20));
      added = true;
    });
    expect(added).toBe(true);
  });

  it('returns at once while Redis is down, and the job is still pending', async () => {
    const add = jest.fn(never);
    const start = Date.now();
    await addWithoutBlocking({ status: 'reconnecting' }, 'job', add);
    expect(Date.now() - start).toBeLessThan(500);
    expect(add).toHaveBeenCalledTimes(1);
  });

  it('gives up waiting when Redis looks up but does not answer', async () => {
    const start = Date.now();
    await addWithoutBlocking({ status: 'ready' }, 'job', never, 50);
    expect(Date.now() - start).toBeLessThan(1000);
  });

  it('does not throw when adding fails', async () => {
    await expect(
      addWithoutBlocking({ status: 'ready' }, 'job', () => Promise.reject(new Error('no'))),
    ).resolves.toBeUndefined();
  });
});
