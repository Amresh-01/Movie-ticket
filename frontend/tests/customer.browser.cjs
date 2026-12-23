const assert = require('node:assert/strict');
const origin = 'http://127.0.0.1:4179';

module.exports = async function customerRoutes(browser, output) {
  for (const width of [360, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 800 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    let bookingStatus = 200, session = 200, requests = 0, admin = false;
    const user = { id: 'test', name: 'Customer', role: 'CUSTOMER' };
    const ticket = { id: 'ticket', movieTitle: 'Afterlight', startTime: '2032-01-12T19:00:00Z',
      screenName: 'Screen 2', seats: ['A1'], status: 'CONFIRMED', totalAmount: '150.00',
      canCancel: false, createdAt: '2026-01-01T12:00:00Z' };
    await context.route('**/api/**', async route => {
      const path = new URL(route.request().url()).pathname;
      let data = {}, status = 200;
      if (path.endsWith('/auth/me')) {
        status = session;
        data = { user: admin ? { ...user, role: 'ADMIN' } : user };
      } else if (path.endsWith('/auth/login')) data = { user, token: 'fixture' };
      else if (path.endsWith('/bookings/my')) {
        requests++;
        status = bookingStatus;
        data = { bookings: [ticket, { ...ticket, id: 'cancelled', status: 'CANCELLED' }] };
      } else if (path.endsWith('/movies')) data = { movies: [] };
      else if (path.endsWith('/screens')) data = { screens: [] };
      await route.fulfill({ status, json: status === 200 ? { success: true, data } : { success: false, error: { code: 'ERROR', message: 'Unavailable' } } });
    });
    const button = name => page.getByRole('button', { name, exact: true });
    const heading = name => page.getByRole('heading', { name, exact: true }).waitFor();
    const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Overflow on ' + page.url());
    try {
      await page.goto(origin + '/my-bookings');
      await page.waitForURL(origin + '/auth');
      assert.equal(requests, 0);
      await page.getByLabel('Email address').fill('example@example.test');
      await page.getByLabel('Password', { exact: true }).fill('fixture-password');
      await button('Sign in').click();
      await page.waitForURL(origin + '/my-bookings');
      await page.getByText('Afterlight', { exact: true }).waitFor();
      assert.equal(await page.getByRole('button', { name: /cancel/i }).count(), 0);
      await fits();
      await page.screenshot({ path: output + '/bookings-' + width + '.png', fullPage: true });
      bookingStatus = 503;
      await button('View ticket').click();
      await heading('Couldn’t load your ticket');
      bookingStatus = 200;
      await button('Retry').click();
      await heading('Booking Confirmed!');
      await page.reload();
      await heading('Booking Confirmed!');
      await page.getByText(/simulated payment/i).waitFor();
      await fits();
      await page.goto(origin + '/booking/confirmation/cancelled');
      await heading('Ticket unavailable');
      await page.goto(origin + '/booking/confirmation/other');
      await heading('Ticket unavailable');
      await page.goto(origin + '/admin');
      await heading('Access Denied');
      admin = true;
      await page.reload();
      await heading('Admin dashboard');
      await page.getByText('Add a movie before scheduling a show.').waitFor();
      assert.ok(await button('Schedule show').isDisabled());
      await fits();
      await page.screenshot({ path: output + '/admin-' + width + '.png', fullPage: true });
      admin = false;
      session = 503;
      await page.goto(origin + '/my-bookings');
      await button('Retry').waitFor();
      assert.equal(await page.evaluate(() => localStorage.getItem('token')), 'fixture');
      session = 200;
      await button('Retry').click();
      await page.getByText('Afterlight', { exact: true }).waitFor();
      const second = await context.newPage();
      await second.goto(origin + '/booking/confirmation/ticket');
      await second.getByRole('heading', { name: 'Booking Confirmed!' }).waitFor();
      await button('Sign out').click();
      await second.waitForURL(origin + '/auth');
      await second.close();
      await page.waitForURL(origin + '/auth');
      assert.equal(await page.getByText('Afterlight').count(), 0);
      await page.goto(origin + '/not-found');
      await heading('Page not found');
      bookingStatus = 401;
      await page.evaluate(() => localStorage.setItem('token', 'revoked'));
      await page.goto(origin + '/my-bookings');
      await page.waitForURL(origin + '/auth');
      assert.equal(await page.evaluate(() => localStorage.getItem('token')), null);
      session = 401;
      await page.evaluate(() => localStorage.setItem('token', 'expired'));
      await page.goto(origin + '/my-bookings');
      await page.waitForURL(origin + '/auth');
      assert.equal(await page.evaluate(() => localStorage.getItem('token')), null);
    } finally { await context.close(); }
  }
  console.log('Protected customer routes and admin access passed at 360 and 1440px');
};
