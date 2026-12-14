/* Phase B4: voice and video. The rules engine checks who may connect and what they may send (mock/live.js
   mediaGrant); server/media.js makes the LiveKit room and token. */
export default {
  media: {
    connect: async (ctx, sessionId, opts) => {
      const as = opts && typeof opts === 'object' ? opts.as : undefined;
      const g = await ctx.engine.exec(M => M.liveServer.media(String(sessionId ?? ''), as ? { as } : {}), ctx.s);
      return ctx.media.connect(g);
    },
  },
};
