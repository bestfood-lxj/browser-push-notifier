import { test, expect } from '@playwright/test';

test('用户可以添加、编辑、删除提醒，并可刷新列表', async ({ page }) => {
  await page.goto('http://localhost:5173/');

  // 添加提醒
  await page.fill('#remind-at', '2030-01-01T12:00');
  await page.fill('#remind-title', '端到端测试');
  await page.fill('#remind-content', '提醒内容');
  await page.click('#btn-submit');
  // 提交表单后截图
  await page.screenshot({ path: 'screenshots/after-add.png', fullPage: true });
  await expect(page.locator('#reminder-list')).toContainText('端到端测试');

  // 点击刷新按钮，确保刷新后仍有该提醒
  await page.click('#btn-refresh');
  await expect(page.locator('#reminder-list')).toContainText('端到端测试');

  // 编辑提醒
  await page.click('text=修改');
  await page.fill('#remind-title', '已编辑');
  await page.click('#btn-submit');
  // 编辑后截图
  await page.screenshot({ path: 'screenshots/after-edit.png', fullPage: true });
  await expect(page.locator('#reminder-list')).toContainText('已编辑');

  // 再次点击刷新按钮，确保编辑后刷新仍正确
  await page.click('#btn-refresh');
  await expect(page.locator('#reminder-list')).toContainText('已编辑');

  // 删除提醒
  await page.click('text=删除');
  // 删除后截图
  await page.screenshot({ path: 'screenshots/after-delete.png', fullPage: true });
  await expect(page.locator('#reminder-list')).not.toContainText('已编辑');

  // 最后刷新，确保列表为空
  await page.click('#btn-refresh');
  await expect(page.locator('#reminder-list')).not.toContainText('已编辑');
});
