// Existing devices, old admin locks and new accounts all start on the same sky.
'use strict';
const { ok, section, finish, crash, launch, openApp, ADMIN, WORKER, WORKER2 } = require('../lib/harness');

const time = '2026-12-15T19:40:00+02:00';
const weather = JSON.stringify({ date: time.slice(0, 10), ts: Date.parse(time), code: 1,
  isDay: 0, cloud: 20, temp: 16, sunrise: 387, sunset: 1000, days: [] });
const team = [ADMIN, WORKER, WORKER2].map(({ teamLook, ...person }) => person);
team[0].look = 'glass';
team[1].look = 'corp';
team[2].role = 'subadmin';
team[2].look = 'ios';
const newcomer = { id: 'u4', name: 'สมาชิก ใหม่', email: 'new@example.invalid', role: 'employee' };
team.push(newcomer);

(async () => {
  const b = await launch();
  try {
    for (const user of team) {
      section(user.role + ' · ' + (user.look || 'new member'));
      const { ctx, p, errors } = await openApp(b, { user, employees: team, time, tz: 'Asia/Bangkok', settle: 1800,
        fresh: user === newcomer,
        init: () => document.addEventListener('DOMContentLoaded', () => {
          const cover = document.getElementById('init-overlay');
          window.__teamSkyBoot = window.__rudyLock === 'sky' && !window.__rudyIOS &&
            (!cover || cover.dataset.hiding === '1' || !document.getElementById('sky-gl'));
        }, { once: true }),
        storage: user === newcomer ? { tt_sky_wx: weather } : { tt_sky_wx: weather, tt_lite: user.role === 'subadmin' ? '1' : '0',
          rudy_look_lock: user.look, tt_ui: user.look === 'glass' ? 'glass' : 'corp' }
      });
      await p.waitForFunction(() => document.querySelector('.sky-terrain')?.naturalWidth > 0);
      const view = await p.evaluate(async () => {
        const writes = [], ref = db.ref;
        const old = () => ['rudy_ios', 'tt_sky', 'tt_ui', 'rudy_look_lock', 'tt_lite', 'tt_ultra', 'rudy_team_look'].map(k => localStorage.getItem(k));
        const before = old();
        const select = emp => {
          const node = document.createElement('div');
          node.innerHTML = rudyLookSelect(emp);
          return node.querySelector('select')?.value;
        };
        const hidden = id => getComputedStyle(document.getElementById(id)).display === 'none';
        const admin = isAdmin(), other = employees[1];
        renderEmpListSettings();
        const options = [...document.querySelectorAll('#emp-list-settings .emp-look:not(.emp-mail) select')];
        const teamControls = options.length === employees.length && options.every(s => s.value === 'sky' &&
          s.selectedOptions[0].textContent === 'ท้องฟ้าเดิม' && getComputedStyle(s).colorScheme === 'dark');
        // Record every write made by the theme controls. No live database access.
        db.ref = path => ({ set: value => { writes.push([path, value]); return Promise.resolve(); },
          update: () => { writes.push(['bulk']); return Promise.resolve(); } });
        try {
          rudyLookCheck();
          themePick('glass'); cycleTheme(); toggleSky(); rudyToggleIOS();
          const atStart = writes.length;
          rudySetEmpLook(other.id, 'self');
          await Promise.resolve();
          const after = select(other);
          if (admin) {
            rudySetEmpLook(other.id, 'sky');
            await Promise.resolve();
          }
          const body = document.body, html = document.documentElement;
          return { atStart, teamControls, count: options.length, after, restored: select(other), writes,
            boot: window.__teamSkyBoot, same: old().every((v, i) => v === before[i]),
            legacy: localStorage.getItem('rudy_look_lock'),
            sky: body.matches('.sky:not(.corp):not(.lg)') && !html.classList.contains('ios') &&
              body.dataset.sky === 'night' && getComputedStyle(document.querySelector('.sky-terrain')).display !== 'none',
            locked: window.__rudyLock === 'sky' && ['theme-pick','ios-btn','sky-btn'].every(hidden) &&
              !hidden('look-lock-note') && document.getElementById('look-lock-note').textContent.includes('ท้องฟ้าเดิม') &&
              document.querySelector('#theme-pick [data-t="sky"]').getAttribute('aria-checked') === 'true',
            lite: body.classList.contains('lite'), ready: document.getElementById('slide-label').getBoundingClientRect().width > 0 };
        } finally { db.ref = ref; }
      });
      ok(view.boot, 'the team look is set at startup without drawing WebGL behind the loading screen');
      ok(view.sky && view.locked && view.ready, 'classic sky and time slider at 19:40 Israel time, locked picker and correct label');
      ok(view.same && view.legacy === (user.look || null) && view.atStart === 0 && view.lite === (user.role === 'subadmin'),
        'no preference rewrite or bulk assignment, battery saver preserved');
      if (user.role === 'admin') {
        ok(view.teamControls && view.after === 'self' && view.restored === 'sky',
          'the admin sees dark selectors set to the team sky and can release and restore one person');
        ok(JSON.stringify(view.writes) === JSON.stringify([['employees/u2/teamLook','self'],['employees/u2/teamLook',null]]),
          'only the selected member’s override is written');
        await p.setViewportSize({ width: 320, height: 640 });
        await p.evaluate(() => showPage('settings', document.querySelector('.nav-btn[data-page="more"]')));
        await p.locator('#emp-list-settings .emp-look:not(.emp-mail) select').first().waitFor({ state: 'visible' });
        const fits = await p.evaluate(() => {
          const menus = document.querySelectorAll('#emp-list-settings .emp-look:not(.emp-mail) select');
          const ctx = document.createElement('canvas').getContext('2d');
          return document.documentElement.scrollWidth <= innerWidth && [...menus].every(s => {
            const style = getComputedStyle(s);
            ctx.font = style.fontSize + ' ' + style.fontFamily;
            return s.clientWidth >= ctx.measureText(s.selectedOptions[0].textContent).width + 20; // native arrow
          });
        });
        ok(fits, 'at 320 px the theme name and selection arrow fit beside the admin actions');
      } else {
        ok(view.count === 0 && !view.writes.length, 'no admin picker or write access');
      }
      if (user === team[1]) {
        const pending = await p.evaluate(() => {
          // A change arriving while the phone is in use applies on the next open.
          document.dispatchEvent(new Event('pointerdown'));
          const me = employees.find(e => e.id === curUser.id);
          me.teamLook = 'self';
          rudyLookCheck();
          const cached = localStorage.getItem('rudy_team_look');
          delete me.teamLook;
          rudyLookCheck();
          return cached === 'self' && localStorage.getItem('rudy_team_look') === null && window.__rudyLock === 'sky';
        });
        await p.waitForTimeout(1000);  // a look reload, if scheduled, runs after 700 ms
        ok(pending && await p.evaluate(() => document.body.classList.contains('sky') && curUser?.id === 'u2'),
          'an admin exception is cached and can be revoked without interrupting a member using the app');
      }
      ok(!errors.length, 'no page errors ' + JSON.stringify(errors));
      await ctx.close();
    }
  } finally { await b.close(); }
  finish();
})().catch(crash);
