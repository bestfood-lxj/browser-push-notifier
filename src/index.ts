import { DurableObject } from 'cloudflare:workers';
import {
  buildPushPayload,
  type PushSubscription,
  type VapidKeys,
} from '@block65/webcrypto-web-push';

export interface Env {
  REMINDER_DO: DurableObjectNamespace<ReminderDO>;
  WORKER_AUTH_TOKEN?: string;
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY: string;
  VAPID_SUBJECT: string;
}

export interface ReminderRecord {
  id: string;
  remindAt: number;
  title: string;
  content: string;
  subscription?: PushSubscription;
  subscriptionExpired?: boolean;
  status: 'pending' | 'sent' | 'expired';
  updatedAt: number;
  // 新增字段
  multiRemind?: {
    times: number[]; // 所有计划推送的时间戳（毫秒）
    sent?: boolean[]; // 每个时间点是否已推送（与 times 一一对应）
    config?: {
      repeatType: 'interval' | 'fixed';
      intervalCount?: number;
      fixedDaysBefore?: number[];
    }
  }
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function isAuthorized(request: Request, env: Env): boolean {
  if (!env.WORKER_AUTH_TOKEN) return true;
  const auth = request.headers.get('Authorization') || '';
  let res= auth === `Bearer ${env.WORKER_AUTH_TOKEN}`;
  if(!res){console.log("WORKER_AUTH_TOKEN err")}
  return res
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (!isAuthorized(request, env)) {
      return jsonResponse({ ok: false, error: 'Unauthorized' }, 401);
    }

    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/reminders')) {
      return jsonResponse({ ok: false, error: 'Not Found' }, 404);
    }

    const doId = env.REMINDER_DO.idFromName('default-user');
    const stub = env.REMINDER_DO.get(doId);
    return stub.fetch(request);
  },
};

export class ReminderDO extends DurableObject<Env> {
  private static readonly PREFIX = 'reminder:';
  private static readonly SUB_INDEX_PREFIX = 'sub_endpoint:';

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const segments = url.pathname.replace(/^\/api\/reminders\/?/, '').split('/').filter(Boolean);
    const idParam = segments[0] ? decodeURIComponent(segments[0]) : null;

    // 新增：查询下次 alarm 执行时间
    if (request.method === 'GET' && idParam === 'next-alarm') {
      return this.handleGetNextAlarm();
    }

    if (request.method === 'GET' && !idParam) {
      return this.handleList();
    }

    if (request.method === 'POST' && !idParam) {
      return this.handleCreate(request);
    }

    if (request.method === 'PUT' && idParam) {
      return this.handleUpdate(idParam, request);
    }

    if (request.method === 'DELETE' && idParam) {
      return this.handleDelete(idParam);
    }

    return jsonResponse({ ok: false, error: 'Method Not Allowed' }, 405);
  }

  private async getAllReminders(): Promise<ReminderRecord[]> {
    const map = await this.ctx.storage.list<ReminderRecord>({ prefix: ReminderDO.PREFIX });
    return Array.from(map.values()).sort((a, b) => a.remindAt - b.remindAt);
  }
  // 返回某条记录下一次需要推送的时间；没有待推送时间则返回 null
  private getNextDueTime(r: ReminderRecord): number | null {
    if (r.status !== 'pending' || !r.subscription?.endpoint) return null;

    const multi = r.multiRemind;
    if (multi && Array.isArray(multi.times)) {
      const sent = multi.sent || [];
      const pendingTimes = multi.times.filter((_, i) => !sent[i]);
      return pendingTimes.length ? Math.min(...pendingTimes) : null;
    }

    return r.remindAt;
  }
  private async rescheduleAlarm(): Promise<void> {
    const all = await this.getAllReminders();
    const nextTimes = all
      .map((r) => this.getNextDueTime(r))
      .filter((t): t is number => t !== null);

    if (nextTimes.length === 0) {
      await this.ctx.storage.deleteAlarm();
      return;
    }

    const earliest = Math.min(...nextTimes);
    const targetTime = Math.max(earliest, Date.now() + 1000);
    await this.ctx.storage.setAlarm(targetTime);
  }

  // 清理指定失效 endpoint 的订阅对象，并标记关联记录状态
  private async purgeExpiredSubscription(endpoint?: string, triggerRecordId?: string): Promise<void> {
    const all = await this.getAllReminders();
    for (const rec of all) {
      if (rec.subscription?.endpoint === endpoint) {
        delete rec.subscription;
        rec.subscriptionExpired = true;
        if (rec.status === 'pending' || rec.id === triggerRecordId) {
          rec.status = 'expired';
        }
        rec.updatedAt = Date.now();
        await this.ctx.storage.put(`${ReminderDO.PREFIX}${rec.id}`, rec);
      }
    }

    const endpointKey = `${ReminderDO.SUB_INDEX_PREFIX}${endpoint}`;
    await this.ctx.storage.delete(endpointKey);
  }

  private async handleList(): Promise<Response> {
    const items = await this.getAllReminders();
    return jsonResponse({ ok: true, items });
  }
  private async handleGetNextAlarm(): Promise<Response> {
    const nextAlarm = await this.ctx.storage.getAlarm(); // number | null，毫秒时间戳
    return jsonResponse({
      ok: true,
      nextAlarm,
      nextAlarmAt: nextAlarm ? new Date(nextAlarm).toISOString() : null,
    });
  }

  private async handleCreate(request: Request): Promise<Response> {
    const body = (await request.json()) as {
      remindAt?: number;
      content?: string;
      title?: string;
      subscription?: PushSubscription;
    };

    if (!body.remindAt || !body.content || !body.subscription?.endpoint) {
      return jsonResponse({ ok: false, error: '缺少 remindAt、content 或 subscription' }, 400);
    }

    const id = crypto.randomUUID();
    // 支持 multiRemind
    let multiRemind = body.multiRemind;
    if (multiRemind && Array.isArray(multiRemind.times)) {
      multiRemind.times = multiRemind.times.sort((a, b) => a - b);
      multiRemind.sent = new Array(multiRemind.times.length).fill(false);
    } else {
      multiRemind = undefined;
    }
    const record: ReminderRecord = {
      id,
      remindAt: Number(body.remindAt),
      content: String(body.content),
      title: String(body.title),
      subscription: body.subscription,
      subscriptionExpired: false,
      status: 'pending',
      updatedAt: Date.now(),
      multiRemind,
    };

    await this.ctx.storage.put(`${ReminderDO.PREFIX}${id}`, record);
    await this.ctx.storage.put(`${ReminderDO.SUB_INDEX_PREFIX}${body.subscription.endpoint}`, {
      endpoint: body.subscription.endpoint,
      updatedAt: Date.now(),
    });
    await this.rescheduleAlarm();

    return jsonResponse({ ok: true, item: record }, 201);
  }

  private async handleUpdate(id: string, request: Request): Promise<Response> {
    const key = `${ReminderDO.PREFIX}${id}`;
    const existing = await this.ctx.storage.get<ReminderRecord>(key);
    if (!existing) {
      return jsonResponse({ ok: false, error: '提醒不存在' }, 404);
    }

    const body = (await request.json()) as {
      remindAt?: number;
      content?: string;
      subscription?: PushSubscription;
    };

    const nextSubscription = body.subscription ?? existing.subscription;
    if (!nextSubscription?.endpoint) {
      return jsonResponse({ ok: false, error: '订阅已失效，请重新确认浏览器订阅' }, 400);
    }

    // 支持 multiRemind
    let multiRemind = body.multiRemind ?? existing.multiRemind;
    if (multiRemind && Array.isArray(multiRemind.times)) {
      multiRemind.times = multiRemind.times.sort((a, b) => a - b);
      const oldSent = multiRemind.sent || [];
      multiRemind.sent = multiRemind.times.map((_, i) => oldSent[i] || false);
    } else {
      multiRemind = undefined;
    }
    const updated: ReminderRecord = {
      ...existing,
      remindAt: body.remindAt !== undefined ? Number(body.remindAt) : existing.remindAt,
      title: body.title !== undefined ? String(body.title) : existing.title,
      content: body.content !== undefined ? String(body.content) : existing.content,
      subscription: nextSubscription,
      subscriptionExpired: false,
      status: 'pending',
      updatedAt: Date.now(),
      multiRemind,
    };

    await this.ctx.storage.put(key, updated);
    await this.ctx.storage.put(`${ReminderDO.SUB_INDEX_PREFIX}${nextSubscription.endpoint}`, {
      endpoint: nextSubscription.endpoint,
      updatedAt: Date.now(),
    });
    await this.rescheduleAlarm();

    return jsonResponse({ ok: true, item: updated });
  }

  private async handleDelete(id: string): Promise<Response> {
    const key = `${ReminderDO.PREFIX}${id}`;
    const existing = await this.ctx.storage.get<ReminderRecord>(key);
    if (!existing) {
      return jsonResponse({ ok: false, error: '提醒不存在' }, 404);
    }

    await this.ctx.storage.delete(key);
    await this.rescheduleAlarm();

    return jsonResponse({ ok: true, deletedId: id });
  }

  async alarm(): Promise<void> {
    const now = Date.now();
    const all = await this.getAllReminders();
    // 多次提醒处理
    for (const record of all) {
      if (record.multiRemind && record.multiRemind.times && Array.isArray(record.multiRemind.sent)) {
        let updated = false;
        for (let i = 0; i < record.multiRemind.times.length; i++) {
          if (!record.multiRemind.sent[i] && now >= record.multiRemind.times[i]) {
            // 推送逻辑
            try {
              const sub = record.subscription;
              if (!sub?.endpoint) continue;
              const vapid: VapidKeys = {
                subject: this.env.VAPID_SUBJECT || 'mailto:admin@example.com',
                publicKey: this.env.VAPID_PUBLIC_KEY,
                privateKey: this.env.VAPID_PRIVATE_KEY,
              };
              const message: PushMessage = {
                data: JSON.stringify({
                  title: '到点提醒',
                  body: record.content,
                  remindAt: record.remindAt,
                  multiRemindIndex: i,
                  multiRemindTime: record.multiRemind.times[i],
                }),
                options: { ttl: 3600 },
              };
              const pushInit = await buildPushPayload(message, sub, vapid);
              const res = await fetch(sub.endpoint, pushInit);
              if (res.status === 404 || res.status === 410) {
                await this.purgeExpiredSubscription(sub.endpoint, record.id);
                continue;
              }
              if (res.ok) {
                record.multiRemind.sent[i] = true;
                updated = true;
              } else {
                throw new Error(`Push failed with status ${res.status}`);
              }
            } catch (err) {
              console.error('Failed to send multiRemind push', record.id, err);
            }
          }
        }
        // 若全部 sent，status 设为 sent
        if (record.multiRemind.sent.length && record.multiRemind.sent.every(Boolean) && record.status !== 'sent') {
          record.status = 'sent';
          updated = true;
        }
        if (updated) {
          record.updatedAt = Date.now();
          await this.ctx.storage.put(`${ReminderDO.PREFIX}${record.id}`, record);
        }
      }
    }

    // 兼容老逻辑（单次提醒）
    const dueItems = all.filter(
      (r) => !r.multiRemind && r.status === 'pending' && r.remindAt <= now + 1000 && r.subscription?.endpoint
    );

    const vapid: VapidKeys = {
      subject: this.env.VAPID_SUBJECT || 'mailto:admin@example.com',
      publicKey: this.env.VAPID_PUBLIC_KEY,
      privateKey: this.env.VAPID_PRIVATE_KEY,
    };

    for (const item of dueItems) {
      const sub = item.subscription;
      if (!sub?.endpoint) continue;

      try {
        const message: PushMessage = {
          data: JSON.stringify({
            title: '到点提醒',
            body: item.content,
            remindAt: item.remindAt,
          }),
          options: {
            ttl: 3600,
          },
        };

        const pushInit = await buildPushPayload(message, sub, vapid);
        const res = await fetch(sub.endpoint, pushInit);

        // 404 或 410 代表浏览器 Push 订阅已过期/失效，执行清理
        if (res.status === 404 || res.status === 410) {
          await this.purgeExpiredSubscription(sub.endpoint, item.id);
          continue;
        }

        if (res.ok) {
          item.status = 'sent';
          item.updatedAt = Date.now();
          await this.ctx.storage.put(`${ReminderDO.PREFIX}${item.id}`, item);
        } else {
          throw new Error(`Push failed with status ${res.status}`);
        }
      } catch (err) {
        console.error('Failed to send push for reminder', item.id, err);
      }
    }

    await this.rescheduleAlarm();
  }
}
