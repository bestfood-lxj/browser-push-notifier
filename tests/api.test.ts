import { describe, it, expect, beforeEach } from 'vitest';
import { createDurableObjectNamespace, unstable_dev } from '@cloudflare/vitest-plugin';
import workerEntrypoint from '../src/index';

const subscription = { endpoint: 'https://push.example.com/1' };

let worker;
let env;

beforeEach(async () => {
  // 启动 Worker 实例，自动注入 DurableObject 命名空间
  worker = await unstable_dev(
    'src/index.ts',
    {
      experimental: { disableExperimentalWarning: true },
      env: {
        VAPID_SUBJECT: 'mailto:test@example.com',
        VAPID_PUBLIC_KEY: 'test',
        VAPID_PRIVATE_KEY: 'test',
      },
      // 让 vitest-plugin 自动 mock DurableObject
      durableObjects: {
        REMINDER_DO: createDurableObjectNamespace(workerEntrypoint.ReminderDO)
      }
    }
  );
  env = worker.env;
});

describe('API Integration (cloudflare/vitest-plugin)', () => {
  let reminderId: string;

  it('should create a reminder', async () => {
    const remindAt = Date.now() + 60000;
    const res = await worker.fetch(
      new Request('http://localhost/api/reminders', {
        method: 'POST',
        body: JSON.stringify({ remindAt, content: 'API测试', subscription }),
        headers: { 'Content-Type': 'application/json' },
      })
    );
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.item.content).toBe('API测试');
    reminderId = data.item.id;
  });

  it('should list reminders', async () => {
    const res = await worker.fetch(
      new Request('http://localhost/api/reminders', { method: 'GET' })
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data.items)).toBe(true);
  });

  it('should update a reminder', async () => {
    const res = await worker.fetch(
      new Request(`http://localhost/api/reminders/${reminderId}`, {
        method: 'PUT',
        body: JSON.stringify({ content: '更新', subscription }),
        headers: { 'Content-Type': 'application/json' },
      })
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.item.content).toBe('更新');
  });

  it('should delete a reminder', async () => {
    const res = await worker.fetch(
      new Request(`http://localhost/api/reminders/${reminderId}`, { method: 'DELETE' })
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.deletedId).toBe(reminderId);
  });
});
