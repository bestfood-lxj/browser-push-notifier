import request from 'supertest';
// 假设有 createServer 导出
import { createServer } from '../src/server';

const app = createServer();

describe('API Integration', () => {
  let reminderId: string;

  it('should create a reminder', async () => {
    const res = await request(app)
      .post('/api/reminders')
      .send({ remindAt: Date.now() + 60000, title: 'API测试', content: '内容' });
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    reminderId = res.body.data.id;
  });

  it('should list reminders', async () => {
    const res = await request(app).get('/api/reminders');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.items)).toBe(true);
  });

  it('should update a reminder', async () => {
    const res = await request(app)
      .put(`/api/reminders/${reminderId}`)
      .send({ remindAt: Date.now() + 120000, title: '更新', content: '新内容' });
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it('should delete a reminder', async () => {
    const res = await request(app).delete(`/api/reminders/${reminderId}`);
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });
});
