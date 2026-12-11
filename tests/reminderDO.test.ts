import { describe, it, expect, beforeEach, vi, } from 'vitest';
import { ReminderDO } from '../src/index';


// 在 describe 外部或 beforeEach 里 mock
vi.mock('@block65/webcrypto-web-push', () => ({
  buildPushPayload: vi.fn(async () => ({})), // 返回空对象即可
}));

globalThis.fetch = vi.fn(async () => ({
  status: 200,
  ok: true,
})) as any;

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

  
  it('should update multiRemind sent status correctly after alarm', async () => {
    // 构造多次提醒时间点
    const now = Date.now();
    const times = [now - 1000, now + 1000, now + 2000]; // 第一项已到期，后两项未到期
  
    // 创建带 multiRemind 的提醒
    const req = new Request('http://localhost/api/reminders', {
      method: 'POST',
      body: JSON.stringify({
        remindAt: times[0],
        content: '多次提醒',
        subscription: sub,
        multiRemind: { times: [...times] }
      }),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await doInstance.fetch(req);
    expect(res.status).toBe(201);
    const { item } = await res.json();
  
    // 第一次 alarm，只应推送第一个
    await doInstance.alarm();
  
    // 检查 sent 状态
    const listReq = new Request('http://localhost/api/reminders', { method: 'GET' });
    const listRes = await doInstance.fetch(listReq);
    const listData = await listRes.json();
    expect(listData.items.length).toBe(1);
    const reminder = listData.items[0];
    expect(reminder.multiRemind.sent).toEqual([true, false, false]);
    expect(reminder.status).toBe('pending');
  
    // 模拟时间推进，第二项到期
    reminder.multiRemind.times[1] = now - 500;
    await doInstance.ctx.storage.put(`reminder:${reminder.id}`, reminder);
    await doInstance.alarm();
  
    // 检查 sent 状态
    const listRes2 = await doInstance.fetch(listReq);
    const listData2 = await listRes2.json();
    const reminder2 = listData2.items[0];
    expect(reminder2.multiRemind.sent).toEqual([true, true, false]);
    expect(reminder2.status).toBe('pending');
  
    // 所有都到期
    reminder2.multiRemind.times[2] = now - 100;
    await doInstance.ctx.storage.put(`reminder:${reminder2.id}`, reminder2);
    await doInstance.alarm();
  
    // 检查 sent 状态和 status
    const listRes3 = await doInstance.fetch(listReq);
    const listData3 = await listRes3.json();
    const reminder3 = listData3.items[0];
    expect(reminder3.multiRemind.sent).toEqual([true, true, true]);
    expect(reminder3.status).toBe('sent');
  });
});
