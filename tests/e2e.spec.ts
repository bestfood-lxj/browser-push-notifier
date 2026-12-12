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

test('用户可以添加、编辑、删除提醒，并可刷新列表', async ({ context, page }) => {
  await waitForApiReady();
  await page.goto('http://localhost:5173/');

  // 先点击订阅按钮，确保 currentSubscription 可用
  await page.click('#btn-subscribe');
  await expect(page.locator('#sub-status')).toHaveText('已订阅');

  // 添加提醒
  await page.locator('#remind-at').fill('2030-01-01T12:00');
  await page.locator('#remind-title').fill('端到端测试');
  await page.locator('#remind-content').fill('提醒内容');

  // 提交
  await page.click('#btn-submit');

  // 等待提醒出现在列表
  await expect(page.locator('#reminder-list')).toContainText('端到端测试');
  // 提交表单后截图
  await page.screenshot({ path: 'screenshots/after-add.png', fullPage: true });

  // 点击刷新按钮，确保刷新后仍有该提醒
  await page.click('#btn-refresh');
  await expect(page.locator('#reminder-list')).toContainText('端到端测试');

  // 编辑提醒
  await page.getByRole('button', { name: '修改', exact: true }).first().click();
  // 等待表单回显
  await expect(page.locator('#remind-title')).toHaveValue('端到端测试');
  await page.fill('#remind-title', '已编辑');
  await page.click('#btn-submit');
  // 编辑后截图
  await page.screenshot({ path: 'screenshots/after-edit.png', fullPage: true });
  await expect(page.locator('#reminder-list')).toContainText('已编辑');

  // 再次点击刷新按钮，确保编辑后刷新仍正确
  await page.click('#btn-refresh');
  await expect(page.locator('#reminder-list')).toContainText('已编辑');

  // 删除提醒
  await page.getByRole('button', { name: '删除', exact: true }).first().click();
  // 删除后截图
  await page.screenshot({ path: 'screenshots/after-delete.png', fullPage: true });
  // 等待列表刷新
  await expect(page.locator('#reminder-list')).not.toContainText('已编辑');

  // 最后刷新，确保列表为空
  await page.click('#btn-refresh');
  await expect(page.locator('#reminder-list')).not.toContainText('已编辑');
});

test('多次提醒配置（区间均分）端到端流程', async ({ page }) => {
  await waitForApiReady();
  await page.goto('http://localhost:5173/');
  await page.screenshot({ path: 'screenshots/#interval_20.png', fullPage: true });

  // 填写截止时间和开始时间
  await page.fill('#remind-at', '2030-01-10T12:00');
  await page.fill('#interval-start-at', '2030-01-01T12:00');
  await page.screenshot({ path: 'screenshots/#interval_80.png', fullPage: true });
  await page.fill('#remind-title', '区间均分提醒');
  await page.fill('#remind-content', '区间均分内容');
  // 选择区间均分，次数填3
  await page.getByRole('radio', { name: '区间均分' }).check();
  await page.screenshot({ path: 'screenshots/#interval_90.png', fullPage: true });
  await page.fill('#interval-count', '3');
  // 预览
  await page.click('#btn-preview-multi');
  await expect(page.locator('#multi-preview')).toContainText('计划提醒时间');
  await page.screenshot({ path: 'screenshots/#interval_99.png', fullPage: true });
  // 提交
  await page.click('#btn-submit');
  await expect(page.locator('#reminder-list')).toContainText('区间均分提醒');

  // 检查回显
  await page.getByRole('button', { name: '修改', exact: true }).first().click();
  await expect(page.locator('#remind-title')).toHaveValue('区间均分提醒');
  await expect(page.locator('#interval-count')).toHaveValue('3');
  await expect(page.locator('#interval-start-at')).toHaveValue('2030-01-01T12:00');
  await page.screenshot({ path: 'screenshots/#interval.png', fullPage: true });
  // 删除
  await page.click('#btn-submit'); // 先保存退出编辑
  await page.getByRole('button', { name: '删除', exact: true }).first().click();
  await expect(page.locator('#reminder-list')).not.toContainText('区间均分提醒');
});

test('多次提醒配置（指定天数）端到端流程', async ({ page }) => {
  await waitForApiReady();
  await page.goto('http://localhost:5173/');

  // 填写截止时间
  await page.fill('#remind-at', '2030-02-01T08:00');
  await page.fill('#remind-title', '指定天数提醒');
  await page.fill('#remind-content', '指定天数内容');
  // 选择指定天数
  await page.getByRole('radio', { name: '指定天数' }).check();
  await page.fill('#fixed-days', '30,7,1,0');
  // 预览
  await page.click('#btn-preview-multi');
  await expect(page.locator('#multi-preview')).toContainText('计划提醒时间');
  await page.screenshot({ path: 'screenshots/fixed.png', fullPage: true });
  // 提交
  await page.click('#btn-submit');
  await expect(page.locator('#reminder-list')).toContainText('指定天数提醒');

  // 检查回显
  await page.getByRole('button', { name: '修改', exact: true }).first().click();
  await expect(page.locator('#remind-title')).toHaveValue('指定天数提醒');
  await expect(page.locator('#fixed-days')).toHaveValue('30,7,1,0');
  // 删除
  await page.click('#btn-submit'); // 先保存退出编辑
  await page.getByRole('button', { name: '删除', exact: true }).first().click();
  await expect(page.locator('#reminder-list')).not.toContainText('指定天数提醒');
});
