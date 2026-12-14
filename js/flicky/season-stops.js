/* One child's answer to the same question, growing over a Season: used by the homepage's Season track and by
   about/everything.html#season. Made-up example (no real child). `at(W)` is the week in a Season of W weeks;
   q and what are English text keys, translated by the page's dictionaries; {step} is filled in by the page. */
(function () {
  var F = window.Flicky = window.Flicky || {};
  F.seasonStops = [
    { at: function () { return 1; }, q: 'Homework should be banned because it’s boring.', what: 'An opinion, with no reason yet. Near the bottom of the Ladder.', step: 6, logic: 31, character: 38 },
    { at: function (W) { return Math.round(W / 3); }, q: 'Homework should be banned because kids need time to play.', what: 'A reason. Up to step {step} on the Ladder.', step: 4, logic: 46, character: 52 },
    { at: function (W) { return Math.round(W * 2 / 3); }, q: 'Too much homework is bad. For example, my brother has no time for football.', what: 'A reason and a real example. Step {step}.', step: 2, logic: 61, character: 64 },
    { at: function (W) { return W; }, q: 'Some homework helps, like my times tables. But too much takes time from sport, so I’d limit it.', what: 'Both sides, fairly. Top of the Ladder, and off to the finale.', step: 1, logic: 74, character: 79 }
  ];
})();
