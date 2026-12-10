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
async function waitForLoad(page){
  while (true){
    const texts = await page.locator('[data-status]').allTextContents();
    console.log(texts);
    await new Promise((resolve) => setTimeout(resolve, 2000));
    if(texts === "loaded"){break;}
  }
}
// 自动授予通知权限，相当于"同意订阅"
test.use({ permissions: ['notifications'] });
// 没有chrome,改用mock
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

  // 添加提醒
  await page.fill('#remind-at', '2030-01-01T12:00');
  await page.fill('#remind-title', '端到端测试');
  await page.fill('#remind-content', '提醒内容');
  await page.click('#btn-submit');
  
  // 提交表单后截图
  await waitForLoad(page);
  await page.screenshot({ path: 'screenshots/after-add.png', fullPage: true });
  await expect(page.locator('#reminder-list')).toContainText('端到端测试');

  // 点击刷新按钮，确保刷新后仍有该提醒
  await page.click('#btn-refresh');
  await waitForLoad(page);
  await expect(page.locator('#reminder-list')).toContainText('端到端测试');

  // 编辑提醒
  await page.click('text=修改');
  await page.fill('#remind-title', '已编辑');
  await page.click('#btn-submit');
  // 编辑后截图
  
  await waitForLoad(page);
  await page.screenshot({ path: 'screenshots/after-edit.png', fullPage: true });
  await expect(page.locator('#reminder-list')).toContainText('已编辑');

  // 再次点击刷新按钮，确保编辑后刷新仍正确
  await page.click('#btn-refresh');
  await expect(page.locator('#reminder-list')).toContainText('已编辑');

  // 删除提醒
  await page.click('text=删除');
  // 删除后截图
  await waitForLoad(page);
  await page.screenshot({ path: 'screenshots/after-delete.png', fullPage: true });
  await expect(page.locator('#reminder-list')).not.toContainText('已编辑');

  // 最后刷新，确保列表为空
  await page.click('#btn-refresh');
  await expect(page.locator('#reminder-list')).not.toContainText('已编辑');
});
