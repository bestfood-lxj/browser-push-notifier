import { ReminderDO } from '../src/index';

describe('ReminderDO', () => {
  let reminderDO: ReminderDO;

  beforeEach(() => {
    reminderDO = new ReminderDO();
  });

  it('should add a new reminder', async () => {
    const reminder = await reminderDO.addReminder({ remindAt: Date.now() + 10000, title: '测试', content: '内容' });
    expect(reminder).toHaveProperty('id');
    expect(reminder.title).toBe('测试');
  });

  it('should get all reminders', async () => {
    await reminderDO.addReminder({ remindAt: Date.now() + 10000, title: 'A', content: 'B' });
    const reminders = await reminderDO.getAllReminders();
    expect(Array.isArray(reminders)).toBe(true);
    expect(reminders.length).toBeGreaterThan(0);
  });

  it('should purge expired reminders', async () => {
    await reminderDO.addReminder({ remindAt: Date.now() - 10000, title: '过期', content: '内容' });
    await reminderDO.purgeExpiredSubscription();
    const reminders = await reminderDO.getAllReminders();
    expect(reminders.every(r => r.remindAt > Date.now())).toBe(true);
  });
});
