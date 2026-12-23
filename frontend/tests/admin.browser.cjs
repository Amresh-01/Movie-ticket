const assert = require('node:assert/strict');
const path = require('node:path');

module.exports = async function admin(browser, output) {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 920 } });
    page.setDefaultTimeout(4500);
    const screen = { id: 's', name: 'Screen One', timeZone: 'Asia/Kolkata' };
    const movie = { id: 'm', title: 'Afterlight', description: 'Fixture', durationMin: 120, isActive: true,
      shows: [{ id: 'a', startTime: '2030-12-07T13:30:00Z', screen }] };
    const submitted = [];
    await page.addInitScript(() => localStorage.setItem('token', 'fixture'));
    await page.route('**/api/**', async route => {
      const req = route.request();
      const url = new URL(req.url()).pathname;
      let data = {};
      let status = 200;
      if (url.endsWith('/auth/me')) data = { user: { id: 'admin', role: 'ADMIN', name: 'Staff' } };
      if (url.endsWith('/movies/admin')) data = { movies: [movie] };
      if (url.endsWith('/screens')) data = { screens: [screen] };
      if (url.endsWith('/occupancy')) data = { totalSeats: 10, bookedCount: 2, heldCount: 1,
        availableCount: 7, totalRevenue: '120.05', simulatedRevenue: '150.00', bookings: [] };
      if (url.endsWith('/seats')) data = { seats: [] };
      if (url.endsWith('/shows') && req.method() === 'POST') {
        submitted.push(req.postDataJSON());
        if (submitted.length === 2) status = 409;
      }
      await route.fulfill({status,json: status === 409 ? {success:false,error:{message:'Screen occupied'}} :
        {success:true,data},headers:{'Access-Control-Allow-Origin':'*'}});
    });
    await page.goto('http://127.0.0.1:4179/admin');
    const button = name => page.getByRole('button',{name,exact:true});
    await page.getByText('₹120.05',{exact:true}).waitFor();
    await page.getByText('₹150.00',{exact:true}).waitFor();
    await page.getByText('20%',{exact:true}).waitFor();
    const capture = async name => {
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
      await page.screenshot({path:path.join(output,'admin-'+name+'-'+width+'.png'),fullPage:true});
    };
    await capture('report');
    await button('Schedule').click();
    await page.getByLabel('Showtime 1').fill('2030-12-10T14:00');
    await button('Add showtime').click();
    await page.getByLabel('Showtime 2').fill('2030-12-10T19:00');
    await page.getByLabel('Price per seat').fill('155.05');
    await button('Schedule 2 shows').click();
    await page.getByText(/Screen occupied/).waitFor();
    assert.equal(await page.getByLabel('Showtime 1').inputValue(),'2030-12-10T19:00');
    await capture('schedule');
    await button('Schedule 1 show').click();
    await page.getByText(/1 show scheduled/).waitFor();
    assert.deepEqual(submitted.map(s=>s.wallTime),['2030-12-10T14:00','2030-12-10T19:00','2030-12-10T19:00']);
    assert.ok(submitted.every(s=>s.timeZone===screen.timeZone && s.price==='155.05'));
    await button('Catalogue').click();
    await button('Edit Afterlight').click();
    assert.equal(await page.getByLabel('Movie title').inputValue(),'Afterlight');
    await capture('catalogue');
    const update = page.waitForRequest(req=>req.method()==='PUT' && req.url().endsWith('/movies/m'));
    await button('Save changes').click();
    assert.match((await update).postData(), /Afterlight/);
    await page.getByText('Changes saved.').waitFor();
    await page.close();
  }
};
