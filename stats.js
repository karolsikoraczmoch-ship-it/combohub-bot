const fs = require('fs');
const path = require('path');
const { ChannelType, PermissionsBitField, EmbedBuilder } = require('discord.js');

const STATS_FILE = path.join(__dirname, 'admin_stats.json');

const boardQueues = new Map();
const topsQueue = { timer: null, running: false, pending: false, pendingGuild: null, pendingConfig: null };

function loadData() {
  try {
    if (!fs.existsSync(STATS_FILE)) {
      return { lastDailyResetKey: null, lastSundayPointsResetKey: null, users: {} };
    }
    const parsed = JSON.parse(fs.readFileSync(STATS_FILE, 'utf8'));
    return {
      lastDailyResetKey: parsed.lastDailyResetKey || null,
      lastSundayPointsResetKey: parsed.lastSundayPointsResetKey || null,
      users: parsed.users || {}
    };
  } catch (err) {
    console.error('[STATS LOAD]', err);
    return { lastDailyResetKey: null, lastSundayPointsResetKey: null, users: {} };
  }
}

function saveData(data) {
  try {
    const tmpFile = `${STATS_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpFile, STATS_FILE);
  } catch (err) {
    console.error('[STATS SAVE]', err);
  }
}

function getWarsawParts(date = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Warsaw',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    weekday: 'short',
    hour12: false
  });
  return Object.fromEntries(fmt.formatToParts(date).filter((p) => p.type !== 'literal').map((p) => [p.type, p.value]));
}

function getYesterdayWarsawKey(date = new Date()) {
  const yesterday = new Date(date.getTime() - 24 * 60 * 60 * 1000);
  const p = getWarsawParts(yesterday);
  return `${p.year}-${p.month}-${p.day}`;
}

function ensureUser(data, userId) {
  if (!data.users[userId]) {
    data.users[userId] = {
      points: 0,
      ticketsClosed: 0,
      ticketMessages: 0,
      msgPercent: 0,
      ticketPercent: 0,
      totalPercent: 0,
      dayHistory: []
    };
  }
  if (!Array.isArray(data.users[userId].dayHistory)) {
    data.users[userId].dayHistory = [];
  }
  return data.users[userId];
}

function recalc(rec, config) {
  rec.msgPercent = rec.ticketMessages * (config.scoring.ticketMessagePercent ?? 2);
  rec.ticketPercent = rec.ticketsClosed * (config.scoring.ticketClosePercent ?? 6);
  rec.totalPercent = rec.msgPercent + rec.ticketPercent;
}

function isStaff(member, config) {
  return Boolean(member && member.roles?.cache && config.roles.staffIds.some((id) => member.roles.cache.has(id)));
}

function percentToEmoji(percent, target) {
  if (percent >= target) return '🟩';
  if (percent > 0) return '🟧';
  return '🟥';
}

function buildNormCalendar(rec, config) {
  const target = config.scoring.dailyPercentTarget ?? 100;
  const history = (rec.dayHistory || []).slice(-29);
  const entries = [
    ...history.map((h) => percentToEmoji(Number(h?.percent ?? 0), target)),
    percentToEmoji(Number(rec.totalPercent ?? 0), target)
  ];

  const totalCells = 30;
  const cells = [];
  for (let i = 0; i < totalCells; i++) {
    const idx = i - (totalCells - entries.length);
    if (idx < 0) cells.push('⬜');
    else cells.push(entries[idx]);
  }

  const padRow = (arr) => arr.join('  ');
  return [
    padRow(cells.slice(0, 10)),
    '',
    padRow(cells.slice(10, 20)),
    '',
    padRow(cells.slice(20, 30))
  ].join('\n');
}

function getStaffRank(guild, memberId, config, data) {
  const list = [];
  for (const [, m] of guild.members.cache) {
    if (m.user?.bot || !isStaff(m, config)) continue;
    const rec = ensureUser(data, m.id);
    recalc(rec, config);
    list.push({ id: m.id, points: rec.points, totalPercent: rec.totalPercent });
  }
  list.sort((a, b) => b.points - a.points || b.totalPercent - a.totalPercent);
  return list.findIndex((x) => x.id === memberId);
}

async function checkScheduledResets(guild, config) {
  const now = new Date();
  const p = getWarsawParts(now);
  const dayKey = `${p.year}-${p.month}-${p.day}`;
  const target = config.scoring.dailyPercentTarget ?? 100;
  const keep = config.scoring.historyDaysToKeep ?? 30;
  const data = loadData();
  let changed = false;

  if (Number(p.hour) >= 0 && data.lastDailyResetKey !== dayKey) {
    const closedDayKey = data.lastDailyResetKey ? getYesterdayWarsawKey(now) : dayKey;

    for (const id of Object.keys(data.users)) {
      const rec = ensureUser(data, id);
      recalc(rec, config);

      if (data.lastDailyResetKey) {
        const lastEntry = rec.dayHistory[rec.dayHistory.length - 1];
        if (!lastEntry || lastEntry.date !== closedDayKey) {
          rec.dayHistory.push({
            date: closedDayKey,
            percent: rec.totalPercent,
            passed: rec.totalPercent >= target
          });
          rec.dayHistory = rec.dayHistory.slice(-keep);
        }
      }

      rec.ticketMessages = 0;
      rec.ticketsClosed = 0;
      rec.msgPercent = 0;
      rec.ticketPercent = 0;
      rec.totalPercent = 0;
    }

    data.lastDailyResetKey = dayKey;
    changed = true;
    console.log(`[STATS] Dzienny test i reset % (00:00 Europe/Warsaw): ${dayKey}`);
  }

  if (p.weekday === 'Sun' && Number(p.hour) >= 0 && data.lastSundayPointsResetKey !== dayKey) {
    for (const id of Object.keys(data.users)) {
      const rec = ensureUser(data, id);
      rec.points = 0;
    }
    data.lastSundayPointsResetKey = dayKey;
    changed = true;
    console.log(`[STATS] Niedzielny reset punktów (00:00 Europe/Warsaw): ${dayKey}`);
  }

  if (changed) {
    saveData(data);
    if (guild) {
      await syncTopsBoard(guild, config);
    }
  }
}

function recordTicketMessage(userId, config) {
  const data = loadData();
  const rec = ensureUser(data, userId);
  rec.ticketMessages += 1;
  rec.points += config.scoring.ticketMessagePoints ?? 4;
  recalc(rec, config);
  saveData(data);
}

function recordTicketClosed(userId, config) {
  const data = loadData();
  const rec = ensureUser(data, userId);
  rec.ticketsClosed += 1;
  rec.points += config.scoring.ticketClosePoints ?? 10;
  recalc(rec, config);
  saveData(data);
}

async function syncAdminBoardNow(guild, member, config) {
  const catId = config.channels.statsCategory;
  if (!guild || !member || !catId) return;

  const channels = guild.channels.cache.size
    ? guild.channels.cache
    : await guild.channels.fetch().catch((err) => {
        console.error('[STATS CHANNELS FETCH]', err);
        return null;
      });
  if (!channels) return;

  const marker = `combo-stats:${member.id}`;
  const matching = channels.filter(
    (ch) => ch && ch.type === ChannelType.GuildText && ch.parentId === catId && ch.topic === marker
  );

  if (!isStaff(member, config)) {
    for (const [, ch] of matching) await ch.delete().catch(() => {});
    return;
  }

  let primary = null;
  for (const [, ch] of matching) {
    if (!primary) primary = ch;
    else await ch.delete().catch(() => {});
  }

  const safeName =
    `staty-${member.user.username}`
      .toLowerCase()
      .replace(/[^a-z0-9-_]/g, '')
      .slice(0, 90) || `staty-${member.id}`;
  if (!primary) {
    const overwrites = [
      { id: guild.id, deny: [PermissionsBitField.Flags.ViewChannel] },
      { id: member.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.ReadMessageHistory] }
    ];
    for (const rId of config.roles.moderationBypassIds) {
      overwrites.push({
        id: rId,
        allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.ReadMessageHistory]
      });
    }
    primary = await guild.channels
      .create({
        name: safeName,
        type: ChannelType.GuildText,
        parent: catId,
        topic: marker,
        permissionOverwrites: overwrites
      })
      .catch((err) => {
        console.error('[STATS CREATE CHANNEL]', err);
        return null;
      });
    if (!primary) return;
  }

  const data = loadData();
  const rec = ensureUser(data, member.id);
  recalc(rec, config);

  const target = config.scoring.dailyPercentTarget ?? 100;
  const rankIdx = getStaffRank(guild, member.id, config, data);
  const isTopAdmin = rankIdx === 0 && rec.points > 0;
  const embedColor = rec.totalPercent >= target ? 0x22c55e : rec.totalPercent > 0 ? 0xf97316 : 0xef4444;

  const embed = new EmbedBuilder()
    .setColor(embedColor)
    .setTitle('👑 TWOJE STATYSTYKI 👑')
    .setThumbnail(member.user.displayAvatarURL({ extension: 'png', size: 256 }))
    .setDescription(
      `${isTopAdmin ? '**JESTEŚ NAJLEPSZYM ADMINISTRATOREM Brawo!**\n\n' : ''}` +
        `Dzisiaj wysłałeś **${rec.ticketMessages}** wiadomości oraz zamknąłeś **${rec.ticketsClosed}** tickety!\n` +
        `Wyrobiłeś dzisiaj **${rec.totalPercent}%** normy!\n\n` +
        `🏆 Posiadasz: **${rec.points}** punktów\n\n` +
        `**Kalendarz normy**\n${buildNormCalendar(rec, config)}`
    )
    .setFooter({
      text: `${config.brandName}`,
      iconURL: guild.iconURL({ extension: 'png', size: 128 }) || undefined
    })
    .setTimestamp();

  const msgs = await primary.messages.fetch({ limit: 5 }).catch(() => null);
  const botMsg = msgs?.find((m) => m.author.id === guild.client.user.id);
  if (botMsg) await botMsg.edit({ embeds: [embed] }).catch((err) => console.error('[STATS EDIT]', err));
  else await primary.send({ embeds: [embed] }).catch((err) => console.error('[STATS SEND]', err));
}

function syncAdminBoard(guild, member, config) {
  if (!guild || !member) return Promise.resolve();
  const key = `${guild.id}:${member.id}`;
  let entry = boardQueues.get(key);
  if (!entry) {
    entry = { timer: null, running: false, pending: false, member, config };
    boardQueues.set(key, entry);
  }
  entry.member = member;
  entry.config = config;

  const flush = async () => {
    entry.timer = null;
    if (entry.running) {
      entry.pending = true;
      return;
    }
    entry.running = true;
    try {
      await syncAdminBoardNow(guild, entry.member, entry.config);
    } finally {
      entry.running = false;
      if (entry.pending) {
        entry.pending = false;
        entry.timer = setTimeout(flush, 300);
      }
    }
  };

  if (!entry.timer && !entry.running) {
    return flush();
  }
  entry.pending = true;
  return Promise.resolve();
}

async function syncAllStaffBoards(guild, config) {
  const members = await guild.members.fetch().catch((err) => {
    console.error('[STATS MEMBERS FETCH]', err);
    return null;
  });
  if (!members) return;
  for (const [, m] of members) {
    if (!m.user.bot && isStaff(m, config)) {
      await syncAdminBoardNow(guild, m, config).catch(() => {});
    }
  }
}

async function syncTopsBoardNow(guild, config) {
  const ch =
    guild.channels.cache.get(config.channels.topsChannel) ||
    (await guild.channels.fetch(config.channels.topsChannel).catch((err) => {
      console.error('[TOPS CHANNEL FETCH]', err);
      return null;
    }));
  if (!ch?.isTextBased()) {
    console.warn('[TOPS] Brak kanału lub nie jest tekstowy:', config.channels.topsChannel);
    return;
  }

  const members = guild.members.cache.size > 1 ? guild.members.cache : await guild.members.fetch().catch(() => null);
  const data = loadData();
  const list = [];

  if (members) {
    for (const [, m] of members) {
      if (m.user?.bot || !isStaff(m, config)) continue;
      const rec = ensureUser(data, m.id);
      recalc(rec, config);
      list.push({ id: m.id, points: rec.points, totalPercent: rec.totalPercent });
    }
  }

  list.sort((a, b) => b.points - a.points || b.totalPercent - a.totalPercent);
  const top3 = list.slice(0, 3);
  const target = config.scoring.dailyPercentTarget ?? 100;

  const top3Text = top3.length
    ? top3
        .map((item, i) => {
          const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉';
          const status = percentToEmoji(item.totalPercent, target);
          return `${medal} <@${item.id}> — **${item.points} pkt** (${item.totalPercent}% ${status})`;
        })
        .join('\n')
    : 'Brak danych w TOP 3';

  const embed = new EmbedBuilder()
    .setColor(0xf97316)
    .setTitle(`👑 ${config.brandName} — TOP 3 Administracji`)
    .setDescription(top3Text)
    .setFooter({ text: 'Punkty: reset niedziela 00:00 • Norma: reset codziennie 00:00' })
    .setTimestamp();

  const msgs = await ch.messages.fetch({ limit: 10 }).catch(() => null);
  const botMsg = msgs?.find((m) => m.author.id === guild.client.user.id);
  if (botMsg) await botMsg.edit({ embeds: [embed] }).catch((err) => console.error('[TOPS EDIT]', err));
  else await ch.send({ embeds: [embed] }).catch((err) => console.error('[TOPS SEND]', err));
}

function syncTopsBoard(guild, config) {
  if (!guild) return Promise.resolve();
  topsQueue.pendingGuild = guild;
  topsQueue.pendingConfig = config;

  const flush = async () => {
    topsQueue.timer = null;
    if (topsQueue.running) {
      topsQueue.pending = true;
      return;
    }
    topsQueue.running = true;
    try {
      await syncTopsBoardNow(topsQueue.pendingGuild, topsQueue.pendingConfig);
    } finally {
      topsQueue.running = false;
      if (topsQueue.pending) {
        topsQueue.pending = false;
        topsQueue.timer = setTimeout(flush, 500);
      }
    }
  };

  if (!topsQueue.timer && !topsQueue.running) {
    return flush();
  }
  topsQueue.pending = true;
  return Promise.resolve();
}

module.exports = {
  checkScheduledResets,
  recordTicketMessage,
  recordTicketClosed,
  syncAdminBoard,
  syncAllStaffBoards,
  syncTopsBoard
};
