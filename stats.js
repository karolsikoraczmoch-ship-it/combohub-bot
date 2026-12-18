const fs = require('fs');
const path = require('path');
const { ChannelType, PermissionsBitField, EmbedBuilder } = require('discord.js');

const STATS_FILE = path.join(__dirname, 'admin_stats.json');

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
  } catch {
    return { lastDailyResetKey: null, lastSundayPointsResetKey: null, users: {} };
  }
}

function saveData(data) {
  fs.writeFileSync(STATS_FILE, JSON.stringify(data, null, 2), 'utf8');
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
  return Boolean(member && config.roles.staffIds.some((id) => member.roles.cache.has(id)));
}

function buildDailyHistoryStrip(rec, config) {
  const target = config.scoring.dailyPercentTarget ?? 100;
  const keep = config.scoring.historyDaysToKeep ?? 7;
  const history = (rec.dayHistory || []).slice(-keep);
  if (!history.length) return 'Brak zakończonych dni';

  return history
    .map((entry) => `${entry.percent >= target ? '🟩' : '🟥'} \`${entry.date.slice(5)}\` **${entry.percent}%**`)
    .join(' • ');
}

function buildCurrentBlocks(pct, config) {
  const target = config.scoring.dailyPercentTarget ?? 100;
  if (pct >= target) return '🟩🟩🟩🟩🟩';
  const filled = Math.min(4, Math.floor((pct / target) * 5));
  return `${'🟥'.repeat(Math.max(1, filled))}${'⬜'.repeat(Math.max(0, 5 - Math.max(1, filled)))}`;
}

async function checkScheduledResets(guild, config) {
  const now = new Date();
  const p = getWarsawParts(now);
  const dayKey = `${p.year}-${p.month}-${p.day}`;
  const target = config.scoring.dailyPercentTarget ?? 100;
  const keep = config.scoring.historyDaysToKeep ?? 7;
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
      await syncAllStaffBoards(guild, config);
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

async function syncAdminBoard(guild, member, config) {
  const catId = config.channels.statsCategory;
  if (!guild || !member || !catId) return;

  const channels = await guild.channels.fetch();
  const marker = `combo-stats:${member.id}`;
  const matching = channels.filter((ch) => ch && ch.type === ChannelType.GuildText && ch.parentId === catId && ch.topic === marker);

  if (!isStaff(member, config)) {
    for (const [, ch] of matching) await ch.delete().catch(() => {});
    return;
  }

  let primary = null;
  for (const [, ch] of matching) {
    if (!primary) primary = ch;
    else await ch.delete().catch(() => {});
  }

  const safeName = `staty-${member.user.username}`.toLowerCase().replace(/[^a-z0-9-_]/g, '').slice(0, 90) || `staty-${member.id}`;
  if (!primary) {
    const overwrites = [
      { id: guild.id, deny: [PermissionsBitField.Flags.ViewChannel] },
      { id: member.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.ReadMessageHistory] }
    ];
    for (const rId of config.roles.moderationBypassIds) {
      overwrites.push({ id: rId, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.ReadMessageHistory] });
    }
    primary = await guild.channels.create({
      name: safeName,
      type: ChannelType.GuildText,
      parent: catId,
      topic: marker,
      permissionOverwrites: overwrites
    });
  }

  const data = loadData();
  const rec = ensureUser(data, member.id);
  recalc(rec, config);

  const target = config.scoring.dailyPercentTarget ?? 100;
  const passedToday = rec.totalPercent >= target;

  const embed = new EmbedBuilder()
    .setColor(passedToday ? 0x22c55e : 0xef4444)
    .setAuthor({ name: member.user.username, iconURL: member.user.displayAvatarURL({ extension: 'png', size: 256 }) })
    .setDescription(
      `${buildCurrentBlocks(rec.totalPercent, config)} **${passedToday ? 'ZALICZONE (100%+)' : 'NIEZALICZONE (<100%)'}**\n` +
        `**Wiadomości na ticketach:** ${rec.ticketMessages} (${rec.msgPercent}%)\n` +
        `**Zamknięte tickety:** ${rec.ticketsClosed} (${rec.ticketPercent}%)\n` +
        `**Dzisiejsze % (reset 00:00):** **${rec.totalPercent}%** / ${target}%\n` +
        `**Punkty (reset nd 00:00):** **${rec.points}**\n` +
        `**Historia dni:** ${buildDailyHistoryStrip(rec, config)}`
    )
    .setFooter({ text: `${config.brandName} • % reset codziennie 00:00 • pkt reset nd 00:00` });

  const msgs = await primary.messages.fetch({ limit: 5 }).catch(() => null);
  const botMsg = msgs?.find((m) => m.author.id === guild.client.user.id);
  if (botMsg) await botMsg.edit({ embeds: [embed] }).catch(() => {});
  else await primary.send({ embeds: [embed] }).catch(() => {});
}

async function syncAllStaffBoards(guild, config) {
  const members = await guild.members.fetch().catch(() => null);
  if (!members) return;
  for (const [, m] of members) {
    if (!m.user.bot) await syncAdminBoard(guild, m, config).catch(() => {});
  }
}

async function syncTopsBoard(guild, config) {
  const ch = guild.channels.cache.get(config.channels.topsChannel) || (await guild.channels.fetch(config.channels.topsChannel).catch(() => null));
  if (!ch?.isTextBased()) return;

  const members = await guild.members.fetch().catch(() => null);
  const data = loadData();
  const list = [];

  if (members) {
    for (const [, m] of members) {
      if (m.user.bot || !isStaff(m, config)) continue;
      const rec = ensureUser(data, m.id);
      recalc(rec, config);
      list.push({ id: m.id, points: rec.points, totalPercent: rec.totalPercent });
    }
  }

  list.sort((a, b) => b.points - a.points || b.totalPercent - a.totalPercent);
  const target = config.scoring.dailyPercentTarget ?? 100;
  const fmt = (arr) =>
    arr
      .map(
        (item, i) =>
          `${i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `**${i + 1}.**`} <@${item.id}> — **${item.points} pkt** (${item.totalPercent}% ${item.totalPercent >= target ? '🟩' : '🟥'})${i < 3 ? ' *oby tak dalej!*' : ''}`
      )
      .join('\n') || 'Brak';

  const worst = list.length > 1 ? list[list.length - 1] : null;
  const embed = new EmbedBuilder()
    .setColor(0x7c3aed)
    .setTitle(`${config.brandName} — Topki Administracji`)
    .addFields(
      { name: '👑 TOP 1 ADM', value: list[0] ? `<@${list[0].id}> — **${list[0].points} pkt** (${list[0].totalPercent}%)` : 'Brak', inline: false },
      { name: '🔥 TOP 5', value: fmt(list.slice(0, 5)), inline: false },
      { name: '📊 TOP 10', value: fmt(list.slice(0, 10)), inline: false },
      { name: '⚠️ Najgorszy wynik', value: worst ? `<@${worst.id}> — **${worst.points} pkt** — *weź się do roboty!*` : 'Brak', inline: false }
    )
    .setFooter({ text: 'Punkty: reset niedziela 00:00 • Procenty: test i reset codziennie 00:00' })
    .setTimestamp();

  const msgs = await ch.messages.fetch({ limit: 5 }).catch(() => null);
  const botMsg = msgs?.find((m) => m.author.id === guild.client.user.id);
  if (botMsg) await botMsg.edit({ embeds: [embed] }).catch(() => {});
  else await ch.send({ embeds: [embed] }).catch(() => {});
}

module.exports = {
  checkScheduledResets,
  recordTicketMessage,
  recordTicketClosed,
  syncAdminBoard,
  syncAllStaffBoards,
  syncTopsBoard
};