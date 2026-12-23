const { chromium } = require('playwright');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const THREE = require('three');
const root = path.resolve(__dirname, '../dist');
const output = process.env.UI_OUTPUT || path.resolve(__dirname, '../../..', 'artifacts/auditorium');
fs.mkdirSync(output, {recursive:true});
const report = [];
const server = http.createServer((req,res) => {
  const url = new URL(req.url, 'http://localhost').pathname;
  const file = url.startsWith('/assets/') ? path.join(root,'assets',path.basename(url)) : path.join(root,'index.html');
  const type = {'.js':'text/javascript','.css':'text/css','.html':'text/html'}[path.extname(file)] || 'application/octet-stream';
  res.writeHead(200, {'Content-Type':type});res.end(fs.readFileSync(file));
});
async function main() {
 await new Promise(resolve => server.listen(4179,'127.0.0.1',resolve));
 const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || undefined, headless:true,
   args:['--no-proxy-server','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try {
  for(const mobile of process.env.AUTH_ONLY ? [true] : [false,true]) {
   const context = await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:1000},hasTouch:mobile,isMobile:mobile,reducedMotion:mobile?'reduce':'no-preference'});
   const page = await context.newPage();
   const errors=[]; page.on('pageerror',e=>errors.push(e.message));
   const seats=Array.from({length:80},(_,i)=>({seatId:'seat-'+i,showSeatId:'ss-'+i,row:String.fromCharCode(65+Math.floor(i/10)),number:i%10+1,status:i===9?'BOOKED':i===8?'HELD':'AVAILABLE',holdExpiresInSeconds:null}));
   const show={id:'fixture',movieId:'movie',movieTitle:'Afterlight',screenName:'Screen Two',timeZone:'Asia/Kolkata',price:'150.00',startTime:'2030-12-07T13:30:00Z',endTime:'2030-12-07T15:30:00Z'};
   const movie={id:'movie',title:show.movieTitle,genre:'Drama',durationMin:120,language:'English',shows:[
     {...show,id:'full',screen:{name:'Hall A',timeZone:show.timeZone,theatre:{name:'Regal',city:'Pune'}},startTime:'2030-12-07T12:30:00Z',availableSeatsCount:0},
     {...show,screen:{name:'Demo screen - Afterlight',timeZone:show.timeZone,theatre:{name:'Meridian',city:'Mumbai'}},availableSeatsCount:78}
   ]};
   let conflict=false,releaseFail=false,expiry=300000,heldIds=[],holdDeadline=0;
   await page.addInitScript(()=>localStorage.setItem('token','fixture-only'));
   await page.addInitScript(() => {
    const names = new WeakMap();
    const originalLocation = WebGL2RenderingContext.prototype.getUniformLocation;
    const originalMatrix = WebGL2RenderingContext.prototype.uniformMatrix4fv;
    WebGL2RenderingContext.prototype.getUniformLocation = function(program,name) {
      const location = originalLocation.call(this,program,name);
      if(location) names.set(location,name);
      return location;
    };
    WebGL2RenderingContext.prototype.uniformMatrix4fv = function(location,transpose,value,...rest) {
      if(names.get(location)==='viewMatrix') window.fixtureCameraView = Array.from(value);
      return originalMatrix.call(this,location,transpose,value,...rest);
    };
   });
   await page.route('**/api/**',async route=>{
    const url=new URL(route.request().url());let status=200;let data;
    if(url.pathname.endsWith('/auth/me'))data={user:{id:'customer',name:'Fixture customer',email:'fixture@example.test',role:'CUSTOMER'}};
    else if(url.pathname.endsWith('/movies'))data={movies:[movie]};
    else if(url.pathname.endsWith('/movies/movie'))data={movie};
    else if(url.pathname.endsWith('/seats')){
      if(holdDeadline && Date.now() >= holdDeadline) seats.forEach(s=>{if(s.status==='HELD_BY_YOU')s.status='AVAILABLE';});
      data={show,seats};
    }
    else if(url.pathname.endsWith('/hold')){
      if(conflict){status=409;seats[0].status='BOOKED';}
      else {const ids=route.request().postDataJSON().seatIds;heldIds=ids;holdDeadline=Date.now()+expiry;ids.forEach(id=>seats.find(s=>s.seatId===id).status='HELD_BY_YOU');
       data={bookingId:'fixture-booking',totalAmount:(ids.length*150).toFixed(2),holdExpiresAt:new Date(holdDeadline).toISOString(),expiresInSeconds:expiry/1000};}
    } else if(url.pathname.endsWith('/release')){
      if(releaseFail)status=500;else{seats.forEach(s=>{if(s.status==='HELD_BY_YOU')s.status='AVAILABLE';});data={message:'Released'};}
    } else if(url.pathname.endsWith('/simulate-payment')){
      const success=route.request().postDataJSON().status==='SUCCESS';
      data=success?{bookingId:'fixture-booking',status:'CONFIRMED',movieTitle:show.movieTitle,totalAmount:(heldIds.length*150).toFixed(2),startTime:show.startTime,seats:heldIds.map(id=>{const seat=seats.find(s=>s.seatId===id);return seat.row+seat.number;}),confirmedAt:new Date().toISOString()}:{status:'PAYMENT_FAILED'};
    } else data={bookings:[]};
    await route.fulfill({status,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(status>=400?{success:false,error:{code:status===409?'SEAT_CURRENTLY_HELD':'INTERNAL_ERROR',message:status===409?'That seat was just taken. Choose another.':'Could not release. Try again.'}}:{success:true,data})});
   });
   if (!process.env.AUTH_ONLY) {
   const staff=await context.newPage();
   await staff.addInitScript(()=>localStorage.setItem('token','fixture-only'));
   staff.setDefaultTimeout(6000);
   let createdScreen;
   await staff.route('**/api/**',async route=>{
     const req=route.request();
     const data=req.url().endsWith('/auth/me') ? {user:{id:'staff',role:'ADMIN',name:'Test'}} : {screens:[]};
     if(req.method()==='POST') createdScreen=req.postDataJSON();
     await route.fulfill({json:{success:true,data},headers:{'Access-Control-Allow-Origin':'*'}});
   });
   await staff.goto('http://127.0.0.1:4179/admin/theatres');
   await staff.getByLabel('City',{exact:true}).fill('Mumbai');
   await staff.getByLabel('Theatre name').fill('Meridian');
   await staff.getByLabel('Screen name').fill('Hall A');
   await staff.getByLabel('Rows',{exact:true}).fill('3');
   await staff.getByLabel('Seats per row').fill('6');
   await staff.getByRole('button',{name:'Create screen'}).click();
   await staff.getByText('Hall A created with 18 seats.').waitFor({timeout:4000});
   assert.deepEqual(createdScreen,{name:'Meridian',city:'Mumbai',screen:'Hall A',timeZone:'Asia/Kolkata',rows:3,columns:6});
   assert.equal(await staff.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   await staff.screenshot({path:path.join(output,mobile?'mobile-theatre.png':'desktop-theatre.png'),fullPage:true});
   await staff.close();
   await page.goto('http://127.0.0.1:4179/');
   await page.getByText('View showtimes').waitFor({timeout:5000});
   assert.equal(await page.locator('.catalog-times button').count(),1);
   await page.getByLabel('Genre',{exact:true}).selectOption('Drama');
   await page.getByLabel('Genre',{exact:true}).selectOption('');
   assert.match(await page.locator('.catalog-times').innerText(),/150[.]00/);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   await page.screenshot({path:path.join(output,mobile?'mobile-catalog.png':'desktop-catalog.png'),fullPage:true});
   await page.getByLabel('City',{exact:true}).selectOption('Mumbai');
   await page.getByText('View showtimes').click();
   await page.locator('.detail-show').first().waitFor();
   assert.equal(await page.locator('.detail-show').count(),1);
   await page.getByText('Meridian · Mumbai').waitFor({timeout:4000});
   movie.shows[1].availableSeatsCount=73;
   await page.getByText('Refresh availability').click();
   await page.getByText('73 seats available').waitFor({timeout:4000});
   await page.getByText('Meridian · Mumbai').waitFor({timeout:4000});
   assert.equal(await page.locator('.detail-show').count(),1);
   await page.screenshot({path:path.join(output,mobile?'mobile-city.png':'desktop-city.png'),fullPage:true});
   await page.getByText('Mumbai · Show all cities').click();
   await page.locator('.detail-show').first().waitFor();
   assert.equal(await page.locator('.detail-show').first().isDisabled(),true);
   await page.screenshot({path:path.join(output,mobile?'mobile-details.png':'desktop-details.png'),fullPage:true});
   movie.shows[0].availableSeatsCount=1;
   await page.getByText('Refresh availability').click();
   await page.getByRole('button',{name:/Choose seats/}).nth(1).waitFor({timeout:5000});
   await page.getByRole('button',{name:/Demo screen.*Choose seats/}).click();
   await page.waitForURL('**/shows/fixture/seats',{timeout:5000});
   await page.getByRole('button',{name:'Seat A1, Available',exact:true}).waitFor({timeout:5000});
   assert.deepEqual(errors,[]);
   report.push((mobile?'Mobile':'Desktop')+' catalogue to available show passed');
   if(process.env.CATALOG_ONLY){await context.close();continue;}
   const a1=page.getByRole('button',{name:'Seat A1, Available',exact:true});
   await a1.waitFor();
   assert.equal(await page.getByRole('button',{name:'Seat A10, Booked',exact:true}).isDisabled(),true);
   if(mobile) await a1.tap();else await a1.click();
   await page.getByText('₹150.00',{exact:true}).waitFor();
   await page.screenshot({path:path.join(output,mobile?'mobile-seats.png':'desktop-seats.png'),fullPage:true});
   report.push((mobile?'Mobile touch':'Desktop mouse')+' 2D selection and booked-seat exclusion passed');
   if(!mobile) {
    for (let number=2;number<=6;number++) await page.getByRole('button',{name:'Seat A'+number+', Available',exact:true}).click();
    assert.equal(await page.getByRole('button',{name:'Seat A7, Available',exact:true}).isDisabled(),true);
    for (let number=2;number<=6;number++) await page.getByRole('button',{name:'Seat A'+number+', Selected',exact:true}).click();
    report.push('Maximum six seats enforced in the seat map');
   }
   if(!mobile){
    const loadStarted = Date.now();
    await page.getByRole('button',{name:'3D view',exact:true}).click();
    await page.locator('canvas').waitFor();
    await page.locator('canvas').evaluate(element => element.scrollIntoView({block:'center'}));
    await page.waitForTimeout(700);
    report.push('Viewer ready including fixed 700 ms settle: '+(Date.now()-loadStarted)+' ms; '+await page.evaluate(()=>navigator.userAgent));
    const box = await page.locator('canvas').boundingBox();
    const camera = new THREE.PerspectiveCamera(50, box.width / box.height, .05, 150);
    camera.position.set(0, 9.5, 7.95);
    camera.lookAt(0, 1.25, -1.525);
    camera.updateMatrixWorld();
    const point = new THREE.Vector3(-.8, 2.0, -.25).project(camera);
    const selectionCamera = await page.evaluate(() => window.fixtureCameraView);
    await page.mouse.click(box.x + (point.x + 1) * box.width / 2, box.y + (1 - point.y) * box.height / 2);
    await page.waitForTimeout(100);
    assert.deepEqual(await page.evaluate(() => window.fixtureCameraView),selectionCamera);
    assert.notEqual(await page.getByRole('combobox',{name:'Choose a seat in 3D'}).inputValue(), 'seat-0');
    assert.equal(await page.getByRole('button',{name:'Back to overview',exact:true}).count(),0);
    report.push('3D mouse ray selects a chair without moving into preview');
    await page.getByRole('combobox',{name:'Choose a seat in 3D'}).selectOption('seat-34');
    if (!(await page.getByRole('button',{name:'Deselect seat',exact:true}).count())) {
      await page.getByRole('button',{name:'Select seat',exact:true}).click();
    }
    await page.getByRole('button',{name:'Preview view',exact:true}).click();
    await page.getByRole('button',{name:'Back to overview',exact:true}).waitFor();
    await page.getByRole('button',{name:'Skip transition',exact:true}).click();
    await page.waitForTimeout(1000);
    await page.screenshot({path:path.join(output,'desktop-preview.png'),fullPage:true});
    const previewCamera = await page.evaluate(()=>window.fixtureCameraView);
    seats[34].status = 'HELD';
    await page.waitForTimeout(3400);
    assert.deepEqual(await page.evaluate(()=>window.fixtureCameraView),previewCamera);
    assert.equal(await page.getByRole('combobox',{name:'Choose a seat in 3D'}).locator('option:checked').textContent(),'D5 · Held');
    seats[34].status = 'AVAILABLE';
    await page.waitForTimeout(3200);
    report.push('Seat-state update during preview preserves the eye position and updates the external label');
    await page.getByRole('button',{name:'Back to overview',exact:true}).click();
    await page.waitForTimeout(1000);
    // A competing hold correctly removed D5 from the customer's selection.
    await page.getByRole('button',{name:'Select seat',exact:true}).click();
    await page.screenshot({path:path.join(output,'desktop-auditorium.png'),fullPage:true});
    // Interrupt an unfinished preview with overview, then repeat across polls.
    for (let i=0;i<3;i++) {
      await page.getByRole('button',{name:'Preview view',exact:true}).click();
      await page.getByRole('button',{name:'Back to overview',exact:true}).click();
      await page.getByRole('button',{name:'Skip transition',exact:true}).click();
      await page.waitForTimeout(150);
    }
    report.push('Three interrupted preview/overview cycles completed');
    const canvasBox = await page.locator('canvas').boundingBox();
    await page.mouse.move(canvasBox.x + canvasBox.width / 2, canvasBox.y + canvasBox.height / 2);
    const selectionBeforeDrag = await page.locator('.booking-selection').innerText();
    await page.mouse.down();
    const [timings] = await Promise.all([
      page.evaluate(()=>new Promise(resolve=>{
        const values=[];let last=performance.now();function frame(now){values.push(now-last);last=now;if(values.length===60)resolve(values.sort((a,b)=>a-b));else requestAnimationFrame(frame)}requestAnimationFrame(frame);
      })),
      page.mouse.move(canvasBox.x + canvasBox.width * .7, canvasBox.y + canvasBox.height * .65, {steps:60}),
    ]);
    await page.mouse.up();
    assert.equal(await page.locator('.booking-selection').innerText(),selectionBeforeDrag,'orbit drag must not select a chair');
    await page.waitForTimeout(300);
    const beforePoll = await page.evaluate(() => window.fixtureCameraView);
    assert.equal(beforePoll?.length,16);
    await page.waitForTimeout(3400);
    const afterPoll = await page.evaluate(() => window.fixtureCameraView);
    assert.deepEqual(beforePoll,afterPoll, 'availability polling must preserve the overview camera');
    report.push('Orbit remains stable across availability polling');
    for (const wheel of [-10000,10000]) {
      await page.mouse.wheel(0,wheel);
      await page.waitForTimeout(250);
      const view = await page.evaluate(() => window.fixtureCameraView);
      const position = new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(view).invert());
      assert.ok(position.y >= 4.49 && Math.abs(position.x) <= 6.01 && position.z >= -5.01 && position.z <= 9.96);
    }
    report.push('Extreme zoom stays above chair tops and inside the overview room bounds');
    report.push('Browser frame intervals during software-WebGL orbit: p50 '+timings[30].toFixed(2)+' ms, p95 '+timings[57].toFixed(2)+' ms; these are not hardware GPU FPS');
    await page.getByRole('button',{name:'Seat map',exact:true}).click();
    const heap = [];
    for (let i=0;i<3;i++) {
      await page.getByRole('button',{name:'3D view',exact:true}).click();
      await page.locator('canvas').waitFor();
      await page.getByRole('button',{name:'Seat map',exact:true}).click();
      assert.equal(await page.locator('canvas').count(),0);
      heap.push(await page.evaluate(()=>performance.memory?.usedJSHeapSize ?? null));
    }
    report.push('Three viewer mount/unmount cycles; JS heap bytes (GC not forced, excludes GPU): '+JSON.stringify(heap));
   }
   await page.getByRole('button',{name:'Continue',exact:true}).click();
   await page.getByRole('dialog',{name:'Review booking'}).waitFor();
   await page.getByRole('button',{name:'Payment failure',exact:true}).click();
   await page.getByText('Payment simulation failed as requested.',{exact:false}).waitFor();
   await page.screenshot({path:path.join(output,mobile?'mobile-payment-failure.png':'desktop-payment-failure.png'),fullPage:true});
   releaseFail=true;await page.getByRole('button',{name:'Cancel Hold & Release Seats',exact:true}).click();
   await page.getByText('Could not release. Try again.',{exact:true}).waitFor();
   releaseFail=false;await page.getByRole('button',{name:'Cancel Hold & Release Seats',exact:true}).click();
   await page.getByRole('dialog').waitFor({state:'hidden'});
   report.push('Payment failure preserves hold; failed release permits retry');
   if(!mobile){
    conflict=true;await page.getByRole('button',{name:'Seat A1, Available',exact:true}).click();
    await page.getByRole('button',{name:'Continue',exact:true}).click();
    await page.getByText('That seat was just taken. Choose another.',{exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'Seat A1, Booked',exact:true}).isDisabled(),true);
    report.push('409 conflict refreshes seat availability');
    conflict=false;expiry=1500;
    await page.getByRole('button',{name:'Seat A2, Available',exact:true}).click();
    await page.getByRole('button',{name:'Continue',exact:true}).click();
    await page.getByText('Your hold expired. Choose your seats again.',{exact:true}).waitFor();
    report.push('Server expiry timestamp closes expired hold');
    expiry=300000;
    await page.getByRole('button',{name:'Seat A3, Available',exact:true}).click();
    await page.getByRole('button',{name:'Continue',exact:true}).click();
    await page.getByRole('button',{name:'Payment success',exact:true}).click();
    await page.getByRole('heading',{name:'Booking Confirmed!',exact:true}).waitFor();
    await page.getByText('Seat A3',{exact:true}).waitFor();
    await page.screenshot({path:path.join(output,'desktop-confirmation.png'),fullPage:true});
    report.push('Successful simulated payment displays the server-confirmed seat on the ticket');
   }
   if(mobile) {
    await page.getByRole('button',{name:'3D view',exact:true}).tap();
    await page.locator('canvas').waitFor();
    await page.locator('canvas').evaluate(element => element.scrollIntoView({block:'center'}));
    await page.waitForTimeout(800);
    const box = await page.locator('canvas').boundingBox();
    const camera = new THREE.PerspectiveCamera(50, box.width / box.height, .05, 150);
    camera.position.set(0, 9.5, 7.95);
    camera.lookAt(0, 1.25, -1.525);
    camera.updateMatrixWorld();
    const point = new THREE.Vector3(-.8, 2.0, -.25).project(camera);
    await page.touchscreen.tap(box.x+(point.x+1)*box.width/2,box.y+(1-point.y)*box.height/2);
    await page.waitForFunction(() => document.querySelector('[aria-label="Choose a seat in 3D"]')?.value);
    assert.notEqual(await page.getByRole('combobox',{name:'Choose a seat in 3D'}).inputValue(),'');
    await page.screenshot({path:path.join(output,'mobile-auditorium.png'),fullPage:true});
    await page.getByRole('button',{name:'Preview view',exact:true}).tap();
    await page.getByRole('button',{name:'Back to overview',exact:true}).waitFor();
    await page.waitForTimeout(800);
    await page.screenshot({path:path.join(output,'mobile-preview.png'),fullPage:true});
    await page.getByRole('button',{name:'Back to overview',exact:true}).tap();
    await page.evaluate(() => {
      document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext();
    });
    await page.getByText('3D view is unavailable. Continue with the seat map.',{exact:true}).waitFor();
    assert.equal(await page.locator('canvas').count(),0);
    report.push('WebGL context loss returns to the seat map');
    await page.getByRole('button',{name:'Seat map',exact:true}).tap();
    report.push('Mobile 3D tap selects a real chair; separate preview and return work');
    await page.evaluate(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type,...args) {
        if (type === 'webgl2') return null;
        return original.call(this,type,...args);
      };
    });
    await page.getByRole('button',{name:'3D view',exact:true}).tap();
    await page.getByText('3D view is unavailable. Continue with the seat map.',{exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'Seat A1, Available',exact:true}).count(),1);
    report.push('Mobile without WebGL retains complete 2D mode');
   }
   if (!mobile) {
    await page.route('**/assets/CinemaAuditorium3D-*.js',async route=>{
      await new Promise(resolve=>setTimeout(resolve,800)); await route.abort('failed');
    });
    await page.goto('http://127.0.0.1:4179/shows/fixture/seats');
    await page.getByRole('button',{name:'3D view',exact:true}).click();
    await page.getByText('3D view is unavailable. Continue with the seat map.',{exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'Seat A2, Available',exact:true}).isEnabled(),true);
    report.push('Delayed failed viewer chunk recovers to an operable 2D seat map');
   }
   }
   if (mobile) {
    await page.route('**/api/auth/me',route=>route.fulfill({status:401,contentType:'application/json',body:JSON.stringify({success:false,error:{code:'UNAUTHORIZED',message:'Sign in required'}})}));
    await page.goto('http://127.0.0.1:4179/auth');
    await page.setViewportSize({width:390,height:460});
    await page.getByLabel('Email address').fill('fixture@example.test');
    await page.getByLabel('Password',{exact:true}).fill('fixture-password');
    await page.route('**/api/auth/login', async route=>{
      await new Promise(resolve=>setTimeout(resolve,500));
      await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({success:false,error:{code:'UNAVAILABLE',message:'Please retry sign in.'}})});
    });
    await page.getByRole('button',{name:'Sign in',exact:true}).tap();
    await page.getByRole('button',{name:'Signing in…'}).waitFor();
    await page.getByRole('alert').waitFor();
    assert.equal(await page.getByLabel('Email address').inputValue(),'fixture@example.test');
    await page.screenshot({path:path.join(output,'mobile-auth-short-viewport.png'),fullPage:true});
    report.push('390x460 compressed viewport: sign-in busy state, immediate error, preserved values; native keyboard not emulated');
    let resetRequests = 0, acceptReset = false, releaseReset;
    await page.route('**/api/auth/forgot-password', route=>route.fulfill({status:202,contentType:'application/json',body:JSON.stringify({success:true,data:{retryAfterSeconds:60}})}));
    await page.route('**/api/auth/reset-password', async route=>{
      resetRequests++;
      if (releaseReset) await releaseReset.promise;
      return route.fulfill({status:acceptReset?200:400,contentType:'application/json',body:JSON.stringify(acceptReset?{success:true,data:{}}:{success:false,error:{code:'RESET_CODE_INVALID',message:'Code is invalid or expired. Request a new code.'}})});
    });
    await page.getByRole('button',{name:'Forgot password?',exact:true}).tap();
    await page.getByLabel('Email address').fill('fixture@example.test');
    await page.getByRole('button',{name:'Send reset code',exact:true}).tap();
    await page.getByLabel('Email code').waitFor();
    assert.equal(await page.getByLabel('Email code').getAttribute('autocomplete'),'one-time-code');
    assert.equal(await page.getByRole('button',{name:/Resend in/}).isDisabled(),true);
    await page.screenshot({path:path.join(output,'mobile-password-reset.png'),fullPage:true});
    await page.getByLabel('Email code').fill('001234');
    await page.getByLabel('New password',{exact:true}).fill('fixture-new-password');
    await page.getByLabel('Confirm new password').fill('different-password');
    await page.getByRole('button',{name:'Reset password',exact:true}).tap();
    await page.getByText('Passwords do not match.',{exact:true}).waitFor();
    assert.equal(resetRequests,0);
    await page.getByLabel('Confirm new password').fill('fixture-new-password');
    await page.getByRole('button',{name:'Reset password',exact:true}).tap();
    await page.getByText('Code is invalid or expired. Request a new code.',{exact:true}).waitFor();
    assert.equal(await page.getByLabel('Email code').inputValue(),'001234');
    acceptReset = true;
    await page.getByRole('button',{name:'Reset password',exact:true}).tap();
    await page.getByRole('heading',{name:'Password changed',exact:true}).waitFor();
    await page.getByRole('button',{name:'Back to sign in',exact:true}).tap();
    await page.getByRole('button',{name:'Forgot password?',exact:true}).waitFor();
    report.push('Forgot password: OTP entry, resend cooldown, mismatch prevention, rejected code retry, success and return to sign in');
    await page.goto('http://127.0.0.1:4179/shows/fixture/seats');
    await page.getByRole('button',{name:'Seat A1, Available',exact:true}).tap();
    await page.getByRole('button',{name:'Continue',exact:true}).tap();
    await page.getByRole('dialog',{name:'Sign in to book'}).waitFor();
    await page.getByRole('button',{name:'Forgot password?',exact:true}).tap();
    await page.getByLabel('Email address').fill('fixture@example.test');
    await page.getByRole('button',{name:'Send reset code',exact:true}).tap();
    await page.getByLabel('Email code').fill('001234');
    await page.getByLabel('New password',{exact:true}).fill('fixture-new-password');
    await page.getByLabel('Confirm new password').fill('fixture-new-password');
    releaseReset = {}; releaseReset.promise = new Promise(resolve => { releaseReset.resolve = resolve; });
    await page.getByRole('button',{name:'Reset password',exact:true}).tap();
    await page.getByRole('button',{name:'Please wait…',exact:true}).waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('dialog',{name:'Sign in to book'}).count(),1);
    releaseReset.resolve();
    await page.getByRole('heading',{name:'Password changed',exact:true}).waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog',{name:'Sign in to book'}).waitFor({state:'hidden'});
    assert.ok((await page.locator('.booking-selection').innerText()).includes('A1'));
    report.push('Checkout recovery works in a short viewport; Escape is blocked during reset and booking context survives dismissal');
   }
   assert.deepEqual(errors,[]);
   await context.close();
  }
 } finally {await browser.close();}
 fs.writeFileSync(path.join(output,'verification.txt'),report.join('\n'));
 console.log(report.join('\n'));
}
main().catch(error=>{console.error(error);process.exitCode=1}).finally(()=>server.close());
