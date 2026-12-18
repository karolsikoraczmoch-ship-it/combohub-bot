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
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChannelType,
  PermissionsBitField,
  AttachmentBuilder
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

async function sendGeneralLog(guild, title, description, color = 0x3b82f6) {
  const ch = guild?.channels.cache.get(config.channels.generalLogs) || (await guild?.channels.fetch(config.channels.generalLogs).catch(() => null));
  if (!ch?.isTextBased()) return;
  await ch.send({ embeds: [new EmbedBuilder().setColor(color).setTitle(title).setDescription(description).setTimestamp()] }).catch(() => {});
}

async function sendTicketLog(guild, embed) {
  const ch = guild?.channels.cache.get(config.channels.ticketLogs) || (await guild?.channels.fetch(config.channels.ticketLogs).catch(() => null));
  if (!ch?.isTextBased()) return;
  await ch.send({ embeds: [embed] }).catch(() => {});
}

const blockedDomainsPattern = config.moderation.blockedDomains.map((d) => d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
const linkDomainRegex = new RegExp(
  `(https?:\\/\\/|discord\\.gg\\/|discordapp\\.com\\/invite\\/|www\\.|(?:^|[\\s<([\]"'])[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.(?:${blockedDomainsPattern})(?=$|[\\s>)\\]"'.!?,;:/]))`,
  'i'
);
const badWordRegex = new RegExp(`(?<![a-z0-9ąćęłńóśźż])(?:${config.moderation.bannedWords.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'i');

const commands = [
  new SlashCommandBuilder()
    .setName('panel')
    .setDescription('Panele ComboHub.pl')
    .addSubcommand((s) => s.setName('tickety').setDescription('Panel ticketów'))
    .addSubcommand((s) => s.setName('weryfikacja').setDescription('Panel weryfikacji'))
    .addSubcommand((s) => s.setName('wyniki').setDescription('Embed wyników'))
    .setDefaultMemberPermissions(PermissionsBitField.Flags.Administrator)
].map((c) => c.toJSON());

client.once('ready', async () => {
  const guildId = process.env.GUILD_ID || config.guildId;
  const clientId = process.env.CLIENT_ID || client.user.id;
  const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
  await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body: commands }).catch(console.error);

  const guild = await client.guilds.fetch(guildId).catch(() => null);
  if (guild) {
    await STATS.checkScheduledResets(guild, config);
    await STATS.syncAllStaffBoards(guild, config);
    await STATS.syncTopsBoard(guild, config);
  }

  setInterval(async () => {
    const g = client.guilds.cache.get(guildId) || (await client.guilds.fetch(guildId).catch(() => null));
    if (!g) return;
    await STATS.checkScheduledResets(g, config);
    await STATS.syncTopsBoard(g, config);
  }, 120 * 1000);
});

client.on('guildMemberAdd', async (m) => {
  await STATS.syncAdminBoard(m.guild, m, config).catch(() => {});
  const ch = m.guild.channels.cache.get(config.channels.welcome) || (await m.guild.channels.fetch(config.channels.welcome).catch(() => null));
  if (ch?.isTextBased()) {
    const canvas = createCanvas(900, 260);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 900, 260);
    const avatar = await loadImage(m.user.displayAvatarURL({ extension: 'png', size: 256 }));
    ctx.save();
    ctx.beginPath();
    ctx.arc(130, 130, 78, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(avatar, 52, 52, 156, 156);
    ctx.restore();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 36px sans-serif';
    ctx.fillText(`Witaj na ${config.brandName}!`, 245, 115);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '26px sans-serif';
    ctx.fillText(`${m.user.username} • #${m.guild.memberCount}`, 245, 165);
    await ch.send({ content: `Cześć <@${m.id}>! Zweryfikuj się na <#${config.channels.verification}>.`, files: [new AttachmentBuilder(canvas.toBuffer('image/png'), { name: 'welcome.png' })] });
  }
  await sendGeneralLog(m.guild, 'Wejście', `<@${m.id}> (${m.user.tag})`, 0x22c55e);
});

client.on('guildMemberRemove', (m) => sendGeneralLog(m.guild, 'Wyjście', `${m.user?.tag || m.id}`, 0xef4444));
client.on('guildMemberUpdate', async (o, n) => {
  await STATS.syncAdminBoard(n.guild, n, config).catch(() => {});
  const added = n.roles.cache.filter((r) => !o.roles.cache.has(r.id));
  const removed = o.roles.cache.filter((r) => !n.roles.cache.has(r.id));
  if (added.size || removed.size) {
    await sendGeneralLog(n.guild, 'Zmiana ról', `<@${n.id}>\n+ ${added.map((r) => `<@&${r.id}>`).join(', ') || 'brak'}\n- ${removed.map((r) => `<@&${r.id}>`).join(', ') || 'brak'}`, 0xf59e0b);
  }
});
client.on('guildBanAdd', (b) => sendGeneralLog(b.guild, 'Ban', `${b.user.tag} (${b.user.id})`, 0xdc2626));
client.on('guildBanRemove', (b) => sendGeneralLog(b.guild, 'Unban', `${b.user.tag} (${b.user.id})`, 0x16a34a));
client.on('channelCreate', (c) => c.guild && !c.topic?.startsWith('ticket:') && !c.topic?.startsWith('combo-stats:') && sendGeneralLog(c.guild, 'Utworzono kanał', `<#${c.id}>`, 0x22c55e));
client.on('channelDelete', (c) => c.guild && !c.topic?.startsWith('ticket:') && !c.topic?.startsWith('combo-stats:') && sendGeneralLog(c.guild, 'Usunięto kanał', `#${c.name}`, 0xef4444));
client.on('roleCreate', (r) => sendGeneralLog(r.guild, 'Utworzono rolę', `<@&${r.id}>`, 0x22c55e));
client.on('roleDelete', (r) => sendGeneralLog(r.guild, 'Usunięto rolę', r.name, 0xef4444));
client.on('messageDelete', (m) => m.guild && !m.author?.bot && sendGeneralLog(m.guild, 'Usunięto wiadomość', `<@${m.author?.id}> na <#${m.channel.id}>: ${m.content?.slice(0, 400) || '(brak)'}`, 0x64748b));
client.on('messageUpdate', (o, n) => n.guild && !n.author?.bot && o.content !== n.content && sendGeneralLog(n.guild, 'Edytowano wiadomość', `<@${n.author.id}> na <#${n.channel.id}>\nPrzed: ${o.content?.slice(0, 200)}\nPo: ${n.content?.slice(0, 200)}`, 0x38bdf8));

client.on('messageCreate', async (msg) => {
  if (!msg.guild || msg.author.bot) return;

  if (msg.channel.topic?.startsWith('ticket:') && msg.member && config.roles.staffIds.some((id) => msg.member.roles.cache.has(id))) {
    STATS.recordTicketMessage(msg.author.id, config);
    await STATS.syncAdminBoard(msg.guild, msg.member, config).catch(() => {});
    await STATS.syncTopsBoard(msg.guild, config).catch(() => {});
  }

  const m = msg.member;
  if (!m || m.permissions.has(PermissionsBitField.Flags.Administrator) || config.roles.moderationBypassIds.some((id) => m.roles.cache.has(id))) return;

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
  const warn = await msg.channel.send(`<@${m.id}> — ${reason}, mute **${label}**.`).catch(() => null);
  if (warn) setTimeout(() => warn.delete().catch(() => {}), config.moderation.warnDeleteMs);
  await sendGeneralLog(msg.guild, 'Auto-moderacja', `<@${m.id}> — ${reason} (**${label}**) na <#${msg.channel.id}>`, 0xef4444);
});

client.on('interactionCreate', async (i) => {
  if (i.isChatInputCommand() && i.commandName === 'panel') {
    const sub = i.options.getSubcommand();
    if (sub === 'weryfikacja') {
      const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('verify_player').setLabel('Zweryfikuj się').setStyle(ButtonStyle.Success));
      await i.channel.send({ embeds: [new EmbedBuilder().setColor(0x22c55e).setTitle(`${config.brandName} — Weryfikacja`)], components: [row] });
      return i.reply({ content: 'Wysłano.', ephemeral: true });
    }
    if (sub === 'wyniki') {
      const files = [];
      const embed = new EmbedBuilder().setColor(0x7c3aed).setTitle(`${config.brandName} — Wyniki`);
      if (fs.existsSync(path.join(__dirname, config.logoFile))) { files.push(new AttachmentBuilder(path.join(__dirname, config.logoFile), { name: config.logoFile })); embed.setThumbnail(`attachment://${config.logoFile}`); }
      if (fs.existsSync(path.join(__dirname, config.bannerFile))) { files.push(new AttachmentBuilder(path.join(__dirname, config.bannerFile), { name: config.bannerFile })); embed.setImage(`attachment://${config.bannerFile}`); }
      await i.channel.send({ embeds: [embed], files });
      return i.reply({ content: 'Wysłano.', ephemeral: true });
    }
    if (sub === 'tickety') {
      const row1 = new ActionRowBuilder();
      const row2 = new ActionRowBuilder();
      config.ticketCategories.slice(0, 4).forEach((c) => row1.addComponents(new ButtonBuilder().setCustomId(`ticket_modal_${c.id}`).setLabel(c.label).setStyle(ButtonStyle.Secondary)));
      config.ticketCategories.slice(4, 7).forEach((c) => row2.addComponents(new ButtonBuilder().setCustomId(`ticket_modal_${c.id}`).setLabel(c.label).setStyle(ButtonStyle.Secondary)));
      await i.channel.send({ embeds: [new EmbedBuilder().setColor(0x5865f2).setTitle(`${config.brandName} — Tickety`)], components: [row1, row2] });
      return i.reply({ content: 'Wysłano.', ephemeral: true });
    }
  }

  if (i.isButton()) {
    if (i.customId === 'verify_player') {
      await i.member.roles.add(config.roles.player).catch(() => {});
      await sendGeneralLog(i.guild, 'Weryfikacja', `<@${i.user.id}> → <@&${config.roles.player}>`, 0x22c55e);
      return i.reply({ content: 'Zweryfikowano.', ephemeral: true });
    }
    if (i.customId.startsWith('ticket_modal_')) {
      const cat = config.ticketCategories.find((c) => c.id === i.customId.replace('ticket_modal_', ''));
      if (!cat) return;
      const modal = new ModalBuilder().setCustomId(`ticket_submit_${cat.id}`).setTitle(cat.label.slice(0, 45));
      modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('nick').setLabel('Nick w Minecraft').setStyle(TextInputStyle.Short).setRequired(true)));
      if (cat.fields.includes('dowod')) modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('dowod').setLabel('Dowód na cheaty?').setStyle(TextInputStyle.Short).setRequired(true)));
      if (cat.fields.includes('klip')) modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('klip').setLabel('Masz klipa?').setStyle(TextInputStyle.Short).setRequired(true)));
      if (cat.fields.includes('premium')) modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('premium').setLabel('Minecraft Premium?').setStyle(TextInputStyle.Short).setRequired(true)));
      if (cat.fields.includes('sytuacja')) modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('sytuacja').setLabel('Opisz sytuację').setStyle(TextInputStyle.Paragraph).setRequired(true)));
      return i.showModal(modal);
    }
    if (i.customId === 'ticket_claim') {
      const meta = ticketMeta.get(i.channel.id);
      if (meta) meta.claimedBy = i.user.id;
      await i.channel.permissionOverwrites.edit(config.roles.ticketAccess, { ViewChannel: false }).catch(() => {});
      await i.channel.permissionOverwrites.edit(i.user.id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true }).catch(() => {});
      await i.reply({ content: `Przejął: <@${i.user.id}>` });
    }
    if (i.customId === 'ticket_close') {
      const meta = ticketMeta.get(i.channel.id) || {};
      STATS.recordTicketClosed(i.user.id, config);
      await sendTicketLog(i.guild, new EmbedBuilder().setColor(0xef4444).setTitle('Zamknięto ticket').addFields({ name: 'Kanał', value: i.channel.name }, { name: 'Zamknął', value: `<@${i.user.id}>` }, { name: 'Kategoria', value: meta.categoryLabel || '-' }).setTimestamp());
      await i.reply({ content: 'Usuwanie za **5 sekund**...' });
      setTimeout(async () => {
        ticketMeta.delete(i.channel.id);
        await i.channel.delete().catch(() => {});
        await STATS.syncAdminBoard(i.guild, i.member, config).catch(() => {});
        await STATS.syncTopsBoard(i.guild, config).catch(() => {});
      }, config.ticketCloseDelayMs);
    }
  }

  if (i.isModalSubmit() && i.customId.startsWith('ticket_submit_')) {
    const cat = config.ticketCategories.find((c) => c.id === i.customId.replace('ticket_submit_', ''));
    if (!cat) return;
    const nick = i.fields.getTextInputValue('nick');
    const extra = ['dowod', 'klip', 'premium', 'sytuacja'].filter((f) => cat.fields.includes(f)).map((f) => `**${f}:** ${i.fields.getTextInputValue(f)}`).join('\n');
    const ticketStarRoles = i.guild.roles.cache.filter((r) => r.name.toLowerCase().startsWith('ticket'));
    const overwrites = [
      { id: i.guild.id, deny: [PermissionsBitField.Flags.ViewChannel] },
      { id: i.user.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory] },
      { id: config.roles.ticketAccess, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory] }
    ];
    for (const [, r] of ticketStarRoles) overwrites.push({ id: r.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory] });
    const ch = await i.guild.channels.create({
      name: `ticket-${cat.id}-${i.user.username}`.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 90),
      type: ChannelType.GuildText,
      parent: cat.categoryId,
      topic: `ticket:${i.user.id}`,
      permissionOverwrites: overwrites
    });
    ticketMeta.set(ch.id, { openerId: i.user.id, categoryLabel: cat.label, claimedBy: null });
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('ticket_claim').setLabel('Przejmij ticket').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('ticket_close').setLabel('Zamknij ticket').setStyle(ButtonStyle.Danger)
    );
    await ch.send({ content: `<@${i.user.id}> <@&${config.roles.ticketAccess}>`, embeds: [new EmbedBuilder().setColor(0x5865f2).setTitle(cat.label).setDescription(`Nick: **${nick}**\n${extra}`)], components: [row] });
    await i.reply({ content: `Utworzono: <#${ch.id}>`, ephemeral: true });
  }
});

client.login(process.env.DISCORD_TOKEN);