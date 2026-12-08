import { test, expect } from '@playwright/test';

test('用户可以添加、编辑、删除提醒', async ({ page }) => {
  await page.goto('http://localhost:5173/');

  // 添加提醒
  await page.fill('#remind-at', '2030-01-01T12:00');
  await page.fill('#remind-title', '端到端测试');
  await page.fill('#remind-content', '提醒内容');
  await page.click('#btn-submit');
  await expect(page.locator('#reminder-list')).toContainText('端到端测试');

  // 编辑提醒
  await page.click('text=修改');
  await page.fill('#remind-title', '已编辑');
  await page.click('#btn-submit');
  await expect(page.locator('#reminder-list')).toContainText('已编辑');

  // 删除提醒
  await page.click('text=删除');
  await expect(page.locator('#reminder-list')).not.toContainText('已编辑');
});
