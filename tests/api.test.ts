import { describe, it, expect, beforeEach, vi, } from 'vitest';
import workerEntrypoint, { ReminderDO } from '../src/index';

const subscription = { endpoint: 'https://push.example.com/1' };

let env: any;
let doInstance: any;

// mock push 相关依赖
vi.mock('@block65/webcrypto-web-push', () => ({
  buildPushPayload: vi.fn(async () => ({})),
}));
globalThis.fetch = vi.fn(async () => ({
  status: 200,
  ok: true,
})) as any;

// 更贴合 DurableObject 规范和 graphify 图谱的 ctx mock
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
  async getAlarm() {
    return this.alarmTime;
  }
  async deleteAlarm() {
    this.alarmTime = null;
  }
}

beforeEach(() => {
  // graphify 图谱显示 ReminderDO 依赖 ctx.storage，需 mock
  const ctx = { storage: new MockStorage() };
  doInstance = new ReminderDO(
    ctx,
    {
      VAPID_SUBJECT: 'mailto:test@example.com',
      VAPID_PUBLIC_KEY: 'test',
      VAPID_PRIVATE_KEY: 'test',
    }
  );
  // REMINDER_DO mock，模拟 idFromName/get 逻辑
  let env_example = {
    VAPID_SUBJECT: 'mailto:test@example.com',
    VAPID_PUBLIC_KEY: 'test',
    VAPID_PRIVATE_KEY: 'test',
    REMINDER_DO: {
      idFromName: (name: string) => name,
      get: (id: string) => ({
        fetch: (req: Request) => doInstance.fetch(req),
      }),
    },
  };
  // 合并 cloudflare/vitest-plugin 注入的 env
  env = { ...globalThis.env, ...env_example };
});

// 公共的创建提醒请求函数
async function createReminder(content = 'API测试', title = '测试title') {
  const remindAt = Date.now() + 60000;
  const req = new Request('http://localhost/api/reminders', {
    method: 'POST',
    body: JSON.stringify({ remindAt, content, subscription, title }),
    headers: { 'Content-Type': 'application/json' },
  });
  const res = await workerEntrypoint.fetch(req, env);
  const data = await res.json();
  return { res, data };
}


// 构造任意请求的辅助函数
function makeRequest(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  return new Request(`http://localhost${path}`, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

describe('API Integration (@cloudflare/vitest-plugin)', () => {
  let reminderId: string;

  it('should create a reminder', async () => {
    const { res, data } = await createReminder();
    expect(res.status).toBe(201);
    expect(data.ok).toBe(true);
    expect(data.item.content).toBe('API测试');
    reminderId = data.item.id;
  });

  it('should list reminders', async () => {
    // 保证有数据
    const title = '测试title';
    const { data: createData } = await createReminder('list测试', title);
    const id = createData.item.id;
    const req = new Request('http://localhost/api/reminders', { method: 'GET' });
    const res = await workerEntrypoint.fetch(req, env);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data.items)).toBe(true);
    const item = data.items.find(jt => jt.id == id);
    expect(item).toBeTruthy();
    expect(item.title).toBe(title);
  });

  it('should update a reminder', async () => {
    // 先创建
    const { data: createData } = await createReminder('update测试', '原始标题');
    const id = createData.item.id;
    const req = new Request(`http://localhost/api/reminders/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ content: '更新', title: '新标题', subscription }),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await workerEntrypoint.fetch(req, env);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.item.content).toBe('更新');
    expect(data.item.title).toBe('新标题'); // 新增：验证标题被正确更新
  });

  it('should delete a reminder', async () => {
    // 先创建
    const { data: createData } = await createReminder('delete测试');
    const id = createData.item.id;
    const req = new Request(`http://localhost/api/reminders/${id}`, { method: 'DELETE' });
    const res = await workerEntrypoint.fetch(req, env);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.deletedId).toBe(id);
    const listRes = await workerEntrypoint.fetch(new Request('http://localhost/api/reminders'), env);
    const listData = await listRes.json();
    expect(listData.items.find((r: any) => r.id === id)).toBeUndefined();
  });
  it('should update multiRemind sent status correctly after alarm (API)', async () => {
    const now = Date.now();
    const times = [now - 1000, now + 1000, now + 2000]; // 第一项已到期
  
    // 创建带 multiRemind 的提醒
    const req = new Request('http://localhost/api/reminders', {
      method: 'POST',
      body: JSON.stringify({
        remindAt: times[0],
        content: 'API多次提醒',
        title: 'API多次提醒title',
        subscription,
        multiRemind: { times: [...times] }
      }),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await workerEntrypoint.fetch(req, env);
    expect(res.status).toBe(201);
    const { item } = await res.json();
  
    // 第一次 alarm，只应推送第一个
    await doInstance.alarm();
  
    // 查询，断言 sent 状态
    let listReq = new Request('http://localhost/api/reminders', { method: 'GET' });
    let listRes = await workerEntrypoint.fetch(listReq, env);
    let listData = await listRes.json();
    let reminder = listData.items.find((r: any) => r.id === item.id);
    expect(reminder.multiRemind.sent).toEqual([true, false, false]);
    expect(reminder.status).toBe('pending');
  
    // 模拟第二项到期
    reminder.multiRemind.times[1] = now - 500;
    await doInstance.ctx.storage.put(`reminder:${reminder.id}`, reminder);
    await doInstance.alarm();
  
    listRes = await workerEntrypoint.fetch(listReq, env);
    listData = await listRes.json();
    reminder = listData.items.find((r: any) => r.id === item.id);
    expect(reminder.multiRemind.sent).toEqual([true, true, false]);
    expect(reminder.status).toBe('pending');
  
    // 所有都到期
    reminder.multiRemind.times[2] = now - 100;
    await doInstance.ctx.storage.put(`reminder:${reminder.id}`, reminder);
    await doInstance.alarm();
  
    listRes = await workerEntrypoint.fetch(listReq, env);
    listData = await listRes.json();
    reminder = listData.items.find((r: any) => r.id === item.id);
    expect(reminder.multiRemind.sent).toEqual([true, true, true]);
    expect(reminder.status).toBe('sent');
  });
});



describe('鉴权 401', () => {
  const token = 'secret-token';

  beforeEach(() => {
    // 配置 WORKER_AUTH_TOKEN 后才会启用鉴权
    env = { ...env, WORKER_AUTH_TOKEN: token };
  });

  it('缺少 Authorization 头时返回 401', async () => {
    const res = await workerEntrypoint.fetch(makeRequest('GET', '/api/reminders'), env);
    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.ok).toBe(false);
    expect(data.error).toBe('Unauthorized');
  });

  it('Token 错误时返回 401', async () => {
    const req = makeRequest('GET', '/api/reminders', undefined, { Authorization: 'Bearer wrong-token' });
    const res = await workerEntrypoint.fetch(req, env);
    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.ok).toBe(false);
  });

  it('Token 正确时放行', async () => {
    const req = makeRequest('GET', '/api/reminders', undefined, { Authorization: `Bearer ${token}` });
    const res = await workerEntrypoint.fetch(req, env);
    expect(res.status).toBe(200);
  });
});

describe('参数校验 400', () => {
  it.each(['remindAt', 'content', 'subscription'])('缺少 %s 时返回 400', async (field) => {
    const body: Record<string, unknown> = {
      remindAt: Date.now() + 60000,
      content: '缺参测试',
      subscription,
    };
    delete body[field];

    const res = await workerEntrypoint.fetch(makeRequest('POST', '/api/reminders', body), env);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.ok).toBe(false);
    expect(data.error).toBe('缺少 remindAt、content 或 subscription');
  });
});

describe('提醒不存在 404', () => {
  it('更新不存在的提醒时返回 404', async () => {
    const req = makeRequest('PUT', '/api/reminders/not-exist', { content: 'x', subscription });
    const res = await workerEntrypoint.fetch(req, env);
    expect(res.status).toBe(404);
    const data = await res.json();
    expect(data.ok).toBe(false);
    expect(data.error).toBe('提醒不存在');
  });

  it('删除不存在的提醒时返回 404', async () => {
    const res = await workerEntrypoint.fetch(makeRequest('DELETE', '/api/reminders/not-exist'), env);
    expect(res.status).toBe(404);
    const data = await res.json();
    expect(data.ok).toBe(false);
    expect(data.error).toBe('提醒不存在');
  });
});

describe('方法不允许 405', () => {
  it.each([
    ['PATCH', '/api/reminders'],
    ['PUT', '/api/reminders'],
    ['DELETE', '/api/reminders'],
    ['POST', '/api/reminders/some-id'],
    ['GET', '/api/reminders/some-id'],
  ])('%s %s 返回 405', async (method, path) => {
    const res = await workerEntrypoint.fetch(makeRequest(method, path, method === 'POST' || method === 'PUT' ? {} : undefined), env);
    expect(res.status).toBe(405);
    const data = await res.json();
    expect(data.ok).toBe(false);
    expect(data.error).toBe('Method Not Allowed');
  });
});


describe('查询下次 alarm 时间', () => {
  it('没有待执行提醒时返回 null', async () => {
    const res = await workerEntrypoint.fetch(
      makeRequest('GET', '/api/reminders/next-alarm'),
      env
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.nextAlarm).toBeNull();
    expect(data.nextAlarmAt).toBeNull();
  });

  it('创建提醒后返回最早提醒的时间', async () => {
    const { data: createData } = await createReminder('alarm测试', 'alarm标题');
    const remindAt = createData.item.remindAt;

    const res = await workerEntrypoint.fetch(
      makeRequest('GET', '/api/reminders/next-alarm'),
      env
    );
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.nextAlarm).toBe(remindAt);
    expect(data.nextAlarmAt).toBe(new Date(remindAt).toISOString());
  });
});