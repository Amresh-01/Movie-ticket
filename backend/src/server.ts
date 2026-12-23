import { refreshDemoShows } from './services/demoShows';
import { expireHolds } from './services/availability';
import { createApp } from './app';
import { config } from './config/env';

const app = createApp();

async function sweep() {
  try { await expireHolds(); }
  catch (error) { console.error('Hold expiry failed', error); }
  finally { setTimeout(sweep, 30000).unref(); }
}
void sweep();

async function renewDemoSchedule() {
  try { await refreshDemoShows(); }
  catch { console.error('Demo schedule refresh failed'); }
  finally { setTimeout(renewDemoSchedule, 6 * 60 * 60 * 1000).unref(); }
}
// A sleeping instance may wake after the entire schedule has elapsed.
void renewDemoSchedule().then(() => {
  app.listen(config.port, () => console.log('Cinema API listening on port', config.port));
});
