import { test, expect } from '@playwright/test';

// 等待 API 服务启动，直到 http://localhost:8787 返回 404（即服务已启动但无此路由）
async function waitForApiReady() {
  const url = 'http://localhost:8787';
  for (let i = 0; i < 30; i++) { // 最多等30秒
    try {
      const res = await fetch(url);
      if (res.status === 404) return;
    } catch (e) {
      // 连接失败，继续等待
    }
    await new Promise(r => setTimeout(r, 1000));
  }
  throw new Error('API 服务未在 30 秒内启动');
}

test.use({ permissions: ['notifications'] });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    PushManager.prototype.subscribe = async function () {
      const sub = {
        endpoint: 'https://fcm.googleapis.com/fcm/send/mock-endpoint',
        expirationTime: null,
        keys: { p256dh: 'mock-p256dh', auth: 'mock-auth' },
      };
      return { ...sub, toJSON: () => sub };
    };
  });
});

test('多次提醒配置（区间均分）端到端流程', async ({ page }) => {
  await waitForApiReady();
  await page.goto('http://localhost:5173/');

  // 填写主信息
  await page.fill('#remind-at', '2030-01-01T12:00');
  await page.fill('#remind-title', '多次提醒-区间均分');
  await page.fill('#remind-content', '区间均分测试');
  // 选择区间均分，设置为4次
  await page.getByLabel('区间均分').check();
  await page.fill('#interval-count', '4');
  // 预览并断言
  await page.click('#btn-preview-multi');
  await expect(page.locator('#multi-preview')).toContainText('计划提醒时间');
  // 提交
  await page.click('#btn-submit');
  // 检查列表展示
  await expect(page.locator('#reminder-list')).toContainText('多次提醒-区间均分');

  // 编辑并回显
  await page.getByRole('button', { name: '修改', exact: true }).first().click();
  await expect(page.locator('#interval-count')).toHaveValue('4');
  await expect(page.getByLabel('区间均分')).toBeChecked();
});

test('多次提醒配置（指定天数）端到端流程', async ({ page }) => {
  await waitForApiReady();
  await page.goto('http://localhost:5173/');

  // 填写主信息
  await page.fill('#remind-at', '2030-01-01T12:00');
  await page.fill('#remind-title', '多次提醒-指定天数');
  await page.fill('#remind-content', '指定天数测试');
  // 选择指定天数
  await page.getByLabel('指定天数').check();
  await page.fill('#fixed-days', '30,7,1,0');
  // 预览并断言
  await page.click('#btn-preview-multi');
  await expect(page.locator('#multi-preview')).toContainText('计划提醒时间');
  // 提交
  await page.click('#btn-submit');
  // 检查列表展示
  await expect(page.locator('#reminder-list')).toContainText('多次提醒-指定天数');

  // 编辑并回显
  await page.getByRole('button', { name: '修改', exact: true }).first().click();
  await expect(page.locator('#fixed-days')).toHaveValue('30,7,1,0');
  await expect(page.getByLabel('指定天数')).toBeChecked();
});
