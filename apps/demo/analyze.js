// Local, deterministic keyphrase extraction. Every edge is backed by a shared sentence.
(() => {
  const words = s => new Set(s.trim().split(/\s+/));
  const stop = words(`
    a an the to from by with without of on in into onto for and but as or either nor if
    than so at is are be been was were being has have had having does do did doing this
    that these those there their theirs them they then though we us our you your its it
    his her he she who whom when where why which what whose how no yes not never yet any
    most more much many all few little some one two three several next such very while
    might may must shall will can could would should too also together through out down up
    over under among between after before during despite against above below until across
    each both about other another same different per via new often only even once just
    within well like whether thus because around including than using used based given
    e.g i.e etc example examples first second last way ways possible type types field branch class
    something nothing here there own every still need needs able already always made known called useful entire helped directly inspired
  `);
  const verbs = words(`
    allow apply associate become build call capture change classify combine come compare
    compose compute conduct connect consist contain create deal define depend describe
    design detect determine develop discover discuss enable encode enhance estimate
    evaluate examine exist explain explore extract find focus follow form gain generate
    get give go handle happen help identify improve include increase indicate infer
    influence interact involve keep know lead learn let look make
    move need obtain occur offer operate perform play predict present produce
    propose provide put read receive recognize reduce refer relate rely remain remember
    represent require result reveal run say see seem select send serve set share show
    solve store study support take teach tell tend train transform treat understand update
    use vary work write convert hold power focus imitate aggregate extend
  `);
  const forms = new Set(verbs);
  for (const v of verbs) {
    forms.add(/(ch|sh|s|x|z|o)$/.test(v) ? v+'es' : v.replace(/([^aeiou])y$/, '$1ie')+'s');
    forms.add(v.replace(/([^aeiou])y$/, '$1i').replace(/e$/, '')+'ed');
    if (!/^(learn|train|build|study|read|write|teach|work|set|measure|form)$/.test(v))
      forms.add(v.replace(/e$/, '')+'ing');
  }
  function singular(w) {
    if (w.length < 4 || /(?:ss|is|us|ics|ous|bayes|series|species)$/.test(w)) return w;
    return w.replace(/ies$/, 'y').replace(/(ss|ch|sh|x|z)es$/, '$1').replace(/([^s])s$/, '$1');
  }
  const lower = s => s.toLowerCase().replace(/[’']s$/, '');
  const key = s => /^[A-Z]{2,}s$/.test(s) ? s.slice(0,-1).toLowerCase() : singular(lower(s));
  const title = s => /[A-Z]/.test(s) ? s : s[0].toUpperCase() + s.slice(1);

  window.analyzeText = (text, limit = 12) => {
    const sentences = String(text || '').slice(0, 30000).split(/\n+|(?<=[.!?。！？])\s+/u).map(s => s.trim()).filter(Boolean);
    const aliases = new Map(), candidates = new Map();
    let offset = 0;
    sentences.forEach((s, id) => {
      // Resolve only acronyms explicitly introduced by their long form.
      const source = s.replace(/\(([A-Z]{2,3})s?\)/g, (match, acronym, index) => {
        const tail = s.slice(Math.max(0, index - 150), index).trim().split(/\s+/).slice(-acronym.length);
        if (tail.map(w => w[0]).join('').toUpperCase() !== acronym) return match;
        aliases.set(acronym.toLowerCase(), tail.map(key).join(' '));
        return ',';
      });
      let group = [];
      function flush() {
        for (let i = 0; i < group.length; i++) {
          for (let n = 1; n <= 3 && i+n <= group.length; n++) {
            const phrase = group.slice(i, i+n);
            const label = phrase.map(title).join(' ');
            if (label.length > 54) break;
            const raw = phrase.map(key).join(' ');
            const name = /^[A-Z]{2,3}s?$/.test(label) && aliases.get(raw) || raw;
            let c = candidates.get(name);
            if (!c) {
              c = {label, count:0, ids:new Set(), hits:[], bounds:0, size:n};
              candidates.set(name,c);
            }
            c.count++;
            c.ids.add(id);
            c.hits.push([offset+i,n]);
            if (i === 0 && i+n === group.length) c.bounds += 1;
            else if (group.length > 3 && (i === 0 || i+n === group.length)) c.bounds += .38;
          }
        }
        offset += group.length;
        group = [];
      }
      for (const token of source.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?:[-’'.][\p{L}\p{N}]+)*(?:\+\+|#)?|[^\s]/gu) || []) {
        const w = lower(token);
        const verb = forms.has(w) || /^(model|link|process|measure|mean)$/.test(w) && !group.length;
        if (w.length < 2 || !/\p{L}/u.test(w) || stop.has(w) || /^(?!(family|assembly|supply|reply|fly|july)$).+ly$/.test(w) || verb) flush();
        else group.push(token.replace(/[’']s$/i, ''));
      }
      flush();
    });

    // Reward repeated phrases and phrases bounded by punctuation or stopwords.
    // Suppress shorter fragments that occur only inside higher-ranked phrases.
    const ranked = [...candidates.values()];
    for (const c of ranked) {
      c.score = (1 + Math.log(c.count) + .8*Math.log(c.ids.size)) *
        (1 + .22*(c.size-1)) * (.12 + .88*c.bounds/c.count);
    }
    ranked.sort((x,y) => y.score - x.score);
    const taken = new Uint8Array(offset), selected = [];
    const cap = Math.max(0,Math.min(40,Math.floor(Number(limit)||0)));
    for (const c of ranked) {
      if (selected.length >= cap) break;
      if (!c.hits.some(([i,n]) => !taken.subarray(i,i+n).some(Boolean))) continue;
      selected.push(c);
      for (const [i,n] of c.hits) taken.fill(1,i,i+n);
    }
    const nodes = selected.map(({label,count,ids}) => ({
      label, count, sentences:[...new Set([...ids].map(i => sentences[i]))].slice(0,5)
    }));
    const edges = [];
    for (let a = 0; a < nodes.length; a++) {
      for (let b = a+1; b < nodes.length; b++) {
        let weight = 0;
        for (const id of selected[b].ids) if (selected[a].ids.has(id)) weight++;
        if (weight) edges.push({a,b,weight});
      }
    }
    return {nodes,edges};
  };
})();
