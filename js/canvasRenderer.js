import { EVENT_TYPES, PERIODS, APP_SIGNATURE } from './constants.js';

const W = 1080;
const H = 1350; // Exact 4:5 portrait ratio for WhatsApp & Instagram
const DISPLAY_FONT = '"Barlow Condensed", "Arial Narrow", -apple-system, BlinkMacSystemFont, sans-serif';
const BODY_FONT = '"Inter", -apple-system, BlinkMacSystemFont, "SF Pro Display", sans-serif';

const imageCache = new Map();

function loadImage(src) {
  if (!src) return Promise.resolve(null);
  if (imageCache.has(src)) return Promise.resolve(imageCache.get(src));
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imageCache.set(src, img);
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function hexToRgb(hex) {
  const clean = (hex || '#2563eb').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255
  };
}

function rgba(hex, alpha) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function isLightColor(hex) {
  const { r, g, b } = hexToRgb(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.66;
}

function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawFittedText(ctx, text, x, y, maxWidth, startSize, minSize, fontSpecBuilder, align = 'center') {
  ctx.textAlign = align;
  let size = startSize;
  while (size > minSize) {
    ctx.font = fontSpecBuilder(size);
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 2;
  }
  ctx.font = fontSpecBuilder(size);
  let finalStr = text;
  while (ctx.measureText(finalStr).width > maxWidth && finalStr.length > 3) {
    finalStr = finalStr.slice(0, -2) + '…';
  }
  ctx.fillText(finalStr, x, y);
  return size;
}

function wrapLines(ctx, text, maxWidth, maxLines = 3) {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  // Handle remaining words gracefully with ellipsis if truncated
  const consumedCount = lines.join(' ').split(/\s+/).length;
  if (consumedCount < words.length && lines.length > 0) {
    let last = lines[lines.length - 1];
    while (ctx.measureText(last + '…').width > maxWidth && last.length > 3) {
      last = last.slice(0, -1);
    }
    lines[lines.length - 1] = last + '…';
  }
  return lines;
}

/**
 * Draw a club logo inside a crisp luminous crest area, or a stylish vector shield if no image uploaded.
 */
function drawClubLogo(ctx, team, img, cx, cy, size) {
  const r = size / 2;

  ctx.save();
  // Subtle ambient backlight behind crest
  const backGlow = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 1.45);
  backGlow.addColorStop(0, rgba(team.color || '#3b82f6', 0.42));
  backGlow.addColorStop(1, rgba(team.color || '#3b82f6', 0));
  ctx.fillStyle = backGlow;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.45, 0, Math.PI * 2);
  ctx.fill();

  if (img) {
    // Soft dark medallion plate so transparent dark crests remain ultra-visible
    ctx.fillStyle = 'rgba(10, 17, 34, 0.78)';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.04, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineWidth = Math.max(3, size * 0.028);
    ctx.strokeStyle = rgba(team.color || '#ffffff', 0.8);
    ctx.stroke();

    // Fit image proportionally inside 84% of medallion
    const inner = size * 0.82;
    const ratio = Math.min(inner / img.width, inner / img.height);
    const dw = img.width * ratio;
    const dh = img.height * ratio;

    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
    ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
  } else {
    // Crisp Broadcast Vector Football Shield fallback
    const sw = size * 0.84;
    const sh = size * 0.96;
    const x0 = cx - sw / 2;
    const y0 = cy - sh / 2;

    ctx.beginPath();
    ctx.moveTo(cx, y0);
    ctx.lineTo(x0 + sw, y0 + sh * 0.14);
    ctx.lineTo(x0 + sw * 0.94, y0 + sh * 0.58);
    ctx.quadraticCurveTo(x0 + sw * 0.85, y0 + sh * 0.86, cx, y0 + sh);
    ctx.quadraticCurveTo(x0 + sw * 0.15, y0 + sh * 0.86, x0 + sw * 0.06, y0 + sh * 0.58);
    ctx.lineTo(x0, y0 + sh * 0.14);
    ctx.closePath();

    const grad = ctx.createLinearGradient(x0, y0, x0 + sw, y0 + sh);
    grad.addColorStop(0, team.color || '#2563eb');
    grad.addColorStop(1, '#0b1224');
    ctx.fillStyle = grad;
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 20;
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.lineWidth = Math.max(4, size * 0.036);
    ctx.strokeStyle = 'rgba(255,255,255,0.88)';
    ctx.stroke();

    // Diagonal sash highlight
    ctx.save();
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.moveTo(x0 - 10, y0 + sh * 0.65);
    ctx.lineTo(x0 + sw + 10, y0 + sh * 0.15);
    ctx.lineTo(x0 + sw + 10, y0 + sh * 0.34);
    ctx.lineTo(x0 - 10, y0 + sh * 0.84);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Monogram
    const code = (team.shortName || team.name?.slice(0, 3) || 'FC').toUpperCase().slice(0, 4);
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    drawFittedText(
      ctx,
      code,
      cx,
      cy + size * 0.02,
      sw * 0.72,
      Math.round(size * 0.34),
      Math.round(size * 0.18),
      (s) => `900 ${s}px ${DISPLAY_FONT}`,
      'center'
    );
  }
  ctx.restore();
}

/**
 * Draw the Broadcast TV Night Stadium background with dynamic team & event lighting.
 */
function drawStadiumBackground(ctx, primaryGlowColor, secondaryGlowColor, accentColor, isSplit = false) {
  // Base midnight obsidian-navy gradient
  const baseGrad = ctx.createLinearGradient(0, 0, 0, H);
  baseGrad.addColorStop(0, '#070c1a');
  baseGrad.addColorStop(0.45, '#0c162d');
  baseGrad.addColorStop(1, '#040710');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, W, H);

  if (isSplit) {
    // Dual team spotlights (left = home, right = away)
    const gLeft = ctx.createRadialGradient(W * 0.18, H * 0.36, 40, W * 0.18, H * 0.36, 680);
    gLeft.addColorStop(0, rgba(primaryGlowColor, 0.44));
    gLeft.addColorStop(0.55, rgba(primaryGlowColor, 0.12));
    gLeft.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gLeft;
    ctx.fillRect(0, 0, W, H);

    const gRight = ctx.createRadialGradient(W * 0.82, H * 0.36, 40, W * 0.82, H * 0.36, 680);
    gRight.addColorStop(0, rgba(secondaryGlowColor, 0.44));
    gRight.addColorStop(0.55, rgba(secondaryGlowColor, 0.12));
    gRight.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gRight;
    ctx.fillRect(0, 0, W, H);
  } else {
    // Event top spotlight + acting club hero glow
    const gTop = ctx.createRadialGradient(W * 0.5, H * 0.22, 30, W * 0.5, H * 0.22, 650);
    gTop.addColorStop(0, rgba(accentColor, 0.38));
    gTop.addColorStop(0.55, rgba(accentColor, 0.08));
    gTop.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gTop;
    ctx.fillRect(0, 0, W, H);

    const gClub = ctx.createRadialGradient(W * 0.5, H * 0.54, 40, W * 0.5, H * 0.54, 620);
    gClub.addColorStop(0, rgba(primaryGlowColor, 0.34));
    gClub.addColorStop(0.6, rgba(primaryGlowColor, 0.08));
    gClub.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gClub;
    ctx.fillRect(0, 0, W, H);
  }

  // Subtle geometric broadcast pitch watermark
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(W / 2, H * 0.5, 340, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(0, H * 0.5);
  ctx.lineTo(W, H * 0.5);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(W / 2, H * 0.5, 14, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.fill();

  // Broadcast diagonal kinetic light slashes
  ctx.fillStyle = 'rgba(255, 255, 255, 0.024)';
  for (let i = 0; i < 4; i++) {
    const offset = i * 95;
    ctx.beginPath();
    ctx.moveTo(W - 140 + offset, 0);
    ctx.lineTo(W - 95 + offset, 0);
    ctx.lineTo(W - 580 + offset, H);
    ctx.lineTo(W - 625 + offset, H);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Top broadcast accent strip
  const stripGrad = ctx.createLinearGradient(0, 0, W, 0);
  if (isSplit) {
    stripGrad.addColorStop(0, primaryGlowColor);
    stripGrad.addColorStop(0.5, accentColor);
    stripGrad.addColorStop(1, secondaryGlowColor);
  } else {
    stripGrad.addColorStop(0, primaryGlowColor);
    stripGrad.addColorStop(0.5, accentColor);
    stripGrad.addColorStop(1, primaryGlowColor);
  }
  ctx.fillStyle = stripGrad;
  ctx.fillRect(0, 0, W, 12);

  // Subtle inner broadcast frame
  ctx.save();
  roundRect(ctx, 26, 26, W - 52, H - 52, 28);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

/**
 * Draw Top Broadcast Bar (Competition left + Period badge right).
 */
function drawTopBroadcastBar(ctx, match, periodCode, accentColor) {
  const y = 78;
  const compText = (match.competition || 'MATCH EN DIRECT').toUpperCase();
  const periodInfo = PERIODS[periodCode] || PERIODS.H1;

  ctx.save();
  // Left Competition Pill
  ctx.font = `700 26px ${BODY_FONT}`;
  const compMaxW = 590;
  const compW = Math.min(compMaxW, ctx.measureText(compText).width + 54);
  roundRect(ctx, 56, y - 28, compW, 56, 28);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#e2e8f0';
  ctx.textBaseline = 'middle';
  drawFittedText(ctx, compText, 56 + 27, y + 1, compW - 54, 24, 17, (s) => `700 ${s}px ${BODY_FONT}`, 'left');

  // Right Period Pill
  const badgeText = periodInfo.badge;
  ctx.font = `800 24px ${BODY_FONT}`;
  const isLivePeriod = periodCode === 'H1' || periodCode === 'H2';
  const dotSpace = isLivePeriod ? 26 : 0;
  const badgeW = ctx.measureText(badgeText).width + 52 + dotSpace;
  const bx = W - 56 - badgeW;

  roundRect(ctx, bx, y - 28, badgeW, 56, 28);
  ctx.fillStyle = rgba(accentColor, 0.22);
  ctx.fill();
  ctx.strokeStyle = rgba(accentColor, 0.65);
  ctx.lineWidth = 2;
  ctx.stroke();

  if (isLivePeriod) {
    ctx.beginPath();
    ctx.arc(bx + 28, y, 8, 0, Math.PI * 2);
    ctx.fillStyle = accentColor;
    ctx.fill();
  }

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, bx + 26 + dotSpace, y + 1);
  ctx.restore();
}

/**
 * Draw crisp custom vector icon for each event type (no cross-platform blurry emojis!).
 */
function drawEventVectorGraphic(ctx, type, cx, cy, accentColor) {
  ctx.save();

  if (type === 'yellow_card' || type === 'red_card') {
    const isRed = type === 'red_card';
    ctx.translate(cx, cy - 10);
    ctx.rotate(-0.14);

    // Glow
    ctx.shadowColor = isRed ? 'rgba(239, 68, 68, 0.65)' : 'rgba(250, 204, 21, 0.65)';
    ctx.shadowBlur = 42;

    const cw = 82;
    const ch = 112;
    roundRect(ctx, -cw / 2, -ch / 2, cw, ch, 14);
    const cg = ctx.createLinearGradient(-cw / 2, -ch / 2, cw / 2, ch / 2);
    if (isRed) {
      cg.addColorStop(0, '#ff5f5f');
      cg.addColorStop(0.55, '#dc2626');
      cg.addColorStop(1, '#991b1b');
    } else {
      cg.addColorStop(0, '#fef08a');
      cg.addColorStop(0.55, '#facc15');
      cg.addColorStop(1, '#ca8a04');
    }
    ctx.fillStyle = cg;
    ctx.fill();

    // Gloss sheen
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.save();
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.moveTo(-cw, -ch * 0.25);
    ctx.lineTo(cw, -ch * 0.65);
    ctx.lineTo(cw, -ch * 0.22);
    ctx.lineTo(-cw, ch * 0.18);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  } else if (type === 'goal' || type === 'own_goal') {
    // Speed lines
    ctx.strokeStyle = rgba(accentColor, 0.55);
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    for (let i = -1; i <= 1; i++) {
      const ly = cy + i * 24;
      ctx.beginPath();
      ctx.moveTo(cx - 120 - Math.abs(i) * 14, ly);
      ctx.lineTo(cx - 72, ly);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + 72, ly);
      ctx.lineTo(cx + 120 + Math.abs(i) * 14, ly);
      ctx.stroke();
    }

    // Outer radiant ring
    ctx.beginPath();
    ctx.arc(cx, cy, 62, 0, Math.PI * 2);
    ctx.fillStyle = rgba(accentColor, 0.18);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = accentColor;
    ctx.stroke();

    // Football circle
    ctx.shadowColor = rgba(accentColor, 0.55);
    ctx.shadowBlur = 32;
    ctx.beginPath();
    ctx.arc(cx, cy, 46, 0, Math.PI * 2);
    const ballGrad = ctx.createRadialGradient(cx - 14, cy - 14, 6, cx, cy, 48);
    ballGrad.addColorStop(0, '#ffffff');
    ballGrad.addColorStop(1, '#cbd5e1');
    ctx.fillStyle = ballGrad;
    ctx.fill();
    ctx.shadowBlur = 0;

    // Pentagon + seams
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    const pts = [];
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
      const px = cx + Math.cos(a) * 19;
      const py = cy + Math.sin(a) * 19;
      pts.push([px, py, a]);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    for (const [px, py, a] of pts) {
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(cx + Math.cos(a) * 45, cy + Math.sin(a) * 45);
      ctx.stroke();
    }
  } else if (type === 'substitution') {
    ctx.beginPath();
    ctx.arc(cx, cy, 58, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#38bdf8';
    ctx.stroke();

    // Green Up Arrow (right)
    ctx.strokeStyle = '#34d399';
    ctx.fillStyle = '#34d399';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cx + 18, cy + 26);
    ctx.lineTo(cx + 18, cy - 22);
    ctx.moveTo(cx + 4, cy - 8);
    ctx.lineTo(cx + 18, cy - 24);
    ctx.lineTo(cx + 32, cy - 8);
    ctx.stroke();

    // Red Down Arrow (left)
    ctx.strokeStyle = '#fb7185';
    ctx.beginPath();
    ctx.moveTo(cx - 18, cy - 26);
    ctx.lineTo(cx - 18, cy + 22);
    ctx.moveTo(cx - 32, cy + 8);
    ctx.lineTo(cx - 18, cy + 24);
    ctx.lineTo(cx - 4, cy + 8);
    ctx.stroke();
  } else if (type === 'missed_penalty') {
    ctx.beginPath();
    ctx.arc(cx, cy, 56, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(251, 146, 60, 0.18)';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#fb923c';
    ctx.stroke();

    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 24, cy - 24);
    ctx.lineTo(cx + 24, cy + 24);
    ctx.moveTo(cx + 24, cy - 24);
    ctx.lineTo(cx - 24, cy + 24);
    ctx.stroke();
  } else {
    // Announcement broadcast flash bolt
    ctx.beginPath();
    ctx.arc(cx, cy, 56, 0, Math.PI * 2);
    ctx.fillStyle = rgba(accentColor, 0.2);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = accentColor;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(cx + 8, cy - 34);
    ctx.lineTo(cx - 22, cy + 4);
    ctx.lineTo(cx - 2, cy + 4);
    ctx.lineTo(cx - 10, cy + 34);
    ctx.lineTo(cx + 22, cy - 4);
    ctx.lineTo(cx + 2, cy - 4);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Draw the TV Lower-Third Scoreboard Bar at the bottom of Action Event cards.
 */
function drawBottomScoreboard(ctx, match, homeImg, awayImg, yTop = 1086) {
  const barX = 56;
  const barW = W - 112;
  const barH = 168;
  const cy = yTop + barH / 2;

  ctx.save();
  roundRect(ctx, barX, yTop, barW, barH, 26);
  const bg = ctx.createLinearGradient(barX, yTop, barX, yTop + barH);
  bg.addColorStop(0, 'rgba(15, 23, 42, 0.92)');
  bg.addColorStop(1, 'rgba(7, 11, 22, 0.96)');
  ctx.fillStyle = bg;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 10;
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Left & Right team color vertical accent strips
  ctx.save();
  roundRect(ctx, barX, yTop, barW, barH, 26);
  ctx.clip();
  ctx.fillStyle = match.home.color || '#dc2626';
  ctx.fillRect(barX, yTop, 10, barH);
  ctx.fillStyle = match.away.color || '#2563eb';
  ctx.fillRect(barX + barW - 10, yTop, 10, barH);
  ctx.restore();

  // Center Score Pill
  const scoreBoxW = 216;
  const scoreBoxH = 112;
  const scoreBoxX = W / 2 - scoreBoxW / 2;
  const scoreBoxY = cy - scoreBoxH / 2;
  roundRect(ctx, scoreBoxX, scoreBoxY, scoreBoxW, scoreBoxH, 20);
  ctx.fillStyle = '#040812';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.font = `900 76px ${DISPLAY_FONT}`;
  ctx.fillText(`${match.home.score}  -  ${match.away.score}`, W / 2, cy + 4);

  // Home Logo + Name (left half)
  drawClubLogo(ctx, match.home, homeImg, barX + 76, cy, 94);
  ctx.fillStyle = '#f8fafc';
  ctx.textBaseline = 'middle';
  drawFittedText(
    ctx,
    (match.home.name || 'Domicile').toUpperCase(),
    barX + 140,
    cy + 2,
    scoreBoxX - (barX + 156),
    36,
    22,
    (s) => `800 ${s}px ${DISPLAY_FONT}`,
    'left'
  );

  // Away Logo + Name (right half)
  drawClubLogo(ctx, match.away, awayImg, barX + barW - 76, cy, 94);
  ctx.fillStyle = '#f8fafc';
  drawFittedText(
    ctx,
    (match.away.name || 'Extérieur').toUpperCase(),
    barX + barW - 140,
    cy + 2,
    (barX + barW - 156) - (scoreBoxX + scoreBoxW),
    36,
    22,
    (s) => `800 ${s}px ${DISPLAY_FONT}`,
    'right'
  );

  ctx.restore();
}

/**
 * Draw Comment Quote Card if comment is present.
 */
function drawCommentBox(ctx, comment, accentColor, yTop, maxW = 910) {
  const clean = (comment || '').trim();
  if (!clean) return;

  ctx.save();
  ctx.font = `600 30px ${BODY_FONT}`;
  const lines = wrapLines(ctx, `« ${clean} »`, maxW - 76, 3);
  const lineH = 42;
  const boxH = Math.max(90, lines.length * lineH + 40);
  const bx = (W - maxW) / 2;

  roundRect(ctx, bx, yTop, maxW, boxH, 22);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.075)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Accent bar on left
  ctx.save();
  roundRect(ctx, bx, yTop, maxW, boxH, 22);
  ctx.clip();
  ctx.fillStyle = accentColor;
  ctx.fillRect(bx, yTop, 10, boxH);
  ctx.restore();

  ctx.fillStyle = '#f1f5f9';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const startY = yTop + boxH / 2 - ((lines.length - 1) * lineH) / 2;
  lines.forEach((line, idx) => {
    ctx.fillText(line, bx + 38, startY + idx * lineH);
  });
  ctx.restore();
}

function hasSponsors(match, sponsorImgs) {
  return Boolean((match.sponsorsText && match.sponsorsText.trim()) || (sponsorImgs && sponsorImgs.length > 0));
}

function drawSponsorsStrip(ctx, match, sponsorImgs, centerY) {
  const logos = (sponsorImgs || []).filter(Boolean);
  const text = (match.sponsorsText || '').trim();
  if (!logos.length && !text) return;

  ctx.save();
  // Subtle rounded pill container for sponsors
  const stripW = W - 180;
  const stripH = logos.length ? 54 : 38;
  const sx = (W - stripW) / 2;
  const sy = centerY - stripH / 2;

  roundRect(ctx, sx, sy, stripW, stripH, stripH / 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  if (logos.length > 0) {
    // Label + logos centered cleanly (and optional short text on right)
    const maxLogos = Math.min(logos.length, 6);
    const activeLogos = logos.slice(0, maxLogos);
    const logoH = 34;
    const gap = 22;
    const items = activeLogos.map((img) => {
      const ratio = Math.min(108 / img.width, logoH / img.height);
      return { img, w: Math.max(20, img.width * ratio), h: Math.max(14, img.height * ratio) };
    });

    const totalLogosW = items.reduce((acc, it) => acc + it.w, 0) + gap * (items.length - 1);
    const labelStr = 'PARTENAIRES';
    ctx.font = `700 14px ${BODY_FONT}`;
    const labelW = ctx.measureText(labelStr).width + 20;

    let textW = 0;
    if (text) {
      ctx.font = `600 16px ${BODY_FONT}`;
      textW = Math.min(260, ctx.measureText(text).width + 24);
    }

    const totalW = labelW + totalLogosW + textW;
    let curX = W / 2 - totalW / 2;

    ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
    ctx.font = `700 14px ${BODY_FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelStr, curX, centerY + 1);
    curX += labelW;

    items.forEach((it) => {
      ctx.save();
      ctx.globalAlpha = 0.9;
      ctx.drawImage(it.img, curX, centerY - it.h / 2, it.w, it.h);
      ctx.restore();
      curX += it.w + gap;
    });

    if (text) {
      ctx.fillStyle = 'rgba(203, 213, 225, 0.72)';
      drawFittedText(ctx, text.toUpperCase(), curX - gap + 20, centerY + 1, 240, 15, 12, (s) => `600 ${s}px ${BODY_FONT}`, 'left');
    }
  } else {
    // Text-only discreet sponsors strip
    ctx.fillStyle = 'rgba(203, 213, 225, 0.76)';
    ctx.textBaseline = 'middle';
    drawFittedText(
      ctx,
      `PARTENAIRES  •  ${text.toUpperCase()}`,
      W / 2,
      centerY + 1,
      stripW - 48,
      17,
      13,
      (s) => `600 ${s}px ${BODY_FONT}`,
      'center'
    );
  }

  ctx.restore();
}

function drawFooterVenue(ctx, match, sponsorImgs = [], isAction = false) {
  const showSponsors = hasSponsors(match, sponsorImgs);

  if (showSponsors) {
    const sponsorCenterY = isAction ? H - 90 : H - 102;
    drawSponsorsStrip(ctx, match, sponsorImgs, sponsorCenterY);
  }

  const parts = [];
  if (match.venue && match.venue.trim()) parts.push(match.venue.trim().toUpperCase());
  const dateStr = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' }).toUpperCase();
  parts.push(dateStr);

  ctx.save();
  ctx.fillStyle = 'rgba(148, 163, 184, 0.68)';
  ctx.font = `600 18px ${BODY_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(parts.join('  •  '), W / 2, H - 38);

  // Discreet bottom-right signature "Anicet 51"
  ctx.fillStyle = 'rgba(226, 232, 240, 0.46)';
  ctx.font = `600 17px ${BODY_FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(APP_SIGNATURE, W - 52, H - 38);
  ctx.restore();
}

/**
 * LAYOUT A: Action Event Card (Goal, Yellow, Red, Sub, Own Goal, Missed Pen, Announcement)
 */
function renderActionEventCard(ctx, event, match, homeImg, awayImg, sponsorImgs) {
  const typeDef = EVENT_TYPES[event.type] || EVENT_TYPES.announcement;
  const sideTeam = event.side === 'home' ? match.home : event.side === 'away' ? match.away : null;
  const sideImg = event.side === 'home' ? homeImg : event.side === 'away' ? awayImg : null;
  const primaryColor = sideTeam?.color || typeDef.accent;
  const accentColor = typeDef.accent;

  drawStadiumBackground(
    ctx,
    primaryColor,
    match.away.color || '#2563eb',
    accentColor,
    !sideTeam
  );

  drawTopBroadcastBar(ctx, match, event.period || match.timer.period, accentColor);

  const hasComment = Boolean(event.comment && event.comment.trim());

  // 1. Vector Event Graphic + Minute Pill
  const iconY = hasComment ? 220 : 244;
  drawEventVectorGraphic(ctx, event.type, W / 2, iconY, accentColor);

  if (event.minute) {
    const pillY = iconY + 96;
    const minStr = String(event.minute);
    ctx.save();
    ctx.font = `900 42px ${DISPLAY_FONT}`;
    const mw = Math.max(122, ctx.measureText(minStr).width + 58);
    roundRect(ctx, W / 2 - mw / 2, pillY - 28, mw, 56, 28);
    ctx.fillStyle = accentColor;
    ctx.fill();

    ctx.fillStyle = isLightColor(accentColor) ? '#090d16' : '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(minStr, W / 2, pillY + 2);
    ctx.restore();
  }

  // 2. Kinetic Event Headline
  const headlineY = hasComment ? 416 : 446;
  const headlineText = (
    event.type === 'announcement' && event.headline?.trim()
      ? event.headline.trim()
      : typeDef.cardHeadline
  ).toUpperCase();

  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.shadowColor = rgba(accentColor, 0.5);
  ctx.shadowBlur = 32;
  ctx.fillStyle = '#ffffff';
  drawFittedText(
    ctx,
    headlineText,
    W / 2,
    headlineY,
    940,
    132,
    66,
    (s) => `italic 900 ${s}px ${DISPLAY_FONT}`,
    'center'
  );
  ctx.restore();

  // 3. Spotlight Panel (Team Logo + Player Name or Substitution Pair)
  const panelX = 85;
  const panelW = W - 170;
  const panelY = hasComment ? 506 : 546;
  const panelH = event.type === 'substitution' ? (hasComment ? 360 : 410) : (hasComment ? 344 : 400);

  ctx.save();
  roundRect(ctx, panelX, panelY, panelW, panelH, 32);
  const pGrad = ctx.createLinearGradient(panelX, panelY, panelX, panelY + panelH);
  pGrad.addColorStop(0, 'rgba(18, 28, 52, 0.86)');
  pGrad.addColorStop(1, 'rgba(9, 15, 30, 0.92)');
  ctx.fillStyle = pGrad;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 12;
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = rgba(primaryColor, 0.55);
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Top club color highlight bar inside panel
  ctx.save();
  roundRect(ctx, panelX, panelY, panelW, panelH, 32);
  ctx.clip();
  ctx.fillStyle = primaryColor;
  ctx.fillRect(panelX, panelY, panelW, 8);
  ctx.restore();
  ctx.restore();

  if (event.type === 'substitution') {
    // Substitution Layout: Club Header + IN (green) / OUT (red) rows
    if (sideTeam) {
      drawClubLogo(ctx, sideTeam, sideImg, panelX + 86, panelY + 78, 84);
      ctx.save();
      ctx.fillStyle = '#cbd5e1';
      ctx.textBaseline = 'middle';
      drawFittedText(
        ctx,
        sideTeam.name.toUpperCase(),
        panelX + 148,
        panelY + 78,
        panelW - 180,
        40,
        24,
        (s) => `800 ${s}px ${DISPLAY_FONT}`,
        'left'
      );
      ctx.restore();
    }

    // Player IN box
    const row1Y = panelY + 144;
    const rowH = 84;
    roundRect(ctx, panelX + 34, row1Y, panelW - 68, rowH, 18);
    ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.45)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#34d399';
    ctx.font = `800 28px ${BODY_FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('▲ ENTRÉE', panelX + 60, row1Y + rowH / 2);

    ctx.fillStyle = '#ffffff';
    drawFittedText(
      ctx,
      (event.playerIn || 'Joueur entrant').toUpperCase(),
      panelX + 240,
      row1Y + rowH / 2 + 2,
      panelW - 300,
      46,
      26,
      (s) => `800 ${s}px ${DISPLAY_FONT}`,
      'left'
    );

    // Player OUT box
    const row2Y = row1Y + rowH + 18;
    roundRect(ctx, panelX + 34, row2Y, panelW - 68, rowH, 18);
    ctx.fillStyle = 'rgba(244, 63, 94, 0.12)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.4)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#fb7185';
    ctx.font = `800 28px ${BODY_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText('▼ SORTIE', panelX + 60, row2Y + rowH / 2);

    ctx.fillStyle = '#e2e8f0';
    drawFittedText(
      ctx,
      (event.playerOut || 'Joueur sortant').toUpperCase(),
      panelX + 240,
      row2Y + rowH / 2 + 2,
      panelW - 300,
      44,
      26,
      (s) => `700 ${s}px ${DISPLAY_FONT}`,
      'left'
    );
  } else {
    // Standard Player / Team Spotlight
    if (sideTeam) {
      drawClubLogo(ctx, sideTeam, sideImg, W / 2, panelY + 96, 136);
      ctx.save();
      ctx.fillStyle = '#94a3b8';
      ctx.textBaseline = 'middle';
      drawFittedText(
        ctx,
        sideTeam.name.toUpperCase(),
        W / 2,
        panelY + 194,
        panelW - 80,
        30,
        20,
        (s) => `700 ${s}px ${BODY_FONT}`,
        'center'
      );
      ctx.restore();
    }

    const mainLabel = event.player?.trim()
      ? event.player.trim().toUpperCase()
      : sideTeam
      ? sideTeam.name.toUpperCase()
      : `${match.home.shortName} vs ${match.away.shortName}`;

    const nameY = sideTeam ? panelY + 258 : panelY + panelH * 0.46;
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    drawFittedText(
      ctx,
      mainLabel,
      W / 2,
      nameY,
      panelW - 88,
      78,
      36,
      (s) => `900 ${s}px ${DISPLAY_FONT}`,
      'center'
    );
    ctx.restore();

    // Optional subtitle (detail / assist / CSC credit)
    const subParts = [];
    if (event.type === 'goal' && event.detail) subParts.push(event.detail);
    if (event.type === 'goal' && event.assist) subParts.push(`Passe : ${event.assist}`);
    if (event.type === 'own_goal' && sideTeam) {
      const other = event.side === 'home' ? match.away : match.home;
      subParts.push(`But accordé à ${other.name}`);
    }
    if (subParts.length) {
      ctx.save();
      ctx.fillStyle = accentColor;
      ctx.textBaseline = 'middle';
      drawFittedText(
        ctx,
        subParts.join('  •  ').toUpperCase(),
        W / 2,
        panelY + panelH - 36,
        panelW - 80,
        24,
        17,
        (s) => `700 ${s}px ${BODY_FONT}`,
        'center'
      );
      ctx.restore();
    }
  }

  // 4. Optional Comment Quote Box
  if (hasComment) {
    const commentY = panelY + panelH + 24;
    drawCommentBox(ctx, event.comment, accentColor, commentY, panelW);
  }

  // 5. Bottom Broadcast Scoreboard Dock
  const showSponsors = hasSponsors(match, sponsorImgs);
  const scoreboardY = showSponsors ? 1052 : 1088;
  drawBottomScoreboard(ctx, match, homeImg, awayImg, scoreboardY);
  drawFooterVenue(ctx, match, sponsorImgs, true);
}

/**
 * LAYOUT B: Match Milestone / Scoreboard Poster (Kickoff, Halftime, Fulltime, Recap)
 */
function renderMilestoneCard(ctx, event, match, homeImg, awayImg, sponsorImgs) {
  const typeDef = EVENT_TYPES[event.type] || EVENT_TYPES.recap;
  const accentColor = typeDef.accent;
  const isKickoff = event.type === 'kickoff';

  drawStadiumBackground(
    ctx,
    match.home.color || '#dc2626',
    match.away.color || '#2563eb',
    accentColor,
    true
  );

  const badgePeriod =
    event.type === 'halftime'
      ? 'HT'
      : event.type === 'fulltime'
      ? 'FT'
      : event.type === 'kickoff'
      ? 'PRE'
      : match.timer.period;
  drawTopBroadcastBar(ctx, match, badgePeriod, accentColor);

  // 1. Giant Milestone Title
  const titleText = typeDef.cardHeadline.toUpperCase();
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.shadowColor = rgba(accentColor, 0.45);
  ctx.shadowBlur = 32;
  ctx.fillStyle = '#ffffff';
  drawFittedText(
    ctx,
    titleText,
    W / 2,
    236,
    940,
    126,
    68,
    (s) => `italic 900 ${s}px ${DISPLAY_FONT}`,
    'center'
  );
  ctx.restore();

  // Accent divider bar under title
  roundRect(ctx, W / 2 - 90, 314, 180, 7, 4);
  ctx.fillStyle = accentColor;
  ctx.fill();

  // 2. Hero Matchup & Monumental Score Card
  const cardX = 56;
  const cardW = W - 112;
  const cardY = 368;
  const cardH = 446;

  ctx.save();
  roundRect(ctx, cardX, cardY, cardW, cardH, 34);
  const bg = ctx.createLinearGradient(cardX, cardY, cardX, cardY + cardH);
  bg.addColorStop(0, 'rgba(15, 24, 46, 0.88)');
  bg.addColorStop(1, 'rgba(7, 12, 26, 0.94)');
  ctx.fillStyle = bg;
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 14;
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Left & Right team edge glows
  ctx.save();
  roundRect(ctx, cardX, cardY, cardW, cardH, 34);
  ctx.clip();
  ctx.fillStyle = match.home.color || '#dc2626';
  ctx.fillRect(cardX, cardY, 12, cardH);
  ctx.fillStyle = match.away.color || '#2563eb';
  ctx.fillRect(cardX + cardW - 12, cardY, 12, cardH);
  ctx.restore();
  ctx.restore();

  // Home Logo + Name
  const logoY = cardY + 178;
  const homeX = cardX + 196;
  const awayX = cardX + cardW - 196;

  drawClubLogo(ctx, match.home, homeImg, homeX, logoY, 200);
  drawClubLogo(ctx, match.away, awayImg, awayX, logoY, 200);

  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  drawFittedText(
    ctx,
    (match.home.name || 'Domicile').toUpperCase(),
    homeX,
    cardY + 344,
    330,
    46,
    26,
    (s) => `800 ${s}px ${DISPLAY_FONT}`,
    'center'
  );
  drawFittedText(
    ctx,
    (match.away.name || 'Extérieur').toUpperCase(),
    awayX,
    cardY + 344,
    330,
    46,
    26,
    (s) => `800 ${s}px ${DISPLAY_FONT}`,
    'center'
  );

  ctx.fillStyle = '#94a3b8';
  ctx.font = `700 20px ${BODY_FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('DOMICILE', homeX, cardY + 394);
  ctx.fillText('EXTÉRIEUR', awayX, cardY + 394);
  ctx.restore();

  // Center Score or VS
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (isKickoff) {
    roundRect(ctx, W / 2 - 78, logoY - 56, 156, 112, 26);
    ctx.fillStyle = rgba(accentColor, 0.2);
    ctx.fill();
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = `italic 900 72px ${DISPLAY_FONT}`;
    ctx.fillText('VS', W / 2, logoY + 4);
  } else {
    roundRect(ctx, W / 2 - 126, logoY - 76, 252, 152, 28);
    ctx.fillStyle = '#040812';
    ctx.fill();
    ctx.strokeStyle = rgba(accentColor, 0.65);
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = `900 108px ${DISPLAY_FONT}`;
    ctx.fillText(`${match.home.score} - ${match.away.score}`, W / 2, logoY + 6);
  }
  ctx.restore();

  // 3. Goalscorers Two-Column Broadcast Summary (when not kickoff and goals exist)
  const goals = (match.events || []).filter((e) => e.type === 'goal' || e.type === 'own_goal');
  const homeScorers = [];
  const awayScorers = [];
  for (const g of goals) {
    const credited = g.type === 'own_goal' ? (g.side === 'home' ? 'away' : 'home') : g.side;
    const tag = g.type === 'own_goal' ? ' (CSC)' : g.detail === 'Sur penalty' ? ' (P)' : '';
    const line = `${g.player || 'But'} ${g.minute || ''}${tag}`;
    if (credited === 'home') homeScorers.push(line);
    else awayScorers.push(line);
  }

  let nextY = cardY + cardH + 34;

  if (!isKickoff && (homeScorers.length > 0 || awayScorers.length > 0)) {
    const maxRows = Math.min(5, Math.max(homeScorers.length, awayScorers.length));
    const scorerBoxH = Math.max(126, 62 + maxRows * 38);

    ctx.save();
    roundRect(ctx, cardX, nextY, cardW, scorerBoxH, 26);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.055)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Header label
    ctx.fillStyle = '#94a3b8';
    ctx.font = `700 20px ${BODY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('BUTEURS', W / 2, nextY + 28);

    // Center divider
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.beginPath();
    ctx.moveTo(W / 2, nextY + 50);
    ctx.lineTo(W / 2, nextY + scorerBoxH - 18);
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.textBaseline = 'middle';
    homeScorers.slice(0, 5).forEach((s, i) => {
      drawFittedText(ctx, `• ${s}`, cardX + 36, nextY + 68 + i * 38, cardW / 2 - 58, 26, 18, (sz) => `600 ${sz}px ${BODY_FONT}`, 'left');
    });
    awayScorers.slice(0, 5).forEach((s, i) => {
      drawFittedText(ctx, `${s} •`, cardX + cardW - 36, nextY + 68 + i * 38, cardW / 2 - 58, 26, 18, (sz) => `600 ${sz}px ${BODY_FONT}`, 'right');
    });
    ctx.restore();

    nextY += scorerBoxH + 26;
  }

  // 4. Optional Comment Box
  if (event.comment && event.comment.trim()) {
    drawCommentBox(ctx, event.comment, accentColor, nextY, cardW);
  } else if (isKickoff && match.venue) {
    drawCommentBox(ctx, `Rendez-vous en direct depuis ${match.venue} !`, accentColor, nextY + 12, cardW);
  }

  drawFooterVenue(ctx, match, sponsorImgs, false);
}

/**
 * LAYOUT C: Broadcast TV Match Statistics Poster (4:5)
 */
function renderStatsCard(ctx, event, match, homeImg, awayImg, sponsorImgs) {
  const accentColor = EVENT_TYPES.stats.accent;
  const homeColor = match.home.color || '#dc2626';
  const awayColor = match.away.color || '#2563eb';

  drawStadiumBackground(ctx, homeColor, awayColor, accentColor, true);
  drawTopBroadcastBar(ctx, match, match.timer.period, accentColor);

  // Title
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.shadowColor = rgba(accentColor, 0.45);
  ctx.shadowBlur = 32;
  ctx.fillStyle = '#ffffff';
  drawFittedText(ctx, 'STATISTIQUES', W / 2, 206, 940, 114, 64, (s) => `italic 900 ${s}px ${DISPLAY_FONT}`, 'center');
  ctx.restore();

  roundRect(ctx, W / 2 - 86, 274, 172, 6, 3);
  ctx.fillStyle = accentColor;
  ctx.fill();

  // Compact matchup score header
  const cardX = 56;
  const cardW = W - 112;
  const headY = 312;
  const headH = 178;

  ctx.save();
  roundRect(ctx, cardX, headY, cardW, headH, 28);
  const hbg = ctx.createLinearGradient(cardX, headY, cardX, headY + headH);
  hbg.addColorStop(0, 'rgba(15, 24, 46, 0.9)');
  hbg.addColorStop(1, 'rgba(7, 12, 26, 0.95)');
  ctx.fillStyle = hbg;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 2;
  ctx.stroke();

  roundRect(ctx, cardX, headY, cardW, headH, 28);
  ctx.clip();
  ctx.fillStyle = homeColor;
  ctx.fillRect(cardX, headY, 10, headH);
  ctx.fillStyle = awayColor;
  ctx.fillRect(cardX + cardW - 10, headY, 10, headH);
  ctx.restore();

  const hcy = headY + headH / 2;
  drawClubLogo(ctx, match.home, homeImg, cardX + 90, hcy, 106);
  drawClubLogo(ctx, match.away, awayImg, cardX + cardW - 90, hcy, 106);

  // Center Score box
  roundRect(ctx, W / 2 - 108, hcy - 54, 216, 108, 22);
  ctx.fillStyle = '#040812';
  ctx.fill();
  ctx.strokeStyle = rgba(accentColor, 0.55);
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 76px ${DISPLAY_FONT}`;
  ctx.fillText(`${match.home.score} - ${match.away.score}`, W / 2, hcy + 4);

  drawFittedText(ctx, (match.home.name || 'Domicile').toUpperCase(), cardX + 160, hcy + 2, W / 2 - 108 - (cardX + 174), 38, 22, (s) => `800 ${s}px ${DISPLAY_FONT}`, 'left');
  drawFittedText(ctx, (match.away.name || 'Extérieur').toUpperCase(), cardX + cardW - 160, hcy + 2, (cardX + cardW - 174) - (W / 2 + 108), 38, 22, (s) => `800 ${s}px ${DISPLAY_FONT}`, 'right');

  // Stats Panel
  const hs = match.home.stats || {};
  const as = match.away.stats || {};
  const hTotalShots = (hs.shotsOnTarget || 0) + (hs.shotsOffTarget || 0);
  const aTotalShots = (as.shotsOnTarget || 0) + (as.shotsOffTarget || 0);

  const rows = [
    { label: 'TIRS TOTAUX', home: hTotalShots, away: aTotalShots, highlight: true },
    { label: 'TIRS CADRÉS', home: hs.shotsOnTarget || 0, away: as.shotsOnTarget || 0 },
    { label: 'TIRS NON CADRÉS', home: hs.shotsOffTarget || 0, away: as.shotsOffTarget || 0 },
    { label: 'CORNERS', home: hs.corners || 0, away: as.corners || 0 },
    { label: 'HORS-JEU', home: hs.offsides || 0, away: as.offsides || 0 }
  ];

  const panelY = headY + headH + 34;
  const rowStep = 114;
  const panelH = rows.length * rowStep + 56;

  ctx.save();
  roundRect(ctx, cardX, panelY, cardW, panelH, 30);
  ctx.fillStyle = 'rgba(13, 21, 40, 0.88)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const barX = cardX + 68;
  const barW = cardW - 136;

  rows.forEach((row, i) => {
    const ry = panelY + 62 + i * rowStep;

    // Home count
    ctx.fillStyle = row.home >= row.away && (row.home > 0 || row.away > 0) ? '#ffffff' : '#94a3b8';
    ctx.font = `900 ${row.highlight ? 60 : 52}px ${DISPLAY_FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(row.home), barX, ry);

    // Center label
    ctx.fillStyle = row.highlight ? accentColor : '#cbd5e1';
    ctx.font = `800 ${row.highlight ? 26 : 23}px ${BODY_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(row.label, W / 2, ry);

    // Away count
    ctx.fillStyle = row.away >= row.home && (row.home > 0 || row.away > 0) ? '#ffffff' : '#94a3b8';
    ctx.font = `900 ${row.highlight ? 60 : 52}px ${DISPLAY_FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(String(row.away), barX + barW, ry);

    // Dual proportional comparison bar
    const trackY = ry + 34;
    const trackH = row.highlight ? 16 : 12;
    const total = row.home + row.away;
    const gap = 8;

    if (total === 0) {
      roundRect(ctx, barX, trackY, barW, trackH, trackH / 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.fill();
    } else {
      const usableW = barW - gap;
      const homeW = Math.round((row.home / total) * usableW);
      const awayW = usableW - homeW;

      if (homeW > 0) {
        roundRect(ctx, barX, trackY, Math.max(trackH, homeW), trackH, trackH / 2);
        ctx.fillStyle = homeColor;
        ctx.fill();
      }
      if (awayW > 0) {
        roundRect(ctx, barX + barW - Math.max(trackH, awayW), trackY, Math.max(trackH, awayW), trackH, trackH / 2);
        ctx.fillStyle = awayColor;
        ctx.fill();
      }
    }
  });
  ctx.restore();

  drawFooterVenue(ctx, match, sponsorImgs, false);
}

/**
 * Main entry point: renders the 1080x1350 (4:5) graphic onto the target canvas and returns a PNG Blob + Data URL.
 */
export async function renderEventCardToCanvas(canvas, event, match) {
  // Wait for custom web fonts if online/cached
  if (document.fonts && document.fonts.ready) {
    try {
      await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 800))]);
    } catch (_) {}
  }

  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  const sponsorSrcs = Array.isArray(match.sponsorLogos) ? match.sponsorLogos.slice(0, 6) : [];
  const [homeImg, awayImg, ...sponsorImgs] = await Promise.all([
    loadImage(match.home.logo),
    loadImage(match.away.logo),
    ...sponsorSrcs.map((src) => loadImage(src))
  ]);

  const validSponsorImgs = sponsorImgs.filter(Boolean);
  const typeDef = EVENT_TYPES[event.type] || EVENT_TYPES.announcement;
  if (event.type === 'stats') {
    renderStatsCard(ctx, event, match, homeImg, awayImg, validSponsorImgs);
  } else if (typeDef.isMilestone) {
    renderMilestoneCard(ctx, event, match, homeImg, awayImg, validSponsorImgs);
  } else {
    renderActionEventCard(ctx, event, match, homeImg, awayImg, validSponsorImgs);
  }

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png', 1.0));
  const dataUrl = canvas.toDataURL('image/png');
  return { blob, dataUrl };
}
