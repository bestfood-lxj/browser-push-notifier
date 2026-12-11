import { expect, test, vi } from 'vitest';
import { ReminderDO } from '../src/index';

function mockEnv() {
  return {
    VAPID_SUBJECT: 'mailto:test@example.com',
    VAPID_PUBLIC_KEY: 'test',
    VAPID_PRIVATE_KEY: 'test',
  };
}

function buildMultiRemind(remindAt: number, days: number[]) {
  const times = days.map(d => remindAt - d * 86400000);
  return {
    times,
    sent: times.map(() => false),
    config: { repeatType: 'fixed', fixedDaysBefore: days },
  };
}

test('DO 支持多次提醒 sent 状态变更', async () => {
  vi.useFakeTimers();
  const now = Date.now();
  const remindAt = now + 1000; // 1秒后
  const multiRemind = buildMultiRemind(remindAt, [2, 1, 0]);
  const record = {
    id: 'testid',
    remindAt,
    title: 'DO多次提醒',
    content: '内容',
    subscription: {
      endpoint: 'https://fcm.googleapis.com/fcm/send/mock-endpoint',
      expirationTime: null,
      keys: { p256dh: 'mock-p256dh', auth: 'mock-auth' },
    },
    subscriptionExpired: false,
    status: 'pending',
    updatedAt: now,
    multiRemind,
  };

  // mock ctx，贴近 Cloudflare Durable Object
  const ctx = {
    storage: {
      put: vi.fn(),
      get: vi.fn().mockResolvedValue(record),
      list: vi.fn().mockResolvedValue(new Map([["k", record]])),
      delete: vi.fn(),
      setAlarm: vi.fn(),
      deleteAlarm: vi.fn(),
    },
  };

  const doInstance = new ReminderDO(ctx, mockEnv());
  global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200 });

  // 时间推进到第一个提醒点
  vi.setSystemTime(multiRemind.times[0] + 100);

  await doInstance.alarm();

  expect(record.multiRemind.sent.some(Boolean)).toBe(true);

  vi.useRealTimers();
});
