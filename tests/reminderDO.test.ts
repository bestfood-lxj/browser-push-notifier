import { describe, it, expect, beforeEach } from 'vitest';
import { ReminderDO } from '../src/index';

// cloudflare/vitest-plugin 提供的 mock DurableObject storage
class MockStorage {
  private store = new Map<string, any>();
  private alarmTime: number | null = null;

  async list<T>({ prefix }: { prefix: string }) {
    const result = new Map<string, T>();
    for (const [k, v] of this.store.entries()) {
      if (k.startsWith(prefix)) result.set(k, v);
    }
    return result;
  }
  async put(key: string, value: any) {
    this.store.set(key, value);
  }
  async get<T>(key: string) {
    return this.store.get(key) as T | undefined;
  }
  async delete(key: string) {
    this.store.delete(key);
  }
  async setAlarm(time: number) {
    this.alarmTime = time;
  }
  async deleteAlarm() {
    this.alarmTime = null;
  }
}

function createDO() {
  const storage = new MockStorage();
  const env = {
    VAPID_SUBJECT: 'mailto:test@example.com',
    VAPID_PUBLIC_KEY: 'test',
    VAPID_PRIVATE_KEY: 'test',
  };
  const ctx = { storage };
  // @ts-ignore
  return new ReminderDO(ctx, env);
}

describe('ReminderDO DurableObject (vitest)', () => {
  let doInstance: ReminderDO;
  let sub: { endpoint: string };

  beforeEach(() => {
    doInstance = createDO();
    sub = { endpoint: 'https://push.example.com/1' };
  });

  it('should create and list reminders', async () => {
    // Create reminder
    const req = new Request('http://localhost/api/reminders', {
      method: 'POST',
      body: JSON.stringify({ remindAt: Date.now() + 10000, content: '内容', subscription: sub }),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await doInstance.fetch(req);
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.item.content).toBe('内容');

    // List reminders
    const listReq = new Request('http://localhost/api/reminders', { method: 'GET' });
    const listRes = await doInstance.fetch(listReq);
    expect(listRes.status).toBe(200);
    const listData = await listRes.json();
    expect(listData.ok).toBe(true);
    expect(Array.isArray(listData.items)).toBe(true);
    expect(listData.items.length).toBe(1);
    expect(listData.items[0].content).toBe('内容');
  });

  it('should update and delete reminders', async () => {
    // Create
    const createReq = new Request('http://localhost/api/reminders', {
      method: 'POST',
      body: JSON.stringify({ remindAt: Date.now() + 10000, content: 'A', subscription: sub }),
      headers: { 'Content-Type': 'application/json' },
    });
    const createRes = await doInstance.fetch(createReq);
    const { item } = await createRes.json();

    // Update
    const updateReq = new Request(`http://localhost/api/reminders/${item.id}`, {
      method: 'PUT',
      body: JSON.stringify({ content: 'B', subscription: sub }),
      headers: { 'Content-Type': 'application/json' },
    });
    const updateRes = await doInstance.fetch(updateReq);
    expect(updateRes.status).toBe(200);
    const updateData = await updateRes.json();
    expect(updateData.item.content).toBe('B');

    // Delete
    const delReq = new Request(`http://localhost/api/reminders/${item.id}`, { method: 'DELETE' });
    const delRes = await doInstance.fetch(delReq);
    expect(delRes.status).toBe(200);
    const delData = await delRes.json();
    expect(delData.ok).toBe(true);

    // List should be empty
    const listReq = new Request('http://localhost/api/reminders', { method: 'GET' });
    const listRes = await doInstance.fetch(listReq);
    const listData = await listRes.json();
    expect(listData.items.length).toBe(0);
  });
});
