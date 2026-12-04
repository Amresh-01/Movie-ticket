import { expireHolds } from './services/availability';
import { createApp } from './app';
import { config } from './config/env';

const app = createApp();

app.listen(config.port, () => {
  console.log(`🚀 Cinema Booking API server running on http://localhost:${config.port}`);
});

async function sweep() {
  try { await expireHolds(); }
  catch (error) { console.error('Hold expiry failed', error); }
  finally { setTimeout(sweep, 30000).unref(); }
}
void sweep();
