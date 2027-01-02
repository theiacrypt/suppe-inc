import type { RunSummaryState } from '../types/game';

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function formatXpFooterLabel(summary: RunSummaryState): string {
  const xp = summary.xpTransfer;
  switch (xp.status) {
    case 'sent':
      return `+${xp.awardedXp.toLocaleString('de-DE')} XP an Sidequest übertragen`;
    case 'already_sent':
      return `XP bereits an Sidequest übertragen`;
    case 'zero_aura':
      return `0 Suppenaura · keine XP übertragen`;
    case 'guest':
      return `Gastmodus · Aura lokal gespeichert`;
    case 'failed':
      return `XP-Übertragung noch ausstehend`;
    case 'pending':
    default:
      return `${summary.suppenaura.toLocaleString('de-DE')} Suppenaura erreicht`;
  }
}

/**
 * Dedicated crisp high-DPI Canvas renderer for the Konzern-Chronik share card.
 * Avoids flaky DOM-to-image hacks on mobile browsers.
 */
export function renderChroniclePngBlob(summary: RunSummaryState): Promise<Blob | null> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined') {
      resolve(null);
      return;
    }

    const width = 1080;
    const scale = 2; // 2x sharp export (2160px wide)
    const pad = 64;
    const innerW = width - pad * 2;

    // Offscreen measurement pass to compute exact dynamic height
    const measureCanvas = document.createElement('canvas');
    const mCtx = measureCanvas.getContext('2d');
    if (!mCtx) {
      resolve(null);
      return;
    }

    mCtx.font = 'italic 27px Georgia, "Times New Roman", serif';
    const chronicleLines = wrapTextLines(mCtx, `„${summary.chronicleText}“`, innerW - 72);
    const chronicleBoxH = Math.max(120, chronicleLines.length * 40 + 62);

    const highlightsRows = Math.ceil(Math.max(1, summary.highlights.length) / 2);
    const highlightsH = summary.highlights.length > 0 ? highlightsRows * 74 + 44 : 0;

    // 1 upgrade percent row + funStats in clean 2-col grid
    const statItems = [
      {
        label: 'Upgrade-Fortschritt',
        value: `${summary.upgradePercent} % freigeschaltet`,
        sublabel: 'Nur das Prozentmaß wird veröffentlicht',
      },
      ...summary.funStats,
    ];
    const statRows = Math.ceil(statItems.length / 2);
    const statsH = statRows * 102 + 44;

    const totalHeight =
      72 + // top frame padding
      86 + // masthead
      220 + // company + seal + day
      172 + // Suppenaura hero box
      32 +
      chronicleBoxH +
      32 +
      highlightsH +
      20 +
      statsH +
      94; // footer + bottom frame padding

    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = totalHeight * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      resolve(null);
      return;
    }
    ctx.scale(scale, scale);

    // Background gradient (warm dark editorial slate/parchment mood)
    const bgGrad = ctx.createLinearGradient(0, 0, 0, totalHeight);
    bgGrad.addColorStop(0, '#141311');
    bgGrad.addColorStop(0.5, '#191613');
    bgGrad.addColorStop(1, '#12100E');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, totalHeight);

    // Outer double brass border
    ctx.strokeStyle = 'rgba(200, 150, 62, 0.55)';
    ctx.lineWidth = 3;
    drawRoundedRect(ctx, 26, 26, width - 52, totalHeight - 52, 22);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(227, 218, 201, 0.16)';
    ctx.lineWidth = 1;
    drawRoundedRect(ctx, 38, 38, width - 76, totalHeight - 76, 16);
    ctx.stroke();

    let y = 74;

    // Masthead
    ctx.textAlign = 'center';
    ctx.fillStyle = '#C8963E';
    ctx.font = 'bold 18px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('SUPPDEUTSCHE ZEITUNG · SONDERAUSGABE · KONZERN-CHRONIK', width / 2, y + 18);

    ctx.strokeStyle = 'rgba(200, 150, 62, 0.4)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pad, y + 38);
    ctx.lineTo(width - pad, y + 38);
    ctx.stroke();
    y += 74;

    // Crimson Wax Seal badge
    ctx.save();
    ctx.fillStyle = '#7F1D1D';
    ctx.beginPath();
    ctx.arc(width / 2, y + 26, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#E5C98B';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#FDE68A';
    ctx.font = 'bold 26px Georgia, serif';
    ctx.fillText('§', width / 2, y + 35);
    ctx.restore();
    y += 82;

    // Company name & subtitle
    ctx.fillStyle = '#F5EFE6';
    ctx.font = 'bold 52px Georgia, "Times New Roman", serif';
    ctx.fillText(summary.companyName.slice(0, 32), width / 2, y + 16);
    y += 42;

    ctx.fillStyle = '#A8A095';
    ctx.font = '600 20px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(
      `Laufzeit: ${summary.closedAtDay} ${summary.closedAtDay === 1 ? 'Tag' : 'Tage'}  ·  ${summary.archetypeLabel}`,
      width / 2,
      y + 18
    );
    y += 66;

    // Suppenaura Hero Box
    ctx.fillStyle = 'rgba(28, 25, 21, 0.96)';
    drawRoundedRect(ctx, pad, y, innerW, 154, 18);
    ctx.fill();
    ctx.strokeStyle = 'rgba(200, 150, 62, 0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#C8963E';
    ctx.font = 'bold 16px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('SUPPENAURA', width / 2, y + 34);

    ctx.fillStyle = '#FDE68A';
    ctx.font = 'bold 60px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(summary.suppenaura.toLocaleString('de-DE'), width / 2, y + 92);

    ctx.fillStyle = '#E3DAC9';
    ctx.font = 'italic 23px Georgia, serif';
    ctx.fillText(`„${summary.auraTitle}“`, width / 2, y + 125);

    // Subtle aura progress bar inside box bottom
    const barW = innerW - 120;
    const barX = pad + 60;
    const barY = y + 139;
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    drawRoundedRect(ctx, barX, barY, barW, 6, 3);
    ctx.fill();
    const fillW = Math.max(0, Math.min(barW, (summary.suppenaura / 10000) * barW));
    if (fillW > 0) {
      const barGrad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
      barGrad.addColorStop(0, '#B45309');
      barGrad.addColorStop(1, '#FDE68A');
      ctx.fillStyle = barGrad;
      drawRoundedRect(ctx, barX, barY, Math.max(8, fillW), 6, 3);
      ctx.fill();
    }
    y += 186;

    // 4-Beat Chronicle Quote Box
    ctx.fillStyle = 'rgba(227, 218, 201, 0.055)';
    drawRoundedRect(ctx, pad, y, innerW, chronicleBoxH, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(227, 218, 201, 0.18)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#EFE9DD';
    ctx.font = 'italic 27px Georgia, "Times New Roman", serif';
    chronicleLines.forEach((line, i) => {
      ctx.fillText(line, pad + 36, y + 48 + i * 40);
    });
    y += chronicleBoxH + 34;

    // Highlights section
    if (summary.highlights.length > 0) {
      ctx.fillStyle = '#C8963E';
      ctx.font = 'bold 15px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText('PRÄGENDE KOMBINATIONEN & PARADOXA', pad, y + 16);
      y += 32;

      const gap = 16;
      const chipW = (innerW - gap) / 2;
      summary.highlights.forEach((hl, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const cx = pad + col * (chipW + gap);
        const cy = y + row * 74;

        ctx.fillStyle = 'rgba(30, 27, 23, 0.95)';
        drawRoundedRect(ctx, cx, cy, chipW, 60, 12);
        ctx.fill();
        ctx.strokeStyle =
          hl.kind === 'paradox'
            ? 'rgba(245, 158, 11, 0.45)'
            : hl.kind === 'counter'
            ? 'rgba(52, 211, 153, 0.45)'
            : 'rgba(200, 150, 62, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = '#F5EFE6';
        ctx.font = 'bold 20px Georgia, serif';
        ctx.fillText(hl.label.slice(0, 34), cx + 18, cy + 28);
        ctx.fillStyle = '#A8A095';
        ctx.font = '14px system-ui, -apple-system, sans-serif';
        ctx.fillText(hl.detail.slice(0, 44), cx + 18, cy + 48);
      });
      y += highlightsRows * 74 + 24;
    }

    // Stats Grid
    ctx.fillStyle = '#C8963E';
    ctx.font = 'bold 15px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('BILANZ-KENNWERTE', pad, y + 16);
    y += 32;

    const gap = 16;
    const cardW = (innerW - gap) / 2;
    statItems.forEach((st, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const sx = pad + col * (cardW + gap);
      const sy = y + row * 102;

      ctx.fillStyle = 'rgba(20, 18, 16, 0.9)';
      drawRoundedRect(ctx, sx, sy, cardW, 88, 12);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#A8A095';
      ctx.font = 'bold 14px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(st.label.toUpperCase(), sx + 18, sy + 27);

      ctx.fillStyle = '#F5EFE6';
      ctx.font = 'bold 22px system-ui, -apple-system, sans-serif';
      ctx.fillText(st.value.slice(0, 32), sx + 18, sy + 56);

      if (st.sublabel) {
        ctx.fillStyle = '#9E9589';
        ctx.font = '13px system-ui, -apple-system, sans-serif';
        ctx.fillText(st.sublabel.slice(0, 48), sx + 18, sy + 76);
      }
    });
    y += statRows * 102 + 26;

    // Footer line
    ctx.strokeStyle = 'rgba(200, 150, 62, 0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(width - pad, y);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#C8963E';
    ctx.font = '600 17px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(formatXpFooterLabel(summary), pad, y + 34);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#8A8277';
    ctx.font = '16px Georgia, serif';
    ctx.fillText('Suppe Inc. · Konzern-Archiv', width - pad, y + 34);

    canvas.toBlob((blob) => resolve(blob), 'image/png', 1.0);
  });
}

export function formatChronicleShareText(summary: RunSummaryState): string {
  const lines = [
    `SUPPE INC. · KONZERN-CHRONIK`,
    `${summary.companyName} — ${summary.closedAtDay} Tage`,
    `Suppenaura: ${summary.suppenaura.toLocaleString('de-DE')} („${summary.auraTitle}“)`,
    `Upgrades: ${summary.upgradePercent} % freigeschaltet`,
    '',
    `„${summary.chronicleText}“`,
    '',
  ];
  if (summary.highlights.length > 0) {
    lines.push(
      `Highlights: ${summary.highlights.map((h) => h.label).join(' · ')}`
    );
  }
  lines.push(formatXpFooterLabel(summary));
  return lines.join('\n');
}
