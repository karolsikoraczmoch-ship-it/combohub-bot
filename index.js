require('dotenv').config();
const http = require('http');
const fs = require('fs');
const path = require('path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const {
  Client,
  GatewayIntentBits,
  Partials,
  REST,
  Routes,
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChannelType,
  PermissionsBitField,
  AttachmentBuilder,
  MessageFlags
} = require('discord.js');
const config = require('./config');
const STATS = require('./stats');

const PORT = process.env.PORT || 3000;
http.createServer((_, res) => res.end(`${config.brandName} OK`)).listen(PORT);

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildModeration
  ],
  partials: [Partials.Channel, Partials.Message, Partials.GuildMember]
});

const ticketMeta = new Map();

async function sendGeneralLog(guild, title, description, color = 0x3b82f6, avatarUrl = null, footerText = null) {
  const ch =
    guild?.channels.cache.get(config.channels.generalLogs) ||
    (await guild?.channels.fetch(config.channels.generalLogs).catch(() => null));
  if (!ch?.isTextBased()) return;

  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle(title)
    .setDescription(description)
    .setFooter({ text: footerText || `${config.brandName} • Logi ogólne` })
    .setTimestamp();

  if (avatarUrl) embed.setThumbnail(avatarUrl);
  await ch.send({ embeds: [embed] }).catch((err) => console.error('[GENERAL LOG]', err));
}

async function sendTicketLog(guild, embed, files = []) {
  const ch =
    guild?.channels.cache.get(config.channels.ticketLogs) ||
    (await guild?.channels.fetch(config.channels.ticketLogs).catch(() => null));
  if (!ch?.isTextBased()) return;
  await ch.send({ embeds: [embed], files }).catch((err) => console.error('[TICKET LOG]', err));
}

async function fetchAllMessages(channel, maxMessages = 500) {
  const all = [];
  let lastId = null;

  while (all.length < maxMessages) {
    const batch = await channel.messages
      .fetch({ limit: 100, ...(lastId ? { before: lastId } : {}) })
      .catch(() => null);
    if (!batch || batch.size === 0) break;
    all.push(...batch.values());
    lastId = batch.last().id;
    if (batch.size < 100) break;
  }

  return all.reverse();
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildTicketTranscriptHtml(channel, meta, messages) {
  const rows = messages
    .map((m) => {
      const time = new Date(m.createdTimestamp).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw' });
      const avatar = m.author?.displayAvatarURL({ extension: 'png', size: 64 }) || '';
      const authorName = escapeHtml(m.author?.tag || m.author?.username || 'Nieznany');
      const content = escapeHtml(m.content || '').replace(/\n/g, '<br>');
      const attachments = m.attachments?.size
        ? [...m.attachments.values()]
            .map(
              (a) =>
                `<div><a href="${escapeHtml(a.url)}" target="_blank">📎 ${escapeHtml(a.name || 'załącznik')}</a></div>`
            )
            .join('')
        : '';
      const embedsNote = m.embeds?.length
        ? `<div class="embed-note">📋 Embed: ${escapeHtml(m.embeds[0].title || '(bez tytułu)')}</div>`
        : '';

      return `
        <div class="msg">
          <img class="avatar" src="${escapeHtml(avatar)}" alt="">
          <div class="body">
            <div class="header">
              <span class="author">${authorName}</span>
              <span class="time">${escapeHtml(time)}</span>
            </div>
            ${content ? `<div class="content">${content}</div>` : ''}
            ${embedsNote}
            ${attachments}
          </div>
        </div>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="pl">
<head>
  <meta charset="UTF-8">
  <title>Transkrypt — ${escapeHtml(channel.name)}</title>
  <style>
    body { background: #1e1f22; color: #dbdee1; font-family: Arial, sans-serif; margin: 0; padding: 24px; }
    .card { max-width: 960px; margin: 0 auto; background: #2b2d31; border-radius: 10px; padding: 20px; border: 1px solid #3f4147; }
    h1 { margin: 0 0 8px; color: #f97316; font-size: 22px; }
    .meta { color: #b5bac1; font-size: 13px; margin-bottom: 20px; padding-bottom: 12px; border-bottom: 1px solid #3f4147; }
    .msg { display: flex; gap: 12px; padding: 10px 0; border-bottom: 1px solid #383a40; }
    .msg:last-child { border-bottom: none; }
    .avatar { width: 40px; height: 40px; border-radius: 50%; object-fit: cover; flex-shrink: 0; }
    .header { display: flex; gap: 8px; align-items: baseline; margin-bottom: 4px; }
    .author { font-weight: bold; color: #ffffff; }
    .time { font-size: 11px; color: #949ba4; }
    .content { line-height: 1.45; word-break: break-word; }
    .embed-note { margin-top: 6px; padding: 6px 10px; background: #1e1f22; border-left: 3px solid #f97316; border-radius: 4px; font-size: 13px; color: #e2e8f0; }
    a { color: #60a5fa; text-decoration: none; }
    a:hover { text-decoration: underline; }
  </style>
</head>
<body>
  <div class="card">
    <h1>🎫 Transkrypt: #${escapeHtml(channel.name)}</h1>
    <div class="meta">
      Kategoria: <b>${escapeHtml(meta.categoryLabel || '-')}</b> •
      Otworzył(a): <b>${escapeHtml(meta.openerId || '-')}</b> •
      Przejął: <b>${escapeHtml(meta.claimedBy || '-')}</b> •
      Wiadomości: <b>${messages.length}</b>
    </div>
    ${rows || '<p>Brak wiadomości w tym tickecie.</p>'}
  </div>
</body>
</html>`;
}

function getBrandAttachments(embed) {
  const files = [];
  const logoPath = path.join(__dirname, config.logoFile);
  const bannerPath = path.join(__dirname, config.bannerFile);
  if (config.logoFile && fs.existsSync(logoPath)) {
    files.push(new AttachmentBuilder(logoPath, { name: config.logoFile }));
    embed?.setThumbnail(`attachment://${config.logoFile}`);
  }
  if (config.bannerFile && fs.existsSync(bannerPath)) {
    files.push(new AttachmentBuilder(bannerPath, { name: config.bannerFile }));
    embed?.setImage(`attachment://${config.bannerFile}`);
  }
  return files;
}

const blockedDomainsPattern = config.moderation.blockedDomains
  .map((d) => d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('|');
const linkDomainRegex = new RegExp(
  `(https?:\\/\\/|discord\\.gg\\/|discordapp\\.com\\/invite\\/|www\\.|(?:^|[\\s<([\]"'])[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.(?:${blockedDomainsPattern})(?=$|[\\s>)\\]"'.!?,;:/]))`,
  'i'
);
const badWordRegex = new RegExp(
  `(?<![a-z0-9ąćęłńóśźż])(?:${config.moderation.bannedWords.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`,
  'i'
);

const commands = [
  new SlashCommandBuilder()
    .setName('panel')
    .setDescription('Panele ComboHub.pl')
    .addSubcommand((s) => s.setName('tickety').setDescription('Panel ticketów (lista)'))
    .addSubcommand((s) => s.setName('weryfikacja').setDescription('Panel weryfikacji'))
    .addSubcommand((s) => s.setName('wyniki').setDescription('Embed wyników'))
    .setDefaultMemberPermissions(PermissionsBitField.Flags.Administrator),
  new SlashCommandBuilder()
    .setName('wyniki')
    .setDescription('Wyślij wynik rekrutacji i spinguj gracza')
    .addUserOption((o) => o.setName('gracz').setDescription('Gracz do spingowania').setRequired(true))
    .addStringOption((o) =>
      o
        .setName('status')
        .setDescription('Status rekrutacji')
        .setRequired(true)
        .addChoices(
          { name: '✅ Przyjęte (1. etap → 2. etap)', value: 'przyjete' },
          { name: '❌ Odrzucone', value: 'odrzucone' }
        )
    )
    .addStringOption((o) => o.setName('opis').setDescription('Dodatkowy opis (np. powód)').setRequired(false))
    .setDefaultMemberPermissions(PermissionsBitField.Flags.ManageMessages),
  new SlashCommandBuilder()
    .setName('weryfikacja')
    .setDescription('Ręcznie zweryfikuj gracza i nadaj rolę')
    .addUserOption((o) => o.setName('gracz').setDescription('Gracz do zweryfikowania').setRequired(true))
    .setDefaultMemberPermissions(PermissionsBitField.Flags.ManageRoles)
].map((c) => c.toJSON());

client.once('clientReady', async () => {
  const guildId = process.env.GUILD_ID || config.guildId;
  const clientId = process.env.CLIENT_ID || client.user.id;
  const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
  await rest
    .put(Routes.applicationGuildCommands(clientId, guildId), { body: commands })
    .catch((err) => console.error('[REST]', err));

  const guild = await client.guilds.fetch(guildId).catch(() => null);
  if (guild) {
    await guild.members.fetch().catch(() => null);
    await STATS.checkScheduledResets(guild, config);
    await STATS.syncTopsBoard(guild, config);
  }

  setInterval(async () => {
    const g = client.guilds.cache.get(guildId) || (await client.guilds.fetch(guildId).catch(() => null));
    if (!g) return;
    await STATS.checkScheduledResets(g, config);
    await STATS.syncTopsBoard(g, config);
  }, 30 * 1000);
});

client.on('guildMemberAdd', async (m) => {
  const ch =
    m.guild.channels.cache.get(config.channels.welcome) ||
    (await m.guild.channels.fetch(config.channels.welcome).catch(() => null));
  if (ch?.isTextBased()) {
    try {
      const canvas = createCanvas(960, 280);
      const ctx = canvas.getContext('2d');

      const grad = ctx.createLinearGradient(0, 0, 960, 280);
      grad.addColorStop(0, '#090d16');
      grad.addColorStop(0.6, '#1e1b4b');
      grad.addColorStop(1, '#7c2d12');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 960, 280);

      ctx.strokeStyle = 'rgba(249, 115, 22, 0.55)';
      ctx.lineWidth = 4;
      ctx.strokeRect(14, 14, 932, 252);

      const avatar = await loadImage(m.user.displayAvatarURL({ extension: 'png', size: 128 })).catch(() => null);
      if (avatar) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(145, 140, 82, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(avatar, 63, 58, 164, 164);
        ctx.restore();
      }

      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(145, 140, 82, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#fb923c';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText(config.brandName.toUpperCase(), 262, 82);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 42px sans-serif';
      ctx.fillText(`Witaj, ${m.user.username}!`, 262, 136);

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '24px sans-serif';
      ctx.fillText(`Jesteś #${m.guild.memberCount} członkiem serwera`, 262, 184);

      const embed = new EmbedBuilder()
        .setColor(0xf97316)
        .setTitle(`🎉 Nowy gracz na ${config.brandName}!`)
        .setDescription(
          `Cześć <@${m.id}>! Cieszymy się, że do nas dołączyłeś.\n\n` +
            `• Zweryfikuj się na <#${config.channels.verification}>\n` +
            `• Potrzebujesz pomocy? Sprawdź <#${config.channels.createTicket}>`
        )
        .setImage('attachment://welcome.png')
        .setFooter({ text: `${config.brandName} • Powitalnia` })
        .setTimestamp();

      await ch.send({
        content: `<@${m.id}>`,
        allowedMentions: { users: [m.id] },
        embeds: [embed],
        files: [new AttachmentBuilder(canvas.toBuffer('image/png'), { name: 'welcome.png' })]
      });
    } catch (err) {
      console.error('[WELCOME ERROR]', err);
    }
  }

  STATS.syncAdminBoard(m.guild, m, config).catch((e) => console.error('[STATS SYNC]', e));
  sendGeneralLog(
    m.guild,
    '📥 Wejście na serwer',
    `**Użytkownik:** <@${m.id}> (\`${m.user.tag}\`)\n**ID:** \`${m.id}\``,
    0x22c55e,
    m.user.displayAvatarURL({ extension: 'png', size: 256 })
  ).catch(() => {});
});

client.on('guildMemberRemove', (m) =>
  sendGeneralLog(
    m.guild,
    '📤 Wyjście z serwera',
    `**Użytkownik:** ${m.user?.tag || m.id} (<@${m.id}>)\n**ID:** \`${m.id}\``,
    0xef4444,
    m.user?.displayAvatarURL({ extension: 'png', size: 256 }) || null
  )
);

client.on('guildMemberUpdate', async (o, n) => {
  STATS.syncAdminBoard(n.guild, n, config).catch(() => {});
  const added = n.roles.cache.filter((r) => !o.roles.cache.has(r.id));
  const removed = o.roles.cache.filter((r) => !n.roles.cache.has(r.id));
  if (added.size || removed.size) {
    await sendGeneralLog(
      n.guild,
      '🔄 Zmiana ról',
      `**Gracz:** <@${n.id}> (\`${n.user.tag}\`)\n` +
        `**Dodano:** ${added.map((r) => `<@&${r.id}>`).join(', ') || 'brak'}\n` +
        `**Usunięto:** ${removed.map((r) => `<@&${r.id}>`).join(', ') || 'brak'}`,
      0xf59e0b,
      n.user.displayAvatarURL({ extension: 'png', size: 256 })
    );
  }
});

client.on('guildBanAdd', (b) =>
  sendGeneralLog(
    b.guild,
    '🔨 Ban',
    `**Użytkownik:** ${b.user.tag} (<@${b.user.id}>)\n**ID:** \`${b.user.id}\``,
    0xdc2626,
    b.user.displayAvatarURL({ extension: 'png', size: 256 })
  )
);

client.on('guildBanRemove', (b) =>
  sendGeneralLog(
    b.guild,
    '✅ Unban',
    `**Użytkownik:** ${b.user.tag} (<@${b.user.id}>)\n**ID:** \`${b.user.id}\``,
    0x16a34a,
    b.user.displayAvatarURL({ extension: 'png', size: 256 })
  )
);

client.on('channelCreate', (c) =>
  c.guild &&
  !c.topic?.startsWith('ticket:') &&
  !c.topic?.startsWith('combo-stats:') &&
  sendGeneralLog(c.guild, '📁 Utworzono kanał', `**Kanał:** <#${c.id}> (\`#${c.name}\`)`, 0x22c55e)
);

client.on('channelDelete', (c) =>
  c.guild &&
  !c.topic?.startsWith('ticket:') &&
  !c.topic?.startsWith('combo-stats:') &&
  sendGeneralLog(c.guild, '🗑️ Usunięto kanał', `**Nazwa:** \`#${c.name}\``, 0xef4444)
);

client.on('roleCreate', (r) =>
  sendGeneralLog(r.guild, '➕ Utworzono rolę', `**Rola:** <@&${r.id}> (\`${r.name}\`)`, 0x22c55e)
);

client.on('roleDelete', (r) =>
  sendGeneralLog(r.guild, '➖ Usunięto rolę', `**Nazwa:** \`${r.name}\``, 0xef4444)
);

client.on('messageDelete', (m) =>
  m.guild &&
  !m.author?.bot &&
  sendGeneralLog(
    m.guild,
    '🗑️ Usunięto wiadomość',
    `**Autor:** <@${m.author?.id}> (\`${m.author?.tag || m.author?.id}\`)\n**Kanał:** <#${m.channel.id}>\n**Treść:**\n${m.content?.slice(0, 600) || '(brak treści / załącznik)'}`,
    0x64748b,
    m.author?.displayAvatarURL({ extension: 'png', size: 256 }) || null
  )
);

client.on('messageUpdate', (o, n) =>
  n.guild &&
  !n.author?.bot &&
  o.content !== n.content &&
  sendGeneralLog(
    n.guild,
    '✏️ Edytowano wiadomość',
    `**Autor:** <@${n.author.id}> (\`${n.author.tag}\`)\n**Kanał:** <#${n.channel.id}>\n**Przed:** ${o.content?.slice(0, 300) || '(brak)'}\n**Po:** ${n.content?.slice(0, 300) || '(brak)'}`,
    0x38bdf8,
    n.author.displayAvatarURL({ extension: 'png', size: 256 })
  )
);

const ignoredStatsChannels = new Set(
  [
    config.channels.generalLogs,
    config.channels.ticketLogs,
    config.channels.topsChannel,
    config.channels.welcome
  ].filter(Boolean)
);

client.on('messageCreate', async (msg) => {
  if (!msg.guild || msg.author.bot) return;

  const isStatsChannel =
    msg.channel.parentId === config.channels.statsCategory ||
    msg.channel.topic?.startsWith('combo-stats:');

  if (
    !isStatsChannel &&
    !ignoredStatsChannels.has(msg.channel.id) &&
    msg.member &&
    config.roles.staffIds.some((id) => msg.member.roles.cache.has(id))
  ) {
    STATS.recordTicketMessage(msg.author.id, config);
    STATS.syncAdminBoard(msg.guild, msg.member, config).catch(() => {});
    STATS.syncTopsBoard(msg.guild, config).catch(() => {});
  }

  const m = msg.member;
  if (
    !m ||
    m.permissions.has(PermissionsBitField.Flags.Administrator) ||
    config.roles.moderationBypassIds.some((id) => m.roles.cache.has(id))
  ) {
    return;
  }

  const isLink = config.moderation.blockLinks && linkDomainRegex.test(msg.content);
  const isBad = badWordRegex.test(msg.content);
  if (!isLink && !isBad) return;

  await msg.delete().catch(() => {});
  const muteMinutes = isLink
    ? (config.moderation.linkMuteMinutes ?? 60)
    : (config.moderation.badWordMuteMinutes ?? 5);
  const reason = isLink && isBad ? 'Link/domena + wulgaryzm' : isLink ? 'Link/domena' : 'Wulgaryzm';
  const label = muteMinutes >= 60 ? `${muteMinutes / 60}h` : `${muteMinutes} min`;

  if (m.moderatable) await m.timeout(muteMinutes * 60 * 1000, reason).catch(() => {});
  const warn = await msg.channel
    .send({ content: `<@${m.id}> — ${reason}, mute **${label}**.`, allowedMentions: { users: [m.id] } })
    .catch(() => null);
  if (warn) setTimeout(() => warn.delete().catch(() => {}), config.moderation.warnDeleteMs);
  await sendGeneralLog(
    msg.guild,
    '🛡️ Auto-moderacja',
    `**Gracz:** <@${m.id}> (\`${msg.author.tag}\`)\n**Powód:** ${reason} (**${label}**)\n**Kanał:** <#${msg.channel.id}>`,
    0xef4444,
    msg.author.displayAvatarURL({ extension: 'png', size: 256 })
  );
});

client.on('interactionCreate', async (i) => {
  try {
    if (i.isChatInputCommand() && i.commandName === 'weryfikacja') {
      const targetUser = i.options.getUser('gracz', true);
      const member = await i.guild.members.fetch(targetUser.id).catch(() => null);
      if (!member) {
        return i.reply({ content: '❌ Nie znaleziono gracza na serwerze.', flags: MessageFlags.Ephemeral });
      }
      await member.roles.add(config.roles.player).catch((err) => console.error('[VERIFY CMD]', err));
      await sendGeneralLog(
        i.guild,
        '✅ Weryfikacja (ręczna)',
        `**Gracz:** <@${member.id}> → <@&${config.roles.player}>\n**Przez:** <@${i.user.id}>`,
        0x22c55e,
        targetUser.displayAvatarURL({ extension: 'png', size: 256 })
      );
      return i.reply({
        content: `✅ Zweryfikowano <@${member.id}> i nadano rolę <@&${config.roles.player}>.`,
        allowedMentions: { users: [member.id] },
        flags: MessageFlags.Ephemeral
      });
    }

    if (i.isChatInputCommand() && i.commandName === 'wyniki') {
      const targetUser = i.options.getUser('gracz', true);
      const status = i.options.getString('status', true);
      const desc = i.options.getString('opis');

      const isAccepted = status === 'przyjete';
      const statusLabel = isAccepted ? '✅ PRZYJĘTE' : '❌ ODRZUCONE';
      const color = isAccepted ? 0x22c55e : 0xef4444;
      const avatarUrl = targetUser.displayAvatarURL({ extension: 'png', size: 256 });

      const descriptionText = isAccepted
        ? `Gratulacje <@${targetUser.id}>! 🎉\n\n` +
          `Przeszedłeś **1. etap rekrutacji** i **dostałeś się do 2. etapu**!\n` +
          `Otwórz teraz **ticket o rekrutację** na <#${config.channels.createTicket}>, abyśmy mogli przejść do dalszych kroków.` +
          (desc ? `\n\n**Dodatkowe informacje:**\n${desc}` : '')
        : `Niestety <@${targetUser.id}>, Twoje podanie zostało **odrzucone**.\n\n` +
          `Nie poddawaj się — możesz spróbować ponownie w kolejnej rekrutacji!` +
          (desc ? `\n\n**Powód / opis:**\n${desc}` : '');

      const files = [];
      const bannerPath = path.join(__dirname, config.bannerFile);
      const hasBanner = Boolean(config.bannerFile && fs.existsSync(bannerPath));

      const embed = new EmbedBuilder()
        .setColor(color)
        .setTitle(`🏆 ${config.brandName} — Wyniki Rekrutacji (${statusLabel})`)
        .setThumbnail(avatarUrl)
        .setDescription(descriptionText)
        .setFooter({ text: `${config.brandName} • System rekrutacji` })
        .setTimestamp();

      if (hasBanner) {
        files.push(new AttachmentBuilder(bannerPath, { name: config.bannerFile }));
        embed.setImage(`attachment://${config.bannerFile}`);
      }

      const resultsChannel = i.guild.channels.cache.get(config.channels.results) || i.channel;

      await resultsChannel.send({
        content: `<@${targetUser.id}>`,
        allowedMentions: { users: [targetUser.id] },
        embeds: [embed],
        files
      });

      const logCh =
        i.guild.channels.cache.get(config.channels.generalLogs) ||
        (await i.guild.channels.fetch(config.channels.generalLogs).catch(() => null));
      if (logCh?.isTextBased()) {
        const logEmbed = new EmbedBuilder()
          .setColor(color)
          .setTitle(`📋 Log: Wynik Rekrutacji (${statusLabel})`)
          .setThumbnail(avatarUrl)
          .addFields(
            { name: 'Gracz', value: `<@${targetUser.id}> (\`${targetUser.tag}\`)`, inline: true },
            { name: 'Wystawił', value: `<@${i.user.id}> (\`${i.user.tag}\`)`, inline: true },
            { name: 'Status', value: `**${statusLabel}**`, inline: true },
            {
              name: 'Szczegóły',
              value: isAccepted
                ? 'Gracz przeszedł 1. etap rekrutacji i dostał się do 2. etapu (poproszony o ticket).'
                : 'Podanie zostało odrzucone.',
              inline: false
            }
          )
          .setFooter({ text: `${config.brandName} • ID gracza: ${targetUser.id}` })
          .setTimestamp();

        if (desc) {
          logEmbed.addFields({ name: 'Opis / Powód', value: desc.slice(0, 1024), inline: false });
        }

        await logCh.send({ embeds: [logEmbed] }).catch(() => {});
      }

      return i.reply({
        content: `✅ Wysłano wynik (${statusLabel}) dla <@${targetUser.id}> na <#${resultsChannel.id}>.`,
        flags: MessageFlags.Ephemeral
      });
    }

    if (i.isChatInputCommand() && i.commandName === 'panel') {
      const sub = i.options.getSubcommand();

      if (sub === 'weryfikacja') {
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId('verify_open_captcha')
            .setLabel('✅ Zweryfikuj się')
            .setStyle(ButtonStyle.Success)
        );
        const embed = new EmbedBuilder()
          .setColor(0x22c55e)
          .setTitle(`🛡️ ${config.brandName} — Weryfikacja`)
          .setDescription(
            'Kliknij przycisk poniżej i rozwiąż proste zadanie matematyczne (**4 + 4**), aby otrzymać dostęp do serwera.'
          )
          .setFooter({ text: `${config.brandName} • System weryfikacji` });

        const files = getBrandAttachments(embed);
        await i.channel.send({ embeds: [embed], components: [row], files });
        return i.reply({ content: 'Wysłano.', flags: MessageFlags.Ephemeral });
      }

      if (sub === 'wyniki') {
        const embed = new EmbedBuilder()
          .setColor(0x7c3aed)
          .setTitle(`🏆 ${config.brandName} — Wyniki`)
          .setDescription(
            'Tutaj publikowane są wyniki rekrutacji, meczów i eventów. Aby spingować gracza, użyj `/wyniki`.'
          );
        const files = getBrandAttachments(embed);
        await i.channel.send({ embeds: [embed], files });
        return i.reply({ content: 'Wysłano.', flags: MessageFlags.Ephemeral });
      }

      if (sub === 'tickety') {
        const ticketIcons = {
          'niesluszny-ban': { emoji: '🔨', desc: 'Odwołanie od bana lub niesłusznej kary' },
          'zglos-gracza': { emoji: '🚨', desc: 'Zgłoś cheatera lub łamanie regulaminu' },
          backup: { emoji: '💾', desc: 'Prośba o przywrócenie itemów / backup' },
          haslo: { emoji: '🔐', desc: 'Problem z logowaniem, hasłem lub kontem' },
          platnosc: { emoji: '💳', desc: 'Brak zakupu ze sklepu lub problem z płatnością' },
          'pytanie-blad': { emoji: '❓', desc: 'Pytanie do administracji lub zgłoszenie błędu' },
          inne: { emoji: '📩', desc: 'Pozostałe sprawy niezwiązane z powyższymi' }
        };

        const listText = config.ticketCategories
          .map((c) => {
            const meta = ticketIcons[c.id] || { emoji: '🎫', desc: 'Zgłoszenie do administracji' };
            return `${meta.emoji} **${c.label.replace(/^.*?\|\s*/, '')}**\n┗ *${meta.desc}*`;
          })
          .join('\n\n');

        const select = new StringSelectMenuBuilder()
          .setCustomId('ticket_select_category')
          .setPlaceholder('👇 Wybierz kategorię zgłoszenia...')
          .addOptions(
            config.ticketCategories.map((c) => {
              const meta = ticketIcons[c.id] || { emoji: '🎫', desc: 'Otwórz ticket' };
              return {
                label: c.label.replace(/^.*?\|\s*/, '').slice(0, 100),
                description: meta.desc.slice(0, 100),
                value: c.id,
                emoji: meta.emoji
              };
            })
          );

        const embed = new EmbedBuilder()
          .setColor(0xf97316)
          .setTitle(`🎫 ${config.brandName} — Centrum Pomocy`)
          .setDescription(
            `Potrzebujesz pomocy? Wybierz odpowiednią kategorię z **listy poniżej**, a nasz zespół zajmie się Twoją sprawą tak szybko, jak to możliwe.\n\n` +
              `${listText}\n\n` +
              `> ⚠️ **Uwaga:** Nie pinguj administracji bez powodu i nie otwieraj kilku ticketów naraz.`
          )
          .setFooter({ text: `${config.brandName} • System Ticketów` })
          .setTimestamp();

        const files = getBrandAttachments(embed);
        await i.channel.send({
          embeds: [embed],
          components: [new ActionRowBuilder().addComponents(select)],
          files
        });
        return i.reply({ content: '✅ Wysłano nowy panel ticketów.', flags: MessageFlags.Ephemeral });
      }
    }

    if (i.isStringSelectMenu() && i.customId === 'ticket_select_category') {
      const cat = config.ticketCategories.find((c) => c.id === i.values[0]);
      if (!cat) return;
      const modal = new ModalBuilder().setCustomId(`ticket_submit_${cat.id}`).setTitle(cat.label.slice(0, 45));
      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('nick')
            .setLabel('Nick w Minecraft')
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
        )
      );
      if (cat.fields.includes('dowod'))
        modal.addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId('dowod')
              .setLabel('Dowód na cheaty?')
              .setStyle(TextInputStyle.Short)
              .setRequired(true)
          )
        );
      if (cat.fields.includes('klip'))
        modal.addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId('klip')
              .setLabel('Masz klipa?')
              .setStyle(TextInputStyle.Short)
              .setRequired(true)
          )
        );
      if (cat.fields.includes('premium'))
        modal.addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId('premium')
              .setLabel('Minecraft Premium?')
              .setStyle(TextInputStyle.Short)
              .setRequired(true)
          )
        );
      if (cat.fields.includes('sytuacja'))
        modal.addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId('sytuacja')
              .setLabel('Opisz sytuację')
              .setStyle(TextInputStyle.Paragraph)
              .setRequired(true)
          )
        );
      return i.showModal(modal);
    }

    if (i.isButton()) {
      if (i.customId === 'verify_open_captcha') {
        const modal = new ModalBuilder().setCustomId('verify_captcha_submit').setTitle('Weryfikacja — matematyka');
        modal.addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId('answer')
              .setLabel('Ile to jest 4 + 4?')
              .setPlaceholder('Wpisz wynik...')
              .setStyle(TextInputStyle.Short)
              .setRequired(true)
          )
        );
        return i.showModal(modal);
      }

      if (i.customId === 'ticket_claim') {
        const meta = ticketMeta.get(i.channel.id) || {};
        const topicClaimMatch = i.channel.topic?.match(/claimed:(\d+)/);
        const alreadyClaimedBy = meta.claimedBy || (topicClaimMatch ? topicClaimMatch[1] : null);

        if (alreadyClaimedBy) {
          return i.reply({
            content: `❌ Ten ticket został już przejęty przez <@${alreadyClaimedBy}>!`,
            flags: MessageFlags.Ephemeral
          });
        }

        meta.claimedBy = i.user.id;
        ticketMeta.set(i.channel.id, meta);

        const baseTopic = (i.channel.topic || '').replace(/\s*\|\s*claimed:\d+/g, '');
        await i.channel.setTopic(`${baseTopic} | claimed:${i.user.id}`).catch(() => {});

        await i.channel.permissionOverwrites.edit(config.roles.ticketAccess, { ViewChannel: false }).catch(() => {});
        await i.channel.permissionOverwrites
          .edit(i.user.id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true })
          .catch(() => {});

        const updatedRow = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId('ticket_claim')
            .setLabel('Przejęty')
            .setEmoji('✅')
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(true),
          new ButtonBuilder()
            .setCustomId('ticket_close')
            .setLabel('Zamknij ticket')
            .setEmoji('🔒')
            .setStyle(ButtonStyle.Danger)
        );
        await i.message.edit({ components: [updatedRow] }).catch(() => {});

        return i.reply({
          content: `✅ Ticket przejął: <@${i.user.id}>`,
          allowedMentions: { users: [i.user.id] }
        });
      }

      if (i.customId === 'ticket_close') {
        const meta = ticketMeta.get(i.channel.id) || {};
        const topicClaimMatch = i.channel.topic?.match(/claimed:(\d+)/);
        const claimedBy = meta.claimedBy || (topicClaimMatch ? topicClaimMatch[1] : null);

        if (claimedBy && claimedBy !== i.user.id) {
          return i.reply({
            content: `❌ Ten ticket może zamknąć tylko osoba, która go przejęła (<@${claimedBy}>)!`,
            flags: MessageFlags.Ephemeral
          });
        }

        if (meta.closing) {
          return i.reply({
            content: '⏳ Ten ticket jest już w trakcie zamykania!',
            flags: MessageFlags.Ephemeral
          });
        }

        meta.closing = true;
        ticketMeta.set(i.channel.id, meta);

        const disabledRow = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId('ticket_claim')
            .setLabel(claimedBy ? 'Przejęty' : 'Przejmij ticket')
            .setEmoji(claimedBy ? '✅' : '✋')
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(true),
          new ButtonBuilder()
            .setCustomId('ticket_close')
            .setLabel('Zamykanie...')
            .setEmoji('🔒')
            .setStyle(ButtonStyle.Danger)
            .setDisabled(true)
        );
        await i.message.edit({ components: [disabledRow] }).catch(() => {});

        STATS.recordTicketClosed(i.user.id, config);

        const openerId = meta.openerId || i.channel.topic?.match(/ticket:(\d+)/)?.[1] || null;
        const openerUser = openerId ? await i.client.users.fetch(openerId).catch(() => null) : null;
        const messages = await fetchAllMessages(i.channel, 500);
        const transcriptHtml = buildTicketTranscriptHtml(
          i.channel,
          { ...meta, openerId, claimedBy },
          messages
        );
        const transcriptFile = new AttachmentBuilder(Buffer.from(transcriptHtml, 'utf8'), {
          name: `transkrypt-${i.channel.name}.html`
        });

        const logEmbed = new EmbedBuilder()
          .setColor(0xef4444)
          .setTitle('🔒 Zamknięto ticket — zapis rozmowy')
          .setThumbnail(
            openerUser?.displayAvatarURL({ extension: 'png', size: 256 }) ||
              i.user.displayAvatarURL({ extension: 'png', size: 256 })
          )
          .addFields(
            { name: 'Kanał', value: `\`#${i.channel.name}\``, inline: true },
            { name: 'Kategoria', value: meta.categoryLabel || '-', inline: true },
            { name: 'Wiadomości', value: `${messages.length}`, inline: true },
            { name: 'Otworzył(a)', value: openerId ? `<@${openerId}>` : '-', inline: true },
            { name: 'Przejął', value: claimedBy ? `<@${claimedBy}>` : '-', inline: true },
            { name: 'Zamknął', value: `<@${i.user.id}>`, inline: true }
          )
          .setDescription(
            '📎 Pełny zapis rozmowy znajdziesz w załączonym pliku **`.html`** powyżej — kliknij, aby pobrać i otworzyć w przeglądarce.'
          )
          .setFooter({ text: `${config.brandName} • System Ticketów` })
          .setTimestamp();

        await sendTicketLog(i.guild, logEmbed, [transcriptFile]);

        await i.reply({ content: 'Usuwanie za **5 sekund**...' });
        setTimeout(async () => {
          ticketMeta.delete(i.channel.id);
          await i.channel.delete().catch(() => {});
          const member = i.member || (await i.guild.members.fetch(i.user.id).catch(() => null));
          if (member) await STATS.syncAdminBoard(i.guild, member, config).catch(() => {});
          await STATS.syncTopsBoard(i.guild, config).catch(() => {});
        }, config.ticketCloseDelayMs);
      }
    }

    if (i.isModalSubmit() && i.customId === 'verify_captcha_submit') {
      const answer = i.fields.getTextInputValue('answer').trim();
      if (answer !== '8') {
        return i.reply({
          content: '❌ Zła odpowiedź! Spróbuj ponownie (**4 + 4**).',
          flags: MessageFlags.Ephemeral
        });
      }
      const member = i.member || (await i.guild.members.fetch(i.user.id).catch(() => null));
      if (!member) {
        return i.reply({
          content: '❌ Nie udało się pobrać Twojego konta na serwerze.',
          flags: MessageFlags.Ephemeral
        });
      }
      await member.roles.add(config.roles.player).catch((err) => console.error('[VERIFY SUBMIT]', err));
      await sendGeneralLog(
        i.guild,
        '✅ Weryfikacja',
        `**Gracz:** <@${i.user.id}> → <@&${config.roles.player}>`,
        0x22c55e,
        i.user.displayAvatarURL({ extension: 'png', size: 256 })
      );
      return i.reply({ content: '✅ Zweryfikowano! Nadano rolę gracza.', flags: MessageFlags.Ephemeral });
    }

    if (i.isModalSubmit() && i.customId.startsWith('ticket_submit_')) {
      const cat = config.ticketCategories.find((c) => c.id === i.customId.replace('ticket_submit_', ''));
      if (!cat) return;
      const nick = i.fields.getTextInputValue('nick');
      const fieldLabels = {
        dowod: '🎥 Dowód',
        klip: '🎬 Klip',
        premium: '💎 Konto Premium',
        sytuacja: '📝 Opis sytuacji'
      };

      const extraFields = ['dowod', 'klip', 'premium', 'sytuacja']
        .filter((f) => cat.fields.includes(f))
        .map((f) => ({
          name: fieldLabels[f] || f,
          value: i.fields.getTextInputValue(f).slice(0, 1024),
          inline: f !== 'sytuacja'
        }));

      const ticketStarRoles = i.guild.roles.cache.filter((r) => r.name.toLowerCase().startsWith('ticket'));
      const overwrites = [
        { id: i.guild.id, deny: [PermissionsBitField.Flags.ViewChannel] },
        {
          id: i.user.id,
          allow: [
            PermissionsBitField.Flags.ViewChannel,
            PermissionsBitField.Flags.SendMessages,
            PermissionsBitField.Flags.ReadMessageHistory
          ]
        },
        {
          id: config.roles.ticketAccess,
          allow: [
            PermissionsBitField.Flags.ViewChannel,
            PermissionsBitField.Flags.SendMessages,
            PermissionsBitField.Flags.ReadMessageHistory
          ]
        }
      ];
      for (const [, r] of ticketStarRoles) {
        overwrites.push({
          id: r.id,
          allow: [
            PermissionsBitField.Flags.ViewChannel,
            PermissionsBitField.Flags.SendMessages,
            PermissionsBitField.Flags.ReadMessageHistory
          ]
        });
      }

      const ch = await i.guild.channels
        .create({
          name: `ticket-${cat.id}-${i.user.username}`
            .toLowerCase()
            .replace(/[^a-z0-9-]/g, '')
            .slice(0, 90),
          type: ChannelType.GuildText,
          parent: cat.categoryId,
          topic: `ticket:${i.user.id}`,
          permissionOverwrites: overwrites
        })
        .catch((err) => {
          console.error('[TICKET CREATE]', err);
          return null;
        });

      if (!ch) {
        return i.reply({
          content: '❌ Nie udało się utworzyć ticketu (sprawdź uprawnienia bota i ID kategorii).',
          flags: MessageFlags.Ephemeral
        });
      }

      ticketMeta.set(ch.id, { openerId: i.user.id, categoryLabel: cat.label, claimedBy: null, closing: false });

      const staffPingRoleId = '1583136977937764422';

      const ticketEmbed = new EmbedBuilder()
        .setColor(0xf97316)
        .setAuthor({
          name: `${i.user.username} otworzył(a) ticket`,
          iconURL: i.user.displayAvatarURL({ extension: 'png', size: 128 })
        })
        .setTitle(`🎫 ${cat.label}`)
        .setThumbnail(i.user.displayAvatarURL({ extension: 'png', size: 256 }))
        .setDescription(`Witaj <@${i.user.id}>! Administracja została powiadomiona i wkrótce Ci pomoże.`)
        .addFields(
          { name: '👤 Gracz', value: `<@${i.user.id}>`, inline: true },
          { name: '🎮 Nick w grze', value: `\`${nick}\``, inline: true },
          ...extraFields
        )
        .setFooter({ text: `${config.brandName} • ID gracza: ${i.user.id}` })
        .setTimestamp();

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('ticket_claim')
          .setLabel('Przejmij ticket')
          .setEmoji('✋')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId('ticket_close')
          .setLabel('Zamknij ticket')
          .setEmoji('🔒')
          .setStyle(ButtonStyle.Danger)
      );

      await ch.send({
        content: `<@${i.user.id}> <@&${staffPingRoleId}>`,
        allowedMentions: { users: [i.user.id], roles: [staffPingRoleId] },
        embeds: [ticketEmbed],
        components: [row]
      });

      return i.reply({ content: `✅ Twój ticket został utworzony: <#${ch.id}>`, flags: MessageFlags.Ephemeral });
    }
  } catch (err) {
    console.error('[INTERACTION]', err);
  }
});

client.login(process.env.DISCORD_TOKEN);
