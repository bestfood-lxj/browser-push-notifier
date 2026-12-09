import { describe, it, expect, beforeEach } from 'vitest';
import workerEntrypoint from '../src/index';

const subscription = { endpoint: 'https://push.example.com/1' };

let env: any;

beforeEach(() => {
  // @cloudflare/vitest-plugin 会自动注入 globalThis.env
  env = globalThis.env || {};
});

describe('API Integration (@cloudflare/vitest-plugin)', () => {
  let reminderId: string;

  it('should create a reminder', async () => {
    const remindAt = Date.now() + 60000;
    const req = new Request('http://localhost/api/reminders', {
      method: 'POST',
      body: JSON.stringify({ remindAt, content: 'API测试', subscription }),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await workerEntrypoint.fetch(req, env);
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.item.content).toBe('API测试');
    reminderId = data.item.id;
  });

  it('should list reminders', async () => {
    const req = new Request('http://localhost/api/reminders', { method: 'GET' });
    const res = await workerEntrypoint.fetch(req, env);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data.items)).toBe(true);
  });

  it('should update a reminder', async () => {
    const req = new Request(`http://localhost/api/reminders/${reminderId}`, {
      method: 'PUT',
      body: JSON.stringify({ content: '更新', subscription }),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await workerEntrypoint.fetch(req, env);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.item.content).toBe('更新');
  });

  it('should delete a reminder', async () => {
    const req = new Request(`http://localhost/api/reminders/${reminderId}`, { method: 'DELETE' });
    const res = await workerEntrypoint.fetch(req, env);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.deletedId).toBe(reminderId);
  });
});
