import { expect, test } from 'vitest';

const API_URL = 'http://localhost:8787/api/reminders';

function buildMultiRemindTimes(remindAt: number, days: number[]) {
  return days.map(d => remindAt - d * 86400000);
}

test('API 支持创建/更新带 multiRemind 的提醒', async () => {
  const remindAt = Date.UTC(2030, 0, 1, 12, 0, 0);
  const multiRemind = {
    times: buildMultiRemindTimes(remindAt, [30, 7, 1, 0]),
    config: { repeatType: 'fixed', fixedDaysBefore: [30, 7, 1, 0] },
  };
  const body = {
    remindAt,
    title: 'API 多次提醒',
    content: 'API 测试内容',
    subscription: {
      endpoint: 'https://fcm.googleapis.com/fcm/send/mock-endpoint',
      expirationTime: null,
      keys: { p256dh: 'mock-p256dh', auth: 'mock-auth' },
    },
    multiRemind,
  };
  // 创建
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  expect(res.status).toBe(201);
  expect(data.ok).toBe(true);
  expect(data.item.multiRemind.times.length).toBe(4);
  expect(data.item.multiRemind.sent).toEqual([false, false, false, false]);

  // 更新（减少提醒点）
  const id = data.item.id;
  const update = {
    multiRemind: {
      times: buildMultiRemindTimes(remindAt, [7, 1, 0]),
      config: { repeatType: 'fixed', fixedDaysBefore: [7, 1, 0] },
    },
  };
  const res2 = await fetch(`${API_URL}/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(update),
  });
  const data2 = await res2.json();
  expect(res2.status).toBe(200);
  expect(data2.ok).toBe(true);
  expect(data2.item.multiRemind.times.length).toBe(3);
  expect(data2.item.multiRemind.sent).toEqual([false, false, false]);
});
