// Local PeerJS broker for development and end-to-end tests.
// Start it, then run the app with VITE_PEER_HOST=localhost VITE_PEER_PORT=9000 VITE_PEER_SECURE=false.
import { PeerServer } from 'peer';

const port = Number(process.env.PEER_PORT || 9000);
PeerServer({ port, path: '/', allow_discovery: false }, () => {
  console.log(`PeerJS broker listening on http://localhost:${port}/`);
});
