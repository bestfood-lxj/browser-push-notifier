import { expect, test } from 'vitest';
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
  const remindAt = Date.UTC(2030, 0, 1, 12, 0, 0);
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
    updatedAt: Date.now(),
    multiRemind,
  };
  // mock ctx
  const ctx = {
    storage: {
      put: async () => {},
      get: async () => record,
      list: async () => new Map([["k", record]]),
      delete: async () => {},
      setAlarm: async () => {},
      deleteAlarm: async () => {},
    },
  };
  const doInstance = new ReminderDO(ctx, mockEnv());
  // mock推送
  global.fetch = async () => ({ ok: true, status: 200 });
  // 触发 alarm
  await doInstance.alarm();
  // sent 应有部分变为 true
  expect(record.multiRemind.sent.some(Boolean)).toBe(true);
});
