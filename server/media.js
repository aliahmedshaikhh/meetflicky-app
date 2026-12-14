/* Phase B4: voice and video through LiveKit (self-hosted). The rules engine decides who may do what in a session's call
   (mock/live.js mediaGrant); this file turns that into a LiveKit room and a short-lived token.
   - Rooms are made here only (the LiveKit config has auto_create off), with no recording (no egress is ever started).
   - A token names one room and one person, carries their first name only, and allows exactly the granted sources.
   - Without LiveKit settings, or when the LiveKit server can't be reached, media.connect still answers with the
     permission check and the browser keeps the stand-in switches (nothing is sent anywhere). */
import { AccessToken, RoomServiceClient, TrackSource } from 'livekit-server-sdk';

const httpUrl = ws => ws.replace(/^ws(s?):\/\//, 'http$1://');

export function makeMedia({ env, log = console, client = null }) {
  const L = env.livekit || {};
  const on = !!(L.url && L.key && L.secret);
  const rooms = client || (on ? new RoomServiceClient(httpUrl(L.url), L.key, L.secret) : null);
  const made = new Map();   // room name -> time it was made (LiveKit closes empty rooms itself)

  async function ensureRoom(name, maxParticipants) {
    const t = made.get(name); if (t && Date.now() - t < 5 * 6e4) return;
    await rooms.createRoom({ name, emptyTimeout: 300, departureTimeout: 20, maxParticipants });
    made.set(name, Date.now());
  }

  const grants = new Map();   // `${room}|${identity}` -> the grant it joined with (what an unmute gives back)
  const sourcesOf = (mic, cam) => [...(mic ? [TrackSource.MICROPHONE] : []), ...(cam ? [TrackSource.CAMERA] : [])];

  async function token(g, ttlMinutes = 10) {   /* short: a removed or muted child can't rejoin later with an old token */
    const at = new AccessToken(L.key, L.secret, { identity: g.identity, name: g.name, ttl: `${ttlMinutes}m`, metadata: JSON.stringify({ role: g.role }) });
    const sources = sourcesOf(g.mic, g.cam);
    at.addGrant({
      room: g.room, roomJoin: true, roomCreate: false, roomRecord: false, roomAdmin: false,
      canSubscribe: true, canPublish: sources.length > 0, canPublishSources: sources,
      canPublishData: false, canUpdateOwnMetadata: false, hidden: false,
    });
    return at.toJwt();
  }

  return {
    on: () => on,
    url: () => L.url,
    /* g: the grant from the rules engine -> what the browser gets */
    connect: async g => {
      const base = { available: !!g.cam, listenOnly: !!g.listenOnly, mic: false, cam: false, role: g.role };
      if (!on) return { ...base, standIn: true };
      try { await ensureRoom(g.room, 16); }
      catch (e) { log.warn?.(`LiveKit unreachable (${e.message}): stand-in media for ${g.room}`); return { ...base, standIn: true }; }
      grants.set(`${g.room}|${g.identity}`, g);
      return { ...base, url: L.url, token: await token(g), identity: g.identity };
    },
    /* The facilitator muted (or unmuted) a child: LiveKit stops (or allows) their microphone and camera at once. */
    mute: async (room, identity, muted) => {
      if (!on) return;
      const g = grants.get(`${room}|${identity}`), could = g?.could || { mic: true, cam: false };
      const sources = muted ? [] : sourcesOf(could.mic, could.cam);
      try { await rooms.updateParticipant(room, identity, { permission: { canSubscribe: true, canPublish: sources.length > 0, canPublishSources: sources, canPublishData: false, canUpdateMetadata: false } }); }
      catch (e) { /* not in the call */ }
    },
    /* Take someone out of a call at once (a removed child, a safety action). Quiet if they are not there. */
    remove: async (room, identity) => { if (!on) return; try { await rooms.removeParticipant(room, identity); } catch (e) { /* not in the call */ } },
    token,
  };
}
